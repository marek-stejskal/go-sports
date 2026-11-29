#!/usr/bin/env python3
"""Filter full scraped dataset into docs/data.json for the simple static page.

Multi-discipline: keep objective individual events with IDENTICAL conditions for both sexes
(same distance + format; no relays/teams/versus/judging; no shortened courses for one sex),
Olympic Games since MIN_YEAR, only events that have both men and women in that span.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
src = ROOT / "docs" / "data" / "events.json"
out = ROOT / "docs" / "data.json"

MIN_YEAR = 2000  # take Olympic Games from this year onward

payload = json.loads(src.read_text(encoding="utf-8"))

# English labels for the (same-condition) curated events
EN_LABEL = {
    "ath-100m": "100 m", "ath-200m": "200 m", "ath-400m": "400 m", "ath-800m": "800 m",
    "ath-1500m": "1500 m", "ath-5000m": "5000 m", "ath-10000m": "10000 m", "ath-marathon": "Marathon",
    "ath-400h": "400 m hurdles", "ath-steeple": "3000 m steeplechase", "ath-walk20": "20 km race walk",
    "ath-longjump": "Long jump", "ath-triplejump": "Triple jump", "ath-highjump": "High jump",
    "ath-polevault": "Pole vault", "ath-shotput": "Shot put", "ath-discus": "Discus throw",
    "ath-hammer": "Hammer throw", "ath-javelin": "Javelin throw",
    "swm-50free": "50 m freestyle", "swm-100free": "100 m freestyle", "swm-200free": "200 m freestyle",
    "swm-400free": "400 m freestyle", "swm-100back": "100 m backstroke", "swm-200back": "200 m backstroke",
    "swm-100breast": "100 m breaststroke", "swm-200breast": "200 m breaststroke",
    "swm-100fly": "100 m butterfly", "swm-200fly": "200 m butterfly",
    "swm-200im": "200 m individual medley", "swm-400im": "400 m individual medley",
}

def quantile(sorted_vals, p):
    if not sorted_vals:
        return None
    i = (len(sorted_vals) - 1) * p
    lo, hi = int(i), int(i) + 1
    hi = min(hi, len(sorted_vals) - 1)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (i - lo)


def tukey_bounds(vals, k=1.5):
    """Robust outlier fence (Tukey): [Q1 - k*IQR, Q3 + k*IQR]."""
    s = sorted(vals)
    q1, q3 = quantile(s, 0.25), quantile(s, 0.75)
    iqr = q3 - q1
    return (q1 - k * iqr, q3 + k * iqr)


records_all = payload["records"]

events_out = []
records_out = []
outliers_removed = 0

for e in payload["events"]:
    key = e["key"]
    sel = [r for r in records_all if r["event"] == key and r["year"] >= MIN_YEAR]
    sexes = {r["sex"] for r in sel}
    if not sel or sexes != {"M", "F"}:
        continue  # require both sexes, same conditions
    events_out.append(dict(
        key=key,
        sport=e["sport"],
        season=e.get("season", "Summer"),
        label=EN_LABEL.get(key, e["label"]),
        name=e["name"],
        kind=e["kind"],            # 'time' -> seconds, lower better ; 'distance' -> metres, higher better
        unit=e["unit"],
        better=e["better"],        # 'min' or 'max'
    ))
    # robust outlier removal per event x sex (Tukey 1.5*IQR) so extreme points don't distort charts.
    # ONLY trim the 'bad' side: for timed events drop slow outliers (never remove fast); for distance drop short (never remove far).
    kind = e["kind"]
    for sex in ("M", "F"):
        group = [r for r in sel if r["sex"] == sex]
        if len(group) >= 4:
            lo_fence, hi_fence = tukey_bounds([r["value"] for r in group], k=1.5)
            if kind == "time":
                kept = [r for r in group if r["value"] <= hi_fence]      # drop slow; keep every fast time
            else:
                kept = [r for r in group if r["value"] >= lo_fence]      # drop short; keep every far result
        else:
            kept = group
        outliers_removed += len(group) - len(kept)
        for r in kept:
            records_out.append(dict(
                event=key,
                athlete=r["athlete"], noc=r["noc"], sex=r["sex"],
                value=r["value"], medal=r["medal"], year=r["year"], games=r["games"],
            ))

events_out.sort(key=lambda e: (e["sport"], e["label"]))
records_out.sort(key=lambda r: (r["event"], r["year"], r["sex"], r["value"]))
years = sorted({r["year"] for r in records_out})

data = dict(
    min_year=MIN_YEAR,
    years=years,
    source=payload["source"],
    generated=payload["generated"],
    selection=(
        "Objective individual events, identical distance + format for men and women, no relays/teams/versus/judging, "
        "no shortened courses for one sex; Olympic Games since %d; both sexes present." % MIN_YEAR
    ),
    events=events_out,
    records=records_out,
)
out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"wrote {out}: {len(events_out)} events, {len(records_out)} records, years {years}; outliers removed: {outliers_removed}")

