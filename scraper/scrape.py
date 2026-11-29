#!/usr/bin/env python3
"""Scrape Olympedia.org for objective, individual Olympic results.

Output: docs/data/events.json  (one record per athlete per event per Games)

Kept only:
  - individual events (no relays / team sports / combined events)
  - objective measurement (time in seconds, distance/height in metres)
  - contested by BOTH men and women with identical distance + format (no shortened courses)
  - Olympic status (no Intercalated / Demonstration / Exhibition)
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

import requests
from bs4 import BeautifulSoup

BASE = "https://www.olympedia.org"
ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "scraper" / "cache"
OUT = ROOT / "docs" / "data"
CACHE.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

SESSION = requests.Session()
SESSION.headers["User-Agent"] = "go-sports-research/0.1 (personal open data project)"

POLITE_DELAY = 0.25  # seconds between requests

# ----------------------------------------------------------------------------
# Curated list of events. name == Olympedia event name (before ", Men"/", Women").
# kind: 'time' -> seconds, lower is better ; 'distance' -> metres, higher is better
# Only events with identical distance + format for both sexes are listed.
# ----------------------------------------------------------------------------
EVENTS = [
    # ---- Athletics, track (time) ----
    dict(key="ath-100m", sport="Athletics", name="100 metres", kind="time", unit="s", label="100 m"),
    dict(key="ath-200m", sport="Athletics", name="200 metres", kind="time", unit="s", label="200 m"),
    dict(key="ath-400m", sport="Athletics", name="400 metres", kind="time", unit="s", label="400 m"),
    dict(key="ath-800m", sport="Athletics", name="800 metres", kind="time", unit="s", label="800 m"),
    dict(key="ath-1500m", sport="Athletics", name="1,500 metres", kind="time", unit="s", label="1500 m"),
    dict(key="ath-5000m", sport="Athletics", name="5,000 metres", kind="time", unit="s", label="5000 m"),
    dict(key="ath-10000m", sport="Athletics", name="10,000 metres", kind="time", unit="s", label="10000 m"),
    dict(key="ath-marathon", sport="Athletics", name="Marathon", kind="time", unit="s", label="Marathon"),
    dict(key="ath-400h", sport="Athletics", name="400 metres Hurdles", kind="time", unit="s", label="400 m hurdles"),
    dict(key="ath-steeple", sport="Athletics", name="Steeplechase", kind="time", unit="s", label="3000 m steeplechase", name_women="Steeplechase (3,000 metres)"),
    dict(key="ath-walk20", sport="Athletics", name="20 kilometres Race Walk", kind="time", unit="s", label="20 km race walk"),
    # ---- Athletics, field (distance) ----
    dict(key="ath-longjump", sport="Athletics", name="Long Jump", kind="distance", unit="m", label="Long jump"),
    dict(key="ath-triplejump", sport="Athletics", name="Triple Jump", kind="distance", unit="m", label="Triple jump"),
    dict(key="ath-highjump", sport="Athletics", name="High Jump", kind="distance", unit="m", label="High jump"),
    dict(key="ath-polevault", sport="Athletics", name="Pole Vault", kind="distance", unit="m", label="Pole vault"),
    dict(key="ath-shotput", sport="Athletics", name="Shot Put", kind="distance", unit="m", label="Shot put"),
    dict(key="ath-discus", sport="Athletics", name="Discus Throw", kind="distance", unit="m", label="Discus throw"),
    dict(key="ath-hammer", sport="Athletics", name="Hammer Throw", kind="distance", unit="m", label="Hammer throw"),
    dict(key="ath-javelin", sport="Athletics", name="Javelin Throw", kind="distance", unit="m", label="Javelin throw"),
    # ---- Swimming (time) ----
    dict(key="swm-50free", sport="Swimming", name="50 metres Freestyle", kind="time", unit="s", label="50 m freestyle"),
    dict(key="swm-100free", sport="Swimming", name="100 metres Freestyle", kind="time", unit="s", label="100 m freestyle"),
    dict(key="swm-200free", sport="Swimming", name="200 metres Freestyle", kind="time", unit="s", label="200 m freestyle"),
    dict(key="swm-400free", sport="Swimming", name="400 metres Freestyle", kind="time", unit="s", label="400 m freestyle"),
    dict(key="swm-100back", sport="Swimming", name="100 metres Backstroke", kind="time", unit="s", label="100 m backstroke"),
    dict(key="swm-200back", sport="Swimming", name="200 metres Backstroke", kind="time", unit="s", label="200 m backstroke"),
    dict(key="swm-100breast", sport="Swimming", name="100 metres Breaststroke", kind="time", unit="s", label="100 m breaststroke"),
    dict(key="swm-200breast", sport="Swimming", name="200 metres Breaststroke", kind="time", unit="s", label="200 m breaststroke"),
    dict(key="swm-100fly", sport="Swimming", name="100 metres Butterfly", kind="time", unit="s", label="100 m butterfly"),
    dict(key="swm-200fly", sport="Swimming", name="200 metres Butterfly", kind="time", unit="s", label="200 m butterfly"),
    dict(key="swm-200im", sport="Swimming", name="200 metres Individual Medley", kind="time", unit="s", label="200 m individual medley"),
    dict(key="swm-400im", sport="Swimming", name="400 metres Individual Medley", kind="time", unit="s", label="400 m individual medley"),
    # ---- Winter: Speed Skating (time; identical distance + format for both sexes; no shortened courses) ----
    dict(key="ssk-1000", sport="Speed Skating", name="1,000 metres", kind="time", unit="s", label="1000 m", season="Winter"),
    dict(key="ssk-1500", sport="Speed Skating", name="1,500 metres", kind="time", unit="s", label="1500 m", season="Winter"),
]

SPORT_CODE = {"Athletics": "ATH", "Swimming": "SWM", "Speed Skating": "SSK"}

MEDALS = {"Gold", "Silver", "Bronze"}

# headers that are never a result column
NON_RESULT = {
    "pos", "number", "lane", "competitor", "noc", "start order", "reaction time",
    "", "rank", "bib", "medal", "notes", "note", "qual", "q", "total warnings",
    "loss of contact warnings", "bent knee warnings",
    "misses at best height cleared", "total misses thru best height cleared",
}
SPLIT_HINTS = ("split", "half-marathon", "half marathon", " km", "km ", "50 m", "50-", "200m", "1,000", "1000 m", "race #", "100-500", "100 m")
ROUND_COLS_TIMED = {"r1", "r2", "r3", "r4", "r5", "r6", "sf", "f", "final", "finals", "qf"}
TIMED_FINAL_COLS = {"final", "finals", "f"}
FIELD_RESULT_COLS = {"distance", "final", "qualifying", "best height cleared", "best", "result", "height"}
FIELD_FINAL_COLS = {"distance", "final", "best height cleared", "best", "result", "height"}
FIELD_QUAL_COLS = {"qualifying"}
FIELD_ROUND_RE = re.compile(r"^round #\d+ distance$")

INVALID_TIME = {"", "-", "x", "X", "DNF", "DNS", "DSQ", "DQ", "NM", "NT", "DNC", "RET", "PUL", "--"}
TIME3_RE = re.compile(r"^(\d+)[:\-](\d{1,2})[:\-](\d{1,2}(?:\.\d+)?)$")  # h:mm:ss(.cc) with ':' or '-'
TIME2_RE = re.compile(r"^(\d+):(\d{1,2}(?:\.\d+)?)$")                    # mm:ss(.cc)
TIME1_RE = re.compile(r"^(\d+(?:\.\d+)?)$")                              # ss(.cc)
NUM_RE = re.compile(r"^\s*(\d+(?:[.,]\d+)?)")


def norm_name(s: str) -> str:
    s = s.lower().strip()
    s = re.sub(r"(\d),(\d)", r"\1\2", s)  # 1,500 -> 1500
    s = s.replace("a-", "")               # Olympedia '4 A- 100 metres'
    s = re.sub(r"\s+", " ", s)
    return s


def http_get(path: str, cache_key: str | None = None) -> str:
    key = cache_key or re.sub(r"[^A-Za-z0-9_.-]+", "_", path).strip("_")
    cache_file = CACHE / (key + ".html")
    if cache_file.exists():
        return cache_file.read_text(encoding="utf-8", errors="replace")
    url = BASE + path
    for attempt in range(5):
        try:
            r = SESSION.get(url, timeout=45)
            if r.status_code == 429:
                wait = int(r.headers.get("Retry-After", "5")) if r.headers.get("Retry-After", "").isdigit() else 5
                time.sleep(min(30, wait + attempt * 3))
                continue
            r.raise_for_status()
            cache_file.write_text(r.text, encoding="utf-8")
            time.sleep(POLITE_DELAY)
            return r.text
        except requests.RequestException:
            time.sleep(1 + attempt * 2)
    time.sleep(10)
    r = SESSION.get(url, timeout=60)
    r.raise_for_status()
    cache_file.write_text(r.text, encoding="utf-8")
    return r.text


def soup_of(path: str, cache_key: str | None = None) -> BeautifulSoup:
    return BeautifulSoup(http_get(path, cache_key), "html.parser")


# ----------------------------------------------------------------------------
# Discovery
# ----------------------------------------------------------------------------

def discover_event_ids(sport: str, wanted_names: set[str] | None = None) -> dict[str, dict[str, int]]:
    """normalized event name -> {sex: event_name_id}."""
    code = SPORT_CODE[sport]
    soup = soup_of(f"/sports/{code}", f"sport_{code}")
    index: dict[str, dict[str, int]] = {}
    for a in soup.select('a[href^="/event_names/"]'):
        name = a.get_text(strip=True)
        eid = int(a["href"].rsplit("/", 1)[-1])
        if not name:
            continue
        if wanted_names is not None and norm_name(name) not in wanted_names:
            continue
        try:
            ev = soup_of(f"/event_names/{eid}", f"event_names_{eid}")
        except requests.RequestException:
            continue
        h1 = ev.find("h1")
        title = h1.get_text(strip=True) if h1 else ""
        ms = re.search(r",\s*(Men|Women|Mixed|Open|Boys|Girls)\s*$", title)
        if not ms:
            continue
        sex = ms.group(1)
        if sex not in ("Men", "Women"):
            continue
        name_part = title[: ms.start()]
        name_only = re.split(r"\s[^0-9A-Za-z\s]\s", name_part, maxsplit=1)[-1]
        canon = norm_name(name_only)
        index.setdefault(canon, {})[sex] = eid
    return index


# ----------------------------------------------------------------------------
# Result parsing
# ----------------------------------------------------------------------------

def parse_time(s: str) -> float | None:
    """Parse an Olympedia time cell to seconds. None for invalid/placeholder cells. Rejects non-positive times."""
    s = s.strip()
    s = re.split(r"\s*\(", s)[0].strip()         # drop '(rank heat)' annotation
    s = s.split()[0].strip() if s.split() else s  # drop trailing flags like Q/WR/OR/=
    s = s.rstrip("s").strip()
    if not s or s.upper() in INVALID_TIME:
        return None
    norm = s.replace("-", ":")                   # '2-06:26'->'2:06:26', '1-23:45'->'1:23:45', '2-06-26'->'2:06:26'
    m = TIME3_RE.match(s) or TIME3_RE.match(norm)
    if m:
        return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    m = TIME2_RE.match(s)
    if m:
        return int(m.group(1)) * 60 + float(m.group(2))
    m = TIME1_RE.match(s)
    if m:
        v = float(m.group(1))
        return v if v > 0 else None              # reject '0.00' placeholders (e.g. swimming advancing rounds)
    return None


def parse_distance(s: str) -> float | None:
    s = s.strip()
    if not s or s in {"-", "x", "X", "NM", "DNS", "DNF", "DSQ", "DQ", "o", "xxx", "x-", "xo", "q"}:
        return None
    s = re.split(r"\s*\(", s)[0].strip()         # drop rank annotation
    m = NUM_RE.match(s)
    if not m:
        return None
    try:
        return float(m.group(1).replace(",", "."))
    except ValueError:
        return None


def is_timed_header(h: str) -> bool:
    h = h.lower().strip()
    return (h == "time" or h.startswith("time (")) and "reaction" not in h


def cell_text(c) -> str:
    return c.get_text(" ", strip=True)


def parse_results_page(html: str, kind: str):
    """Return (meta, athlete_rows, games_name, year, status)."""
    soup = BeautifulSoup(html, "html.parser")
    tables = soup.find_all("table")

    meta: dict[str, str] = {}
    if tables:
        for tr in tables[0].find_all("tr"):
            cells = [cell_text(c) for c in tr.find_all(["th", "td"])]
            if len(cells) >= 2:
                meta[cells[0].lower()] = cells[1]

    status = meta.get("status", "").strip()

    games_name = None
    for ed in soup.select('a[href^="/editions/"]'):
        if re.match(r"^/editions/\d+$", ed.get("href", "")):
            games_name = ed.get_text(strip=True)
            break
    year = None
    if games_name:
        ym = re.search(r"\b(\d{4})\b", games_name)
        if ym:
            year = ym.group(1)
    if year is None:
        dm = re.search(r"\b(\d{4})\b", meta.get("date", ""))
        if dm:
            year = dm.group(1)

    rows_out: list[dict] = []

    # for field events, prefer the summary table (qualifying + final); ignore per-attempt qualifying tables
    tables_to_scan = tables
    if kind != "time":
        summary = []
        for t in tables:
            trs = t.find_all("tr")
            if len(trs) >= 2:
                hdr = [cell_text(c).lower().strip() for c in trs[0].find_all(["th", "td"])]
                if ("qualifying" in hdr or "final" in hdr) and "competitor" in hdr:
                    summary.append(t)
        if summary:
            tables_to_scan = summary

    for table in tables_to_scan:
        trs = table.find_all("tr")
        if len(trs) < 2:
            continue
        header = [cell_text(c).lower().strip() for c in trs[0].find_all(["th", "td"])]
        if "competitor" not in header:
            continue

        pos_i = header.index("pos") if "pos" in header else None
        comp_i = header.index("competitor")
        noc_i = header.index("noc") if "noc" in header else None
        num_i = next((i for i, h in enumerate(header) if h in ("number", "lane", "start order", "bib")), None)

        result_cols: list[int] = []
        timed_final_cols: list[int] = []
        timed_qual_cols: list[int] = []
        if kind == "time":
            for i, h in enumerate(header):
                if i in (pos_i, comp_i, noc_i, num_i):
                    continue
                if h in NON_RESULT:
                    continue
                if any(sp in h for sp in SPLIT_HINTS):
                    continue
                if is_timed_header(h) or h in ROUND_COLS_TIMED:
                    result_cols.append(i)
                    timed_final_cols.append(i) if h in TIMED_FINAL_COLS else timed_qual_cols.append(i)
        else:
            final_cols: list[int] = []
            qual_cols: list[int] = []
            for i, h in enumerate(header):
                if i in (pos_i, comp_i, noc_i, num_i):
                    continue
                if h in NON_RESULT:
                    continue
                if h in FIELD_QUAL_COLS:
                    qual_cols.append(i)
                elif h in FIELD_FINAL_COLS:
                    final_cols.append(i)
                # note: per-round attempts (FIELD_ROUND_RE) are ignored; summary best/final/qualifying columns suffice

        for tr in trs[1:]:
            cells = tr.find_all(["th", "td"])
            if len(cells) <= comp_i:
                continue
            texts = [cell_text(c) for c in cells]
            if texts[comp_i].lower() in ("competitor", ""):
                continue

            athlete = texts[comp_i].strip()
            noc = texts[noc_i].strip() if noc_i is not None and len(texts) > noc_i else ""

            athlete_id = None
            a = cells[comp_i].find("a", href=re.compile(r"^/athletes/"))
            if a:
                athlete_id = a["href"].rsplit("/", 1)[-1]

            medal = None
            for t in texts:
                if t in MEDALS:
                    medal = t
                    break

            vals: list[float] = []     # final-round results (or overall best for timed)
            qual_vals: list[float] = []  # qualifying-round results (field events)
            if kind == "time":
                # value = best in FINAL if present; else best in qualifying/heats; medal from final
                for i in timed_final_cols:
                    if i >= len(texts):
                        continue
                    v = parse_time(texts[i])
                    if v is not None:
                        vals.append(v)
                for i in timed_qual_cols:
                    if i >= len(texts):
                        continue
                    v = parse_time(texts[i])
                    if v is not None:
                        qual_vals.append(v)
            else:
                for i in final_cols:
                    if i >= len(texts):
                        continue
                    v = parse_distance(texts[i])
                    if v is not None:
                        vals.append(v)
                for i in qual_cols:
                    if i >= len(texts):
                        continue
                    v = parse_distance(texts[i])
                    if v is not None:
                        qual_vals.append(v)

            rows_out.append(dict(athlete=athlete, noc=noc, athlete_id=athlete_id, medal=medal, vals=vals, qual_vals=qual_vals))

    return meta, rows_out, games_name, year, status


# ----------------------------------------------------------------------------
# Per-event scraping
# ----------------------------------------------------------------------------

def result_ids_for_event(eid: int) -> list[int]:
    soup = soup_of(f"/event_names/{eid}", f"event_names_{eid}")
    ids = {int(m.group(1)) for m in re.finditer(r'href="/results/(\d+)"', soup.decode())}
    return sorted(ids)


def scrape_event(ev: dict, eid: int, sex: str) -> list[dict]:
    kind = ev["kind"]
    better = "min" if kind == "time" else "max"
    records: list[dict] = []

    for rid in result_ids_for_event(eid):
        try:
            html = http_get(f"/results/{rid}", f"results_{rid}")
        except Exception as exc:
            print(f"   [warn] results/{rid}: {exc}", flush=True)
            continue
        meta, rows, games_name, year, status = parse_results_page(html, kind)

        if status.lower() != "olympic":
            continue  # skip Intercalated / Demonstration / Exhibition / etc.
        if not year:
            continue

        # aggregate per athlete across summary + round tables; then pick value consistently with medal
        agg: dict[tuple, dict] = {}
        for r in rows:
            key = (r["athlete_id"] or r["athlete"], r["noc"])
            cur = agg.get(key)
            if cur is None:
                cur = dict(athlete=r["athlete"], noc=r["noc"], athlete_id=r["athlete_id"], medal=None, final_vals=[], qual_vals=[])
                agg[key] = cur
            cur["final_vals"].extend(r["vals"])
            cur["qual_vals"].extend(r.get("qual_vals", []))
            if r["medal"] and not cur["medal"]:
                cur["medal"] = r["medal"]

        for r in agg.values():
            final_vals, qual_vals = r["final_vals"], r["qual_vals"]
            if kind == "time":
                if final_vals:
                    value = min(final_vals)        # best in final round
                elif qual_vals:
                    value = min(qual_vals)         # else best in qualifying/heats
                else:
                    continue
            else:
                if final_vals:
                    value = max(final_vals)        # best in final round
                elif qual_vals:
                    value = max(qual_vals)         # else best in qualifying
                else:
                    continue
            records.append(dict(
                event=ev["key"], sex=sex, athlete=r["athlete"], noc=r["noc"], athlete_id=r["athlete_id"],
                year=int(year), games=games_name, value=round(value, 4), medal=r["medal"],
            ))
    return records


# ----------------------------------------------------------------------------

def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    if sys.stdout and hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    wanted_by_sport: dict[str, set[str]] = {}
    for ev in EVENTS:
        if only and ev["key"] != only:
            continue
        wanted_by_sport.setdefault(ev["sport"], set()).add(norm_name(ev["name"]))
        wanted_by_sport.setdefault(ev["sport"], set()).add(norm_name(ev.get("name_women", ev["name"])))

    sport_index: dict[str, dict[str, dict[str, int]]] = {}
    for sport in SPORT_CODE:
        print(f"[discover] {sport} ...", flush=True)
        sport_index[sport] = discover_event_ids(sport, wanted_by_sport.get(sport, set()))
        print(f"           {len(sport_index[sport])} core events found", flush=True)

    chosen = []
    for ev in EVENTS:
        if only and ev["key"] != only:
            continue
        canon_m = norm_name(ev["name"])
        canon_f = norm_name(ev.get("name_women", ev["name"]))
        men_id = sport_index[ev["sport"]].get(canon_m, {}).get("Men")
        women_id = sport_index[ev["sport"]].get(canon_f, {}).get("Women")
        print(f"[event] {ev['key']:16s} '{ev['name']}' men={men_id} women={women_id}", flush=True)
        chosen.append((ev, men_id, women_id))

    all_records: list[dict] = []
    events_meta: list[dict] = []

    for ev, men_id, women_id in chosen:
        rec_before = len(all_records)
        if men_id:
            all_records += scrape_event(ev, men_id, "M")
        if women_id:
            all_records += scrape_event(ev, women_id, "F")
        n = len(all_records) - rec_before
        print(f"         -> {n} records", flush=True)
        events_meta.append(dict(
            key=ev["key"], sport=ev["sport"], label=ev["label"], name=ev["name"], season=ev.get("season", "Summer"),
            kind=ev["kind"], unit=ev["unit"], better="min" if ev["kind"] == "time" else "max",
            has_men=bool(men_id), has_women=bool(women_id), count=n,
        ))

    all_records.sort(key=lambda r: (r["event"], r["year"], r["sex"], r["athlete"]))

    payload = dict(
        source="Olympedia.org (https://www.olympedia.org), scraped for this project",
        generated=time.strftime("%Y-%m-%d"),
        selection=(
            "Only individual sports/events with objective measurement (time or distance/height); "
            "no relays/teams; no head-to-head versus; no judged scores; identical distance + format for men and women; "
            "no shortened courses; Olympic status only."
        ),
        events=events_meta,
        records=all_records,
    )

    out_path = OUT / ("events.json" if not only else f"events_{only}.json")
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nWrote {out_path} : {len(all_records)} records, {len(events_meta)} events", flush=True)


if __name__ == "__main__":
    main()
