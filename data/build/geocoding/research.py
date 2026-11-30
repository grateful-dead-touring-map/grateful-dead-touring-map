#!/usr/bin/env python3
"""Hand-research helper (cached): Wikipedia article text and search, Wikidata lookups, Nominatim checks.

  python3 research.py text "<Wikipedia title>" [regex]   # print sentences matching regex (default: addresses)
  python3 research.py search "<query>"                    # Wikipedia full-text search with coordinates
  python3 research.py wd "<query>"                        # Wikidata search with coordinates and descriptions
  python3 research.py nom "<free-form query>"             # Nominatim search (1 req/s, cached)

Used to confirm every hand-entered address or coordinate in config/venue-overrides.csv against a cited page.
"""
import re
import sys
from urllib.parse import urlencode

from collect_candidates import nominatim_free_url
from geo_common import CachedClient

WP = "https://en.wikipedia.org/w/api.php?"
WD = "https://www.wikidata.org/w/api.php?"
ADDRESS_RE = r"(\b\d{1,5}\s+[A-Z][\w.' ]+(Street|St\.|Avenue|Ave\.?|Boulevard|Blvd|Road|Way|Place|Drive|Highway)\b|" \
             r"\bcorner of\b|\bintersection\b|\blocated (at|on|in)\b|\bdemolish|\bsite of\b|\brenamed\b|\bnow\b)"


def text(title):
    c = CachedClient("wikipedia-research")
    body = c.get(WP + urlencode(dict(action="query", format="json", prop="extracts|coordinates|pageprops",
                                     explaintext=1, redirects=1, titles=title)))
    pages = (body or {}).get("query", {}).get("pages", {})
    for p in pages.values():
        return p.get("title"), p.get("extract", ""), p.get("coordinates"), (p.get("pageprops") or {}).get(
            "wikibase_item")
    return None, "", None, None


def search(q, limit=8):
    c = CachedClient("wikipedia-research")
    body = c.get(WP + urlencode(dict(action="query", format="json", generator="search", gsrsearch=q,
                                     gsrlimit=limit, prop="coordinates|pageprops|description",
                                     ppprop="wikibase_item")))
    pages = sorted((body or {}).get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 99))
    return pages


def wd_search(q):
    c = CachedClient("wikidata-research")
    body = c.get(WD + urlencode(dict(action="wbsearchentities", format="json", language="en", type="item",
                                     limit=8, search=q))) or {}
    ids = [s["id"] for s in body.get("search", [])]
    if not ids:
        return []
    ent = c.get(WD + urlencode(dict(action="wbgetentities", format="json", ids="|".join(ids),
                                    props="claims|labels|descriptions", languages="en"))) or {}
    out = []
    for i in ids:
        e = ent.get("entities", {}).get(i, {})
        co = None
        for cl in e.get("claims", {}).get("P625", []):
            co = cl["mainsnak"].get("datavalue", {}).get("value")
            break
        out.append((i, e.get("labels", {}).get("en", {}).get("value"),
                    e.get("descriptions", {}).get("en", {}).get("value"),
                    (round(co["latitude"], 5), round(co["longitude"], 5)) if co else None,
                    "P576" in e.get("claims", {})))
    return out


def nom(q):
    return CachedClient("nominatim").get(nominatim_free_url(q)) or []


if __name__ == "__main__":
    cmd, arg = sys.argv[1], sys.argv[2]
    if cmd == "text":
        t, ex, co, q = text(arg)
        print(f"== {t} | {q} | {co}")
        pat = re.compile(sys.argv[3] if len(sys.argv) > 3 else ADDRESS_RE, re.I if len(sys.argv) > 3 else 0)
        for s in re.split(r"(?<=[.!?])\s+", ex):
            if pat.search(s):
                print("  -", s.strip()[:400])
    elif cmd == "search":
        for p in search(arg):
            print(p["title"], "|", p.get("description", ""), "|", p.get("coordinates", [{}])[0] if p.get(
                "coordinates") else None, "|", (p.get("pageprops") or {}).get("wikibase_item"))
    elif cmd == "wd":
        for r in wd_search(arg):
            print(r)
    elif cmd == "nom":
        for r in nom(arg):
            print(r["osm_type"], r["osm_id"], r.get("category"), r.get("type"), r["lat"], r["lon"],
                  r.get("display_name", "")[:120])
