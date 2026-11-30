"""Shared helpers for venue-level geocoding: polite cached HTTP, name normalization, distances.

Every HTTP response is cached in cache/<source>.jsonl (one JSON object per line: url, fetched_utc,
status, body; stored as .jsonl.gz) so the run can be repeated offline and audited. Rate limits:
  * Nominatim (nominatim.openstreetmap.org): at most 1 request per second, descriptive User-Agent,
    per https://operations.osmfoundation.org/policies/nominatim/
  * Wikidata and Wikipedia APIs: serial requests with a 0.25 s pause, same User-Agent.
Google and Mapbox geocoders are never called.
"""
import gzip
import json
import math
import os
import re
import time
import unicodedata
from datetime import datetime, timezone

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
DATA = os.path.join(ROOT, "data")
OUT = os.path.join(HERE, "out")
# The API cache is not committed (cache/ is git-ignored). Point GEO_CACHE_DIR at a folder with the .jsonl.gz files to rerun offline.
CACHE_DIR = os.environ.get("GEO_CACHE_DIR", os.path.join(HERE, "cache"))
CONFIG = os.path.join(HERE, "config")

USER_AGENT = ("gd-touring-map-venue-geocoder/1.0 (one-off open-data research run for Erika Rasmussen's "
              "Grateful Dead touring map; https://github.com/grateful-dead-touring-map/grateful-dead-touring-map)")

MIN_INTERVAL = {"nominatim": 1.1, "wikidata": 0.25, "wikipedia": 0.25, "wikipedia-research": 0.25,
                "wikidata-research": 0.25, "archive-org": 1.0}


class CachedClient:
    def __init__(self, source, offline=False):
        self.source = source
        self.offline = offline
        self.path = os.path.join(CACHE_DIR, f"{source}.jsonl")
        self.store = {}
        self.last = 0.0
        self.session = requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        # large caches are kept gzipped in the store; new responses are appended to the plain .jsonl
        for path, opener in ((self.path + ".gz", gzip.open), (self.path, open)):
            if os.path.exists(path):
                with opener(path, "rt", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if line:
                            rec = json.loads(line)
                            self.store[rec["url"]] = rec

    def get(self, url):
        if url in self.store:
            return self.store[url]["body"]
        if self.offline:
            return None
        wait = MIN_INTERVAL[self.source] - (time.time() - self.last)
        if wait > 0:
            time.sleep(wait)
        self.last = time.time()
        body, status = None, None
        for attempt in range(4):
            try:
                r = self.session.get(url, timeout=30)
                status = r.status_code
                if r.status_code == 200:
                    body = r.json()
                    break
                if r.status_code in (429, 503):
                    time.sleep(5 * (attempt + 1))
                    continue
                break
            except (requests.RequestException, ValueError):
                time.sleep(4 * (attempt + 1))
            self.last = time.time()
        rec = dict(url=url, fetched_utc=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                   status=status, body=body)
        if body is not None:
            self.store[url] = rec
            with open(self.path, "a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        return body


R_KM = 6371.0088


def haversine_km(lat1, lon1, lat2, lon2):
    la1, lo1, la2, lo2 = map(math.radians, (lat1, lon1, lat2, lon2))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R_KM * math.asin(math.sqrt(h))


TYPO_FIXES = {
    "Niagra": "Niagara", "Unversity": "University", "Tressider": "Tresidder", "Spreckles": "Spreckels",
    "Melk Weg": "Melkweg", "Herouville": "Hérouville", "Univ. of S. Carolina": "University of South Carolina",
    "Hec S. Edmundson": "Hec Edmundson",
}

ABBREVIATIONS = {
    "UC Berkeley": "University of California, Berkeley", "UC Davis": "University of California, Davis",
    "UC Santa Barbara": "University of California, Santa Barbara", "UCLA": "University of California, Los Angeles",
    "UIUC": "University of Illinois Urbana-Champaign", "MIT": "Massachusetts Institute of Technology",
    "S.U.N.Y.": "Stony Brook University", "Modesto Jr. College": "Modesto Junior College",
}


def clean_name(name):
    for a, b in TYPO_FIXES.items():
        name = name.replace(a, b)
    return name


def name_variants(venue):
    """Ordered search strings for a gdshowsdb venue label (most specific first)."""
    v = clean_name(venue)
    out = []

    def add(s):
        s = re.sub(r"\s+", " ", s).strip(" ,")
        if s and s not in out:
            out.append(s)

    paren = re.findall(r"\(([^)]*)\)", v)
    base = re.sub(r"\s*\([^)]*\)", "", v)
    parts = [p.strip() for p in base.split(",") if p.strip()]
    expanded = [ABBREVIATIONS.get(p, p) for p in parts]
    add(", ".join(expanded))
    if len(parts) > 1:
        add(f"{expanded[0]} {expanded[-1]}")
        add(expanded[0])
        add(expanded[-1])
    for p in paren:
        p = p.replace('a.k.a. ', '').replace('"', '')
        if len(p) > 4:
            add(p)
            add(f"{expanded[0]} {p}" if len(parts) else p)
    add(v)
    return out


LOCATION_FIRST = ("Mount Tamalpais", "Afterthought", "Southern Illinois University", "University of Alabama",
                  "Cal Expo")


def core_variants(venue):
    """Variants that identify the venue itself (used for scoring), as (variant, level) pairs.

    level 'building' = the named hall or site; 'campus' = only the host institution or grounds matched.
    """
    v = clean_name(venue)
    paren = re.findall(r"\(([^)]*)\)", v)
    base = re.sub(r"\s*\([^)]*\)", "", v)
    parts = [ABBREVIATIONS.get(p.strip(), p.strip()) for p in base.split(",") if p.strip()]
    out = [(", ".join(parts), "building")]
    if len(parts) > 1:
        first, rest = parts[0], parts[1:]
        if base.startswith(LOCATION_FIRST):
            out.append((parts[-1], "building"))
            out.append((first, "campus"))
        elif not any(t not in GENERIC for t in tokens(first)):
            out.append((f"{first} {rest[-1]}", "building"))
            out.append((rest[-1], "campus"))
        else:
            out.append((first, "building"))
            out.append((rest[-1], "campus"))
    for p in paren:
        p = p.replace("a.k.a. ", "").replace('"', "")
        if len(p) > 4 and p not in ("TMU", "SMU"):
            out.append((p, "building" if len(parts) == 1 else "campus"))
    return out


STOP = {"the", "of", "at", "and", "a", "an", "de", "des", "la", "le", "du", "dels", "der", "am", "in", "on"}
GENERIC = {
    "theatre", "auditorium", "arena", "hall", "centre", "coliseum", "stadium", "park", "ballroom", "club",
    "music", "civic", "memorial", "university", "college", "field", "house", "fieldhouse", "gym", "gymnasium",
    "fairgrounds", "fairground", "county", "state", "community", "center", "convention", "sports", "pavilion",
    "amphitheatre", "municipal", "school", "high", "building", "room", "student", "union", "veterans",
    "national", "international", "performing", "arts", "concert", "temple", "palace", "garden", "gardens",
    "grounds", "expo", "exhibition", "fair", "city", "jr", "junior", "new", "old", "great", "st", "saint",
}
TOKEN_NORMAL = {"theater": "theatre", "center": "centre", "amphitheater": "amphitheatre", "fieldhouse": "field",
                "gym": "gymnasium", "colosseum": "coliseum", "ctr": "centre", "mt": "mount", "univ": "university",
                "sportatorium": "sportatorium", "stadion": "stadium", "isstadion": "isstadion"}


def fold(s):
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if not unicodedata.combining(c)).lower()


def tokens(s):
    s = fold(s).replace("&", " and ").replace("'s", "s").replace("-", " ")
    out = []
    for t in re.findall(r"[a-z0-9]+", s):
        t = TOKEN_NORMAL.get(t, t)
        if t not in STOP:
            out.append(t)
    return out


def name_score(venue_variant, candidate_names):
    """Share of the venue variant's tokens found in any candidate name, distinctive tokens weighted 3x.

    Returns (score 0..1, distinctive_hit) where distinctive_hit is True when at least one
    non-generic token matched (or the variant has no distinctive tokens and all generic ones matched).
    """
    vt = tokens(venue_variant)
    if not vt:
        return 0.0, False
    ct = set()
    for n in candidate_names:
        if n:
            ct.update(tokens(n))
    w_total = w_hit = 0.0
    distinct = [t for t in vt if t not in GENERIC]
    for t in vt:
        w = 3.0 if t not in GENERIC else 1.0
        w_total += w
        if t in ct:
            w_hit += w
    score = w_hit / w_total
    if distinct:
        dhit = any(t in ct for t in distinct)
    else:
        dhit = all(t in ct for t in vt)
    return score, dhit
