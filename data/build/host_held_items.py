#!/usr/bin/env python3
"""Host the two items held after the cleanup retry (decision 52): a concert photo and a newspaper clipping.

  1987-08-11_0  Red Rocks Amphitheatre   photo     Wikimedia Commons, CC BY-SA 3.0 (license re-read from the Commons API)
  1968-11-16_0  EMU Ballroom, Eugene     clipping  Internet Archive, Oregon State Daily Barometer of 1968-11-19, Public Domain Mark
                                                   declared by the uploader (not by the paper)

Erika's rule: every item gets a preview on its card, labeled by type and credited with a link to its source,
even where the rights are uncertain; she accepts that risk. Same pipeline as host_round1_posters.py (SVG wrapper
around a JPEG fitted inside 800 x 800 px). Run from the repository root:
    python3 data/build/host_held_items.py
"""
import csv
import hashlib
import json
import os
import re
import urllib.parse
from datetime import date

import host_round1_posters as h

IA_ITEM = "OregonStateDailyBarometer19681115GratefulDeadBlurb"
IA_FILE = "Oregon-State-Daily-Barometer_1968-11-19_Grateful-Dead_mention_concert-Eugene-OR-1968-11-16.jpg"


def barometer_row(today):
    meta = json.loads(h.fetch(f"https://archive.org/metadata/{IA_ITEM}"))["metadata"]
    lic = meta["licenseurl"]
    if "publicdomain/mark" not in lic:
        raise SystemExit(f"{IA_ITEM}: license is {lic!r}, not the Public Domain Mark")
    jpeg, (w, hh) = h.fit(h.fetch(f"https://archive.org/download/{IA_ITEM}/{urllib.parse.quote(IA_FILE)}"))
    sid = "1968-11-16_0"
    path = os.path.join(h.ROOT, "docs", "assets", "posters", f"{sid}.svg")
    title = "Oregon State Daily Barometer, 1968-11-19: mention of the Grateful Dead concert in Eugene on 1968-11-16 (clipping; Internet Archive; resized)"
    sha = h.wrap(jpeg, w, hh, title, path)
    page = f"https://archive.org/details/{IA_ITEM}"
    statement = (f"Internet Archive item \"{meta['title']}\", uploader {meta['uploader'].split('@')[0]}, read on {today}: license URL {lic} (Public Domain Mark), "
                 "declared by the uploader, not by the newspaper; the uploader says the images were obtained at the Oregon State University Library with help from "
                 "Special Collections and Archive staff. Creator field: \"Oregon State Daily Barometer\". Rights are uncertain (a 1968 student newspaper, a public-domain claim by a third party); "
                 "Erika accepted that risk and the card labels it as a clipping with a link to the source. The clipping (the 1968-11-19 image of the item's two) says the band "
                 "\"ambled on down to Eugene for a Saturday concert\"; it names the city and day, not the EMU Ballroom, so the match to the show is by city and date only. "
                 f"Image: the item's original JPEG, fitted to {w} x {hh} px (JPEG SHA-256 {hashlib.sha256(jpeg).hexdigest()}). Stored as an SVG that wraps the JPEG, because the publishing tool could write text files only.")
    return dict(show_id=sid, image_file=f"assets/posters/{sid}.svg", source_name="Internet Archive", source_kind="clipping", source_id=f"{IA_ITEM} ({IA_FILE})",
                source_url=page, creator="Oregon State Daily Barometer (1968-11-19)", rights_statement=statement,
                license="Public Domain Mark (declared by the uploader)", license_url="https://creativecommons.org/publicdomain/mark/1.0/", retrieved_date=today, sha256=sha,
                card_note="This clipping names the city (Eugene) and the day, not the venue, so it matches this show by city and date only. Rights are uncertain: the public-domain mark was declared by the uploader, not by the newspaper.")


def main():
    today = date.today().isoformat()
    path = os.path.join(h.DATA, "build", "config", "hosted-posters.csv")
    own = {"1987-08-11_0", "1968-11-16_0"}
    rows = [r for r in csv.DictReader(open(path, encoding="utf-8")) if r["show_id"] not in own]
    photo = h.commons_rows(today, [(["1987-08-11_0"], "Jerry-Mickey at Red Rocks taken 08-11-87.jpg", "photo")])
    for r in photo:
        r["creator"] = 'mark l. knowles (Wikimedia Commons user "Grateful Dead")'
        r["rights_statement"] = r["rights_statement"].replace(
            "The license is the photographer's: the ticket's own design, logos and trademarks are not covered by it and were not independently checked.",
            "The license is the photographer's. The Commons page also carries a personality-rights restriction template (it limits how images of the people shown may be used); "
            "this site is non-commercial and links to the source, and Erika accepted any residual risk.")
    rows += photo
    rows.append(barometer_row(today))
    rows.sort(key=lambda r: r["show_id"])
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=h.COLS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {path}: {len(rows)} shows hosted")


if __name__ == "__main__":
    main()
