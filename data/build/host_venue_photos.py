#!/usr/bin/env python3
"""Host the venue-photo fallback (decision 54): pick one venue photo per show, fetch and wrap it, write data/venue-photos.csv.

Input: data/build/config/venue-images.csv (161 candidate photos for 290 shows with no poster page, from the venue-image survey).
Rule, one photo per show:
  1. the show's `primary` row, if it is hostable;
  2. otherwise a hostable `alternate` row covering the show (a hosted photo beats a link);
  3. otherwise the `primary` row as a link-only entry (a labeled link, no image on the card).
Shows are left out when they already have a hosted image or a poster page (data/images.csv), so a venue photo never sits beside a
poster, ticket, photo or clipping. build_page.py applies the same test again, so a later poster or substitute wins automatically.

Each hosted photo: the Commons record is read again (license, author, deletion or copyright tags), a thumbnail at most 800 px high is
downloaded, fitted inside 800 x 800 px without upscaling (JPEG quality 88), and wrapped in an SVG data URI in
docs/assets/venue-photos/<name>.svg, exactly as host_round1_posters.py does for posters and tickets.
Concerns about rights, trademarks, people in frame or a changed license are written to the `concern` column and never stop the run.

Run from the repository root:
    python3 data/build/host_venue_photos.py
"""
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date

import host_round1_posters as h

SRC = os.path.join(h.DATA, "build", "config", "venue-images.csv")
OUT = os.path.join(h.DATA, "venue-photos.csv")
CACHE = os.environ.get("VP_CACHE", "/tmp/vp-cache.json")
PHOTO_DIR = os.path.join(h.ROOT, "docs", "assets", "venue-photos")
COLS = ["show_id", "venue_id", "venue", "kind", "image_file", "label", "flag_line", "source_page", "holder", "license", "license_url",
        "photo_year", "confidence", "csv_role", "retrieved_date", "sha256", "rights_statement", "concern"]
LINK_PREFIX = "Venue photo, not a poster (link): "
LINK_LABEL = "View venue photo (link): "


def get(url):
    for attempt in range(5):
        try:
            return h.fetch(url)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503) or attempt == 4:
                raise
            time.sleep(10 * (attempt + 1))


def flag_line(flags, photo_year, show_year):
    fl = [f.strip() for f in flags.split(";") if f.strip()]
    out = []
    if photo_year and show_year and abs(photo_year - show_year) > 10:
        gap = abs(photo_year - show_year)
        out.append(f"Taken in {photo_year}, {'decades' if gap >= 20 else str(gap) + ' years'} {'after' if photo_year > show_year else 'before'} the show")
    elif "more than 10 years from show" in fl and not photo_year:
        out.append("Taken more than 10 years from the show")
    table = [("after rebuild or renovation", "The building has been rebuilt or renovated since"),
             ("may have been rebuilt", "The building may have been rebuilt since"),
             ("after fire or demolition", "Taken after the building burned or was demolished"),
             ("after demolition or rebuild (site only)", "Shows the site only; the building was demolished or rebuilt"),
             ("before restoration", "Taken before the building's restoration"),
             ("derelict building", "Shows the building derelict"),
             ("people or performers in frame", "People or performers appear in the photo"),
             ("photo date unknown", "Photo date unknown"),
             ("aerial or satellite view", "Aerial or satellite view")]
    out += [text for key, text in table if key in fl]
    return ". ".join(out)


def select(rows, today):
    img = {r["show_id"]: r for r in csv.DictReader(open(os.path.join(h.DATA, "images.csv"), encoding="utf-8"))}
    cover = {}
    for r in rows:
        for sid in r["show_ids"].split(";"):
            cover.setdefault(sid, []).append(r)
    chosen, skipped = {}, []
    for sid, rs in sorted(cover.items()):
        if img[sid]["image_status"] == "hosted" or img[sid]["source_kind"] == "poster":
            skipped.append(sid)
            continue
        prim = next(r for r in rs if r["role"] == "primary")
        host = [r for r in rs if r["hostable"] == "yes"]
        chosen[sid] = prim if prim["hostable"] == "yes" else (host[0] if host else prim)
    return chosen, skipped


def commons_title(row):
    m = re.match(r"https://commons\.wikimedia\.org/wiki/(File:.+)$", row["source_page"])
    return urllib.parse.unquote(m.group(1)) if m else None


def host_one(row, name, today, cache):
    key = row["image_url"]
    if key in cache:
        return cache[key]
    path = os.path.join(PHOTO_DIR, name + ".svg")
    title = commons_title(row)
    concern = []
    if title:
        q = urllib.parse.urlencode({"action": "query", "titles": title, "prop": "imageinfo|categories", "iiprop": "url|size|sha1|extmetadata",
                                    "iiurlheight": h.FIT, "cllimit": 50, "format": "json", "formatversion": 2})
        page = json.loads(get("https://commons.wikimedia.org/w/api.php?" + q))["query"]["pages"][0]
        ii = page["imageinfo"][0]
        em = {k: v.get("value", "") for k, v in ii["extmetadata"].items()}
        short, lurl = em.get("LicenseShortName", ""), em.get("LicenseUrl", "")
        artist = h.strip(em.get("Artist", "")) or row["photographer_or_holder"]
        credit = h.strip(em.get("Credit", ""))
        if any("deletion" in c["title"].lower() or "copyright violation" in c["title"].lower() for c in page.get("categories", [])):
            concern.append("Commons categories include a deletion or copyright-violation tag")
        if short and short.lower().replace("-", " ") not in row["license"].lower().replace("-", " ") and row["license"].lower() not in short.lower():
            concern.append(f"Commons now reads license {short!r}; the survey recorded {row['license']!r}")
        jpeg, (w, hh) = h.fit(get(ii["thumburl"]))
        orig = f"Original {ii['width']:,} x {ii['height']:,} px (SHA-1 {ii['sha1']}); resized here to {w} x {hh} px."
        file_url = "https://commons.wikimedia.org/wiki/" + title.replace(" ", "_")
        statement = (f"Commons license {short} ({lurl}), read from the Commons API on {today}; photograph by {artist} ({credit}); {orig} "
                     "The license covers the photograph only: any signage, logos, trademarks or people in the frame were not independently checked.")
        lic, lic_url = short or row["license"], (lurl.replace("http://", "https://").rstrip("/") + "/") if lurl else ""
    else:
        jpeg, (w, hh) = h.fit(get(row["image_url"]))
        file_url = row["source_page"]
        artist = row["photographer_or_holder"]
        statement = (f"License as recorded by the survey on {row['source_page']}: {row['license']}; not re-read by this script. Photo by {artist}. "
                     f"Image fitted to {w} x {hh} px. The license covers the photograph only.")
        lic, lic_url = row["license"], "https://creativecommons.org/publicdomain/zero/1.0/" if "CC0" in row["license"] else ""
    if "license should be checked" in row["flags"]:
        concern.append('Commons "No restrictions" tag: the source institution\'s terms were not confirmed')
    if "people or performers in frame" in row["flags"]:
        concern.append("people or performers are in the frame (personality or privacy rights not checked)")
    sha = h.wrap(jpeg, w, hh, f"{row['venue']}, {row['photo_year']} ({artist}; {lic}; venue photo, resized)", path)
    cache[key] = dict(image_file=f"assets/venue-photos/{name}.svg", sha256=sha, license=lic, license_url=lic_url, holder=artist,
                      statement=statement, concern="; ".join(concern), source_page=file_url)
    json.dump(cache, open(CACHE, "w"))
    return cache[key]


def main():
    today = date.today().isoformat()
    rows = list(csv.DictReader(open(SRC, encoding="utf-8")))
    chosen, skipped = select(rows, today)
    os.makedirs(PHOTO_DIR, exist_ok=True)
    cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
    names = {}
    out = []
    for sid in sorted(chosen):
        r = chosen[sid]
        show_year = int(sid[:4])
        year = int(r["photo_year"]) if r["photo_year"].isdigit() else 0
        flags = flag_line(r["flags"], year, show_year)
        label = r["proposed_label"]
        rec = dict.fromkeys(COLS, "")
        rec.update(show_id=sid, venue_id=r["venue_id"], venue=r["venue"], photo_year=r["photo_year"], confidence=r["confidence"], csv_role=r["role"],
                   flag_line=flags, source_page=r["source_page"], retrieved_date=today)
        if r["hostable"] == "yes":
            name = names.setdefault(r["image_url"], f"{r['venue_id']}-{r['role'][0]}")
            info = host_one(r, name, today, cache)
            rec.update(kind="hosted", image_file=info["image_file"], label=label, holder=info["holder"], license=info["license"], license_url=info["license_url"],
                       sha256=info["sha256"], rights_statement=info["statement"], concern=info["concern"], source_page=info["source_page"])
        else:
            if not label.startswith(LINK_PREFIX):
                raise SystemExit(f"{sid}: unexpected link-only label {label!r}")
            label = LINK_LABEL + label[len(LINK_PREFIX):]
            rec.update(kind="link", label=label, holder=r["photographer_or_holder"], license=r["license"])
            if r["venue_id"] == "V0069":
                rec.update(label=LINK_LABEL + "Pritchard Gym. Source: Historypin", photo_year="",
                           flag_line="Photo date not confirmed (the pin gives the gym complex's construction year)")
        out.append(rec)
    with open(OUT, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLS, lineterminator="\n")
        w.writeheader()
        w.writerows(out)
    kinds = {k: sum(1 for r in out if r["kind"] == k) for k in ("hosted", "link")}
    print(f"wrote {OUT}: {len(out)} shows ({kinds}), {len({r['image_file'] for r in out if r['image_file']})} hosted images, "
          f"{len({r['venue_id'] for r in out})} venues; skipped {len(skipped)} shows that already have imagery: {skipped}")


if __name__ == "__main__":
    main()
