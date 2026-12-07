#!/usr/bin/env python3
"""Add the round 2 poster pages to data/poster-links.csv (links only; nothing is hosted or copied).

Input (--source) is the round 2 research table: one row per show per source page, columns
show_id, source_name, source_url, rights_statement, hostable, item_type, match_basis, verification,
rights_category. Shows that already have a row in data/poster-links.csv keep it (round 1 wins); shows listed in
config/hosted-posters.csv are removed from poster-links.csv (a hosted show has no external poster page).

Rows that are NOT used:
  - anything whose verification does not start with "confirmed" (date and venue both matched);
    unverified-only rows never appear on the page
  - ads, postcards, and print-on-demand reproduction listings (the page links to a poster, not to an
    advertisement, a postcard or a shop selling a reproduction)
  - source URLs that are not https, and pages that data/build/resolve_poster_thumbs.py found dead
    (HTTP 404 or 410, listed in data/build/poster-links-dropped.csv); the show then gets its next best page
  - the shows in HOLD (empty now; see below)

HOLD: shows whose confirmed row is kept off the page until the owner decides. It held the GDAO item
395554 (1966-07-08_0 and 1966-07-09_0): the item is titled for the Sopwith Camel and Quicksilver, not the
Dead (GDAO's description says the Dead played instead). Erika released it on 2026-12-07, so HOLD is empty.

When a show has several usable pages the best tier wins, then a page the researcher fetched over one
seen only in a search result, then the order of the table:
  0 libraries and museums (Library of Congress, archive.org, OMCA, V&A, UNC, University of Delaware)
  1 GDAO   2 Deadlists poster archive   3 dealers, galleries, auction archives and blogs

Run from the repository root, then data/build/resolve_poster_thumbs.py and data/build/build_images.py:
    python3 data/build/build_poster_links_round2.py --source /path/to/poster-links-round2.csv
"""
import argparse
import csv
import os
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.path.join(HERE, ".."))

HOLD = {}  # show_id -> part of the source_url to keep off the page

# host -> (name shown on the card, tier)
HOSTS = {
    "www.loc.gov": ("Library of Congress", 0),
    "archive.org": ("Internet Archive (California Revealed)", 0),
    "portal.museumca.org": ("Oakland Museum of California", 0),
    "collections.vam.ac.uk": ("V&A Explore the Collections", 0),
    "blogs.lib.unc.edu": ("NC Miscellany (UNC Libraries)", 0),
    "findingaids.lib.udel.edu": ("University of Delaware Library Special Collections", 0),
    "www.gdao.org": ("Grateful Dead Archive Online (UC Santa Cruz)", 1),
    "www.deadlists.com": ("Deadlists poster archive", 2),
    "expressobeans.com": ("Expresso Beans", 3),
    "posterdrops.com": ("PosterDrops", 3),
    "www.posterdrops.com": ("PosterDrops", 3),
    "results.concertpostergallery.com": ("Concert Poster Gallery", 3),
    "auctions.concertpostergallery.com": ("Concert Poster Gallery", 3),
    "www.wolfgangs.com": ("Wolfgang's", 3),
    "www.bahrgallery.com": ("Bahr Gallery", 3),
    "pleasantdeadposter.com": ("Pleasant Dead Poster", 3),
    "illustractiongallery.com": ("illustraction Gallery", 3),
    "gocollect.com": ("GoCollect", 3),
    "proofoflifenostalgia.com": ("Proof of Life Nostalgia", 3),
    "visiblevibrations.com": ("Visible Vibrations", 3),
    "www.gypsyrose.com": ("Gypsy Rose", 3),
    "www.concertposterstores.com": ("Concert Poster Store", 3),
    "www.liveauctioneers.com": ("LiveAuctioneers", 3),
    "rockposters.com": ("RockPosters", 3),
    "www.proxibid.com": ("Proxibid", 3),
    "jerrygarcia.com": ("jerrygarcia.com", 3),
    "www.grelly.com": ("Grelly", 3),
    "www.vuposters.com": ("Velvet Underground Posters", 3),
    "www.splattgallery.com": ("Splatt Gallery", 3),
    "www.worthpoint.com": ("Worthpoint", 3),
    "postermountain.com": ("Poster Mountain", 3),
    "www.postermountain.com": ("Poster Mountain", 3),
    "concertposterauction.com": ("Concert Poster Auction", 3),
    "blog.postercentral.com": ("PosterCentral blog", 3),
    "auction.classicposters.com": ("Classic Posters", 3),
    "lostlivedead.blogspot.com": ("Lost Live Dead (blog)", 3),
    "www.christies.com": ("Christie's", 3),
    "www.bobserve.com": ("BobServe", 3),
    "rirocks.net": ("Rhode Island Rocks", 3),
    "therealrosiemcgee.substack.com": ("The Real Rosie McGee (Substack)", 3),
    "www.pinkfloydarchives.com": ("Pink Floyd Archives", 3),
    "www.rarenewspapers.com": ("RareNewspapers.com", 3),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    a = ap.parse_args()
    rows = list(csv.DictReader(open(a.source, encoding="utf-8")))
    path = os.path.join(DATA, "poster-links.csv")
    with open(os.path.join(HERE, "config", "hosted-posters.csv"), encoding="utf-8") as f:
        hosted = {r["show_id"] for r in csv.DictReader(f)}
    existing = [r for r in csv.DictReader(open(path, encoding="utf-8")) if r["show_id"] not in hosted]
    have = {r["show_id"] for r in existing} | hosted
    dead_path = os.path.join(HERE, "poster-links-dropped.csv")
    dead = {r["source_url"] for r in csv.DictReader(open(dead_path, encoding="utf-8"))} if os.path.exists(dead_path) else set()
    best, dropped = {}, {}
    for order, r in enumerate(rows):
        host = urllib.parse.urlparse(r["source_url"]).netloc
        why = None
        if r["show_id"] in have:
            why = "show already has a round 1 link"
        elif not r["verification"].startswith("confirmed"):
            why = "not confirmed (date and venue)"
        elif r["show_id"] in HOLD and HOLD[r["show_id"]] in r["source_url"]:
            why = "held (see HOLD)"
        elif r["item_type"] == "ad" or r["item_type"].startswith("postcard"):
            why = "ad or postcard"
        elif "print-on-demand" in r["source_name"]:
            why = "print-on-demand reproduction listing"
        elif not r["source_url"].startswith("https://"):
            why = "not https"
        elif r["source_url"] in dead:
            why = "page returned 404"
        elif host not in HOSTS:
            why = "host not in HOSTS"
        if why:
            dropped[why] = dropped.get(why, 0) + 1
            continue
        name, tier = HOSTS[host]
        fetched = 0 if "verified by fetch" in r["verification"] or "re-read" in r["verification"] or "LOC item JSON" in r["verification"] else 1
        key = (tier, fetched, order)
        cur = best.get(r["show_id"])
        if cur is None or key < cur[0]:
            best[r["show_id"]] = (key, name, r["source_url"])
    new = [dict(show_id=sid, source_name=v[1], source_url=v[2], thumb_url="") for sid, v in sorted(best.items())]
    out = sorted(existing + new, key=lambda r: r["show_id"])
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["show_id", "source_name", "source_url", "thumb_url"], lineterminator="\n")
        w.writeheader()
        w.writerows(out)
    by = {}
    for r in new:
        by[r["source_name"]] = by.get(r["source_name"], 0) + 1
    print(f"wrote {path}: {len(existing)} existing + {len(new)} new = {len(out)} shows; new by source {by}; rows not used: {dropped}")


if __name__ == "__main__":
    main()
