#!/usr/bin/env python3
"""Scrape Olympedia.org for objective, individual Olympic results.

Output: web/data/events.json  (one record per athlete per event per Games)

We keep only events that are:
  - individual (no relays / team sports / combined events)
  - objectively measurable (time in seconds, distance/height in metres)
  - contested by BOTH men and women with identical distance/format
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
# Curated list of events. name == Olympedia event name (before ", Men"/", Women")
# kind: 'time' -> seconds, lower is better ; 'distance' -> metres, higher is better
# ----------------------------------------------------------------------------
EVENTS = [
    # ---- Athletics, track (time) ----
    dict(key="ath-100m",   sport="Athletics", name="100 metres",            kind="time",     unit="s", label="100 m"),
    dict(key="ath-200m",   sport="Athletics", name="200 metres",            kind="time",     unit="s", label="200 m"),
    dict(key="ath-400m",   sport="Athletics", name="400 metres",            kind="time",     unit="s", label="400 m"),
    dict(key="ath-800m",   sport="Athletics", name="800 metres",            kind="time",     unit="s", label="800 m"),
    dict(key="ath-1500m",  sport="Athletics", name="1,500 metres",          kind="time",     unit="s", label="1500 m"),
    dict(key="ath-5000m",  sport="Athletics", name="5,000 metres",          kind="time",     unit="s", label="5000 m"),
    dict(key="ath-10000m", sport="Athletics", name="10,000 metres",         kind="time",     unit="s", label="10 000 m"),
    dict(key="ath-marathon", sport="Athletics", name="Marathon",            kind="time",     unit="s", label="Maraton"),
    dict(key="ath-400h",   sport="Athletics", name="400 metres Hurdles",    kind="time",     unit="s", label="400 m pÅ™ekÃ¡Å¾ek"),
    dict(key="ath-steeple", sport="Athletics", name="Steeplechase",         kind="time",     unit="s", label="3000 m s pÅ™ekÃ¡Å¾kami", name_women="Steeplechase (3,000 metres)"),
    dict(key="ath-walk20", sport="Athletics", name="20 kilometres Race Walk", kind="time",   unit="s", label="20 km chÅ¯ze"),
    # ---- Athletics, field (distance) ----
    dict(key="ath-longjump",   sport="Athletics", name="Long Jump",     kind="distance", unit="m", label="Skok dalekÃ½"),
    dict(key="ath-triplejump", sport="Athletics", name="Triple Jump",   kind="distance", unit="m", label="Trojskok"),
    dict(key="ath-highjump",   sport="Athletics", name="High Jump",     kind="distance", unit="m", label="Skok vysokÃ½"),
    dict(key="ath-polevault",  sport="Athletics", name="Pole Vault",    kind="distance", unit="m", label="Skok o tyÄi"),
    dict(key="ath-shotput",    sport="Athletics", name="Shot Put",      kind="distance", unit="m", label="Vrh koulÃ­"),
    dict(key="ath-discus",     sport="Athletics", name="Discus Throw",  kind="distance", unit="m", label="Vrh diskem"),
    dict(key="ath-hammer",     sport="Athletics", name="Hammer Throw",  kind="distance", unit="m", label="Vrh kladivem"),
    dict(key="ath-javelin",    sport="Athletics", name="Javelin Throw", kind="distance", unit="m", label="Vrh oÅ¡tÄ›pem"),
    # ---- Swimming (time) ----
    dict(key="swm-50free",   sport="Swimming", name="50 metres Freestyle",   kind="time", unit="s", label="50 m volnÃ½ zpÅ¯sob"),
    dict(key="swm-100free",  sport="Swimming", name="100 metres Freestyle",  kind="time", unit="s", label="100 m volnÃ½ zpÅ¯sob"),
    dict(key="swm-200free",  sport="Swimming", name="200 metres Freestyle",  kind="time", unit="s", label="200 m volnÃ½ zpÅ¯sob"),
    dict(key="swm-400free",  sport="Swimming", name="400 metres Freestyle",  kind="time", unit="s", label="400 m volnÃ½ zpÅ¯sob"),
    dict(key="swm-100back",  sport="Swimming", name="100 metres Backstroke", kind="time", unit="s", label="100 m znak"),
    dict(key="swm-200back",  sport="Swimming", name="200 metres Backstroke", kind="time", unit="s", label="200 m znak"),
    dict(key="swm-100breast", sport="Swimming", name="100 metres Breaststroke", kind="time", unit="s", label="100 m prsa"),
    dict(key="swm-200breast", sport="Swimming", name="200 metres Breaststroke", kind="time", unit="s", label="200 m prsa"),
    dict(key="swm-100fly",   sport="Swimming", name="100 metres Butterfly",  kind="time", unit="s", label="100 m motÃ½lek"),
    dict(key="swm-200fly",   sport="Swimming", name="200 metres Butterfly",  kind="time", unit="s", label="200 m motÃ½lek"),
    dict(key="swm-200im",    sport="Swimming", name="200 metres Individual Medley", kind="time", unit="s", label="200 m polohovÃ½ zÃ¡vod"),
    dict(key="swm-400im",    sport="Swimming", name="400 metres Individual Medley", kind="time", unit="s", label="400 m polohovÃ½ zÃ¡vod"),
]

SPORT_CODE = {"Athletics": "ATH", "Swimming": "SWM"}

MEDALS = {"Gold", "Silver", "Bronze"}

# headers that are never a result column
NON_RESULT = {
    "pos", "number", "lane", "competitor", "noc", "start order", "reaction time",
    "", "rank", "bib", "medal", "notes", "note", "qual", "q", "total warnings",
    "loss of contact warnings", "bent knee warnings",
    "misses at best height cleared", "total misses thru best height cleared",
}
# split columns (substrings to reject)
SPLIT_HINTS = ("split", "half-marathon", "half marathon", " km", "km ", "50 m", "50-", "200m", "1,000", "1000 m")
# round columns inside summary tables (timed events)
ROUND_COLS_TIMED = {"r1", "r2", "r3", "r4", "r5", "r6", "sf", "f", "final", "finals", "qf"}
# result columns inside field-event tables
FIELD_RESULT_COLS = {"distance", "final", "qualifying", "best height cleared", "best", "result", "height"}
FIELD_ROUND_RE = re.compile(r"^round #\d+ distance$")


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
    # last resort, one slow try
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

def discover_event_ids(sport: str, wanted_names: set[str] | None = None) -> dict[tuple[str, str], int]:
    """normalized event name -> {sex: event_name_id}. Keeps only exact core names."""
    code = SPORT_CODE[sport]
    soup = soup_of(f"/sports/{code}", f"sport_{code}")
    index: dict[str, dict[str, int]] = {}
    for a in soup.select('a[href^="/event_names/"]'):
        name = a.get_text(strip=True)
        eid = int(a["href"].rsplit("/", 1)[-1])
        if not name:
            continue
        if wanted_names is not None and norm_name(name) not in wanted_names:
            continue  # only resolve events we actually want
        # resolve sex + canonical title from the event page itself
        try:
            ev = soup_of(f"/event_names/{eid}", f"event_names_{eid}")
        except requests.RequestException:
            continue
        h1 = ev.find("h1")
        title = h1.get_text(strip=True) if h1 else ""
        # title like 'Athletics â€¢ 100 metres, Men'
        ms = re.search(r",\s*(Men|Women|Mixed|Open|Boys|Girls)\s*$", title)
        if not ms:
            continue
        sex = ms.group(1)
        if sex not in ("Men", "Women"):
            continue
        name_part = title[: ms.start()]
        # strip leading sport name + separator (any non-alphanumeric token between spaces)
        name_only = re.split(r"\s[^0-9A-Za-z\s]\s", name_part, maxsplit=1)[-1]
        canon = norm_name(name_only)
        index.setdefault(canon, {})[sex] = eid
    return index


# ----------------------------------------------------------------------------
# Result parsing
# ----------------------------------------------------------------------------

TIME_RE = re.compile(
    r"""^\s*
        (?P<h>\d+):(?P<m>\d{2}):(?P<s>\d{2}(?:\.\d+)?)   # h:mm:ss(.cc)
      | ^\s*(?P<m2>\d+):(?P<s2>\d{2}(?:\.\d+)?)           # mm:ss(.cc)
      | ^\s*(?P<s3>\d+(?:\.\d+)?)                         # ss(.cc)
    """,
    re.VERBOSE,
)


def parse_time(s: str) -> float | None:
    s = s.strip()
    # strip trailing annotations like '(1 h3)', 'WR', 'OR', '=', flags
    s = re.split(r"\s*\(", s)[0].strip()
    s = s.split()[0] if s.split() else s
    s = s.rstrip("s").strip()
    if not s or s in {"-", "â€”", "â€“", "x", "X", "DNF", "DNS", "DSQ", "DQ", "NM", "NT"}:
        return None
    m = TIME_RE.match(s)
    if not m:
        return None
    if m.group("h") is not None:
        return int(m.group("h")) * 3600 + int(m.group("m")) * 60 + float(m.group("s"))
    if m.group("m2") is not None:
        return int(m.group("m2")) * 60 + float(m.group("s2"))
    if m.group("s3") is not None:
        return float(m.group("s3"))
    return None


NUM_RE = re.compile(r"^\s*(\d+(?:[.,]\d+)?)")


def parse_distance(s: str) -> float | None:
    s = s.strip()
    if not s or s in {"-", "â€”", "â€“", "x", "X", "NM", "DNS", "DNF", "DSQ", "DQ", "o", "xxx", "x-", "xo", "q"}:
        return None
    s = re.split(r"\s*\(", s)[0].strip()  # drop '(1)' rank annotation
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


def parse_results_page(html: str, kind: str) -> tuple[dict, list[dict], str | None, str | None, str | None]:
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

    for table in tables:
        trs = table.find_all("tr")
        if len(trs) < 2:
            continue
        header = [cell_text(c).lower().strip() for c in trs[0].find_all(["th", "td"])]
        if "competitor" not in header:
            continue

        # locate columns
        def col(*names, prefix=None, contains=None, reject=None):
            for i, h in enumerate(header):
                if h in names:
                    return i
                if prefix and h.startswith(prefix) and not (reject and reject in h):
                    return i
                if contains and contains in h and not (reject and reject in h):
                    return i
            return None

        pos_i = col("pos")
        comp_i = header.index("competitor")
        noc_i = col("noc")
        num_i = col("number", "lane", "start order", "bib")

        # candidate result columns for THIS table
        result_cols: list[int] = []
        if kind == "time":
            for i, h in enumerate(header):
                if i in (pos_i, comp_i, noc_i, num_i):
                    continue
                if h in NON_RESULT:
                    continue
                if any(sp in h for sp in SPLIT_HINTS):
                    continue
                if is_timed_header(header[i]) or h in ROUND_COLS_TIMED:
                    result_cols.append(i)
        else:
            for i, h in enumerate(header):
                if i in (pos_i, comp_i, noc_i, num_i):
                    continue
                if h in NON_RESULT:
                    continue
                if h in FIELD_RESULT_COLS or FIELD_ROUND_RE.match(h):
                    result_cols.append(i)

        for tr in trs[1:]:
            cells = tr.find_all(["th", "td"])
            if len(cells) <= comp_i:
                continue
            # skip header-ish repeats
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

            # values
            vals: list[float] = []
            for i in result_cols:
                if i >= len(texts):
                    continue
                raw = texts[i]
                v = parse_time(raw) if kind == "time" else parse_distance(raw)
                if v is not None:
                    vals.append(v)

            rows_out.append(
                dict(
                    athlete=athlete,
                    noc=noc,
                    athlete_id=athlete_id,
                    medal=medal,
                    vals=vals,
                )
            )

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
        except Exception as exc:  # network/HTTP failure on one page must not kill the run
            print(f"   [warn] results/{rid}: {exc}", flush=True)
            continue
        meta, rows, games_name, year, status = parse_results_page(html, kind)

        if status.lower() != "olympic":
            continue  # skip Intercalated / Demonstration / Exhibition / etc.
        if not year:
            continue

        # aggregate per athlete within this Games+event
        best: dict[str, dict] = {}
        for r in rows:
            if not r["vals"]:
                # still keep medal info if no value parsed
                pass
            key = (r["athlete_id"] or r["athlete"], r["noc"])
            value = None
            if r["vals"]:
                value = min(r["vals"]) if better == "min" else max(r["vals"])
            cur = best.get(key)
            if cur is None:
                best[key] = dict(r, value=value)
            else:
                if value is not None and (cur["value"] is None or (value < cur["value"] if better == "min" else value > cur["value"])):
                    cur["value"] = value
                if r["medal"] and not cur["medal"]:
                    cur["medal"] = r["medal"]

        for r in best.values():
            if r["value"] is None:
                continue  # no objective result (DNS/DNF/DQ/NM...)
            records.append(
                dict(
                    event=ev["key"],
                    sex=sex,
                    athlete=r["athlete"],
                    noc=r["noc"],
                    athlete_id=r["athlete_id"],
                    year=int(year),
                    games=games_name,
                    value=round(r["value"], 4),
                    medal=r["medal"],
                )
            )
    return records


# ----------------------------------------------------------------------------

def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None

    # discover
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
        idx_m = sport_index[ev["sport"]].get(canon_m, {})
        idx_f = sport_index[ev["sport"]].get(canon_f, {})
        men_id = idx_m.get("Men")
        women_id = idx_f.get("Women")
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
        events_meta.append(
            dict(
                key=ev["key"], sport=ev["sport"], label=ev["label"], name=ev["name"],
                kind=ev["kind"], unit=ev["unit"],
                better="min" if ev["kind"] == "time" else "max",
                has_men=bool(men_id), has_women=bool(women_id),
                count=n,
            )
        )

    # renumber + sort
    all_records.sort(key=lambda r: (r["event"], r["year"], r["sex"], r["athlete"]))

    payload = dict(
        source="Olympedia.org (https://www.olympedia.org), scraped for this project",
        generated=time.strftime("%Y-%m-%d"),
        selection=(
            "Only individual sports/events with objective measurement (time or distance/height), "
            "no relays/teams, no head-to-head versus, no judged scores, identical event for men and women."
        ),
        events=events_meta,
        records=all_records,
    )

    out_path = OUT / ("events.json" if not only else f"events_{only}.json")
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nWrote {out_path} : {len(all_records)} records, {len(events_meta)} events", flush=True)


if __name__ == "__main__":
    main()

