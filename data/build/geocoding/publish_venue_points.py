#!/usr/bin/env python3
"""Step 6: write the published data with the venue-level points (decision D6).

  python3 publish_venue_points.py            # write out/ only; run after resolve_venues.py
  python3 publish_venue_points.py --install  # also copy the results into data/ and add the G rows

Reads the CITY-LEVEL data/shows-clean.csv and data/venues.csv (as written by data/build/build_dataset.py)
and venue-geocodes.csv, and applies the venue splits (config/venue-splits.csv) and city fixes
(config/city-fixes.csv). It refuses to run on files that already carry location_label. Writes to out/
(git-ignored):

  out/published-shows-clean.csv data/shows-clean.csv columns; lat and lon are the venue points, the geocode
                                columns describe them; four columns appended (see EXTRA)
  published-venues.csv          data/venues.csv columns, same rules, one row per venue after the split
  city-level-points-audit.csv   internal only: the city-level points and geocode columns they replace

Confidence keeps the three values the page already reads (high, medium, low). The 1966-06-12 private
residence keeps medium at the Marin County point (decision 12, confirmed as D5).
"""
import csv
import os

from collect_candidates import load_splits, load_venues, show_venue_ids
import shutil
import sys

import pandas as pd

from geo_common import CONFIG, DATA, HERE, OUT, haversine_km

EXTRA = ["geocode_source", "geocode_source_url", "location_precision", "location_label"]
PRECISION = {
    "exact_building": ("building", "Venue location"),
    "building_site": ("site", "Venue site (building since demolished or rebuilt)"),
    "street_address": ("address", "Street address of the venue"),
    "campus_or_grounds": ("approximate", "Approximate location (campus or grounds)"),
    "city_fallback": ("city", "City-level location (venue not located)"),
}
PRIVATE = {"V0025": ("medium", "county", "County-level location (private residence, no address published)")}


def load(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write(path, rows, fields):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)


def venue_fields(g):
    precision, label = PRECISION[g["match_type"]]
    confidence = g["confidence"]
    if g["venue_id"] in PRIVATE:
        confidence, precision, label = PRIVATE[g["venue_id"]]
    return dict(lat=g["lat"], lon=g["lon"], geocode_confidence=confidence, geocode_source=g["source"],
                geocode_source_url=g["source_url"], location_precision=precision, location_label=label)


def install_log_rows():
    """Replace the G rows of data/cleaning-log.csv with config/cleaning-log-rows.csv (idempotent), keeping F, O, G, S order."""
    path = os.path.join(DATA, "cleaning-log.csv")
    log = pd.read_csv(path, dtype=str, keep_default_na=False)
    g = pd.read_csv(os.path.join(CONFIG, "cleaning-log-rows.csv"), dtype=str, keep_default_na=False)
    log = log[~log.fix_id.str.startswith("G")]
    is_s = log.fix_id.str.startswith("S")
    pd.concat([log[~is_s], g, log[is_s]], ignore_index=True).to_csv(path, index=False, encoding="utf-8")
    return len(g)


def main():
    install = "--install" in sys.argv
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(DATA, "shows-clean.csv"), encoding="utf-8") as f:
        if "location_label" in (csv.DictReader(f).fieldnames or []):
            raise SystemExit("data/shows-clean.csv already has the venue-level columns; run data/build/build_dataset.py first.")
    geo = {g["venue_id"]: g for g in load(os.path.join(HERE, "venue-geocodes.csv"))}
    fixes = {f["venue_id"]: f for f in load(os.path.join(CONFIG, "city-fixes.csv"))}
    split_name = {s["venue_id"]: s for s in load_splits()}
    shows = load(os.path.join(DATA, "shows-clean.csv"))
    show_fields = list(shows[0].keys())
    vid_of = show_venue_ids(shows)

    published, audit = [], []
    for s in shows:
        vid = vid_of[s["show_id"]]
        g, fx, sp = geo[vid], fixes.get(vid), split_name.get(vid)
        p = dict(s, venue_id=vid, **venue_fields(g), geocode_method=g["match_type"], geocode_note=g["note"])
        fix_ids = [x for x in s["cleaning_fixes"].split(";") if x]
        city_lat, city_lon = s["lat"], s["lon"]
        if sp:
            p["venue"] = sp["venue"]
            fix_ids.append(sp["fix_id"])
        if fx:
            p.update(city=fx["city_new"], state_region=fx["state_region_new"], geoname_id=fx["geoname_id"],
                     geoname_name=fx["geoname_name"])
            city_lat, city_lon = fx["lat"], fx["lon"]
            fix_ids.append(fx["fix_id"])
        p["cleaning_fixes"] = ";".join(fix_ids)
        published.append(p)
        audit.append(dict(
            show_id=s["show_id"], date=s["date"], venue_id=vid, venue_id_source=s["venue_id"], venue=p["venue"],
            city=p["city"], state_region=p["state_region"], country_name=s["country_name"],
            city_source=s["city"], state_region_source=s["state_region"],
            city_lat_source=s["lat"], city_lon_source=s["lon"], geocode_confidence_source=s["geocode_confidence"],
            geocode_method_source=s["geocode_method"], geoname_id_source=s["geoname_id"],
            geoname_name_source=s["geoname_name"], geocode_note_source=s["geocode_note"],
            city_fix_id=fx["fix_id"] if fx else "", city_lat=city_lat, city_lon=city_lon,
            venue_lat=g["lat"], venue_lon=g["lon"], match_type=g["match_type"],
            dist_city_km=round(haversine_km(float(city_lat), float(city_lon), float(g["lat"]), float(g["lon"])), 2),
            dist_source_point_km=round(haversine_km(float(s["lat"]), float(s["lon"]),
                                                    float(g["lat"]), float(g["lon"])), 2)))
    write(os.path.join(OUT, "published-shows-clean.csv"), published, show_fields + EXTRA)
    write(os.path.join(OUT, "city-level-points-audit.csv"), audit, list(audit[0].keys()))

    with open(os.path.join(DATA, "venues.csv"), encoding="utf-8") as f:
        venue_cols = csv.DictReader(f).fieldnames
    pv = []
    for v in load_venues():
        g, fx = geo[v["venue_id"]], fixes.get(v["venue_id"])
        row = dict(v, **venue_fields(g))
        if fx:
            row.update(city=fx["city_new"], state_region=fx["state_region_new"])
        pv.append(row)
    write(os.path.join(OUT, "published-venues.csv"), pv, venue_cols + EXTRA)

    n_venue = sum(1 for p in published if p["location_precision"] not in ("city", "county"))
    print(f"{len(published)} shows, {len(pv)} venues; shows at a venue-level point: {n_venue} "
          f"({100 * n_venue / len(published):.1f}%)")
    if install:
        shutil.copy(os.path.join(OUT, "published-shows-clean.csv"), os.path.join(DATA, "shows-clean.csv"))
        shutil.copy(os.path.join(OUT, "published-venues.csv"), os.path.join(DATA, "venues.csv"))
        print(f"installed data/shows-clean.csv, data/venues.csv and {install_log_rows()} cleaning-log rows (G01 to G04)")
        print("next: python3 src/estimate_miles.py && python3 src/build_page.py")


if __name__ == "__main__":
    main()
