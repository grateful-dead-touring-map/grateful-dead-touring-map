# Grateful Dead touring map: a data-cleanup case study

An unofficial fan project. A hand-built Tableau map of Grateful Dead shows had no dates and no coordinates, so nothing in it could be checked. This repository rebuilds the data from public sources only, and publishes a static page with an interactive map, the cleaned dataset, the code, and a written record of every decision, including where an AI coding agent helped and where a person decided.

- **Page:** `docs/index.html` (GitHub Pages serves `docs/` from `main`). One self-contained file plus `docs/assets/`; no build step. The map works from the file alone; setlists and the song filter load `docs/assets/setlists.json` on first use, so they need the page served over http (GitHub Pages, or `python3 -m http.server` in `docs/`).
- **Before:** the [Tableau Public map](https://public.tableau.com/app/profile/erikainnovates/viz/GratefulDead/Dashboard1) (kept as the separate analytics piece).
- **After:** the HTML map and dataset in this repository.

## Results

| | |
|---|---|
| Shows (one row per show, nothing de-duplicated) | 2,357 (1965-05-05 to 1995-07-09) |
| Rows in the source (gdshowsdb, pinned commit) | 2,358 (one row with no confirmed record was dropped; see `data/build/decision-log.md`, decision 13) |
| Venues | 595 (one id per venue, city and state or country; Charlotte Coliseum split in two, decision 28) |
| Geocoded | 2,357 of 2,357 shows: high 1,250, medium 880, low 227. 505 of 595 venues (2,194 shows, 93%) have a venue-level point from OpenStreetMap, Wikidata or Wikipedia; the other 90 venues (163 shows) stay at the GeoNames city point. `location_label` and `location_precision` say which |
| Logged edits | 74 (`data/cleaning-log.csv`): 35 on the show list, 17 on venue and city fixes from the venue geocoding (G01 to G04) and 22 on setlist song names |
| Landmarks and notes | 26 landmark labels (24 drawn as map markers; the Wall of Sound debut and last show are shown by the band-era strip) and 30 short notes on 30 shows, each with a source link and a confidence tier (`data/landmarks.csv`, `data/notes.csv`) |
| Show cards | A side drawer (bottom sheet on phones) opens from any show in a venue popup, a landmark popup or the table, and from a URL hash such as `#1977-05-08` (`#1970-02-13_1` for a second show on a date). Every card carries a placeholder poster (CC0, drawn from the `show_id`), a link to the one archive.org recording for the date where there is one (1,965 shows, `linked`; 392 shows `none`), the date's setlist, any landmark label and any sourced note. No real image is hosted: 0 shows are `hosted` (`data/images.csv`) |
| Dates with an archive.org item (date cross-check) | 1,939 of 2,297 |
| Shows with a setlist | 2,076 of 2,357 (281 have none in the source); 39,774 entries, 421 distinct songs |
| Dates linked to one archive.org recording | 1,938 of 2,297 (covers 1,965 shows); 1,737 soundboard, 13 matrix, 186 audience, 2 type not stated |
| Shows with a recording but no setlist | 21 (1966-1970; 17 soundboard, 4 audience); they still show the recording link, labeled "Recording, no setlist" |
| Setlist spot check | 30 of 32 shows matched the recording's track list (`data/build/setlist-spot-check.csv`) |
| Estimated miles between consecutive shows | about 850,000 (range roughly 810,000 to 1,030,000); distance between venue points, city points where a venue is not located; an estimate, distance only, no emissions |

## Repository layout

```
docs/                    GitHub Pages site: index.html, assets/ (logo, wordmark, Leaflet, setlists.json, placeholder/ poster notes, license and one sample)
data/
  shows-clean.csv        main dataset, one row per show (33 columns, incl. location_label and location_precision)
  venues.csv             one row per venue id
  cleaning-log.csv       every edit, with a reason
  travel-legs.csv        estimated distance from the previous show, per show
  travel-summary.json    totals and assumptions behind the miles estimate
  geocode-city-lookup.csv   city -> GeoNames match, method and confidence
  gdshowsdb-shows.csv    snapshot of the master show list (MIT, see credits)
  gdshowsdb-incomplete-shows.csv   rows that needed research, with evidence
  archive-org-*.csv      archive.org metadata: date cross-check and recording choice (metadata only)
  setlist-entries.csv    one row per song played, with set label and segue flag
  songs.csv              normalized song list with show counts
  recordings.csv         the one archive.org recording linked per date (identifier, URL, type)
  landmarks.csv          26 landmark labels (festivals, firsts and lasts, venue openings and closings, one recognition), each with sources
  notes.csv              30 short sourced notes shown in the venue popups (own words, 200 characters or fewer)
  images.csv             one row per show with image_status (hosted, linked or none) and, for linked shows, the source page the card links to
  setlist-summary.json   coverage numbers
  build/                 build_dataset.py, build_setlists.py, fetch_archive_org.py, spot_check_setlists.py,
                         config/*.csv (every rule, incl. song-name-map.csv), decision-log.md, setlist-spot-check.csv,
                         geocoding/ (venue-level geocoding scripts, hand-review config, results; see its README)
src/
  estimate_miles.py      distance estimate
  build_page.py          fills src/page-template.html with the data -> docs/index.html
  placeholder-poster.js  generator for the CC0 placeholder poster (inlined into the page; also runs under Node)
  page-template.html
```

## Quickstart

```bash
pip install -r requirements.txt
# the raw archive.org export is stored in two halves because of file size; rejoin before building
cat data/archive-org-gd-items-raw.csv.part-1 data/archive-org-gd-items-raw.csv.part-2 > data/archive-org-gd-items-raw.csv
# optional: rebuild the dataset (downloads gdshowsdb and GeoNames; see note below)
python3 data/build/build_dataset.py --cache /tmp/gd-build-cache
python3 data/build/build_setlists.py --cache /tmp/gd-build-cache   # setlists and recording links
python3 src/estimate_miles.py && python3 data/build/build_images.py && python3 src/build_page.py
# optional: refresh archive.org metadata and re-check setlists against it (network)
python3 data/build/fetch_archive_org.py && python3 data/build/spot_check_setlists.py
```

Open `docs/index.html` in a browser (basemap tiles need an internet connection). For setlists and the song filter, serve the folder instead, for example `cd docs && python3 -m http.server`, then open http://localhost:8000.

Venue-level note: `build_dataset.py` writes the city-level versions of `shows-clean.csv`, `venues.csv` and `cleaning-log.csv`. The venue-level points, the four location columns, the Charlotte Coliseum split and the city fixes (cleaning-log rows G01 to G04) come from the venue-geocoding step in `data/build/geocoding/` (decisions 25 to 35; see its README). Re-running `build_dataset.py` overwrites them with the city-level data, so run `build_dataset.py`, then `build_setlists.py`, then `python3 publish_venue_points.py --install` in `data/build/geocoding/` (it puts the venue points and the G rows back), then `src/estimate_miles.py` and `src/build_page.py`. The committed `venue-geocodes.csv` is enough for that publish step. The 33 MB API cache is not committed because the Wikidata file alone is 32 MB; without it the lookups are fetched again, and live results may differ. If `build_dataset.py` is ever changed to number venue ids itself, venue V0595 (Charlotte Coliseum, Independence Boulevard) must stay pinned, or every id from 1973 on shifts.

Reproducibility note: the published dataset was built from gdshowsdb commit `2ccd86c1f0db284ed1f3967df17f8defc80a387e`. To reproduce it exactly, clone gdshowsdb into `/tmp/gd-build-cache/gdshowsdb` and check out that commit before running the build. GeoNames dumps are downloaded live and are not versioned, so coordinates could shift slightly if GeoNames changes.

## Method in brief

1. Master list: gdshowsdb. One row per show; repeated rows are real shows and are kept.
2. Cleaning: value-for-value fixes from `data/build/config/cleaning-fixes.csv`, each logged per row.
3. Places: US state names, country names and venue ids added. Same-named venues in different cities get different ids.
4. Keyboardist: regular members by date (`keyboardist-eras.csv`); documented guests in a separate column. Band eras are a separate overlay, `data/build/config/band-eras.csv`: the Wall of Sound era (1974-03-23 Cow Palace to 1974-10-20 Winterland, 37 shows at 28 venues) is a legend toggle, a popup note and a table tag; the 1973-02-09 prototype is noted but not counted. The full Wall of Sound was not confirmed at every show, and Cow Palace is described as the debut “Sound Test.”
5. Geocoding: venue-level points from OpenStreetMap (Nominatim), Wikidata and Wikipedia, with source, source URL, match type, precision, label and confidence per venue; 181 venues set or corrected by hand against a cited page; the hand spot check is kept in `data/build/geocoding/spot-check.csv`. GeoNames city points remain the fallback for 90 venues and supply the city fields. Decisions 25 to 33 of `data/build/decision-log.md`.
6. Validation: dates cross-checked against the Internet Archive's Grateful Dead collection (metadata only).
7. Miles: great-circle distance between consecutive shows, with stated assumptions about road versus air (see the page).
8. Setlists: from gdshowsdb (same source, MIT). Song names are normalized with `config/song-name-map.csv`; set labels are inferred (the source has no labels). The page loads them lazily from `docs/assets/setlists.json`.
9. Recordings: one archive.org item per date from the Grateful Dead collection (soundboard first, then matrix, then audience; most downloaded, then rating). Links only; no audio is stored, embedded or hosted. Details in decisions 14 to 19 of `data/build/decision-log.md`.
10. Landmarks and notes: `data/landmarks.csv` and `data/notes.csv` are hand-sourced from the band's own archive (dead.net), contemporary press, the Library of Congress and reference sites. `build_page.py` checks that every `show_id` exists, that notes are 200 characters or fewer and quotes 25 words or fewer, and that each row has a source URL. Confidence is set by the weakest claim: high needs the band archive, contemporary press or (for the registry entry) the Library of Congress itself; medium needs two independent secondary sources; low is one secondary source and is shown as "reported". Where sources disagree, the note says so. Decisions 39 and 40 of `data/build/decision-log.md`.
11. Show cards: `data/build/build_images.py` writes `data/images.csv` (`image_status` is `linked` when the date has an archive.org recording, else `none`; `hosted` is reserved for a later pass and the page build refuses it for now). The card is drawn in the page from `show_id`, `date`, venue and place. Its placeholder poster comes from `src/placeholder-poster.js`: the `show_id` is hashed (FNV-1a, 32 bit) to seed a random generator, so a show always gets the same SVG. A visible "View show details" link beside each date in the popups, an underlined date in the table and a hint line under the filters lead to it. Deep links use the URL hash and `history.replaceState`, so opening and closing cards does not fill the browser history.

## AI-assisted workflow

An AI coding agent drafted rules and scripts, ran them, and reported counts and diffs. A person set the scope, reviewed outputs and made the judgment calls. `data/build/decision-log.md` records each decision with its evidence, including two geocoding mistakes the review caught.

## Limitations

90 of 595 venues (163 shows) are at city-level points, and 117 venue points are low confidence; era-based keyboardist labels plus documented guests only; no hand-checked random sample of the show list and so no error rate (setlists had a 32-show spot check); setlists are missing for 281 shows and recordings for 359 dates; a recording is matched by date, so on a date with two shows it may cover only one; the miles model is deliberately simple and is not a record of actual travel.

## Style notes

- Palette: black, white, red `#d10f2f` and blue `#1740d6`, flat fills, no gradients.
- **Placeholder poster, reserved use.** The placeholder poster (CC0, see `docs/assets/placeholder/`) appears only on show cards, as the stand-in for a show's poster or image. It is never used as the favicon, the social preview image, a divider, a loading state, a landmark icon or decoration anywhere else, so that it is never mistaken for a real poster or for the project's identity.
- The poster is original artwork, not traced from or modeled on any band art, and it avoids the Steal Your Face logo, split red and blue circles, bolts, skulls, roses and bears. Under it the card says "Placeholder art, CC0" and, where a source page exists, links to it with the words "Copyrighted: see the recording at Archive.org" and a note that the original is shown only at the source, not hosted here.
- Show card behavior: it is a non-modal dialog. Opening it moves focus to the card, Escape or the Close button closes it and returns focus to the link that opened it, and the slide-in motion is off when the browser asks for reduced motion.

## Credits

- Show list: [gdshowsdb](https://github.com/jefmsmit/gdshowsdb) by Jeff Smith, MIT license.
- Venue locations: (c) [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/), via Nominatim (within its usage policy); coordinates from [Wikidata](https://www.wikidata.org/) (CC0); Wikipedia facts only (CC BY-SA, no text reused). The `geocode_source_url` column gives the source object for each point.
- City points and place names: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Setlists: [gdshowsdb](https://github.com/jefmsmit/gdshowsdb) (MIT), as above; no new license or API key is involved.
- Recording links and date cross-check: [Internet Archive](https://archive.org/details/GratefulDead) Grateful Dead collection metadata. The page links to recordings on archive.org; it does not host or play audio. Item terms are set by the Archive and its uploaders.
- Map library: [Leaflet](https://leafletjs.com/) 1.9.4, BSD-2-Clause (`docs/assets/vendor/leaflet/LICENSE`).
- Basemap: [OpenStreetMap](https://www.openstreetmap.org/copyright) standard tiles, (c) OpenStreetMap contributors (ODbL data), loaded from the provider and shown in grayscale by a CSS filter; the attribution on the map is unfiltered. Heavy use should switch to a tile provider or self-hosted tiles (see the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/)).
- Landmark labels and notes: facts and short paraphrases from the pages linked in each row of `data/landmarks.csv` and `data/notes.csv` (dead.net, JerryBase, the Library of Congress, The New York Times archive, Deadsources transcriptions of period press, Relix, JamBase, BBC, NBC News, Wikipedia). Linked, not copied; at most one quotation of 25 words or fewer per note.
- Placeholder poster: original artwork by this project, dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (`docs/assets/placeholder/LICENSE.txt`).
- Travel-mode research: sources linked from the page's miles section.

## Licenses

- Code: MIT (`LICENSE`).
- Page text, figures and the derived dataset: CC BY 4.0, except the venue-location data (`data/shows-clean.csv` and `data/venues.csv`), which contains points derived from OpenStreetMap and is offered under the ODbL 1.0 (`LICENSE-DATA.md`).

## Trademark and non-affiliation

This is an unofficial fan project. It is not affiliated with, authorized by or endorsed by the Grateful Dead, Grateful Dead Productions or any related rights holder. The band name, the wordmark lettering and the Steal Your Face logo belong to their respective owners and appear only to identify the subject; they are not covered by this repository's licenses. They will be removed on request.
