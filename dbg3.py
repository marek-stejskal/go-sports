import sys
sys.path.insert(0, ".")
from scraper.scrape import http_get, result_ids_for_event, parse_results_page
from bs4 import BeautifulSoup

# swimming 100m breaststroke women event 597; find 2020 page
for rid in result_ids_for_event(597):
    html = http_get(f"/results/{rid}", f"results_{rid}")
    meta, rows, games, year, status = parse_results_page(html, "time")
    if status.lower() == "olympic" and year == "2020":
        soup = BeautifulSoup(html, "html.parser")
        print("SWIM 100breast W 2020 rid", rid, "n rows", len(rows))
        print("lowest rows:", sorted([(min(r["vals"]), r["athlete"], r["vals"][:3]) for r in rows if r["vals"]])[:4])
        for table in soup.find_all("table"):
            trs = table.find_all("tr")
            if len(trs) >= 2:
                cells0 = [c.get_text(" ", strip=True) for c in trs[0].find_all(["th", "td"])]
                if any("Competitor" in c for c in cells0):
                    print("HEADER:", cells0)
                    for tr in trs[1:3]:
                        print("   ROW :", [c.get_text(" ", strip=True) for c in tr.find_all(["th", "td"])])
        break
