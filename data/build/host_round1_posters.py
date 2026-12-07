#!/usr/bin/env python3
"""Host the round 1 "hostable" posters and ticket images (decision 51): fetch, wrap, record.

For each entry in SPEC this script
  - reads the rights record again from the source (Wikimedia Commons API or the GDAO item record),
  - downloads one image (Commons: a thumbnail at most 800 px high; GDAO: its own 800 px high display copy),
  - fits it inside 800 x 800 px without upscaling,
  - writes docs/assets/posters/<name>.svg, an SVG that wraps the unchanged JPEG as a base64 data URI
    (the publishing tool can write text files only; build_page.py reads either an SVG or a raster file),
  - and rewrites data/build/config/hosted-posters.csv with the rights statement, license, retrieval date and SHA-256.
Rows already in the CSV for other shows (1967-01-29_0 from decision 45, the held items from decision 52) are kept as they are.

One request every 1.5 seconds, descriptive user agent. Run from the repository root:
    python3 data/build/host_round1_posters.py
"""
import base64
import csv
import hashlib
import html
import io
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import date

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.path.join(HERE, ".."))
ROOT = os.path.abspath(os.path.join(DATA, ".."))
UA = "gd-touring-map-poster-check/1.0 (+https://github.com/grateful-dead-touring-map/grateful-dead-touring-map; unofficial fan project)"
DELAY = 1.5
FIT = 800
COLS = ["show_id", "image_file", "source_name", "source_kind", "source_id", "source_url", "creator", "rights_statement",
        "license", "license_url", "retrieved_date", "sha256", "card_note"]

COMMONS = [  # (show_ids, file name on Commons, source_kind)
    (["1980-08-31_0"], "Full Unused Capital Centre Grateful Dead Ticket 1980 08 31.jpg", "ticket"),
    (["1995-06-15_0"], "Grateful Dead at Franklin County Airport Concert Ticket (6-15-1995).jpg", "ticket"),
    (["1991-06-17_0"], "Grateful Dead at Giants Stadium 6-17-1991 Concert Ticket.jpg", "ticket"),
    (["1988-06-19_0"], "Grateful Dead ticket for June 19, 1988.jpg", "ticket"),
    (["1991-06-09_0"], "Grateful Dead ticket for June 9, 1991.jpg", "ticket"),
]
GDAO = [  # (show_ids, GDAO API item id); 1978-06-04 has two GDAO items (81597, 81974): the first is used
    (["1978-01-13_0"], 81565),
    (["1978-06-04_0"], 81597),
    (["1968-02-22_0", "1968-02-23_0", "1968-02-24_0"], 81607),
    (["1966-06-03_0", "1966-06-04_0"], 81614),
    (["1967-03-03_0"], 81975),
]
_last = [0.0]


def fetch(url):
    wait = DELAY - (time.time() - _last[0])
    if wait > 0:
        time.sleep(wait)
    _last[0] = time.time()
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=90).read()


def strip(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()


def person(name):
    return " ".join(reversed([p.strip() for p in name.split(",", 1)])) if "," in name else name


def wrap(jpeg, w, h, title, path):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
           f'<title>{html.escape(title)}</title><image width="{w}" height="{h}" xlink:href="data:image/jpeg;base64,{base64.b64encode(jpeg).decode()}"/></svg>')
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(svg)
    return hashlib.sha256(svg.encode("utf-8")).hexdigest()


def fit(raw):
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    ow, oh = im.size
    k = min(1.0, FIT / max(ow, oh))
    if k < 1.0:
        im = im.resize((round(ow * k), round(oh * k)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=88, optimize=True)
    return buf.getvalue(), im.size


def commons_rows(today, entries=None):
    rows = []
    for sids, title, kind in (COMMONS if entries is None else entries):
        q = urllib.parse.urlencode({"action": "query", "titles": "File:" + title, "prop": "imageinfo|categories", "iiprop": "url|size|sha1|extmetadata",
                                    "iiurlheight": FIT, "cllimit": 50, "format": "json", "formatversion": 2})
        page = json.loads(fetch("https://commons.wikimedia.org/w/api.php?" + q))["query"]["pages"][0]
        ii = page["imageinfo"][0]
        em = {k: v.get("value", "") for k, v in ii["extmetadata"].items()}
        short, lurl = em["LicenseShortName"], em["LicenseUrl"]
        if not re.match(r"CC BY(-SA)? \d\.\d$", short):
            raise SystemExit(f"{title}: license {short!r} is not CC BY or CC BY-SA")
        if any("deletion" in c["title"].lower() or "copyright violation" in c["title"].lower() for c in page.get("categories", [])):
            raise SystemExit(f"{title}: tagged for deletion or copyright problems")
        jpeg, (w, h) = fit(fetch(ii["thumburl"]))
        name = sids[0]
        svg_path = os.path.join(ROOT, "docs", "assets", "posters", f"{name}.svg")
        artist = strip(em["Artist"])
        file_url = "https://commons.wikimedia.org/wiki/File:" + title.replace(" ", "_")
        sha = wrap(jpeg, w, h, f"{title[:-4]} ({artist}, {short}, via Wikimedia Commons; resized)", svg_path)
        statement = (f"Commons license {short} ({lurl}), read from the Commons API on {today}; attribution required; photograph by {artist} ({strip(em['Credit'])}); "
                     f"no deletion or copyright-problem tag among the file's categories. Original {ii['width']:,} x {ii['height']:,} px (SHA-1 {ii['sha1']}); resized here to {w} x {h} px. "
                     "The license is the photographer's: the ticket's own design, logos and trademarks are not covered by it and were not independently checked. "
                     f"Stored as an SVG that wraps the unchanged {w} x {h} px JPEG (JPEG SHA-256 {hashlib.sha256(jpeg).hexdigest()}), because the publishing tool could write text files only.")
        for sid in sids:
            rows.append(dict(show_id=sid, image_file=f"assets/posters/{name}.svg", source_name="Wikimedia Commons", source_kind=kind, source_id="File:" + title,
                             source_url=file_url, creator=artist, rights_statement=statement, license=short, license_url=lurl.replace("http://", "https://").rstrip("/") + "/", retrieved_date=today, sha256=sha))
    return rows


def gdao_rows(today):
    rows = []
    for sids, item in GDAO:
        d = json.loads(fetch(f"https://www.gdao.org/api/items/{item}"))
        v = lambda k: [x["@value"] for x in d.get(k, [])]
        rights, holder, creator = v("dcterms:rights")[0], v("dcterms:rightsHolder")[0], person(v("dcterms:creator")[0])
        if holder != "Public Domain" or "Copyright Information field" not in rights and "public domain" not in rights:
            raise SystemExit(f"GDAO {item}: rights record is not a public-domain statement: {holder!r}")
        if v("gdao:accessRestricted") != ["false"] or not d["o:is_public"]:
            raise SystemExit(f"GDAO {item}: item is restricted")
        page_id = v("gdao:classicID")[0]
        jpeg, (w, h) = fit(fetch(d["thumbnail_display_urls"]["large"]))
        title = v("dcterms:title")[0]
        name = f"gdao-{item}"
        svg_path = os.path.join(ROOT, "docs", "assets", "posters", f"{name}.svg")
        sha = wrap(jpeg, w, h, f"{title} ({creator}; public domain per UC Santa Cruz Library; via Grateful Dead Archive Online; resized)", svg_path)
        page_url = f"https://www.gdao.org/items/show/{page_id}"
        statement = (f"UC Santa Cruz Library statement on the GDAO item record (API item {item}, {v('gdao:ark')[0]}), read on {today}: \"{rights}\" "
                     f"Rights Holder field: \"{holder}\". This is the library's own public-domain statement (\"we believe\"), not a license; it invites conflicting information at grateful@ucsc.edu. "
                     f"Title on the record: \"{title}\"; poster creator on the record: {creator}. Image: GDAO's own 800 px high display copy of the item, {w} x {h} px, unchanged "
                     f"(JPEG SHA-256 {hashlib.sha256(jpeg).hexdigest()}). Stored as an SVG that wraps the JPEG, because the publishing tool could write text files only.")
        for sid in sids:
            rows.append(dict(show_id=sid, image_file=f"assets/posters/{name}.svg", source_name="Grateful Dead Archive Online (UC Santa Cruz)", source_kind="poster",
                             source_id=f"GDAO item {item} (public page {page_id})", source_url=page_url, creator=creator, rights_statement=statement,
                             license="Public domain (UC Santa Cruz Library statement)", license_url=page_url, retrieved_date=today, sha256=sha))
    return rows


def main():
    today = date.today().isoformat()
    path = os.path.join(DATA, "build", "config", "hosted-posters.csv")
    own = {sid for sids, _, _ in COMMONS for sid in sids} | {sid for sids, _ in GDAO for sid in sids}
    keep = [r for r in csv.DictReader(open(path, encoding="utf-8")) if r["show_id"] not in own]
    rows = keep + commons_rows(today) + gdao_rows(today)
    rows.sort(key=lambda r: r["show_id"])
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {path}: {len(rows)} shows hosted")


if __name__ == "__main__":
    main()
