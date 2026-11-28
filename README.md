# Grateful Dead touring map: a data-cleanup case study

An unofficial fan project. A hand-built Tableau map of Grateful Dead shows had no dates and no coordinates, so nothing in it could be checked. This repository rebuilds the data from public sources only, and publishes a static page with an interactive map, the cleaned dataset, the code, and a written record of every decision, including where an AI coding agent helped and where a person decided.

- **Page:** `docs/index.html` (GitHub Pages serves `docs/` from `main`). One self-contained file plus `docs/assets/`; no build step, no server.
- **Before:** the [Tableau Public map](https://public.tableau.com/app/profile/erikainnovates/viz/GratefulDead/Dashboard1) (kept as the separate analytics piece).
- **After:** the HTML map and dataset in this repository.

## Results

| | |
|---|---|
| Shows (one row per show, nothing de-duplicated) | 2,357 (1965-05-05 to 1995-07-09) |
| Rows in the source (gdshowsdb, pinned commit) | 2,358 (one row with no confirmed record was dropped; see `data/build/decision-log.md`, decision 13) |
| Venues | 594 (one id per venue, city and state or country) |
| Geocoded | 2,357 of 2,357: high 2,082, medium 271, low 4 (city centroids, not venue positions) |
| Logged edits | 35 (`data/cleaning-log.csv`) |
| Dates with an archive.org recording | 1,939 of 2,297 |
| Estimated miles between consecutive shows | about 850,000 (range roughly 800,000 to 1,030,000); an estimate, distance only, no emissions |

## Repository layout

```
docs/                    GitHub Pages site: index.html, assets/ (logo, wordmark, Leaflet)
data/
  shows-clean.csv        main dataset, one row per show (29 columns)
  venues.csv             one row per venue id
  cleaning-log.csv       every edit, with a reason
  travel-legs.csv        estimated distance from the previous show, per show
  travel-summary.json    totals and assumptions behind the miles estimate
  geocode-city-lookup.csv   city -> GeoNames match, method and confidence
  gdshowsdb-shows.csv    snapshot of the master show list (MIT, see credits)
  gdshowsdb-incomplete-shows.csv   rows that needed research, with evidence
  archive-org-*.csv      archive.org metadata used only to cross-check dates
  build/                 build_dataset.py, config/*.csv (every rule), decision-log.md
src/
  estimate_miles.py      distance estimate
  build_page.py          fills src/page-template.html with the data -> docs/index.html
  page-template.html
```

## Quickstart

```bash
pip install -r requirements.txt
# optional: rebuild the dataset (downloads gdshowsdb and GeoNames; see note below)
python3 data/build/build_dataset.py --cache /tmp/gd-build-cache
python3 src/estimate_miles.py && python3 src/build_page.py
```

Open `docs/index.html` in a browser (basemap tiles need an internet connection).

Reproducibility note: the published dataset was built from gdshowsdb commit `2ccd86c1f0db284ed1f3967df17f8defc80a387e`. To reproduce it exactly, clone gdshowsdb into `/tmp/gd-build-cache/gdshowsdb` and check out that commit before running the build. GeoNames dumps are downloaded live and are not versioned, so coordinates could shift slightly if GeoNames changes.

## Method in brief

1. Master list: gdshowsdb. One row per show; repeated rows are real shows and are kept.
2. Cleaning: value-for-value fixes from `data/build/config/cleaning-fixes.csv`, each logged per row.
3. Places: US state names, country names and venue ids added. Same-named venues in different cities get different ids.
4. Keyboardist: regular members by date (`keyboardist-eras.csv`); documented guests in a separate column.
5. Geocoding: GeoNames at city level, with method and confidence per place; every non-high match reviewed by eye.
6. Validation: dates cross-checked against the Internet Archive's Grateful Dead collection (metadata only).
7. Miles: great-circle distance between consecutive shows, with stated assumptions about road versus air (see the page).

## AI-assisted workflow

An AI coding agent drafted rules and scripts, ran them, and reported counts and diffs. A person set the scope, reviewed outputs and made the judgment calls. `data/build/decision-log.md` records each decision with its evidence, including two geocoding mistakes the review caught.

## Limitations

City-level coordinates only; era-based keyboardist labels plus documented guests only; no hand-checked random sample and so no error rate; the miles model is deliberately simple and is not a record of actual travel.

## Credits

- Show list: [gdshowsdb](https://github.com/jefmsmit/gdshowsdb) by Jeff Smith, MIT licence.
- Coordinates and place names: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Date cross-check: Internet Archive collection metadata.
- Map library: [Leaflet](https://leafletjs.com/) 1.9.4, BSD-2-Clause (`docs/assets/vendor/leaflet/LICENSE`).
- Basemap tiles: Esri World Light Gray Canvas (Esri, HERE, Garmin, FAO, NOAA, USGS), with data (c) [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Travel-mode research: sources linked from the page's miles section.

## Licences

- Code: MIT (`LICENSE`).
- Page text, figures and the derived dataset: CC BY 4.0 (`LICENSE-DATA.md`).

## Trademark and non-affiliation

This is an unofficial fan project. It is not affiliated with, authorised by or endorsed by the Grateful Dead, Grateful Dead Productions or any related rights holder. The band name, the wordmark lettering and the Steal Your Face logo belong to their respective owners and appear only to identify the subject; they are not covered by this repository's licences. They will be removed on request.
