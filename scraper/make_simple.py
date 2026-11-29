#!/usr/bin/env python3
"""Filter the full scraped dataset into web/data.json for the simple 2024 + 100m page."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
src = ROOT / "docs" / "data" / "events.json"
out = ROOT / "docs" / "data.json"

payload = json.loads(src.read_text(encoding="utf-8"))

EVENT_KEY = "ath-100m"
MIN_YEAR = 2020  # take Olympic Games from this year onward

ev = next(e for e in payload["events"] if e["key"] == EVENT_KEY)

records = [
    dict(athlete=r["athlete"], noc=r["noc"], sex=r["sex"], value=r["value"], medal=r["medal"], year=r["year"], games=r["games"])
    for r in payload["records"]
    if r["event"] == EVENT_KEY and r["year"] >= MIN_YEAR
]
records.sort(key=lambda r: (r["year"], r["sex"], r["value"]))
years = sorted({r["year"] for r in records})

data = dict(
    event=EVENT_KEY,
    sport=ev["sport"],
    label=ev["label"],
    name=ev["name"],
    min_year=MIN_YEAR,
    years=years,
    kind=ev["kind"],
    unit=ev["unit"],
    better=ev["better"],
    source=payload["source"],
    generated=payload["generated"],
    records=records,
)
out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"wrote {out}: {len(records)} records "
      f"({sum(1 for r in records if r['sex']=='M')} men, {sum(1 for r in records if r['sex']=='F')} women, "
      f"{sum(1 for r in records if r['medal'])} medalists, years {years})")

