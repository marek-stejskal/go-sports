import sys
sys.path.insert(0, ".")
from scraper.scrape import http_get, result_ids_for_event, parse_results_page
from bs4 import BeautifulSoup

# swimming 100m backstroke men event 570; find a 2024 page
for rid in result_ids_for_event(570):
    html = http_get(f"/results/{rid}", f"results_{rid}")
    meta, rows, games, year, status = parse_results_page(html, "time")
    if status.lower() == "olympic" and year == "2024":
        soup = BeautifulSoup(html, "html.parser")
        print("SWIM 100back 2024 rid", rid, "n rows", len(rows))
        print("sample vals", [r["vals"][:4] for r in rows[:3]])
        print("min vals", sorted([v for r in rows for v in r["vals"]])[:5])
        # dump every table header + first row
        for table in soup.find_all("table"):
            trs = table.find_all("tr")
            if len(trs) >= 2:
                cells0 = [c.get_text(" ", strip=True) for c in trs[0].find_all(["th", "td"])]
                if any("Competitor" in c for c in cells0):
                    print("HEADER:", cells0)
                    print("   ROW :", [c.get_text(" ", strip=True) for c in trs[1].find_all(["th", "td"])])
        break
