#!/usr/bin/env python3
"""Step 2: query open sources for every venue and cache the raw responses.

  python3 collect_candidates.py wiki        # Wikipedia search + Wikidata search/entities
  python3 collect_candidates.py nominatim   # OpenStreetMap Nominatim, 1 request per second
  python3 collect_candidates.py manual      # Nominatim lookups for hand-entered queries/addresses

The two automatic sources use different hosts and cache files, so they can run in parallel.
Re-running is free: cached URLs are not fetched again.
"""
import csv
import math
import os
import sys
from urllib.parse import urlencode

from geo_common import CONFIG, DATA, CachedClient, name_variants

WP_API = "https://en.wikipedia.org/w/api.php?"
WD_API = "https://www.wikidata.org/w/api.php?"
NOM_API = "https://nominatim.openstreetmap.org/search?"
WD_PROPS = "claims|labels|descriptions|aliases|sitelinks"


def load_splits():
    path = os.path.join(CONFIG, "venue-splits.csv")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def show_venue_ids(shows):
    """Map show_id -> venue_id after the venue splits in config/venue-splits.csv."""
    out = {s["show_id"]: s["venue_id"] for s in shows}
    for sp in load_splits():
        for sid in sp["show_ids"].split(";"):
            if out.get(sid) != sp["parent_venue_id"]:
                raise SystemExit(f"venue split {sp['venue_id']}: {sid} is not a show of {sp['parent_venue_id']}")
            out[sid] = sp["venue_id"]
    return out


def load_venues():
    """data/venues.csv with the venue splits applied (new ids appended, shows and dates recounted)."""
    with open(os.path.join(DATA, "venues.csv"), encoding="utf-8") as f:
        venues = list(csv.DictReader(f))
    splits = load_splits()
    if not splits:
        return venues
    with open(os.path.join(DATA, "shows-clean.csv"), encoding="utf-8") as f:
        shows = list(csv.DictReader(f))
    vid = show_venue_ids(shows)
    by_id = {v["venue_id"]: v for v in venues}
    for sp in splits:
        venues.append(dict(by_id[sp["parent_venue_id"]], venue_id=sp["venue_id"], venue=sp["venue"]))
    for v in venues:
        dates = sorted(s["date"] for s in shows if vid[s["show_id"]] == v["venue_id"])
        if v["venue_id"] in {sp["venue_id"] for sp in splits} | {sp["parent_venue_id"] for sp in splits}:
            v.update(shows=str(len(dates)), first_date=dates[0], last_date=dates[-1])
    return venues


def place_str(v):
    parts = [v["city"]]
    if v["state_abbr"]:
        parts.append(v["state_abbr"])
    parts.append(v["country_name"])
    return ", ".join(parts)


def wp_search_url(q):
    return WP_API + urlencode(dict(action="query", format="json", generator="search", gsrsearch=q, gsrlimit=6,
                                   prop="coordinates|pageprops|description", coprimary="primary",
                                   ppprop="wikibase_item", redirects=1))


def wd_search_url(q):
    return WD_API + urlencode(dict(action="wbsearchentities", format="json", language="en", type="item",
                                   limit=7, search=q))


def wd_entities_url(ids):
    return WD_API + urlencode(dict(action="wbgetentities", format="json", ids="|".join(ids), props=WD_PROPS,
                                   languages="en", sitefilter="enwiki"))


def nominatim_bounded_url(q, lat, lon, half_km=28):
    dlat = half_km / 111.0
    dlon = half_km / (111.0 * max(0.2, math.cos(math.radians(lat))))
    return NOM_API + urlencode(dict(q=q, format="jsonv2", limit=5, addressdetails=1, extratags=1, namedetails=1,
                                    viewbox=f"{lon - dlon:.4f},{lat + dlat:.4f},{lon + dlon:.4f},{lat - dlat:.4f}",
                                    bounded=1))


def nominatim_free_url(q):
    return NOM_API + urlencode(dict(q=q, format="jsonv2", limit=5, addressdetails=1, extratags=1, namedetails=1))


def wiki_queries(v):
    var = name_variants(v["venue"])
    qs = [f"{var[0]} {v['city']}"]
    if len(var) > 2:
        qs.append(f"{var[2]} {v['city']}")
    return qs


def wd_queries(v):
    var = name_variants(v["venue"])
    return var[:3]


def nominatim_queries(v):
    """Bounded searches near the city centroid; the free-form search is the fallback when they find nothing."""
    var = name_variants(v["venue"])
    lat, lon = float(v["lat"]), float(v["lon"])
    urls = [nominatim_bounded_url(var[0], lat, lon)]
    if len(var) > 2:
        urls.append(nominatim_bounded_url(var[2], lat, lon))
    return urls, nominatim_free_url(f"{var[0]}, {place_str(v)}")


def run_wiki(venues):
    wp, wd = CachedClient("wikipedia"), CachedClient("wikidata")
    qids = set()
    for i, v in enumerate(venues):
        for q in wiki_queries(v):
            body = wp.get(wp_search_url(q)) or {}
            for p in (body.get("query") or {}).get("pages", {}).values():
                q_ = (p.get("pageprops") or {}).get("wikibase_item")
                if q_:
                    qids.add(q_)
        for q in wd_queries(v):
            body = wd.get(wd_search_url(q)) or {}
            for s in body.get("search", []):
                qids.add(s["id"])
        if i % 25 == 0:
            print(f"wiki {i}/{len(venues)} qids={len(qids)}", flush=True)
    fetch_entities(wd, sorted(qids))


def fetch_entities(wd, qids):
    for i in range(0, len(qids), 50):
        wd.get(wd_entities_url(qids[i:i + 50]))
    print(f"entities fetched: {len(qids)}", flush=True)


def run_nominatim(venues):
    nom = CachedClient("nominatim")
    for i, v in enumerate(venues):
        bounded, free = nominatim_queries(v)
        found = False
        for u in bounded:
            found = bool(nom.get(u)) or found
        if not found or free in nom.store:
            nom.get(free)
        if i % 25 == 0:
            print(f"nominatim {i}/{len(venues)}", flush=True)


def run_manual(venues):
    """Nominatim and Wikidata lookups requested by config/venue-overrides.csv."""
    by_id = {v["venue_id"]: v for v in venues}
    nom, wd = CachedClient("nominatim"), CachedClient("wikidata")
    qids = []
    with open(os.path.join(CONFIG, "venue-overrides.csv"), encoding="utf-8") as f:
        for row in csv.DictReader(f):
            v = by_id[row["venue_id"]]
            if row["method"] in ("nominatim_query", "street_address"):
                nom.get(nominatim_free_url(row["value"]))
                nom.get(nominatim_bounded_url(row["value"], float(v["lat"]), float(v["lon"]), half_km=60))
            elif row["method"] == "wikidata":
                qids.append(row["value"])
    if qids:
        fetch_entities(wd, sorted(set(qids)))


if __name__ == "__main__":
    venues = load_venues()
    {"wiki": run_wiki, "nominatim": run_nominatim, "manual": run_manual}[sys.argv[1]](venues)
