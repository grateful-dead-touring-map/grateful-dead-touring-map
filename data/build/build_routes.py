"""Road geometry for the Van view map: writes data/routes.json.

The map draws the tour as legs between shows and moves the bus along them (data/build/route_pairs.js lists
those legs from the page's own engine, so run src/build_page.py first). Ground legs follow the roads the
OSRM demo server (OpenStreetMap data, https://project-osrm.org/) picks between the two venues today, a
modern stand-in for the 1965-1995 highways. Flown legs get no geometry here; the page draws them as
great-circle arcs.

Output (keys are stable ids, src/build_page.py maps them to page indexes):
  ground:   {"V0001|V0002": encoded polyline (precision 5), oriented from the first venue id to the second}
  straight: venue pairs OSRM could not route; the page draws them straight
  air:      [[from show_id, to show_id], ...] legs drawn as flights

OSRM answers are cached under data/build/osrm-cache/ (one JSON file per venue pair), so a rerun only
fetches new pairs. Requests are spaced about a second apart.

Run: .venv/bin/python data/build/build_routes.py
"""
import json
import os
import subprocess
import sys
import time
import urllib.request

import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, "data")
CACHE = os.path.join(DATA, "build", "osrm-cache")
OSRM = "https://router.project-osrm.org/route/v1/driving/{};{}?overview=full&geometries=polyline"
TOLERANCE = 0.004  # Douglas-Peucker tolerance, degrees (about 400 m)
GAP = 1.0          # seconds between OSRM requests


def decode(s, precision=5):
    pts, i, lat, lon, f = [], 0, 0, 0, 10 ** precision
    while i < len(s):
        vals = []
        for _ in range(2):
            shift = res = 0
            while True:
                b = ord(s[i]) - 63
                i += 1
                res |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            vals.append(~(res >> 1) if res & 1 else res >> 1)
        lat += vals[0]
        lon += vals[1]
        pts.append((lat / f, lon / f))
    return pts


def encode(pts, precision=5):
    f, out, plat, plon = 10 ** precision, [], 0, 0
    for lat, lon in pts:
        ilat, ilon = round(lat * f), round(lon * f)
        for v in (ilat - plat, ilon - plon):
            v = ~(v << 1) if v < 0 else v << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        plat, plon = ilat, ilon
    return "".join(out)


def simplify(pts, tol):
    """Douglas-Peucker on lat/lon treated as planar (fine at this tolerance), iterative."""
    if len(pts) < 3:
        return list(pts)
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (ay, ax), (by, bx) = pts[a], pts[b]
        dx, dy = bx - ax, by - ay
        dd = dx * dx + dy * dy
        best, bi = -1.0, -1
        for k in range(a + 1, b):
            py, px = pts[k]
            if dd == 0:
                d = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / dd))
                d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d > best:
                best, bi = d, k
        if bi > 0 and best > tol * tol:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]


def fetch(key, a, b, last):
    """OSRM route a -> b ((lat, lon) pairs); returns (points or None, time of the last request)."""
    path = os.path.join(CACHE, key.replace("|", "_") + ".json")
    if os.path.exists(path):
        body = json.load(open(path))
    else:
        wait = GAP - (time.time() - last)
        if wait > 0:
            time.sleep(wait)
        url = OSRM.format(f"{a[1]},{a[0]}", f"{b[1]},{b[0]}")
        req = urllib.request.Request(url, headers={"User-Agent": "grateful-dead-touring-map route build"})
        body = None
        for attempt in range(3):
            last = time.time()
            try:
                with urllib.request.urlopen(req, timeout=30) as r:
                    body = json.load(r)
                break
            except Exception as e:  # network or HTTP error: retry, then report the pair as unrouted
                if hasattr(e, "read"):
                    try:
                        body = json.load(e)
                        break
                    except Exception:
                        pass
                print(f"  {key}: {e} (attempt {attempt + 1})", file=sys.stderr)
                time.sleep(3 * (attempt + 1))
        if body is None:
            return None, last
        if body.get("code") in ("Ok", "NoRoute", "NoSegment"):
            os.makedirs(CACHE, exist_ok=True)
            json.dump(body, open(path, "w"))
    if body.get("code") != "Ok" or not body.get("routes"):
        return None, last
    return decode(body["routes"][0]["geometry"]), last


def main():
    shows = pd.read_csv(os.path.join(DATA, "shows-clean.csv"), dtype={"show_seq": int}).sort_values(["date", "show_seq"]).reset_index(drop=True)
    venues = pd.read_csv(os.path.join(DATA, "venues.csv"))
    vids, sids = list(venues.venue_id), list(shows.show_id)
    vidx = {v: i for i, v in enumerate(vids)}
    # page coordinates: build_page.py rounds venue lat/lon to 4 places
    ll = [(round(r.lat, 4), round(r.lon, 4)) for r in venues.itertuples()]
    legs = json.loads(subprocess.check_output(["node", os.path.join(DATA, "build", "route_pairs.js")]))
    sv = [vidx[v] for v in shows.venue_id]

    air, pairs = [], {}
    for a, b, flown in legs:
        if flown:
            air.append([sids[a], sids[b]])
            continue
        va, vb = sorted((vids[sv[a]], vids[sv[b]]))
        pairs[f"{va}|{vb}"] = (vidx[va], vidx[vb])

    ground, straight, last = {}, [], 0.0
    for n, (key, (ia, ib)) in enumerate(sorted(pairs.items())):
        pts, last = fetch(key, ll[ia], ll[ib], last)
        if pts is None:
            print(f"  OSRM failed for {key} ({venues.city[ia]} -> {venues.city[ib]}); drawn straight", file=sys.stderr)
            straight.append(key)
            continue
        pts = simplify([ll[ia]] + pts + [ll[ib]], TOLERANCE)
        ground[key] = encode(pts)
        if (n + 1) % 50 == 0:
            print(f"  {n + 1}/{len(pairs)} venue pairs", file=sys.stderr)

    out = {"source": "OSRM demo server (router.project-osrm.org), OpenStreetMap data; simplified to %.2f degrees" % TOLERANCE,
           "ground": ground, "straight": sorted(straight), "air": air}
    path = os.path.join(DATA, "routes.json")
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
        f.write("\n")
    print(f"{len(legs)} legs: {len(air)} flown, {len(legs) - len(air)} ground over {len(pairs)} venue pairs "
          f"({len(ground)} routed, {len(straight)} straight); {path} {os.path.getsize(path) // 1024} KB")


if __name__ == "__main__":
    main()
