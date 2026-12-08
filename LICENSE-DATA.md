# Data and content license

## What this covers

Unless stated otherwise below, the following are licensed under the
[Creative Commons Attribution 4.0 International license (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/legalcode):

- the derived dataset and logs in `data/` (`cleaning-log.csv`, `travel-legs.csv`, `travel-summary.json`, `geocode-city-lookup.csv`, `gdshowsdb-incomplete-shows.csv`, `setlist-entries.csv`, `songs.csv`, `recordings.csv`, `setlist-summary.json`, `data/build/config/*.csv`, `data/build/decision-log.md`, `data/build/setlist-spot-check.csv`, `data/landmarks.csv`, `data/notes.csv`, `data/images.csv`, `data/poster-links.csv`) and `docs/assets/setlists.json`;
- the text, tables and figures of the case-study page (`docs/index.html`) and `README.md`.

You may share and adapt this material for any purpose, including commercially, as long as you give appropriate credit, link to the license and indicate if changes were made.

## Venue-location data: ODbL

`data/shows-clean.csv` and `data/venues.csv` carry venue-level coordinates (`lat`, `lon`) and the columns `geocode_source`, `geocode_source_url`, `location_precision` and `location_label`. Most of those points are derived from [OpenStreetMap](https://www.openstreetmap.org/copyright) (Nominatim), so these two files are a derived database and are offered under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/), not CC BY 4.0. If you reuse or redistribute the venue points, keep the notice "Contains information from OpenStreetMap contributors, available under the ODbL" and offer your adapted version under the ODbL too. The page and the map itself (a produced work) credit "(c) OpenStreetMap contributors" with a link to the copyright page. The other columns in those two files (the show list from gdshowsdb, MIT; GeoNames ids and names, CC BY 4.0) keep the terms in the table below. Points taken from Wikidata are CC0. The same applies to the result files in `data/build/geocoding/` that carry venue points (`venue-geocodes.csv`, `auto-candidates.csv`, `review-list.csv`, `spot-check.csv`, `validation-distance.csv`, `shared-points.csv`) and to `data/build/geocoding/config/venue-overrides.csv`. Short quotations in their evidence columns come from Wikipedia (CC BY-SA); the source column names the page. This is a plain-language statement of how the files are offered, not legal advice.

Suggested attribution:

> "Grateful Dead touring map: a data-cleanup case study," derived from gdshowsdb (MIT), GeoNames (CC BY 4.0) and OpenStreetMap contributors (ODbL, for venue locations). Licensed under CC BY 4.0, except the venue-location data (ODbL). https://github.com/grateful-dead-touring-map/grateful-dead-touring-map

The code (`src/`, `data/build/*.py`, `data/build/geocoding/*.py`) is licensed separately under the MIT license in `LICENSE`.

## Upstream material and its terms

| Material | Source | Terms |
|---|---|---|
| Show list (`data/gdshowsdb-shows.csv` and the show, venue and city facts in the derived files) | [gdshowsdb](https://github.com/jefmsmit/gdshowsdb), Copyright (c) 2013 Jeff Smith | MIT license. The copyright notice and permission notice must be kept with copies of the substantial portions: see below |
| City points (venues not located), GeoNames ids, region names | [GeoNames](https://www.geonames.org/) | CC BY 4.0. Attribution: "GeoNames, https://www.geonames.org/, CC BY 4.0" |
| Venue points (`lat`, `lon`, `geocode_source_url`, `location_*` in `data/shows-clean.csv` and `data/venues.csv`) | [OpenStreetMap](https://www.openstreetmap.org/copyright) through Nominatim, within its usage policy (about 313 venues, plus 5 combined with Wikipedia or Wikidata) | ODbL 1.0, "(c) OpenStreetMap contributors". Share-alike applies to the database (see above) |
| Venue points from Wikidata (about 187 venues); Wikipedia facts (addresses, renames, demolition dates) | [Wikidata](https://www.wikidata.org/), [Wikipedia](https://www.wikipedia.org/) | Wikidata CC0 (credit given as a courtesy). Wikipedia CC BY-SA: facts only, no text reused |
| Setlists (`data/setlist-entries.csv`, `docs/assets/setlists.json`) | gdshowsdb (song lists per show), normalized by `data/build/config/song-name-map.csv` | MIT license, same notice as the show list (below) |
| Recording links and counts per date (`data/recordings.csv`, `archive_org_recordings`, `data/archive-org-*.csv`) | Internet Archive Grateful Dead collection metadata (identifier, date, title, download and rating counts) | Metadata and links only; no recordings or recording content are included, embedded or hosted. The recordings remain under the Archive's and uploaders' terms |
| Landmark labels and notes (`data/landmarks.csv`, `data/notes.csv`) | Facts from [dead.net](https://www.dead.net/) (the band's own archive), [JerryBase](https://jerrybase.com/), the [Library of Congress](https://www.loc.gov/programs/national-recording-preservation-board/recording-registry/), The New York Times archive, [Deadsources](http://deadsources.blogspot.com/) transcriptions of period press, Relix, JamBase, BBC, NBC News and Wikipedia (CC BY-SA, facts only) | The rows state facts in the project's own words, with at most one short quotation (25 words or fewer) per note, and link to each source page. No page text, setlist database or image is copied; every source stays under its own terms. The two CSV files are CC BY 4.0 |
| Placeholder show poster (`src/placeholder-poster.js` and its output, including `docs/assets/placeholder/placeholder-poster-1977-05-08_0.svg`) | Original artwork made for this project; not traced from or based on any band artwork | CC0 1.0 public domain dedication (`docs/assets/placeholder/LICENSE.txt`). Reserved use: show cards only (see the README style notes) |
| Poster pages and thumbnails (`data/poster-links.csv`: page links and `thumb_url`) | [Deadlists poster archive](https://www.deadlists.com/posters/), [Internet Archive (California Revealed)](https://archive.org/), [Grateful Dead Archive Online (UC Santa Cruz)](https://www.gdao.org/) | Links only. No poster image from these sources is copied or hosted here; the visitor's browser loads each thumbnail from the source, and every poster belongs to its owner. The CSV lists addresses (facts), not the images. Duke University Archives on Flickr is linked as a page only (no thumbnail) |
| Hosted posters, ticket images, a photo and a clipping (`docs/assets/posters/*.svg`, 13 SVG wrappers around resized JPEGs, 16 shows; the rights statement, license and SHA-256 of each are in `data/build/config/hosted-posters.csv`): five ticket photographs from Wikimedia Commons (CC BY-SA 3.0 by Waynomo; CC BY-SA 4.0 by Marty Aligata, two files; CC BY 2.0 by kansasphoto, two files; the license is the photographer's, not the ticket design's) and five posters from [Grateful Dead Archive Online](https://www.gdao.org/) (UC Santa Cruz Library statement: "We believe this work is in the public domain and not protected by copyright"; a statement of belief, not a license), a concert photo at Red Rocks on 1987-08-11 by mark l. knowles (Wikimedia Commons, CC BY-SA 3.0; the Commons page carries a personality-rights template) and a 1968-11-19 Oregon State Daily Barometer clipping on the Internet Archive (Public Domain Mark declared by the uploader, not by the newspaper; rights uncertain and labeled on the card). The Mantra-Rock Dance poster: "1967 Mantra-Rock Dance Avalon poster.jpg" by Harvey W. Cohen, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:1967_Mantra-Rock_Dance_Avalon_poster.jpg) (featured picture) | CC BY-SA 3.0 ([legal code](https://creativecommons.org/licenses/by-sa/3.0/legalcode)); rights confirmed by Commons VRT ticket 2011010610000984. Resized to 483 x 800 px and recompressed as JPEG and embedded in an SVG file; the credit line on the card names author and license. ShareAlike applies to this file and adaptations of it, not to the rest of the repository |
| Leaflet | Vladimir Agafonkin and contributors | BSD-2-Clause (`docs/assets/vendor/leaflet/LICENSE`) |
| Basemap tiles (loaded from the provider, not stored here) | OpenStreetMap standard tile server; (c) OpenStreetMap contributors | Map data under the [ODbL](https://www.openstreetmap.org/copyright); tile server under the [OSMF tile usage policy](https://operations.osmfoundation.org/policies/tiles/); attribution shown on the map |

### gdshowsdb MIT notice

```
Copyright (c) 2013 Jeff Smith

MIT License

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Not covered

The 848 hosted tickets, ads and programs from fan archives (`data/build/config/hosted-substitutes.csv`) carry no license from their sources; they belong to their owners, are shown as labeled, credited and linked previews, and are not covered by this license either.

The posters themselves are not covered by this license: linked posters and thumbnails stay with their owners, and each hosted file keeps its own terms (CC BY-SA files stay ShareAlike; the GDAO posters rest on the library's public-domain statement; the Barometer clipping rests on its uploader's public-domain mark). The CC0 dedication of the placeholder poster does not extend to any band name, wordmark or logo. The band name, the wordmark lettering (`docs/assets/IMG_1625.png`) and the Steal Your Face logo (`docs/assets/steal-your-face-*.png`) belong to their respective owners, are used only to identify the subject, and are not licensed under CC BY 4.0. This is an unofficial fan project, not affiliated with or endorsed by the Grateful Dead or its rights holders.
