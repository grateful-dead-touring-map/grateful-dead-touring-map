# Grateful Dead touring map: a data-cleanup case study

An unofficial fan project. A hand-built Tableau map of Grateful Dead shows had no dates and no coordinates, so nothing in it could be checked. This repository rebuilds the data from public sources only, and publishes a static page with an interactive map, the cleaned dataset, the code, and a written record of every decision, including where an AI coding agent helped and where a person decided.

- **Page:** `docs/index.html` (GitHub Pages serves `docs/` from `main`). One self-contained file plus `docs/assets/`; no build step. The map works from the file alone; setlists and the song filter load `docs/assets/setlists.json` on first use, so they need the page served over http (GitHub Pages, or `python3 -m http.server` in `docs/`).
- **Before:** the [Tableau Public map](https://public.tableau.com/app/profile/erikainnovates/viz/GratefulDead/Dashboard1) (kept as the separate analytics piece).
- **After:** the HTML map and dataset in this repository.

## Results

| | |
|---|---|
| Shows (one row per show, nothing de-duplicated) | 2,358 (1965-05-05 to 1995-07-09) |
| Rows in the source (gdshowsdb, pinned commit) | 2,358 (one row with no confirmed record was dropped, decision 13; one low-confidence TV spot, KQED Studios on 1967-04-26, was added, decision 73) |
| Venues | 596 (one id per venue, city and state or country; Charlotte Coliseum split in two, decision 28) |
| Geocoded | 2,358 of 2,358 shows: high 1,250, medium 881, low 227. 506 of 596 venues (2,195 shows, 93%) have a venue-level point from OpenStreetMap, Wikidata or Wikipedia; 89 other venues (162 shows) stay at the GeoNames city point and 1 private residence (1 show) uses the Marin County point. `location_label` and `location_precision` say which |
| Logged edits | 116 (`data/cleaning-log.csv`): 42 on the show list, 19 on venue and city fixes from the venue geocoding (G01 to G05) and 55 on setlists (song names, cleared trailing segues and 33 documented soundcheck labels) |
| Landmarks and notes | 26 landmark labels (24 drawn as map markers; the Wall of Sound debut and last show are shown by the band-era strip) and 34 short notes on 34 shows, each with a source link and a confidence tier (`data/landmarks.csv`, `data/notes.csv`) |
| Show cards | A side drawer (bottom sheet on phones) opens from any show in a venue popup, a landmark popup or the table, and from a URL hash such as `#1977-05-08` (`#1970-02-13_1` for a second show on a date). Each card has one of three poster treatments, and a show with none of them can carry a labeled venue photo (below). 864 shows show a hosted, resized image labeled by type, with a credit line and a button to the original. 848 are tickets (643), ads (192) and programs (13) from fan archives (GDSets.com 322, DeadStubs 453, Deadiverse 41, and a few blogs and dealer pages) that state no license; they are previews under the project's non-commercial, credit-and-link policy and belong to their owners (decision 55). The other 16 have a license or public-domain statement: the 1967-01-29 Mantra-Rock Dance poster, 5 ticket photographs and a 1987-08-11 Red Rocks concert photo (Wikimedia Commons, CC BY-SA or CC BY), a 1968 Oregon State Daily Barometer clipping for 1968-11-16 (Internet Archive; the uploader declared it public domain), and 8 shows with 5 posters from the Grateful Dead Archive Online (the UC Santa Cruz Library states it believes them public domain). 964 shows link out to a poster page at its source ("See the poster at ...", new tab, "Link only; the poster belongs to its owner.") and show a small 96 px thumbnail that the visitor's browser loads straight from that source (793 shows, which show the thumbnail instead of the placeholder; the other 171 get the button only: Flickr, GDAO and PosterDrops are skipped because of their robots.txt, other sites refused the check or publish no page image, and 8 Deadlists pages have no loadable image). 42 more shows link out to a ticket, ad or program page that could not be fetched as an image ("See the ticket at ...", "Link only; the ticket belongs to its owner."). The remaining 488 shows keep the generated CC0 placeholder, 235 of them with a venue photo (below). A date with an archive.org recording also gets a link to it (1,960 shows), the date's setlist, any landmark label and any sourced note (`data/images.csv`: 864 `hosted`, 1,357 `linked`, 137 `none`). Venue photos are a separate layer, not counted above: 235 shows with no poster, ticket, ad, program or image of their own show a photo of the venue labeled "Venue photo, not a poster" under the image slot with a small "venue" tag (195 shows with a hosted, resized photo, 117 photos, credited with author and license; 40 shows with a link-only caption "View venue photo (link)" and no image), at 133 venues; a photo taken more than 10 years from the show, a rebuilt or demolished building or people in the frame keep a flag line on the label and in the show's popup. Source, selection rule and leftovers: decision 54 (`data/venue-photos.csv`, `data/build/host_venue_photos.py`) |
| Crew caricatures | 12 small AI-assisted caricatures shown as backstage passes in one row under the map cockpit: 11 crew and staff (Rex Jackson, Steve Parish, Ram Rod, Dan Healy, Candace Brightman, Betty Cantor-Jackson, John Cutler, Calico, Steve Marcus, Frankie Accardi-Peri, Eileen Law; all names confirmed by Erika) and promoter Bill Graham, whose pass is marked "Promoter" and is twice as wide. Office staff passes are marked "Office", the road crew's "Crew". A click, Enter or a tap opens a card with a sourced note and links to the shows that mention the person. 8 shows carry 9 crew or Bill Graham notes in their popup and show card (1983-03-29 carries both Steve Marcus and Calico) (decisions 74 and 77; `data/crew.csv`, `data/crew-notes.csv`) |
| Dates with an archive.org item (date cross-check) | 1,939 of 2,298 |
| Shows with a setlist | 2,076 of 2,358 (282 have none in the source); 39,774 entries (including 79 across 33 labeled pre-show soundchecks), 409 distinct concert songs |
| Dates linked to one archive.org recording | 1,934 of 2,298 (covers 1,960 shows), including 1,732 soundboard, 13 matrix, 187 audience, 2 type not stated |
| Shows with a recording but no setlist | 19 (1966-1970, 15 soundboard, 4 audience); they still show the recording link, labeled "Recording, no setlist" |
| Setlist spot check | 30 of 32 shows matched the recording's track list (`data/build/setlist-spot-check.csv`) |
| Estimated miles between consecutive shows | about 850,000 (range roughly 810,000 to 1,030,000); distance between venue points, city points where a venue is not located; an estimate, distance only, no emissions |

## Repository layout

```
docs/                    GitHub Pages site: index.html, assets/ (logo, wordmark, crew/ caricatures and thumbnails, Leaflet, setlists.json, placeholder/ poster notes, license and one sample, posters/ the 864 hosted images, 816 SVG files; venue-photos/ 117 hosted venue photos)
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
  notes.csv              34 short sourced notes shown in the venue popups (own words, 200 characters or fewer)
  crew.csv               12 caricature entries (11 crew and staff, Bill Graham): name, status, role, image and thumbnail, alt text, credit and the pass label (Promoter, Crew or Office)
  crew-notes.csv         21 sourced crew notes: 12 card notes (placement `card`) and 9 show notes (placement is a show id); kept apart from notes.csv so crew never count as noted shows
  credits.csv            Deadheads credited in the "Deadheads who helped shape this map" section: name, credit (one row each, shown in file order)
  images.csv             one row per show with image_status (hosted, linked or none) and, for linked shows, the source page the card links to
  venue-photos.csv       235 shows with a venue photo (195 hosted, 40 link-only): label, flag line, source, author, license, rights statement and any concern; a separate layer from images.csv
  poster-links.csv       964 shows with a poster page at its source (show_id, source_name, source_url, thumb_url); links only, no images copied
  substitute-links.csv   42 shows with a ticket, ad or program page at its source that could not be hosted (show_id, item_kind, source_name, source_url); labeled link only
  setlist-summary.json   coverage numbers
  build/config/popup-notes.csv   plain popup and show-card notes for one show or a run of shows (same channel as drummer-away.csv; no effect on the Van view)
  build/config/van-view.json   Van view config: Wall of Sound key stops and wording classes, Festival Express per-stop lines
  build/config/van-plates.csv  Van view real-place window plates: venue or city, date range, references and what is unverified (decision 59)
  build/config/van-stop-notes.csv   one Van notebook note per show (show_id, note, source, status ok or needs_content; 200 characters or fewer)
  build/                 build_dataset.py, add_shows.py (extra shows, config/added-shows.csv), build_setlists.py, fetch_archive_org.py, spot_check_setlists.py,
                         config/*.csv (every rule, incl. song-name-map.csv), decision-log.md, setlist-spot-check.csv,
                         geocoding/ (venue-level geocoding scripts, hand-review config, results; see its README),
                         build_poster_links.py, build_poster_links_round2.py, resolve_poster_thumbs.py, build_images.py (poster links and thumbnails),
                         config/hosted-posters.csv, config/deadlists-page-titles.csv, poster-thumb-check.csv (check cache),
                         host_venue_photos.py and config/venue-images.csv (venue photos: the 161 surveyed candidates and the script that picks, fetches and records one per show)
src/
  estimate_miles.py      distance estimate
  build_page.py          fills src/page-template.html with the data -> docs/index.html
  placeholder-poster.js  generator for the CC0 placeholder poster (inlined into the page; also runs under Node)
  page-template.html
  van-engine.js          Van view timeline logic (stops, pacing, odometer, lanes); inlined into the page, also runs under Node
  van-notebook.js        Van notebook page: handwritten note and doodles seeded per show (pure SVG string; inlined into the page, also runs under Node)
  van-view.js, van-view.css   Van view windshield and tour clock beside the map (windshield scenes, postcards, train window, dash, notebook); inlined into the page
  share-image/           make_share_image.py builds a 1600x900 map image with insets for the shows beyond the lower 48 (python3 src/share-image/make_share_image.py out.png; needs Playwright)
tests/
  van-engine-check.js    node tests/van-engine-check.js: checks the Van view numbers (2,285 bus shows, 73 postcard stops, 219 tours, about 572 s, about 792,700 estimated miles, every stop reachable)
  van-notebook-check.js  node tests/van-notebook-check.js: every stop has a note that fits, no doodle over the text, same stop draws the same page, no Google Fonts
  van-odometer-check.js  node tests/van-odometer-check.js: one gauge-pod odometer, no style switch, placed in the dash clear of the steering wheel and the notebook
  van-plate-check.js     node tests/van-plate-check.js: window plates are credited WebP files under 160 KB, no venue with plates falls back to the regional scene, the first stop has a venue plate; prints plate coverage
```

## Adding a name to the credits section

Add one line to `data/credits.csv` as `name,credit`, then run `python3 src/build_page.py`. Rows show in file order, so the newest contributor goes at the bottom. Put the credit in quotes if it has a comma, keep it to a sentence or two (300 characters at most), and write plain text: the build escapes it. Use a non-breaking space inside dates so they do not split across lines. The build stops with a message if a name is blank or repeated.

## Quickstart

```bash
pip install -r requirements.txt
# the raw archive.org export is stored in two halves because of file size; rejoin before building
cat data/archive-org-gd-items-raw.csv.part-1 data/archive-org-gd-items-raw.csv.part-2 > data/archive-org-gd-items-raw.csv
# optional: rebuild the dataset (downloads gdshowsdb and GeoNames; see note below)
python3 data/build/build_dataset.py --cache /tmp/gd-build-cache
python3 data/build/build_setlists.py --cache /tmp/gd-build-cache   # setlists and recording links
python3 src/estimate_miles.py && python3 data/build/build_images.py && python3 src/build_page.py
# optional: poster links (needs the poster survey table, not stored here) and thumbnail URLs (network, about 1 request a second)
python3 data/build/build_poster_links.py --source /path/to/poster-links.csv && python3 data/build/resolve_poster_thumbs.py
# optional: refresh archive.org metadata and re-check setlists against it (network)
python3 data/build/fetch_archive_org.py && python3 data/build/spot_check_setlists.py
```

Open `docs/index.html` in a browser (basemap tiles need an internet connection). For setlists and the song filter, serve the folder instead, for example `cd docs && python3 -m http.server`, then open http://localhost:8000.

Venue-level note: `build_dataset.py` writes the city-level versions of `shows-clean.csv`, `venues.csv` and `cleaning-log.csv`. The venue-level points, the four location columns, the Charlotte Coliseum split and the city fixes (cleaning-log rows G01 to G04) come from the venue-geocoding step in `data/build/geocoding/` (decisions 25 to 35; see its README). Re-running `build_dataset.py` overwrites them with the city-level data, so run `build_dataset.py`, then `build_setlists.py`, then `python3 publish_venue_points.py --install` in `data/build/geocoding/` (it puts the venue points and the G rows back), then `python3 data/build/add_shows.py` (it puts the added KQED TV spot back from `config/added-shows.csv`, decision 73), then `src/estimate_miles.py` and `src/build_page.py`. The committed `venue-geocodes.csv` is enough for that publish step. The 33 MB API cache is not committed because the Wikidata file alone is 32 MB; without it the lookups are fetched again, and live results may differ. If `build_dataset.py` is ever changed to number venue ids itself, venue V0595 (Charlotte Coliseum, Independence Boulevard) must stay pinned, or every id from 1973 on shifts.

Reproducibility note: the published dataset was built from gdshowsdb commit `2ccd86c1f0db284ed1f3967df17f8defc80a387e`. To reproduce it exactly, clone gdshowsdb into `/tmp/gd-build-cache/gdshowsdb` and check out that commit before running the build. GeoNames dumps are downloaded live and are not versioned, so coordinates could shift slightly if GeoNames changes.

## Method in brief

1. Master list: gdshowsdb. One row per show; repeated rows are real shows and are kept.
2. Cleaning: value-for-value fixes from `data/build/config/cleaning-fixes.csv`, each logged per row.
3. Places: US state names, country names and venue ids added. Same-named venues in different cities get different ids.
4. Keyboardist: regular members by date (`keyboardist-eras.csv`); documented guests in a separate column. Band eras are a separate overlay, `data/build/config/band-eras.csv`: the Wall of Sound era (1974-03-23 Cow Palace to 1974-10-20 Winterland, 37 shows at 28 venues) is a legend toggle, a popup note and a table tag (the tag, the popup date list and the show card read "Wall of Sound era (unverified)" for the one show listed in `data/build/config/wos-unverified.csv`: 1974-06-22 Miami, for which no source places the Wall; delete its row once a researcher resolves the show. Portland 1974-05-19, Atlanta 1974-06-20 and Dijon 1974-09-18 were unverified until Dec 7, 2026; each now carries a sourced popup note with its confidence, and the Dijon note says the hall's identity is inferred); the era window and the 37 shows are unchanged; the 1973-02-09 prototype is noted but not counted. The band toured with the Wall of Sound in this window. Its size and layout changed from show to show, and a smaller setup is documented at Seattle (1974-05-21).
5. Geocoding: venue-level points from OpenStreetMap (Nominatim), Wikidata and Wikipedia, with source, source URL, match type, precision, label and confidence per venue; venue locations spot-checked by hand; the spot check is kept in `data/build/geocoding/spot-check.csv`. GeoNames city points remain the fallback for 89 venues (plus 1 county-level private residence) and supply the city fields. Decisions 25 to 33 of `data/build/decision-log.md`.
6. Validation: dates cross-checked against the Internet Archive's Grateful Dead collection (metadata only).
7. Miles: great-circle distance between consecutive shows, with stated assumptions about road versus air (see the page).
8. Setlists: from gdshowsdb (same source, MIT). Song names are normalized with `config/song-name-map.csv`; set labels are inferred (the source has no labels), except 33 individually sourced pre-show soundcheck blocks listed in `config/soundchecks.csv`, which are labeled "Soundcheck" and excluded from concert song counts and the song filter. Each rule identifies one opening block by show ID and set UUID. It preserves the source titles, order and repeats, even where the tape documents a fragment or another take. The July 27, 1973 [public soundcheck at Watkins Glen](https://www.dead.net/watkins-glen-summer-jam-773-part-1) stays a separate event. Each rule is in the log. The page loads them lazily from `docs/assets/setlists.json`.
9. The map links to at most one eligible archive.org item per date from the Grateful Dead collection (soundboard first, then matrix, then audience; most downloaded, then rating). The [item exclusions](data/build/config/recording-exclusions.csv) cite tape documentation for eight items on five dates. They stay in the raw date cross-check. The cache includes the [partial Worcester audience tape](https://archive.org/details/gd1970-05-09.180657.partial.electric.aud.lossy.deadessays.blogspot.com.flac1644) added after the original snapshot. The map links to recordings without storing, embedding or hosting audio. Details in decisions 14 to 19 of `data/build/decision-log.md`.
10. Landmarks and notes: `data/landmarks.csv` and `data/notes.csv` are hand-sourced from the band's own archive (dead.net), contemporary press, the Library of Congress and reference sites. `build_page.py` checks that every `show_id` exists, that notes are 200 characters or fewer and quotes 25 words or fewer, and that each row has a source URL. Confidence is set by the weakest claim: high needs the band archive, contemporary press or (for the registry entry) the Library of Congress itself; medium needs two independent secondary sources; low is one secondary source and is shown as "reported". Where sources disagree, the note says so. Decisions 39 and 40 of `data/build/decision-log.md`.
11. Show cards: `data/build/build_poster_links.py` (round 1) and `build_poster_links_round2.py` (round 2: only date-and-venue-confirmed rows, no ads, postcards or reproduction shops, round 1 links kept, libraries and museums first, then GDAO, Deadlists, then dealers and auctions) pick one poster page per show from a survey table (Duke on Flickr, then California Revealed on archive.org, then the Deadlists poster archive, then GDAO; unverified date-only matches, ticket images, ads, programs, postcards and surveys are left out), `data/build/resolve_poster_thumbs.py` reads each source's robots.txt, fetches at about one request a second with a descriptive user agent, finds the poster image URL for `thumb_url`, checks that it returns an image and drops source pages that return 404 (none did), and `data/build/build_images.py` writes `data/images.csv` (`hosted` for the one row in `data/build/config/hosted-posters.csv`, `linked` when the show has a poster page or, failing that, an archive.org recording, else `none`). The card is drawn in the page from `show_id`, `date`, venue and place. Its placeholder poster comes from `src/placeholder-poster.js`: the `show_id` is hashed (FNV-1a, 32 bit) to seed a random generator, so a show always gets the same SVG; it is also the fallback when a thumbnail fails to load. Thumbnails are not copied or hosted: the visitor's browser loads each one from the source (`loading=lazy`, `referrerpolicy=no-referrer`, a 96 px box with the placeholder's aspect ratio), so the source site sees that request. A visible "View show details" link beside each date in the popups, an underlined date in the table and a hint line under the filters lead to the card. Deep links use the URL hash and `history.replaceState`, so opening and closing cards does not fill the browser history.

## AI-assisted workflow

An AI coding agent drafted rules and scripts, ran them, and reported counts and diffs. A person set the scope, reviewed outputs and made the judgment calls. `data/build/decision-log.md` records each decision with its evidence, including two geocoding mistakes the review caught.

## Limitations

89 of 596 venues (162 shows) are at city-level points (plus 1 county-level private residence, 1 show), and 117 venue points are low confidence; era-based keyboardist labels plus documented guests only; no hand-checked random sample of the show list and so no error rate (setlists had a 32-show spot check); setlists are missing for 282 shows and recordings for 360 dates; a recording is matched by date, so on a date with two shows it may cover only one; the miles model is deliberately simple and is not a record of actual travel.

## Style notes

- Palette: black, white, red `#d10f2f` and blue `#1740d6`, flat fills, no gradients.
- **Dead era look (approved by Erika).** Adds warm paper `#f7ecd2` (card `#fffaf0`, stub `#efdfb8`), ink brown `#26170f` instead of pure black, and gold `#f3b61f` (fills only, always with brown text; gold on red or blue text fails contrast). Headlines use Shrikhand (SIL OFL 1.1, Latin subset embedded in the page CSS as a base64 data URI, license text in `docs/assets/fonts/Shrikhand-OFL.txt`, fallbacks Chango, Abril Fatface, Georgia); body text stays the system sans. Map dots keep the color-blind-safe Okabe-Ito era colors with a dark outline; the basemap gets a warm CSS tint over the same OpenStreetMap tiles. No band logos or artwork are drawn or traced; the existing wordmark and logo stay as decided on Nov 30.
- **Placeholder poster, reserved use.** The placeholder poster (CC0, see `docs/assets/placeholder/`) appears only on show cards, as the stand-in for a show's poster or image. It is never used as the favicon, the social preview image, a divider, a loading state, a landmark icon or decoration anywhere else, so that it is never mistaken for a real poster or for the project's identity.
- The poster is original artwork, not traced from or modeled on any band art, and it avoids the Steal Your Face logo, split red and blue circles, bolts, skulls, roses and bears. Under it the card says "Placeholder art, CC0". A show with a poster page also gets the poster link and thumbnail described above, and a show with a recording gets the words "Copyrighted: see the recording at Archive.org" and a note that the original is shown only at the source, not hosted here.
- **Collapsed text.** Secondary text (the map notes, method tables, section boxes, footnotes, credits) sits behind native `details`/`summary` controls, closed by default; a link or hash that points inside one opens it (`openFolds` in `src/page-template.html`). Keep new long text in a `details.fold` rather than in the page flow (decision 46).
- Show card behavior: it is a non-modal dialog. Opening it moves focus to the card, Escape or the Close button closes it and returns focus to the link that opened it, and the slide-in motion is off when the browser asks for reduced motion.

## Credits

- Show list: [gdshowsdb](https://github.com/jefmsmit/gdshowsdb) by Jeff Smith, MIT license.
- Venue locations: (c) [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/), via Nominatim (within its usage policy); coordinates from [Wikidata](https://www.wikidata.org/) (CC0); Wikipedia facts only (CC BY-SA, no text reused). The `geocode_source_url` column gives the source object for each point.
- City points and place names: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Setlists: [gdshowsdb](https://github.com/jefmsmit/gdshowsdb) (MIT), as above; no new license or API key is involved.
- Recording links and date cross-check: [Internet Archive](https://archive.org/details/GratefulDead) Grateful Dead collection metadata. The page links to recordings on archive.org; it does not host or play audio. Item terms are set by the Archive and its uploaders.
- Headline font: [Shrikhand](https://fonts.google.com/specimen/Shrikhand) by Jonny Pinhorn, SIL Open Font License 1.1 (`docs/assets/fonts/Shrikhand-OFL.txt`).
- Map library: [Leaflet](https://leafletjs.com/) 1.9.4, BSD-2-Clause (`docs/assets/vendor/leaflet/LICENSE`).
- Basemap: [OpenStreetMap](https://www.openstreetmap.org/copyright) standard tiles, (c) OpenStreetMap contributors (ODbL data), loaded from the provider and shown in grayscale by a CSS filter; the attribution on the map is unfiltered. Heavy use should switch to a tile provider or self-hosted tiles (see the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/)). A switch to self-hosted Protomaps vector tiles is built but pending: it follows once the tile files are hosted (decision 44). Until then the page keeps these OpenStreetMap raster tiles.
- Landmark labels and notes: facts and short paraphrases from the pages linked in each row of `data/landmarks.csv` and `data/notes.csv` (dead.net, JerryBase, the Library of Congress, The New York Times archive, Deadsources transcriptions of period press, Relix, JamBase, BBC, NBC News, Wikipedia). Linked, not copied; at most one quotation of 25 words or fewer per note.
- Placeholder poster: original artwork by this project, dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (`docs/assets/placeholder/LICENSE.txt`).
- Poster pages and thumbnails (964 shows): [Deadlists poster archive](https://www.deadlists.com/posters/) (774), [Grateful Dead Archive Online, UC Santa Cruz](https://www.gdao.org/) (48), [Internet Archive (California Revealed)](https://archive.org/) (10), [Duke University Archives on Flickr](https://www.flickr.com/photos/dukeyearlook/) (1), the [Library of Congress](https://www.loc.gov/pictures/) (3), and 128 shows from 21 other sites (dealer, gallery and auction pages such as Expresso Beans, Bahr Gallery, PosterDrops, Concert Poster Gallery, Pleasant Dead Poster and Wolfgang's, plus a blog and two museum and library pages; each is named on its card). Linked only; each poster belongs to its owner and each source stays under its own terms. The thumbnail is loaded by the visitor's browser from the source and is never stored in this repository. Sources whose robots.txt disallows the pages (Flickr, PosterDrops) or whose images sit under a disallowed path (GDAO) get the button only, as do pages that refused the check or have no page image.
- Hosted posters, ticket images, a photo and a clipping (16 shows, 13 files in `docs/assets/posters/`, each an SVG wrapper around the resized JPEG; rights re-read on 2026-12-07, see decisions 45, 51 and 52 and `data/build/config/hosted-posters.csv`): the 1967 Mantra-Rock Dance poster for 1967-01-29, photo by Harvey W. Cohen, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:1967_Mantra-Rock_Dance_Avalon_poster.jpg) (VRT ticket); five ticket photographs from Wikimedia Commons (1980-08-31 by Waynomo, CC BY-SA 3.0; 1995-06-15 and 1991-06-17 by Marty Aligata, CC BY-SA 4.0; 1988-06-19 and 1991-06-09 by kansasphoto, CC BY 2.0; the license is the photographer's, not the ticket design's); and five posters from the [Grateful Dead Archive Online](https://www.gdao.org/) (UC Santa Cruz Library, which states "we believe this work is in the public domain"; creators Wes Wilson, Robert Fried, Donna Herrick, Jack Biesek and Maas) used for 8 shows; a concert photo at Red Rocks for 1987-08-11 by mark l. knowles via Wikimedia Commons (CC BY-SA 3.0, with a Commons personality-rights template); and a clipping from the Oregon State Daily Barometer of 1968-11-19 for 1968-11-16 via the [Internet Archive](https://archive.org/details/OregonStateDailyBarometer19681115GratefulDeadBlurb) (Public Domain Mark declared by the uploader, not by the paper; names Eugene and the day, not the venue). ShareAlike applies to the CC BY-SA files.
- Hosted tickets, ads and programs without a stated license (848 shows, 803 files, 57.8 MB, in `docs/assets/posters/`; per-show rights text in `data/build/config/hosted-substitutes.csv`; per-row results in the project store `internal/posters/handoff/substitutes-hosting-results.csv`): 643 tickets, 192 ads and 13 programs resized from GDSets.com, DeadStubs, Deadiverse and a few blogs and dealer pages (contributor named where DeadStubs gives one). None of these sources states a license, and Erika's policy is to show a labeled, credited and linked preview of every item and accept the rights risk. Source pages, robots.txt and the 20-second GDSets crawl delay were honored; no login or access control was bypassed (decision 55).
- Crew caricatures (`docs/assets/crew/`, 520 px card images and 160 px thumbnails in `thumbs/`; Bill Graham 640 px and 340 px): AI-assisted illustrations made for this map, labeled on every card as caricatures and credited. Bill Graham's was drawn from public reference photos (Mark Sarfati, CC BY 3.0; Tony Morelli, CC BY 2.0). Non-commercial use, labeled and credited. Facts in the crew notes come from the pages linked in each row of `data/crew-notes.csv` (decision 74).
- Travel-mode research: sources linked from the page's miles section.

## Licenses

- Code: MIT (`LICENSE`).
- Page text, figures and the derived dataset: CC BY 4.0, except the venue-location data (`data/shows-clean.csv` and `data/venues.csv`), which contains points derived from OpenStreetMap and is offered under the ODbL 1.0 (`LICENSE-DATA.md`).

## Trademark and non-affiliation

This is an unofficial fan project. It is not affiliated with, authorized by or endorsed by the Grateful Dead, Grateful Dead Productions or any related rights holder. The band name, the wordmark lettering and the Steal Your Face logo belong to their respective owners and appear only to identify the subject; they are not covered by this repository's licenses. They will be removed on request.
