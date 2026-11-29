#!/usr/bin/env python3
"""Filter the full scraped dataset into web/data.json for the simple 2024 + 100m page."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
src = ROOT / "docs" / "data" / "events.json"
out = ROOT / "docs" / "data.json"

payload = json.loads(src.read_text(encoding="utf-8"))

EVENT_KEY = "ath-100m"
YEAR = 2024

ev = next(e for e in payload["events"] if e["key"] == EVENT_KEY)

records = [
    dict(athlete=r["athlete"], noc=r["noc"], sex=r["sex"], value=r["value"], medal=r["medal"])
    for r in payload["records"]
    if r["event"] == EVENT_KEY and r["year"] == YEAR
]
records.sort(key=lambda r: (r["sex"], r["value"]))

data = dict(
    event=EVENT_KEY,
    sport=ev["sport"],
    label=ev["label"],
    name=ev["name"],
    year=YEAR,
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
      f"{sum(1 for r in records if r['medal'])} medalists)")

