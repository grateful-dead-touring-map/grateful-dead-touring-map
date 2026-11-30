# Dataset build: decision log

Public-sources-only rebuild of the Grateful Dead touring dataset. AI-assisted workflow: an AI coding agent proposed rules, ran scripts and checked results; each rule below is a config file or a line in `build_dataset.py` so it can be re-run and reviewed.

## How to rebuild

```
python3 fetch_archive_org.py          # only if ../archive-org-gd-items-raw.csv is missing
python3 build_dataset.py              # clones gdshowsdb and downloads GeoNames into /tmp/gd-build-cache
```

Needs `pandas`, `pyyaml`, `requests`. Outputs land in the parent `data/` folder. The reconciliation scripts and files from the earlier feasibility study (`recon_user_vs_gdshowsdb.py`, `keyboardist_era_rule.py`, `recon-*.csv`) are kept for the record but are not inputs to this build.

## Files

| File | Purpose |
|---|---|
| `build_dataset.py` | Main build: parse gdshowsdb, clean, venue IDs, keyboardists, geocode, write outputs |
| `fetch_archive_org.py` | Download archive.org collection metadata (date cross-check) |
| `config/cleaning-fixes.csv` | Encoding and typo fixes (value-for-value) |
| `config/keyboardist-eras.csv` | Member start/end dates and sources |
| `config/keyboardist-hornsby-absences.csv` | Dates inside Hornsby's tenure when he did not play |
| `config/keyboardist-guests.csv` | Documented guest keyboardists by date |
| `config/geocode-aliases.csv` | Manual city-to-GeoNames-id overrides |
| `config/show-overrides.csv` | User-approved show-level edits (venue, city, geocode confidence, notes, claim tags) applied by `build_dataset.py` |
| `config/incomplete-shows-evidence.csv` | Hand-researched evidence and proposed handling for unknown/incomplete shows |
| `refresh_incomplete_shows.py` | Rebuilds `gdshowsdb-incomplete-shows.csv` from the evidence file without touching `shows-clean.csv` |

## Decisions (2026-11-28)

1. **Master source.** gdshowsdb (github.com/jefmsmit/gdshowsdb, MIT, commit `2ccd86c1f0db284ed1f3967df17f8defc80a387e`), 2,358 shows in the source (2,357 published after decision 13). One row per show; keys with a numeric suffix (`1970/02/13/1`) become `show_seq` 1. Nothing is deduplicated. `show_id` is `date_seq`.
2. **archive.org** is used only as a cross-check: `archive_org_recordings` per date, and `archive-org-dates-not-in-gdshowsdb.csv` listing IA dates gdshowsdb does not have (135; 40 are first-of-month placeholders, others studio sessions or `various`). It is not used to change any date.
3. **Encoding damage and typos** are fixed value-for-value from `config/cleaning-fixes.csv` and logged per show in `cleaning-log.csv` (32 field edits): Café au Go-Go (16), Zénith Paris (2), Daniel-Meyer Coliseum, Walter Köbel Halle, Rüsselsheim, Oakand to Oakland (5), Glen Falls to Glens Falls (4), Niagra Falls to Niagara Falls, Dekalb to DeKalb. Other spellings are left as the source has them (for example Foxboro, Herouville, Dusseldorf, Newcastle) and handled at geocoding time through GeoNames alternate names.
4. **Place fields.** Kept: venue, city, US state. Added: `state_region` (full US state name; UK nation from the source; other countries from GeoNames admin1), `country_name` (England and Scotland become United Kingdom), `country_code`. `region_source` is not in the final file, but non-US regions come from GeoNames admin1 because gdshowsdb gives none.
5. **Unknown values are kept, not guessed.** The two `Unknown` venues and the one missing city stay as in the source and are flagged in `data_flags`; `gdshowsdb-incomplete-shows.csv` lists them with evidence and candidate fixes, none applied. (Superseded in part: decisions 12 and 13 later resolved 1966-06-12 and dropped 1969-02-03.)
6. **Venue IDs.** `venue_id` (`V0001`...) is one per distinct (venue, city, US state or country), numbered by first show date. Same-named venues in different cities get different IDs (7 venue names are shared by several cities, covering 79 shows: Capitol Theatre, Fox Theatre, Masonic Temple, Music Hall, Stanley Theatre, State Fair Coliseum and Veterans Memorial Auditorium; for example Capitol Theatre in Port Chester and Passaic. An eighth shared name, the placeholder "Unknown", disappeared once 1966-06-12 was relabeled and the 1969-02-03 row was dropped, decisions 12 and 13). Near-duplicate spellings inside one city were checked (4 pairs) and are different venues, so nothing is merged.
7. **Keyboardist, era rule from dates only** (`config/keyboardist-eras.csv`). `keyboardist` lists the regular members for the date, joined with ` & `, in start order.
   - Pigpen: through 1972-06-17, his last show.
   - Tom Constanten: 1968-11-23 (first show as full-time member, Athens OH) through 1970-01-31 (last, New Orleans). Sit-ins on 1968-03-11, 1968-10-19 and 1971-04-28 are guests, not members.
   - Pigpen and Keith overlap: Keith Godchaux from 1971-10-19 (first gdshowsdb date for the era) to 1979-02-17. Dates 1971-10-19 to 1972-06-17 are labeled `Pigpen & Keith Godchaux` (61 shows).
   - Brent Mydland: 1979-04-22 to 1990-07-23.
   - Vince Welnick: from 1990-09-07, the first show after Brent. Bruce Hornsby joins as a regular member on 1990-09-15 through 1992-03-24, except 22 dates where public performance histories say he did not play (`keyboardist-hornsby-absences.csv`); on those dates only Vince is listed.
   - Guests go in a separate column `keyboardist_guests`: Ned Lagin 32 shows (1970-11-05 through 1974-10-20, from GratefulDB's Ned Lagin page cross-checked with NedBase), Tom Constanten 3, Bruce Hornsby 15 (sit-ins in 1988-1990 and 1992-1995). Guests do not change `keyboardist`. This list covers only documented guest keyboardists; other guests are not captured.
   - `keyboardist_note` marks first and last show of each era in the dataset and Hornsby absences.
8. **Geocoding.** City-level only, from GeoNames (CC BY 4.0), first match wins:
   1. manual alias to a specific GeoNames id (4 places);
   2. cities1000 by name or ASCII name within the state (US), UK nation, or country (`high` if one candidate, `medium` if several and the largest population was taken);
   3. cities1000 alternate names (`medium`; for example New York = New York City, Frankfurt = Frankfurt am Main);
   4. cities500 by name (`high` or `medium`);
   5. the full country GeoNames dump (US, CA, GB, DE, FR) for places too small for cities500, `medium` for a single populated-place match and `low` for county or other features.
   After the first run, one alternate-name hit (Bethel NY matched Baldwin NY) and one gazetteer hit (Maple, Ontario matched Maple, Alberta) were wrong; they were replaced with manual aliases. All other non-`high` rows were reviewed by eye. Lat/long are city centroids, not venue locations, and the `geocode_confidence`, `geocode_method`, `geoname_id` and `geocode_note` columns say how each one was found.
9. **Archive.org-only dates and shows without setlists** are not added or dropped. 282 gdshowsdb shows have no setlist (`has_setlist` false).

## Review of the two incomplete shows (2026-11-28, pending user confirmation)

`shows-clean.csv` is unchanged. Evidence and proposed handling are in `config/incomplete-shows-evidence.csv` and `../gdshowsdb-incomplete-shows.csv`; the source-by-source review is in `internal/incomplete-shows-evidence-review.md`. The user's pasted summaries were treated as unverified and every claim was checked against the pages named there.

10. **1966-06-12 (Unknown venue, no city): keep as a show and relabel after confirmation.** JerryBase, the Deadessays 1966 Show List, DeadGraph and TourWrangler all list a show that Sunday at an unidentified private residence or mansion in Marin County, tied to the pre-conference party for the June 1966 LSD conference; the Don Lattin excerpt (Cal Alumni) describes the party but gives no date and no names. Proposed row: venue "Private residence (LSD conference pre-party)", city "Marin County", CA, county-level geocode, keyboardist Pigpen by the era rule. Confidence medium for existence, date and county; low for lineup (JerryBase's list is its standard roster, no source names the players). The "UCSF" wording and the June 13-18 dates come from a single hedged hooterollin note, and a law-review footnote places the conference at the UC Extension Center in San Francisco, so the dataset will not repeat "UCSF." gdshowsdb has no other name for this date. No link to Rancho Olompali or any other named Marin venue is supported.
11. **1969-02-03 (Unknown venue, Lincoln NE): keep as disputed and exclude from default counts and the map; do not merge into 1969-02-04.** The only support is a second-hand recollection (an Omaha correspondent's email in 2013, relayed on Lost Live Dead and quoted by JerryBase) that the KOWH-promoted Omaha concert had a Lincoln companion the night before; the same text gives the Omaha date as "Feb 4th or 5th." Against it: Deadessays 1969 Show List has no 2/3, JerryBase notes "Deadbase Corrections says no show" and no GDA gig-income entry, a 2017 check of the Daily Nebraskan (Lincoln) found nothing and its reviewer traveled to Omaha, and no setlist, tape, poster or ad exists. The "Guthrie Theater, Minneapolis" listing is a rejected misdating of 2/2. The 1969-02-04 Omaha show is solid (tapes, Omaha World-Herald review of 5 Feb 1969, JerryBase, GratefulDB and Deadessays); 1969-02-05 is a separate Kansas City show, not an Omaha duplicate. Confidence that 2/3 was not a real show: medium. If the user prefers, the row can be dropped; it should not be given an invented venue.

12. **1966-06-12 applied (2026-11-28, user decision).** The user decided to keep the show as a private show timed around a local LSD conference. `config/show-overrides.csv` (O01) sets venue "Private residence (LSD conference pre-party)" and city "Marin County" (before venue IDs and geocoding, so V0025 is relabeled and no other ID moves), then sets geocode confidence to medium for this show only (county centroid from the existing Marin County GeoNames match, whose city-level lookup entry stays low so 1966-10-08 Mount Tamalpais is unchanged), flags `private_show;secondary_sources_only;lineup_low_confidence`, keyboardist note (Pigpen by the era rule, lineup low confidence), the user's note in the new `show_note` column and the review's claim tags in the new `claim_tags` column. `shows-clean.csv` was rebuilt with `build_dataset.py`: still 2,358 rows, 29 columns (two new), and a diff against the previous file shows only this row changed. `venues.csv` changed for V0025 only, `cleaning-log.csv` gained two rows (34 total), and `gdshowsdb-incomplete-shows.csv` was regenerated (1966-06-12 now marked resolved). 1969-02-03 was not touched and still awaits the user's decision.

13. **1969-02-03 dropped (2026-11-28, user decision).** The user decided to skip this row: gdshowsdb's `1969/02/03 Unknown, Lincoln, NE` has no confirmed record of a show (evidence in decision 11). It is removed from `shows-clean.csv`, `venues.csv` (its single-show venue V0150 disappears) and every count; it is no longer published as disputed. Implemented as override O02 (stage `drop`) in `config/show-overrides.csv`, applied by `apply_drops()` in `build_dataset.py` before venue ids are assigned, so ids stay contiguous: every later venue id shifts down by one (V0151 became V0150, and so on). Logged in `cleaning-log.csv` (row `1969-02-03_0`, field `(row)`, fix_id O02). The file was rebuilt with the pinned gdshowsdb commit; a column-by-column diff against the previous file shows only that row removed and `venue_id` renumbered. Result: **2,357 rows**, 2,297 distinct dates, 594 venues, 35 cleaning-log rows, geocode confidence high 2,082 / medium 271 / low 4. `gdshowsdb-incomplete-shows.csv` now lists only 1966-06-12 (resolved). The evidence row for 1969-02-03 stays in `config/incomplete-shows-evidence.csv` for the record and is not used by the build.

## Open items

- No unresolved incomplete shows remain: 1966-06-12 is resolved (decision 12) and 1969-02-03 was dropped (decision 13).
- Venue-level geocoding (Nominatim) is deliberately not done.
