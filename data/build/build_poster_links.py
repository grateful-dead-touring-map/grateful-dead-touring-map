#!/usr/bin/env python3
"""Write data/poster-links.csv: one poster page per show, for the link-only show cards.

Input is the research table (one row per show per source page) produced during the poster survey,
passed as --source (it is not stored in this repository). Output columns: show_id, source_name,
source_url, thumb_url. thumb_url is left empty here; data/build/resolve_poster_thumbs.py fills it.

Rows that are NOT used:
  - unverified date-only matches (the page date matches but the venue was not confirmed)
  - Wikimedia Commons ticket images (ephemera, not posters)
  - advertisements, programs and fan-made recording covers (not posters)
  - Deadlists pages whose own page title says ad, program, program cover, postcard or survey
    (titles read once from the pages, kept in config/deadlists-page-titles.csv)
  - rows with no usable page URL (a portal home page) and shows listed in config/hosted-posters.csv (hosted)
  - GDAO rows whose only URL is the JSON API (api/items/N); GDAO pages need the item id of the
    public page, which differs from the API id, so only the ids in GDAO_PAGE below are used

When a show has several pages, the first of this list wins: Duke (Flickr), California Revealed on
archive.org (an institutional page that states its rights), the Deadlists poster archive (venue
confirmed), then GDAO (used only where it is the only source).

Run from the repository root:
    python3 data/build/build_poster_links.py --source /path/to/poster-links.csv
"""
import argparse
import csv
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.path.join(HERE, ".."))

# GDAO API item id -> public item page (read from the public site's own search results)
GDAO_PAGE = {
    "81609": "https://www.gdao.org/items/show/376194",
    "81976": "https://www.gdao.org/items/show/382018",
    "81977": "https://www.gdao.org/items/show/382050",
}
NOT_POSTERS = {"ad", "program", "program (not a poster)", "poster scan (fan-made collection)"}
NOT_POSTER_TITLE = re.compile(r"\b(ad|program|postcard|survey)\b", re.I)
NAMES = {
    "duke": "Duke University Archives on Flickr",
    "csus": "Internet Archive (California Revealed)",
    "gdao": "Grateful Dead Archive Online (UC Santa Cruz)",
    "dl": "Deadlists poster archive",
}
RANK = {"duke": 0, "csus": 1, "dl": 2, "gdao": 3}


def kind(row):
    n = row["source_name"]
    if n.startswith("Deadlists"):
        return "dl"
    if n.startswith("GDAO"):
        return "gdao"
    if "csusacramento" in n:
        return "csus"
    if n.startswith("Duke"):
        return "duke"
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    a = ap.parse_args()
    rows = list(csv.DictReader(open(a.source, encoding="utf-8")))
    with open(os.path.join(DATA, "build", "config", "hosted-posters.csv"), encoding="utf-8") as f:
        hosted = {r["show_id"] for r in csv.DictReader(f)}
    with open(os.path.join(DATA, "build", "config", "deadlists-page-titles.csv"), encoding="utf-8") as f:
        not_poster_pages = {r["source_url"] for r in csv.DictReader(f) if NOT_POSTER_TITLE.search(r["title"])}
    best, dropped = {}, {}
    for r in rows:
        why = None
        k = kind(r)
        if "date-only" in r["verification"] or r["match_basis"].startswith("caption date only"):
            why = "date-only match"
        elif "ticket" in r["item_type"]:
            why = "ticket image"
        elif r["item_type"] in NOT_POSTERS:
            why = "not a poster"
        elif r["source_url"] in not_poster_pages:
            why = "page title: not a poster"
        elif k is None:
            why = "source not used"
        elif r["show_id"] in hosted:
            why = "hosted"
        if k == "gdao" and not why:
            gid = r["source_url"].rstrip("/").split("/")[-1]
            if gid in GDAO_PAGE:
                r = dict(r, source_url=GDAO_PAGE[gid])
            else:
                why = "gdao api url only"
        if why:
            dropped[why] = dropped.get(why, 0) + 1
            continue
        cur = best.get(r["show_id"])
        if cur is None or RANK[k] < RANK[cur[0]]:
            best[r["show_id"]] = (k, r)
    out = os.path.join(DATA, "poster-links.csv")
    with open(out, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["show_id", "source_name", "source_url", "thumb_url"])
        for sid in sorted(best):
            k, r = best[sid]
            w.writerow([sid, NAMES[k], r["source_url"], ""])
    by = {}
    for k, r in best.values():
        by[k] = by.get(k, 0) + 1
    print(f"wrote {out}: {len(best)} shows {by}; rows not used: {dropped}")


if __name__ == "__main__":
    main()
