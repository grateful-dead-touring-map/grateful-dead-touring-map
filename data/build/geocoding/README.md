# Venue-level geocoding: run report

This run gives each of the 594 venues in the city-level `data/venues.csv` a venue-level point, which can later support Street View links and "then and now" views. It ran on 2026-11-30 (Eastern). Erika decided all six review questions the same day (`config/review-decisions.csv`). With her Charlotte Coliseum split there are now 595 venues. `publish_venue_points.py` writes the venue-level files to `out/` (git-ignored). `city-level-points-audit.csv`, which keeps the city-level points they replace, is written there too and is internal only: it is not committed.

The published files are installed into `data/shows-clean.csv` and `data/venues.csv` by `publish_venue_points.py --install`. The decisions are numbered 25 to 37 in `../decision-log.md`; the 17 cleaning-log rows (G01 to G04) are in `config/cleaning-log-rows.csv`.

## Result

| | high | medium | low | total |
|---|---|---|---|---|
| exact_building | 266 | 108 | 10 | 384 |
| building_site (demolished or rebuilt) | 14 | 78 | 2 | 94 |
| campus_or_grounds | 0 | 9 | 16 | 25 |
| street_address | 0 | 2 | 0 | 2 |
| city_fallback | 0 | 0 | 90 | 90 |
| **total** | **280** | **197** | **118** | **595** |

- 505 venues (85%) have a venue-level point. They cover 2,194 of the 2,357 shows (93%).
- Point sources:
  - OpenStreetMap: 313.
  - Wikidata: 187.
  - Wikipedia combined with OSM or Wikidata: 5.
  - GeoNames city point: 90. Two of these, V0091 and V0505, are at the corrected towns (Kings Beach and Montego Bay).

## Steps

### 1. Normalize names

`geo_common.py` does this in four parts:

- **Typo fixes:** for example Niagra, Unversity, Tressider, Spreckles, Melk Weg and Herouville.
- **Abbreviations expanded:** UC campuses, UCLA, UIUC, MIT and S.U.N.Y.
- **Name split:** "Room, Building, Campus" names are split into a building-level core and a campus-level core. Matches at campus level are penalized.
- **Location-first names handled,** such as "Mount Tamalpais, Cushing Memorial Amphitheatre".

**The 7 shared names** (decision 6) each resolve to their own building:

| Name | Venues |
|---|---|
| Capitol Theatre | Port Chester; Passaic (demolished 1991) |
| Fox Theatre | St. Louis; Atlanta |
| Masonic Temple | Detroit; Portland, the Mark Building (low) |
| Music Hall | Boston, the Wang Theatre; Cincinnati |
| Stanley Theatre | Pittsburgh, now the Benedum Center; Jersey City |
| State Fair Coliseum | Detroit; Indianapolis |
| Veterans Memorial Auditorium | Santa Rosa; Columbus, demolished, left at city level |

**Renamed venues** are matched through their current names. Examples:

- Mosque → Altria Theater
- Kiel Opera House → Stifel Theatre
- Rosemont Horizon → Allstate Arena
- McGaw Hall → Welsh-Ryan Arena

**Same building under two venue IDs (10 pairs).** By Erika's decision D3, the IDs are not merged.

- V0105 Village Theater and V0128 Fillmore East
- V0106 Carousel Ballroom and V0132 Fillmore West
- V0166 The Ark and V0188 Boston Tea Party
- V0288 Academy of Music and V0389 The Palladium
- V0289 Empire Pool and V0575 Wembley Arena
- V0372 Capital Centre and V0589 USAir Arena
- V0075 Oakland Auditorium and V0530 Henry J. Kaiser Convention Center
- V0236 Cleveland Music Hall and V0320 Cleveland Public Hall
- V0325 Dallas Memorial Auditorium and V0437 Dallas Convention Center Arena
- V0073 The Hullabaloo and V0195 Aquarius Theater

**Charlotte Coliseum split (decision D1, fix G04).** `config/venue-splits.csv` moves the 1973, 1979 and 1984 shows to the new venue V0595 "Charlotte Coliseum (Independence Boulevard)". That is the original 1955 coliseum, now Bojangles Coliseum (Wikidata Q4938627, `high`). V0361 keeps the 9 shows from 1989 at the 1988 building (demolished 2007). `collect_candidates.load_venues()` applies the split, so every script sees 595 venues. V0595 is appended after V0594 so no other ID moves.

### 2. Sources and terms

| Source | License | Use |
|---|---|---|
| OpenStreetMap via Nominatim | ODbL 1.0, "© OpenStreetMap contributors" | Bounded search (±28 km box), free-form search only when the bounded search finds nothing, reverse lookup at Wikidata points |
| Wikidata | CC0 | Coordinates (P625), labels, aliases, state of use (demolished) |
| Wikipedia | CC BY-SA | Search with coordinates; article text read for addresses, renames and demolition dates (facts only, no text reused) |
| Internet Archive metadata | — | Venue strings by date, checked as hints; too noisy to use as aliases |
| GeoNames cities1000 | CC BY 4.0 | Existing city points, kept for fallbacks |

**Nominatim policy, followed throughout:**

- At most 1 request per second, measured from the start of each request.
- User-Agent `gd-touring-map-venue-geocoder/1.0 (...)`.
- No bulk downloads.
- Every response cached.

Overpass was not used. **Google and Mapbox were never called**, because their terms restrict storing results.

### 3. Assign points

`resolve_venues.py` picks one point per venue from the cached candidates:

- **Wikidata and OSM agree** within 0.5 km, or 1.5 km for parks, fairgrounds and tracks: `high`.
  - The OSM point is used for standing buildings.
  - The Wikidata point is used for demolished ones, because OSM at the site is usually the successor building.
- **Wikidata point confirmed by an OSM reverse lookup:** `high`.
- **One source only:** `medium`, or `low` if the name match is weak.
- **Disagreements:** left for review.

Two hand files then correct the automatic picks:

- **`config/venue-overrides.csv`** (181 venues): each row has a method (Wikidata item, Nominatim query, street address, coordinate, city fallback, or keep the automatic point with a new type), a note, and the page that supports it.
- **`config/demolition-review.csv`:** built from `demolition-evidence.csv`, which holds the demolition sentences from 423 venue Wikipedia articles. 45 venues are marked demolished or rebuilt on site. Plans to demolish are not counted.

Examples of wrong automatic matches that were caught by hand:

| Venue | Wrong match | Correct point |
|---|---|---|
| Fillmore West | A conference center 1.3 km away | The building itself |
| Boston Tea Party | The 1773 event | 15 Lansdowne St (moved there in 1969) |
| Electric Factory | The later 7th Street venue | 22nd and Arch |
| Harmon Gym | The demolished 1879 gym | Haas Pavilion |
| Grand Center | A college building | — |
| Roanoke Civic Center | A hotel named after it | — |
| Palais des Sports (Paris) | A bike-rental dock named after it | — |
| Polo Field, Speedway Meadows, Lindley Meadow | Golden Gate Park as a whole | Each specific site |

**Match type `campus_or_grounds` is new.** It is used for 25 venues placed at a campus, fairground, park or resort when the building is not mapped. Erika accepted it (decision D4). These points are published with `location_precision` "approximate", and the popup label is "Approximate location (campus or grounds)".

**City fixes (decision D2, fixes G01 to G03).** `config/city-fixes.csv` holds the corrected towns, which come from GeoNames. `resolve_venues.py` applies them after it picks each point, so the city name, the city point and the distance check use the right town:

- V0091 Kings Beach Bowl: Lake Tahoe becomes Kings Beach.
- V0268 Château d'Hérouville: becomes Hérouville-en-Vexin, Île-de-France.
- V0505 Bob Marley Performing Arts Center: Kingston becomes Montego Bay, Saint James Parish.

### 4. Validate

`validate_venues.py` runs two checks.

**Distance from the city point** (`validation-distance.csv`):

- Before the city fixes, 34 venues were more than 10 km from their city point. Three of them had the wrong city in the source data: the Château d'Hérouville city point, for example, was Hérouville-Saint-Clair in Normandy, 178 km away.
- After the fixes, 31 venues are more than 10 km away and none is more than 25 km away. All 31 are explained, as suburban sites under a metro-area city name such as Orchard Park, Wembley, Laguna Seca and Westwood.
- No automatic match was in the wrong city once the city check was added. The verdicts are in `config/distance-verdicts.csv`.

**Spot check against a second source** (`spot-check.csv`, verdicts in `config/spot-check-verdicts.csv`):

- 40 venues, stratified by decade: 1960s 10, 1970s 12, 1980s 10, 1990s 8. Half are each decade's most-played venues and half are spread across the rest.
- The second source is OSM for Wikidata points, and Wikidata or an OSM reverse lookup for OSM points.
- Adding V0595 moved five venues in and out of the stepped half of the sample. The five new ones (V0236, V0454, V0481, V0512, V0517) were checked by hand, and all five match.
- Where the automatic second source picked an unrelated feature, I looked up the successor building or address by hand. Examples are the Spectrum (now Xfinity Live), Fillmore East (105 Second Ave) and Boston Garden (TD Garden).

| Verdict | Count | Venues |
|---|---|---|
| Match | **37 of 40** | — |
| Park or grounds point only | 2 | Central Park; Cal Expo Amphitheatre |
| No second source | 1 | Dijon, Parc des Expositions |

One data error found along the way: the Wikipedia and Wikidata coordinate for Legend Valley (Q6517751) is 6° of longitude off and lands in Illinois.

`shared-points.csv` lists the 11 coordinates used by more than one venue. Nine are the building pairs listed above. The other two are the San Francisco State campus point (3 venues) and the San Mateo County fairgrounds point (2 venues).

### 5. Review list

`build_review_list.py` writes `review-list.csv`: 152 venues, one row each, with the question, the evidence and the source.

- Each row has a `status`. It is "decided" when Erika's decisions in `config/review-decisions.csv` close every reason for the venue, and "open" otherwise.
- `open_reasons` lists what is still open, and `decision` gives the decision text.
- Open rows come first, sorted by priority and then by number of shows.

**Decided: 34 venues.** Erika decided these on 2026-11-30:

- D1: split Charlotte Coliseum (V0361 and V0595).
- D2: fix the city fields of V0091, V0268 and V0505.
- D3: keep the shared-point groups and the 10 same-building pairs as separate venues.
- D4: accept the campus and grounds points.
- D5: keep the two Compton Terrace venues, Tempe (V0460) and Chandler (V0548), and keep the private residence (V0025) at the Marin County point.

**Open: 118 venues, none at priority 1.**

- Priority 2 (29 venues): the 28 low-confidence venue-level points, which include V0548 Compton Terrace in Chandler, and the 3 spot checks that were not confirmed.
- Priority 3 (89 venues): city fallbacks, including V0091 and V0505 at their corrected towns. These are mostly small 1965–1970 clubs, halls and parties with no open-data record. Any address Erika has would let us place them.

### 6. Publish (decision D6)

`publish_venue_points.py` writes the published files from `data/shows-clean.csv`, `data/venues.csv` and `venue-geocodes.csv`, with the split and the city fixes applied. The two published files keep every original column in the same order:

- `lat` and `lon` are the venue points.
- `geocode_confidence` is the venue-level confidence. The values stay high, medium and low. The 1966-06-12 private residence keeps medium, as in decision 12.
- `geocode_method` is the match type, and `geocode_note` is the venue note.
- For the corrected towns, `city`, `state_region`, `geoname_id` and `geoname_name` change.
- For the three Charlotte shows, `venue_id` and `venue` change.
- `cleaning_fixes` gains G01 to G04.

Four columns are appended:

| Column | Contents |
|---|---|
| `geocode_source` | The source of the point |
| `geocode_source_url` | The OSM object, Wikidata item or GeoNames page |
| `location_precision` | building, site, address, approximate, city, or county (the private residence only) |
| `location_label` | The popup text, for example "Approximate location (campus or grounds)" |

Shows by precision: building 1,552, site 566, approximate 55, address 21, city 162, county 1.

`city-level-points-audit.csv` has one row per show. It keeps the source city and point, the source geocode columns, the corrected city point, the venue point and the distances between them. It is internal and not for publication.

### 7. Miles (information only)

`miles_sensitivity.py` reruns the totals of `src/estimate_miles.py` in memory. It compares the city-level points in `data/shows-clean.csv` with `out/published-shows-clean.csv`. The module is imported read-only and nothing there is written. The committed `miles-sensitivity.json` is from that run; `src/estimate_miles.py` was then rerun on the installed points (decision 34). Results are in `miles-sensitivity.json`.

| | City-level | Published venue-level | Change |
|---|---|---|---|
| Central | 849,225 | 849,498 | +273 (+0.03%) |
| Low | 804,967 | 805,198 | +231 |
| High | 1,034,193 | 1,034,792 | +599 |

Of the +273 central miles, 43 come from the three city fixes alone. The rest comes from venues moving within their metro areas: 87 same-city legs are no longer zero. The published "about 850,000" stands.

## How to rebuild

Needs Python 3 with `pandas` and `requests`. Run every command from this folder (`data/build/geocoding/`).

**Order.** `data/build/build_dataset.py` writes the city-level `data/shows-clean.csv`, `venues.csv` and `cleaning-log.csv`, which is what these scripts read. Rerunning it overwrites the venue points, the four location columns, the Charlotte split and the G rows, so run it first, then `data/build/build_setlists.py`, then the steps below, ending with `publish_venue_points.py --install`.

```
python3 collect_candidates.py wiki        # Wikipedia and Wikidata candidates (cached)
python3 collect_candidates.py nominatim   # Nominatim bounded searches, 1 request/s (cached)
python3 collect_candidates.py manual      # lookups named in config/venue-overrides.csv (cached)
python3 resolve_venues.py                 # venue-geocodes.csv, auto-candidates.csv
python3 demolition_check.py               # demolition-evidence.csv (git-ignored; input to config/demolition-review.csv)
python3 resolve_venues.py                 # again, so demolition verdicts for newly matched items apply
python3 validate_venues.py                # validation-distance.csv, shared-points.csv, spot-check.csv
python3 build_review_list.py              # review-list.csv
python3 publish_venue_points.py           # out/published-shows-clean.csv, out/published-venues.csv, out/city-level-points-audit.csv
python3 miles_sensitivity.py              # miles-sensitivity.json (needs the city-level data/ still in place)
python3 publish_venue_points.py --install # copies out/ into data/ and replaces the G rows of data/cleaning-log.csv
cd ../../.. && python3 src/estimate_miles.py && python3 src/build_page.py
```

`publish_venue_points.py` refuses to run on `data/` files that already carry `location_label`. The committed `venue-geocodes.csv` is enough for the publish step on its own: with the city-level `data/` files it reproduces `data/shows-clean.csv`, `data/venues.csv` and the G rows byte for byte, with no network and no cache.

**The API cache is not in the repository.** It is 33 MB gzipped; the Wikidata file alone is 32 MB, far over the size limit for committed files. Without it, the collection steps fetch every lookup again from Wikipedia, Wikidata and Nominatim (about 1 request per second for Nominatim, so a full run takes hours), and the live services may have changed since 2026-11-30, so the points can differ. To rerun offline, point `GEO_CACHE_DIR` at a folder holding the original `*.jsonl.gz` files (kept in the project store, not in git). With that cache, `resolve_venues.py` reproduces `venue-geocodes.csv` apart from the `checked_date` column. New responses are cached to `cache/<source>.jsonl` (git-ignored).

- **Fetching missing lookups:** use `--online` with `resolve_venues.py` or `validate_venues.py`.
- **Hand lookups:** `research.py` and `research_batch.py` are the cached helpers used to check each override against a cited page.

## Files

| File | Contents |
|---|---|
| `venue-geocodes.csv` | One row per venue. Required columns: venue_id, venue, city, state, country, lat, lon, match_type, confidence, source, source_url, note, checked_date. Audit columns: shows, city_lat, city_lon, dist_city_km, wikidata_id, osm_id, method |
| `review-list.csv` | 152 venues, with status (decided or open), priority, reasons, decision, question, evidence and source |
| `spot-check.csv` | 40-venue hand check against a second source (results kept here; the page no longer quotes them, decision 36) |
| `validation-distance.csv` | Venues more than 10 km from their city point, with verdicts |
| `shared-points.csv` | Coordinates shared by more than one venue id |
| `auto-candidates.csv` | Best automatic Wikidata, OSM and reverse-lookup candidate per venue, with scores |
| `demolition-evidence.csv` | Not committed (git-ignored): demolition sentences quoted from each matched venue's Wikipedia article (CC BY-SA). `demolition_check.py` regenerates it; the verdicts are in `config/demolition-review.csv` |
| `miles-sensitivity.json` | Step 7 numbers |
| `config/*.csv` | Hand inputs: venue-overrides, venue-splits, city-fixes, demolition-review, distance-verdicts, spot-check-verdicts, review-decisions (Erika's decisions D1 to D6), cleaning-log-rows (G01 to G04, 17 rows) |
| `*.py` | `geo_common`, `collect_candidates`, `resolve_venues`, `demolition_check`, `validate_venues`, `build_review_list`, `publish_venue_points`, `miles_sensitivity`, `research`, `research_batch` |
| `out/`, `cache/` | Git-ignored: publish output (including the internal city-level audit file) and the API cache |

## Attribution (required, decision D6)

The page credits OpenStreetMap contributors (ODbL), Wikidata and GeoNames; `LICENSE-DATA.md` offers `data/shows-clean.csv` and `data/venues.csv` under the ODbL (decision 35).

- **OpenStreetMap:** "Venue locations (c) OpenStreetMap contributors, available under the Open Database License (openstreetmap.org/copyright)." The `geocode_source_url` column gives the OSM object for each point.
- **Wikidata:** CC0. No credit is required, but a credit is courteous.
- **Wikipedia:** cited in the notes for facts only.
- **GeoNames:** keep the CC BY 4.0 credit for the city points.

A table of OSM-derived points is a derived database under ODbL. If it is published as a downloadable file, that file must stay under ODbL.
