#!/usr/bin/env python3
"""Step 4: validate venue-geocodes.csv.

  python3 validate_venues.py           # offline from cache
  python3 validate_venues.py --online  # also fetches the Nominatim second-source lookups for the spot check

Writes:
  validation-distance.csv   every venue farther than 10 km from its city centroid, with a verdict column
  shared-points.csv         venue ids that share one coordinate (renamed or merged buildings)
  spot-check.csv            40+ venues across eras compared with a second source (filled in by hand: verdict)
"""
import csv
import os
import sys
from collections import defaultdict

from collect_candidates import nominatim_bounded_url
from geo_common import DATA, HERE, CachedClient, haversine_km
from collect_candidates import load_venues
from resolve_venues import best_score, nom_names, reverse_url, wd_coord, wd_entities

ONLINE = "--online" in sys.argv
FLAG_KM = 10.0
OUTLIER_KM = 25.0


def load(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write(path, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)


def spot_sample(geo, venues):
    """Stratified pick: per decade of first show, venues not at city level, spread over match types and sources."""
    first = {v["venue_id"]: v["first_date"] for v in venues}
    by_dec = defaultdict(list)
    for g in geo:
        if g["match_type"] == "city_fallback":
            continue
        by_dec[first[g["venue_id"]][:3] + "0s"].append(g)
    quota = {"1960s": 10, "1970s": 12, "1980s": 10, "1990s": 8}
    picks = []
    for dec, n in quota.items():
        rows = sorted(by_dec[dec], key=lambda g: (-int(g["shows"]), g["venue_id"]))
        # half the most-played venues of the decade, half spread across the rest by id
        top = rows[: n // 2]
        rest = [r for r in rows if r not in top]
        step = max(1, len(rest) // (n - len(top)))
        picks += top + rest[::step][: n - len(top)]
    return picks


def second_source(g, ents, nom):
    """Coordinate from a source other than the one used: OSM for Wikidata points, Wikidata for OSM points."""
    lat, lon = float(g["lat"]), float(g["lon"])
    if g["source"].startswith("Wikidata") or g["source"].startswith("Wikipedia") or "Wikidata" in g["source"]:
        e = ents.get(g["wikidata_id"]) if g["wikidata_id"] else None
        label = (e or {}).get("labels", {}).get("en", {}).get("value") or g["venue"]
        u = nominatim_bounded_url(label, float(g["city_lat"]), float(g["city_lon"]))
        res = nom.get(u) if (ONLINE or u in nom.store) else None
        best = None
        for r in res or []:
            s, d, _ = best_score(dict(venue=label, city=g["city"], state_region=""), nom_names(r))
            if d and s >= 0.5:
                best = r
                break
        if best:
            return ("OpenStreetMap (Nominatim search)", float(best["lat"]), float(best["lon"]),
                    f"{best.get('category')}={best.get('type')} '{best.get('name')}'",
                    f"https://www.openstreetmap.org/{best['osm_type']}/{best['osm_id']}")
        ru = reverse_url(lat, lon)
        r = nom.get(ru) if (ONLINE or ru in nom.store) else None
        if r and "error" not in r:
            return ("OpenStreetMap (reverse lookup at point)", float(r["lat"]), float(r["lon"]),
                    f"{r.get('category')}={r.get('type')} '{r.get('name') or ''}' {r.get('display_name', '')[:60]}",
                    f"https://www.openstreetmap.org/{r['osm_type']}/{r['osm_id']}")
        return ("none", "", "", "", "")
    # OSM-sourced point: compare with any Wikidata candidate for the venue
    if g["wikidata_id"] and g["wikidata_id"] in ents:
        co = wd_coord(ents[g["wikidata_id"]])
        if co:
            return ("Wikidata", co[0], co[1], ents[g["wikidata_id"]].get("labels", {}).get("en", {}).get("value", ""),
                    f"https://www.wikidata.org/wiki/{g['wikidata_id']}")
    ru = reverse_url(lat, lon)
    r = nom.get(ru) if (ONLINE or ru in nom.store) else None
    if r and "error" not in r:
        return ("OpenStreetMap (reverse lookup at point)", float(r["lat"]), float(r["lon"]),
                f"{r.get('category')}={r.get('type')} '{r.get('name') or ''}' {r.get('display_name', '')[:60]}",
                f"https://www.openstreetmap.org/{r['osm_type']}/{r['osm_id']}")
    return ("none", "", "", "", "")


def main():
    geo = load(os.path.join(HERE, "venue-geocodes.csv"))
    venues = load_venues()
    verdicts = {}
    vpath = os.path.join(HERE, "config", "distance-verdicts.csv")
    if os.path.exists(vpath):
        verdicts = {r["venue_id"]: r for r in load(vpath)}

    far = []
    for g in geo:
        d = float(g["dist_city_km"])
        if d > FLAG_KM:
            far.append(dict(venue_id=g["venue_id"], venue=g["venue"], city=g["city"], state=g["state"],
                            dist_city_km=d, flag="outlier" if d > OUTLIER_KM else "check",
                            match_type=g["match_type"], confidence=g["confidence"], source=g["source"],
                            verdict=verdicts.get(g["venue_id"], {}).get("verdict", ""),
                            explanation=verdicts.get(g["venue_id"], {}).get("explanation", "")))
    far.sort(key=lambda r: -r["dist_city_km"])
    write(os.path.join(HERE, "validation-distance.csv"), far)

    pts = defaultdict(list)
    for g in geo:
        if g["match_type"] != "city_fallback":
            pts[(round(float(g["lat"]), 4), round(float(g["lon"]), 4))].append(g)
    shared = []
    for (lat, lon), gs in pts.items():
        if len(gs) > 1:
            shared.append(dict(lat=lat, lon=lon, venue_ids="; ".join(x["venue_id"] for x in gs),
                               venues="; ".join(f"{x['venue']} ({x['city']})" for x in gs)))
    if shared:
        write(os.path.join(HERE, "shared-points.csv"), shared)

    ents = wd_entities()
    nom = CachedClient("nominatim", offline=not ONLINE)
    first = {v["venue_id"]: v["first_date"] for v in venues}
    hand = {}
    hpath = os.path.join(HERE, "config", "spot-check-verdicts.csv")
    if os.path.exists(hpath):
        hand = {r["venue_id"]: r for r in load(hpath)}
    spot = []
    for g in spot_sample(geo, venues):
        src, lat2, lon2, what, url = second_source(g, ents, nom)
        gap = haversine_km(float(g["lat"]), float(g["lon"]), lat2, lon2) if lat2 != "" else ""
        spot.append(dict(venue_id=g["venue_id"], venue=g["venue"], city=g["city"], first_show=first[g["venue_id"]],
                         shows=g["shows"], match_type=g["match_type"], confidence=g["confidence"],
                         lat=g["lat"], lon=g["lon"], source=g["source"], second_source=src, second_lat=lat2,
                         second_lon=lon2, second_what=what, second_url=url,
                         gap_m=round(gap * 1000) if gap != "" else "",
                         verdict=hand.get(g["venue_id"], {}).get("verdict", ""),
                         hand_note=hand.get(g["venue_id"], {}).get("hand_note", "")))
    write(os.path.join(HERE, "spot-check.csv"), spot)
    print(f"far>{FLAG_KM}km: {len(far)} (outliers>{OUTLIER_KM}km: {sum(r['flag'] == 'outlier' for r in far)}); "
          f"shared points: {len(shared)}; spot-check rows: {len(spot)}")


if __name__ == "__main__":
    main()
