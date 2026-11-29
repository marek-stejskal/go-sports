# Muži vs. ženy na olympiádě

Jednoduchá **statická webová stránka** (žádné buildovací nástroje, žádné závislosti) porovnávající
mužské a ženské výkony na olympijských hrách ve sportech s **objektivní, číselnou měrou**
(čas / délka / výška). Žádné týmové sporty, žádné „versus“ souboje, žádné hodnocení kreativity porotou.

**Výchozí verze:** Paříž 2024, disciplína 100 m, každý bod = jeden sportovec, medaile decentně vyznačené,
překryv mužských a ženských výkonů na jednom grafu.

## Struktura

```
docs/                 ← hotový web (nasazuje se na GitHub Pages)
  index.html
  app.js
  styles.css
  data.json           ← data pro stránku (Paříž 2024, 100 m)
  data/events.json    ← volitelně: kompletní stažená data (všechny disciplíny)
scraper/              ← stahovací skripty (Python 3)
  scrape.py           ← scrapuje Olympedia.org → docs/data/events.json
  make_simple.py      ← filtruje z events.json → docs/data.json (2024 + 100 m)
```

## Nasazení na GitHub Pages

1. Nahraj tento repozitář na GitHub.
2. **Settings → Pages → Build and deployment → Source: Deploy from a branch.**
3. Vyber větev a složku **`/docs`**. Ulož.
4. Stránka běží na `https://<uzivatel>.github.io/<repo>/`.

Žádný build ani GitHub Action není potřeba — obsah `docs/` je hotové statické HTML/JS/CSS + JSON.

## Lokální prohlížení

```sh
cd docs
python -m http.server 8000
# otevři http://localhost:8000
```
(Stačí otevřít i `docs/index.html`, ale přes server se `fetch('data.json')` načítá spolehlivěji.)

## Přegenerování dat

```sh
pip install beautifulsoup4 requests
python scraper/scrape.py            # stáhne a uloží docs/data/events.json (pomalé, s cache v scraper/cache/)
python scraper/make_simple.py       # vyrobí docs/data.json pro stránku
```

Zdroj dat: **[Olympedia.org](https://www.olympedia.org)**. Stáhnutá HTML se cachuje v `scraper/cache/`.
Hodnoty časů/délek jsou brány tak, jak jsou ve zdroji (bez úprav na vítr, nadmořskou výšku, bazén, ruční/automatické časování).
