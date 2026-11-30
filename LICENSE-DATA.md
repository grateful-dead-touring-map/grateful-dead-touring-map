# Data and content license

## What this covers

Unless stated otherwise below, the following are licensed under the
[Creative Commons Attribution 4.0 International license (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/legalcode):

- the derived dataset and logs in `data/` (`shows-clean.csv`, `venues.csv`, `cleaning-log.csv`, `travel-legs.csv`, `travel-summary.json`, `geocode-city-lookup.csv`, `gdshowsdb-incomplete-shows.csv`, `setlist-entries.csv`, `songs.csv`, `recordings.csv`, `setlist-summary.json`, `data/build/config/*.csv`, `data/build/decision-log.md`, `data/build/setlist-spot-check.csv`) and `docs/assets/setlists.json`;
- the text, tables and figures of the case-study page (`docs/index.html`) and `README.md`.

You may share and adapt this material for any purpose, including commercially, as long as you give appropriate credit, link to the license and indicate if changes were made.

Suggested attribution:

> "Grateful Dead touring map: a data-cleanup case study," derived from gdshowsdb (MIT) and GeoNames (CC BY 4.0). Licensed under CC BY 4.0. https://github.com/grateful-dead-touring-map/grateful-dead-touring-map

The code (`src/`, `data/build/*.py`) is licensed separately under the MIT license in `LICENSE`.

## Upstream material and its terms

| Material | Source | Terms |
|---|---|---|
| Show list (`data/gdshowsdb-shows.csv` and the show, venue and city facts in the derived files) | [gdshowsdb](https://github.com/jefmsmit/gdshowsdb), Copyright (c) 2013 Jeff Smith | MIT license. The copyright notice and permission notice must be kept with copies of the substantial portions: see below |
| City coordinates, GeoNames ids, region names | [GeoNames](https://www.geonames.org/) | CC BY 4.0. Attribution: "GeoNames, https://www.geonames.org/, CC BY 4.0" |
| Setlists (`data/setlist-entries.csv`, `docs/assets/setlists.json`) | gdshowsdb (song lists per show), normalized by `data/build/config/song-name-map.csv` | MIT license, same notice as the show list (below) |
| Recording links and counts per date (`data/recordings.csv`, `archive_org_recordings`, `data/archive-org-*.csv`) | Internet Archive Grateful Dead collection metadata (identifier, date, title, download and rating counts) | Metadata and links only; no recordings or recording content are included, embedded or hosted. The recordings remain under the Archive's and uploaders' terms |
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

The band name, the wordmark lettering (`docs/assets/IMG_1625.png`) and the Steal Your Face logo (`docs/assets/steal-your-face-*.png`) belong to their respective owners, are used only to identify the subject, and are not licensed under CC BY 4.0. This is an unofficial fan project, not affiliated with or endorsed by the Grateful Dead or its rights holders.
