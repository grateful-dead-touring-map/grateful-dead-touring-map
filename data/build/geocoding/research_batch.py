#!/usr/bin/env python3
"""Second-round search for venues the automatic pass could not place (input: venue ids on stdin or argv).

For each venue, prints Wikipedia full-text hits (name + state/country, and name alone) and Wikidata search hits,
with coordinates and distance from the city centroid, for a person to judge. All responses are cached.
"""
import csv
import os
import sys

from geo_common import DATA, core_variants, haversine_km
from research import search, wd_search


def main(ids):
    with open(os.path.join(DATA, "venues.csv"), encoding="utf-8") as f:
        venues = {r["venue_id"]: r for r in csv.DictReader(f)}
    for vid in ids:
        v = venues[vid]
        lat, lon = float(v["lat"]), float(v["lon"])
        region = v["state_region"] or v["country_name"]
        name = core_variants(v["venue"])[0][0]
        first = core_variants(v["venue"])[1][0] if len(core_variants(v["venue"])) > 1 else name
        print(f"\n### {vid} {v['venue']} | {v['city']}, {region} | shows {v['shows']}")
        seen = set()
        for q in dict.fromkeys([f"{name} {region}", f"{first} {v['city']}", name]):
            for p in search(q, limit=4):
                if p["title"] in seen:
                    continue
                seen.add(p["title"])
                co = (p.get("coordinates") or [None])[0]
                d = f"{haversine_km(lat, lon, co['lat'], co['lon']):.1f}km" if co else "-"
                print(f"  wp  {p['title']} | {p.get('description', '')[:60]} | {d} | "
                      f"{(p.get('pageprops') or {}).get('wikibase_item')}")
        for q in dict.fromkeys([name, first]):
            for qid, lab, desc, co, closed in wd_search(q)[:5]:
                if qid in seen or not co:
                    continue
                seen.add(qid)
                d = haversine_km(lat, lon, *co)
                if d < 60:
                    print(f"  wd  {qid} {lab} | {(desc or '')[:60]} | {d:.1f}km | {co}{' closed' if closed else ''}")


if __name__ == "__main__":
    ids = sys.argv[1:] or [line.split()[0] for line in sys.stdin if line.strip()]
    main(ids)
