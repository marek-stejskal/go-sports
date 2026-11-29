# Men vs. Women at the Olympics

Simple **static web page** (no build tools, no dependencies) comparing men's and women's performances at Olympic Games
in sports with an **objective numeric result** (time / distance / height). No team sports, no relays, no head-to-head
"versus", no judged/creative scoring. Live: https://marek-stejskal.github.io/go-sports/

**Default version:** Olympic Games **since 2020**, **31 disciplines** (Athletics + Swimming) with objective measure and
**identical conditions for men and women** — same event, **same distance + format, no shortened courses for one sex**
(no relays/teams/versus/judging; combined events excluded). One dot = one athlete; medals subtly ringed; overlap of
men's and women's performance shown. Chart types: **scatter by year / beeswarm / box plot / histogram / ECDF** +
discipline selector. Page in English.

## Structure

```
docs/                  <- built website (deployed to GitHub Pages)
  index.html
  app.js               <- custom SVG charts, no library
  styles.css
  data.json            <- page data (31 disciplines, Olympic Games since 2020)
  data/events.json     <- optional: full scraped dataset (all disciplines, all years)
scraper/               <- data scripts (Python 3)
  scrape.py            <- scrapes Olympedia.org -> docs/data/events.json
  make_simple.py       <- filters events.json -> docs/data.json (31 disciplines, year >= 2020)
```

## Deploy on GitHub Pages

1. Push this repository to GitHub (public).
2. **Settings -> Pages -> Build and deployment -> Source: Deploy from a branch.**
3. Choose branch `main`, folder **`/docs`** -> **Save**.
4. Runs at `https://<user>.github.io/<repo>/`. No build or GitHub Action needed; `docs/` is plain HTML/JS/CSS + JSON.

### Local preview

```sh
cd docs
python -m http.server 8000
# open http://localhost:8000
```

## Regenerate data

```sh
pip install beautifulsoup4 requests
python scraper/scrape.py            # download -> docs/data/events.json (slow; cached in scraper/cache/)
python scraper/make_simple.py       # build docs/data.json for the page
```

Data source: **[Olympedia.org](https://www.olympedia.org)**. Downloaded HTML is cached in `scraper/cache/`.
Times/distances are used as recorded in the source (no adjustment for wind, altitude, pool length, or manual vs automatic
timing); participation differs between sexes across Games.
