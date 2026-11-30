#!/usr/bin/env python3
"""Step 3: pick one coordinate per venue from the cached candidates, then apply the hand files in config/
(venue-overrides.csv, demolition-review.csv).

  python3 resolve_venues.py           # offline: uses only the cache
  python3 resolve_venues.py --online  # also fetches missing Nominatim cross-checks (reverse and current-name)

Outputs (this folder):
  auto-candidates.csv   best Wikidata/Wikipedia and OSM candidate per venue, with scores (audit trail)
  venue-geocodes.csv    final coordinate, match type, confidence and source per venue
"""
import csv
import os
import re
import sys
from datetime import date
from urllib.parse import urlencode

from collect_candidates import (NOM_API, load_venues, nominatim_bounded_url, nominatim_queries, wd_queries,
                                wd_search_url, wiki_queries, wp_search_url)
from geo_common import (CONFIG, GENERIC, HERE, CachedClient, clean_name, core_variants, haversine_km, name_score,
                        tokens)

ONLINE = "--online" in sys.argv
CHECKED = date.today().isoformat()

EXCLUDE_P31 = {
    "Q5", "Q515", "Q1093829", "Q62049", "Q47168", "Q3957", "Q532", "Q15127012", "Q8502", "Q4830453",
    "Q482994", "Q134556", "Q7366", "Q105543609", "Q1371849", "Q11424", "Q215380", "Q5398426", "Q1656682",
    "Q132241", "Q27020041", "Q3918", "Q875538", "Q23413", "Q2221906", "Q17343829", "Q6256", "Q35657",
    "Q21503252", "Q498162", "Q13406463", "Q4167410", "Q17633526", "Q1002697", "Q15416", "Q1983062",
}
EXCLUDE_P31_LABEL_HINT = re.compile(r"\b(album|song|film|band|musical group|episode|single|record label|"
                                    r"company|politician|person|television|tv series|season|concert tour|"
                                    r"human settlement|census-designated|neighborhood|neighbourhood|county|"
                                    r"family name|given name|disambiguation|newspaper|magazine)\b", re.I)
NOM_EXCLUDE_CAT = {"boundary", "place", "highway", "railway", "public_transport", "waterway", "natural"}
BIG_SITE = {"park", "fairgrounds", "fairground", "raceway", "racecourse", "speedway", "ranch", "farm", "meadow",
            "meadows", "festival", "downs", "grounds", "estate", "canyon", "beach", "lawn", "quadrangle",
            "island", "expo", "resort", "racetrack", "showgrounds", "prison", "correctional", "hill", "wood"}
DEFAULT_RADIUS_KM = 35.0


def wd_entities():
    ents = {}
    recs = list(CachedClient("wikidata", offline=True).store.values())
    for rec in recs:
        body = rec["body"] or {}
        for qid, e in (body.get("entities") or {}).items():
            if "missing" not in e:
                ents[qid] = e
    return ents


def claim_ids(e, p):
    out = []
    for c in e.get("claims", {}).get(p, []):
        dv = c.get("mainsnak", {}).get("datavalue", {})
        if dv.get("type") == "wikibase-entityid":
            out.append(dv["value"]["id"])
    return out


def wd_coord(e):
    for c in e.get("claims", {}).get("P625", []):
        dv = c.get("mainsnak", {}).get("datavalue", {})
        if dv.get("type") == "globecoordinate":
            return dv["value"]["latitude"], dv["value"]["longitude"]
    return None


def wd_names(e):
    names = []
    lab = e.get("labels", {}).get("en", {}).get("value")
    if lab:
        names.append(lab)
    names += [a["value"] for a in e.get("aliases", {}).get("en", [])]
    t = e.get("sitelinks", {}).get("enwiki", {}).get("title")
    if t:
        names.append(re.sub(r"\s*\([^)]*\)", "", t))
    return names


def wd_demolished(e):
    """Demolished per Wikidata state of conservation/use, or a description that says so.

    P576 alone is not enough: Wikidata uses it for closures and renamings as well as demolitions.
    """
    if "Q56556915" in claim_ids(e, "P5816") or "Q56556915" in claim_ids(e, "P5817"):
        return True
    desc = e.get("descriptions", {}).get("en", {}).get("value", "")
    return bool(re.search(r"\b(demolished|destroyed|razed)\b", desc, re.I))


def wd_closed(e):
    return "P576" in e.get("claims", {}) or "P3999" in e.get("claims", {})


def best_score(v, names):
    """Best (score, distinctive_hit, 'level:variant') over the venue's core variants; building level wins ties."""
    best = (0.0, False, "")
    for var, level in core_variants(v["venue"]):
        s, d = name_score(var, names)
        s = s if level == "building" else s * 0.6
        if d and s > best[0]:
            best = (s, d, f"{level}:{var}")
    return best


def generic_only(v):
    return not any(t not in GENERIC for t in tokens(clean_name(v["venue"])))


def city_ok(v, texts, dist):
    """Candidate mentions the venue's city (or sits within 5 km of its centroid)."""
    if dist <= 5:
        return True
    ct = " ".join(tokens(v["city"]))
    blob = " " + " ".join(" ".join(tokens(t)) for t in texts if t) + " "
    return f" {ct} " in blob


def city_tokens_only(v, names):
    ct = set(tokens(v["city"])) | set(tokens(v["state_region"] or "")) | {"county"}
    for n in names[:1]:
        nt = set(tokens(n))
        if nt and nt <= ct:
            return True
    return False


def radius_for(v):
    return 70.0 if v["city"] in ("Marin County",) else DEFAULT_RADIUS_KM


def wikidata_candidates(v, ents, wp, wd):
    qids, wp_only = [], []
    for q in wiki_queries(v):
        body = wp.get(wp_search_url(q)) or {}
        pages = sorted((body.get("query") or {}).get("pages", {}).values(), key=lambda p: p.get("index", 99))
        for p in pages:
            qid = (p.get("pageprops") or {}).get("wikibase_item")
            if qid:
                qids.append(qid)
            elif p.get("coordinates"):
                wp_only.append(p)
    for q in wd_queries(v):
        body = wd.get(wd_search_url(q)) or {}
        qids += [s["id"] for s in body.get("search", [])]
    c_lat, c_lon = float(v["lat"]), float(v["lon"])
    out = []
    for qid in dict.fromkeys(qids):
        e = ents.get(qid)
        if not e:
            continue
        coord = wd_coord(e)
        if not coord:
            continue
        desc = e.get("descriptions", {}).get("en", {}).get("value", "")
        if set(claim_ids(e, "P31")) & EXCLUDE_P31 or EXCLUDE_P31_LABEL_HINT.search(desc):
            continue
        names = wd_names(e)
        if city_tokens_only(v, names):
            continue
        s, d, var = best_score(v, names)
        dist = haversine_km(c_lat, c_lon, *coord)
        if not d or dist > radius_for(v):
            continue
        if generic_only(v) and not city_ok(v, names + [desc], dist):
            continue
        out.append(dict(source="wikidata", id=qid, name=names[0] if names else qid, desc=desc, lat=coord[0],
                        lon=coord[1], score=round(s, 3), variant=var, dist_km=round(dist, 2),
                        demolished=wd_demolished(e), closed=wd_closed(e),
                        enwiki=e.get("sitelinks", {}).get("enwiki", {}).get("title", "")))
    for p in wp_only:
        co = p["coordinates"][0]
        s, d, var = best_score(v, [p["title"]])
        dist = haversine_km(c_lat, c_lon, co["lat"], co["lon"])
        if d and dist <= radius_for(v):
            out.append(dict(source="wikipedia", id=p["title"], name=p["title"], desc=p.get("description", ""),
                            lat=co["lat"], lon=co["lon"], score=round(s, 3), variant=var, dist_km=round(dist, 2),
                            demolished=False, closed=False, enwiki=p["title"]))
    out.sort(key=lambda c: (-c["score"], c["dist_km"]))
    return out


def nom_names(r):
    nd = r.get("namedetails") or {}
    names = [r.get("name")] + [val for k, val in nd.items() if "name" in k]
    return [n for n in names if n]


def nominatim_candidates(v, nom, urls, allow_streets=False):
    c_lat, c_lon = float(v["lat"]), float(v["lon"])
    out = []
    for u in urls:
        for r in nom.get(u) or []:
            if r.get("category") in NOM_EXCLUDE_CAT and not allow_streets:
                continue
            names = nom_names(r)
            if not names or city_tokens_only(v, names):
                continue
            s, d, var = best_score(v, names)
            lat, lon = float(r["lat"]), float(r["lon"])
            dist = haversine_km(c_lat, c_lon, lat, lon)
            if not d or dist > radius_for(v):
                continue
            addr = list((r.get("address") or {}).values())
            if not city_ok(v, addr, dist):
                continue
            if generic_only(v) and not city_ok(v, names, min(dist, 2.0) if dist <= 2.0 else 99):
                continue
            out.append(dict(source="osm", id=f"{r['osm_type']}/{r['osm_id']}", name=names[0],
                            desc=f"{r.get('category')}={r.get('type')}", lat=lat, lon=lon, score=round(s, 3),
                            variant=var, dist_km=round(dist, 2),
                            wikidata=(r.get("extratags") or {}).get("wikidata", ""),
                            display=r.get("display_name", "")))
    seen, uniq = set(), []
    for c in sorted(out, key=lambda c: (-c["score"], c["dist_km"])):
        if c["id"] not in seen:
            seen.add(c["id"])
            uniq.append(c)
    return uniq


def reverse_url(lat, lon):
    return NOM_API.replace("/search?", "/reverse?") + urlencode(dict(lat=f"{lat:.6f}", lon=f"{lon:.6f}",
                                                                     format="jsonv2", zoom=18, extratags=1,
                                                                     namedetails=1, addressdetails=1))


def osm_url(osm_id):
    t, i = osm_id.split("/")
    return f"https://www.openstreetmap.org/{t}/{i}"


def is_big_site(v, *names):
    toks = set()
    for n in (v["venue"],) + names:
        toks.update(tokens(n))
    return bool(toks & BIG_SITE)


def auto_resolve(v, ents, wp, wd, nom):
    W = wikidata_candidates(v, ents, wp, wd)
    bounded, free = nominatim_queries(v)
    O = nominatim_candidates(v, nom, bounded + ([free] if free in nom.store else []))
    w = W[0] if W and W[0]["score"] >= 0.5 else None
    o = O[0] if O and O[0]["score"] >= 0.5 else None
    rev = None
    if w:
        osm_tagged = [c for c in O if c.get("wikidata") == w["id"]]
        if osm_tagged:
            o = osm_tagged[0]
        if not o or haversine_km(w["lat"], w["lon"], o["lat"], o["lon"]) > 1.0:
            label_urls = [nominatim_bounded_url(n, float(v["lat"]), float(v["lon"]))
                          for n in wd_names(ents[w["id"]])[:1]] if w["source"] == "wikidata" else []
            label_urls = [u for u in label_urls if ONLINE or u in nom.store]
            extra = [c for c in nominatim_candidates(dict(v, venue=w["name"]), nom, label_urls)
                     if haversine_km(w["lat"], w["lon"], c["lat"], c["lon"]) <= 1.0]
            if extra:
                o = extra[0]
        if not o:
            ru = reverse_url(w["lat"], w["lon"])
            if ONLINE or ru in nom.store:
                r = nom.get(ru)
                if r and "error" not in r:
                    names = nom_names(r)
                    s, d, _ = best_score(v, names + [w["name"]]) if names else (0, False, "")
                    s2, d2, _ = best_score(dict(v, venue=w["name"]), names) if names else (0, False, "")
                    tag_hit = (r.get("extratags") or {}).get("wikidata") == w["id"]
                    rev = dict(source="osm-reverse", id=f"{r['osm_type']}/{r['osm_id']}",
                               name=names[0] if names else "", desc=f"{r.get('category')}={r.get('type')}",
                               lat=float(r["lat"]), lon=float(r["lon"]), score=round(max(s2, 0), 3),
                               tag_hit=tag_hit, name_hit=bool(names) and (d2 and s2 >= 0.5),
                               display=r.get("display_name", ""))
    return W, O, w, o, rev


def decide(v, w, o, rev):
    """Return dict with lat, lon, match_type, confidence, source, source_url, note, plus audit fields."""
    big = is_big_site(v, *(x["name"] for x in (w, o) if x))
    agree_km = 1.5 if big else 0.5
    res = dict(wikidata_id=w["id"] if w and w["source"] == "wikidata" else "", osm_id=o["id"] if o else "")
    if w and w["variant"].startswith("campus:"):
        w = None
    if o and o["variant"].startswith("campus:"):
        o = None
    if not w and not o:
        res["auto"] = "campus-only" if res["wikidata_id"] or res["osm_id"] else "none"
        return res
    if w and o:
        gap = haversine_km(w["lat"], w["lon"], o["lat"], o["lon"])
        res["source_gap_km"] = round(gap, 3)
        if gap <= agree_km:
            demolished = w["demolished"]
            if demolished:
                # OSM features at the site of a demolished venue are usually its successor; keep Wikidata's point
                lat, lon, src = w["lat"], w["lon"], "Wikidata"
                url = f"https://www.wikidata.org/wiki/{w['id']}"
                note = (f"Demolished venue; Wikidata point, OSM {o['desc']} '{o['name']}' at the site "
                        f"{gap * 1000:.0f} m away")
            else:
                lat, lon, src = o["lat"], o["lon"], "OpenStreetMap (Nominatim)"
                url = osm_url(o["id"])
                note = (f"OSM {o['desc']} '{o['name']}'; Wikidata {w['id']} '{w['name']}' agrees within "
                        f"{gap * 1000:.0f} m")
            res.update(lat=lat, lon=lon, match_type="building_site" if demolished else "exact_building",
                       confidence="high", source=src, source_url=url, note=note, auto="w+o")
            return res
        res.update(lat=w["lat"], lon=w["lon"],
                   match_type="building_site" if w["demolished"] else "exact_building", confidence="low",
                   source="Wikidata" if w["source"] == "wikidata" else "Wikipedia",
                   source_url=(f"https://www.wikidata.org/wiki/{w['id']}" if w["source"] == "wikidata"
                               else f"https://en.wikipedia.org/wiki/{w['id'].replace(' ', '_')}"),
                   note=(f"Sources disagree by {gap:.1f} km: Wikidata '{w['name']}' vs OSM {o['desc']} "
                         f"'{o['name']}' ({o['id']}); Wikidata point kept pending review"),
                   auto="w+o-disagree")
        return res
    if w and rev and (rev["tag_hit"] or rev["name_hit"]):
        why = "carries the same wikidata tag" if rev["tag_hit"] else f"is named '{rev['name']}'"
        res.update(lat=w["lat"], lon=w["lon"], match_type="building_site" if w["demolished"] else "exact_building",
                   confidence="high", source="Wikidata" if w["source"] == "wikidata" else "Wikipedia",
                   source_url=(f"https://www.wikidata.org/wiki/{w['id']}" if w["source"] == "wikidata"
                               else f"https://en.wikipedia.org/wiki/{w['id'].replace(' ', '_')}"),
                   note=f"Wikidata point; OSM object there ({rev['desc']}) {why}", osm_id=rev["id"], auto="w+rev")
        return res
    if w and "auto" not in res:
        strong = w["score"] >= 0.8
        res.update(lat=w["lat"], lon=w["lon"], match_type="building_site" if w["demolished"] else "exact_building",
                   confidence="medium" if strong else "low",
                   source="Wikidata" if w["source"] == "wikidata" else "Wikipedia",
                   source_url=(f"https://www.wikidata.org/wiki/{w['id']}" if w["source"] == "wikidata"
                               else f"https://en.wikipedia.org/wiki/{w['id'].replace(' ', '_')}"),
                   note=(f"Single source: {w['source']} '{w['name']}' (name score {w['score']})"
                         + ("; listed as demolished" if w["demolished"] else "")
                         + (f"; OSM reverse lookup found '{rev['name']}' ({rev['desc']})" if rev and rev['name']
                            else "")),
                   auto="w-only")
        return res
    if o and "auto" not in res:
        strong = o["score"] >= 0.8
        res.update(lat=o["lat"], lon=o["lon"], match_type="exact_building", confidence="medium" if strong else "low",
                   source="OpenStreetMap (Nominatim)", source_url=osm_url(o["id"]),
                   note=f"Single source: OSM {o['desc']} '{o['name']}' (name score {o['score']})", auto="o-only")
        return res
    res.setdefault("auto", "none")
    return res


def city_fallback(v, note):
    return dict(lat=float(v["lat"]), lon=float(v["lon"]), match_type="city_fallback", confidence="low",
                source="GeoNames cities1000 (city centroid)", source_url="https://www.geonames.org/", note=note)


def load_overrides():
    path = os.path.join(CONFIG, "venue-overrides.csv")
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as f:
        return {r["venue_id"]: r for r in csv.DictReader(f)}


def load_config(name):
    path = os.path.join(CONFIG, name)
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as f:
        return {r["venue_id"]: r for r in csv.DictReader(f)}


def load_demolitions():
    """Hand verdicts from demolition-evidence.csv: demolished, rebuilt_on_site, or standing (with a caveat)."""
    return load_config("demolition-review.csv")


def apply_override(v, ov, ents, nom):
    m = ov["method"]
    base = dict(match_type=ov["match_type"], confidence=ov["confidence"], note=ov["note"])
    if m == "city_fallback":
        r = city_fallback(v, ov["note"])
        r.update(confidence=ov["confidence"] or "low")
        if ov.get("value"):
            lat, lon = map(float, ov["value"].split(","))
            r.update(lat=lat, lon=lon)
        if ov.get("source"):
            r.update(source=ov["source"], source_url=ov["source_url"])
        return r
    if m == "coord":
        lat, lon = map(float, ov["value"].split(","))
        return dict(base, lat=lat, lon=lon, source=ov["source"], source_url=ov["source_url"])
    if m == "wikidata":
        e = ents.get(ov["value"])
        coord = wd_coord(e) if e else None
        if not coord:
            raise SystemExit(f"{v['venue_id']}: no cached coordinate for {ov['value']}; run collect manual")
        out = dict(base, lat=coord[0], lon=coord[1], source=ov["source"] or "Wikidata",
                   source_url=ov["source_url"] or f"https://www.wikidata.org/wiki/{ov['value']}",
                   wikidata_id=ov["value"])
        if ov["confidence"] == "auto":
            # high only when the OSM object at the Wikidata point carries the same wikidata tag or name
            r = nom.get(reverse_url(*coord)) if (ONLINE or reverse_url(*coord) in nom.store) else None
            names = nom_names(r) if r and "error" not in r else []
            label = wd_names(e)[:1]
            tag_hit = bool(r) and (r.get("extratags") or {}).get("wikidata") == ov["value"]
            name_hit = bool(names) and bool(label) and best_score(dict(v, venue=label[0]), names)[0] >= 0.5
            out["confidence"] = "high" if (tag_hit or name_hit) else "medium"
            if tag_hit or name_hit:
                out["note"] += f"; OSM object at the point ({r.get('category')}={r.get('type')}) confirms"
                out["osm_id"] = f"{r['osm_type']}/{r['osm_id']}"
        return out
    if m in ("nominatim_query", "street_address"):
        from collect_candidates import nominatim_free_url
        urls = [nominatim_free_url(ov["value"]),
                nominatim_bounded_url(ov["value"], float(v["lat"]), float(v["lon"]), half_km=60)]
        for u in urls:
            res = nom.get(u) or []
            if res:
                r = res[0]
                osm_id = f"{r['osm_type']}/{r['osm_id']}"
                src = ov["source"] or "OpenStreetMap (Nominatim)"
                url = ov["source_url"] or osm_url(osm_id)
                note = ov["note"] + f" [Nominatim: {r.get('category')}={r.get('type')}, {r.get('display_name', '')[:90]}]"
                return dict(base, lat=float(r["lat"]), lon=float(r["lon"]), source=src, source_url=url,
                            note=note, osm_id=osm_id)
        print(f"WARNING {v['venue_id']}: Nominatim returned nothing for '{ov['value']}'; city point kept")
        return city_fallback(v, ov["note"] + f" [Nominatim found nothing for '{ov['value']}'; city point kept]")
    raise SystemExit(f"unknown override method {m}")


def main():
    venues = load_venues()
    ents = wd_entities()
    wp = CachedClient("wikipedia", offline=True)
    wd = CachedClient("wikidata", offline=True)
    nom = CachedClient("nominatim", offline=not ONLINE)
    overrides = load_overrides()
    demolitions = load_demolitions()
    city_fixes = load_config("city-fixes.csv")
    cand_rows, out_rows = [], []
    for v in venues:
        W, O, w, o, rev = auto_resolve(v, ents, wp, wd, nom)
        for kind, c in (("wikidata_best", w), ("osm_best", o), ("osm_reverse", rev)):
            if c:
                cand_rows.append(dict(venue_id=v["venue_id"], venue=v["venue"], city=v["city"], kind=kind,
                                      cand_source=c["source"], cand_id=c["id"], cand_name=c["name"],
                                      cand_desc=c.get("desc", ""), lat=c["lat"], lon=c["lon"],
                                      score=c.get("score", ""), dist_city_km=c.get("dist_km", ""),
                                      demolished=c.get("demolished", ""), n_wd=len(W), n_osm=len(O)))
        res = decide(v, w, o, rev)
        ov = overrides.get(v["venue_id"])
        if ov and ov["method"] == "keep_auto":
            if "lat" not in res:
                raise SystemExit(f"{v['venue_id']}: keep_auto but no automatic result")
            res.update(match_type=ov["match_type"] or res["match_type"], confidence=ov["confidence"],
                       note=f"{ov['note']}. {res['note']}", auto=f"override-keep ({res.get('auto')})")
        elif ov:
            auto = res.get("auto")
            res = dict(apply_override(v, ov, ents, nom), auto=f"override ({auto})")
        elif "lat" not in res:
            res.update(city_fallback(v, "No open-source match found; city centroid kept"))
        dm = demolitions.get(v["venue_id"])
        if dm and res["match_type"] != "city_fallback":
            if dm["verdict"] in ("demolished", "rebuilt_on_site"):
                if res["match_type"] == "exact_building":
                    res["match_type"] = "building_site"
                what = "Demolished" if dm["verdict"] == "demolished" else "Demolished and rebuilt on the same site"
                res["note"] += f"; {what}{' ' + dm['year'] if dm['year'] else ''} (Wikipedia: {dm['wikipedia_title']})"
            else:
                res["note"] += f"; {dm['evidence']}"
        fx = city_fixes.get(v["venue_id"])
        city, region, city_lat, city_lon = v["city"], v["state_region"], v["lat"], v["lon"]
        if fx:
            city, region, city_lat, city_lon = fx["city_new"], fx["state_region_new"], fx["lat"], fx["lon"]
            res["note"] += f"; city corrected from '{fx['city_old']}' ({fx['fix_id']})"
        res["dist_city_km"] = round(haversine_km(float(city_lat), float(city_lon), res["lat"], res["lon"]), 2)
        out_rows.append(dict(
            venue_id=v["venue_id"], venue=v["venue"], city=city, state=v["state_abbr"] or region,
            country=v["country_name"], lat=round(res["lat"], 6), lon=round(res["lon"], 6),
            match_type=res["match_type"], confidence=res["confidence"], source=res["source"],
            source_url=res["source_url"], note=res["note"], checked_date=CHECKED, shows=v["shows"],
            city_lat=city_lat, city_lon=city_lon, dist_city_km=res["dist_city_km"],
            wikidata_id=res.get("wikidata_id", ""), osm_id=res.get("osm_id", ""), method=res.get("auto", "")))
    write(os.path.join(HERE, "auto-candidates.csv"), cand_rows)
    write(os.path.join(HERE, "venue-geocodes.csv"), out_rows)
    from collections import Counter
    print(Counter(r["confidence"] for r in out_rows), Counter(r["match_type"] for r in out_rows))
    print(Counter(r["method"].split(" ")[0] if not r["method"].startswith("override") else "override"
                  for r in out_rows))


def write(path, rows):
    if not rows:
        return
    with open(path, "w", newline="", encoding="utf-8") as f:
        wr = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        wr.writeheader()
        wr.writerows(rows)


if __name__ == "__main__":
    main()
