import sys
sys.path.insert(0, ".")
from scraper.scrape import parse_time, parse_distance

# unit tests
tests_t = ["9.85", "1:45.32", "2:09:55", "2:09:55.4", "1:01:02", "10.13", "48.70 (1 h7)", "0.00", "", "DNF", "12.75"]
for t in tests_t:
    print("parse_time", repr(t), "->", parse_time(t))

print()
# inspect a marathon results page + a walk page headers
from scraper.scrape import http_get, soup_of, result_ids_for_event, parse_results_page

def first_olympic(eid, kind):
    for rid in result_ids_for_event(eid):
        html = http_get(f"/results/{rid}", f"results_{rid}")
        meta, rows, games, year, status = parse_results_page(html, kind)
        if status.lower() == "olympic" and year and int(year) >= 2020:
            return rid, html, rows
    return None, None, None

# marathon men event id 48
rid, html, rows = first_olympic(48, "time")
print("MARATHON rid", rid, "n rows", len(rows))
print("sample vals", [r["vals"][:3] for r in rows[:4]])
from bs4 import BeautifulSoup
soup = BeautifulSoup(html, "html.parser")
for table in soup.find_all("table"):
    trs = table.find_all("tr")
    if len(trs) >= 2:
        cells0 = [c.get_text(" ", strip=True) for c in trs[0].find_all(["th", "td"])]
        if any("Competitor" in c for c in cells0):
            print("marathon header:", cells0)
            print("   row:", [c.get_text(" ", strip=True) for c in trs[1].find_all(["th", "td"])][:8])
            break
