#!/usr/bin/env python3
"""Verify, resize and host the ticket, ad and program images downloaded by fetch_substitutes.py (decision 54).

Stages (each reads the previous one's files in --work):
  analyze   decode every downloaded file (PDFs: page 1), check size and blankness, run OCR for a date check -> analysis.json
  sheets    contact sheets (PNG) of the images that need an eye: OCR conflicts, pages where the image was picked by a guess, and a sample
  build     apply review overrides, write the SVG files, data/build/config/hosted-substitutes.csv, data/substitute-links.csv
            (rows that could not be hosted keep a labeled link) and the per-row results CSV

Erika's rule: every item gets a preview labeled by type and credited with a link to its source, even where rights are uncertain.
Same pipeline as the posters: JPEG fitted inside 800 x 800 px, quality 88, wrapped in an SVG (the publishing tool writes text only).
"""
import argparse
import csv
import hashlib
import io
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import urllib.parse
from concurrent.futures import ProcessPoolExecutor
from datetime import date as _date

from PIL import Image, ImageDraw, ImageOps

import host_round1_posters as h

SRC = "/cursor/stores/bc-dae16988-8cde-4843-a0da-5de22f4adb57/internal/posters/handoff/substitutes.csv"
RESULTS = "/cursor/stores/bc-dae16988-8cde-4843-a0da-5de22f4adb57/internal/posters/handoff/substitutes-hosting-results.csv"
MIN_SIDE = 120
SITE = {"gdsets.com": "GDSets.com", "deadstubs.com": "DeadStubs", "deadiverse.com": "Deadiverse", "deadlists.com": "Deadlists poster archive",
        "archive.org": "Internet Archive", "rpi.edu": "RPI Archives"}
LABEL = {"ticket": "ticket", "ad": "ad", "program": "program"}


def host_of(u):
    x = urllib.parse.urlsplit(u).netloc.lower()
    return x[4:] if x.startswith("www.") else x


def site_name(u, fallback=""):
    x = host_of(u)
    for k, v in SITE.items():
        if x == k or x.endswith("." + k):
            return v
    name = re.sub(r"\s*[(\[].*$", "", fallback).strip()
    return name if name and len(name) < 60 else x


def load_image(path):
    raw = open(path, "rb").read()
    if raw[:4] == b"%PDF":
        import fitz
        doc = fitz.open(stream=raw, filetype="pdf")
        pg = doc[0]
        zoom = 1600 / max(pg.rect.width, pg.rect.height)
        pix = pg.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
        im = Image.open(io.BytesIO(pix.tobytes("png")))
        im.load()
        return im.convert("RGB"), (round(pg.rect.width), round(pg.rect.height)), f"PDF page 1 of {len(doc)}"
    im = Image.open(io.BytesIO(raw))
    im.load()
    im = ImageOps.exif_transpose(im)
    size = im.size
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.split()[-1])
        im = bg
    return im.convert("RGB"), size, ""


def ocr_years(im):
    big = im.copy()
    big.thumbnail((1800, 1800))
    if max(big.size) < 900:
        k = 900 / max(big.size)
        big = big.resize((round(big.width * k), round(big.height * k)), Image.LANCZOS)
    with tempfile.TemporaryDirectory() as td:
        p = os.path.join(td, "a.png")
        ImageOps.autocontrast(big.convert("L")).save(p)
        try:
            out = subprocess.run(["tesseract", p, "-", "--psm", "11", "-l", "eng"], capture_output=True, text=True, timeout=90).stdout
        except Exception:
            return None, ""
    t = out.lower()
    years = {int(y) for y in re.findall(r"(?<!\d)(19[5-9]\d)(?!\d)", t)}
    years |= {1900 + int(y) for y in re.findall(r"(?<!\d)\d{1,2}\s*[/.\-]\s*\d{1,2}\s*[/.\-]\s*(\d{2})(?!\d)", t) if 55 <= int(y) <= 99}
    return sorted(years), re.sub(r"\s+", " ", t)[:200]


def analyze_one(args):
    path, want_year = args
    res = dict(ok=False, reason="", w=0, h=0, note="", ocr_years=None, ocr_flag="")
    try:
        im, (w, hh), note = load_image(path)
    except Exception as e:
        res["reason"] = f"cannot decode ({type(e).__name__})"
        return path, res
    res.update(w=w, h=hh, note=note)
    if max(w, hh) < MIN_SIDE:
        res["reason"] = f"too small to read ({w} x {hh} px)"
        return path, res
    g = im.convert("L")
    g.thumbnail((200, 200))
    px = list(g.get_flattened_data()) if hasattr(g, 'get_flattened_data') else list(g.getdata())
    mean = sum(px) / len(px)
    sd = (sum((p - mean) ** 2 for p in px) / len(px)) ** 0.5
    if sd < 8:
        res["reason"] = "blank or nearly uniform image"
        return path, res
    yrs, snippet = ocr_years(im)
    res["ocr_years"], res["ocr_text"] = yrs, snippet
    if yrs and want_year not in yrs:
        res["ocr_flag"] = f"text shows year(s) {yrs}, not {want_year}"
    res["ok"] = True
    return path, res


def read_fetch(work):
    recs = {}
    for ph in (1, 2):
        p = os.path.join(work, f"fetch-phase{ph}.jsonl")
        if os.path.exists(p):
            for line in open(p):
                r = json.loads(line)
                r["phase"] = ph
                recs[r["show_id"]] = r
    return recs


def stage_analyze(a):
    recs = read_fetch(a.work)
    out = os.path.join(a.work, "analysis.json")
    cache = json.load(open(out)) if os.path.exists(out) else {}
    todo = {}
    for r in recs.values():
        if r["status"] == "downloaded" and r["raw"] not in cache:
            todo[r["raw"]] = int(r["date"][:4])
    # a raw file shared by shows of different years is checked against the first one; only the flag is affected
    with ProcessPoolExecutor(6) as ex:
        for path, res in ex.map(analyze_one, list(todo.items()), chunksize=4):
            cache[path] = res
    json.dump(cache, open(out, "w"))
    bad = sum(1 for v in cache.values() if not v["ok"])
    flagged = sum(1 for v in cache.values() if v["ocr_flag"])
    print(f"analyzed {len(todo)} new files ({len(cache)} total): {bad} unusable, {flagged} with an OCR year conflict")


def stage_sheets(a):
    recs = read_fetch(a.work)
    cache = json.load(open(os.path.join(a.work, "analysis.json")))
    pick = [r for r in recs.values() if r["status"] == "downloaded" and cache.get(r["raw"], {}).get("ok")]
    flagged = [r for r in pick if cache[r["raw"]]["ocr_flag"]]
    generic = [r for r in pick if r.get("generic_page")]
    rest = [r for r in pick if r not in flagged and r not in generic]
    random.Random(7).shuffle(rest)
    groups = {"flagged": flagged, "generic": generic, "sample": rest[:a.sample], "snippet": [r for r in pick if r["phase"] == 2]}
    if a.only:
        groups = {a.only: groups[a.only]}
    os.makedirs(os.path.join(a.work, "sheets"), exist_ok=True)
    T = 300
    for name, rs in groups.items():
        for n in range(0, len(rs), 12):
            chunk = rs[n:n + 12]
            sheet = Image.new("RGB", (T * 4, (T + 34) * 3), "white")
            d = ImageDraw.Draw(sheet)
            for j, r in enumerate(chunk):
                im, _, _ = load_image(r["raw"])
                im.thumbnail((T - 6, T - 6))
                x, y = (j % 4) * T, (j // 4) * (T + 34)
                sheet.paste(im, (x + 3, y + 3))
                d.text((x + 4, y + T), f"{r['show_id']} {r['item_type']}", fill="black")
                d.text((x + 4, y + T + 14), cache[r["raw"]]["ocr_flag"][:48] or r["image_url"][-44:], fill="gray")
            p = os.path.join(a.work, "sheets", f"{name}-{n // 12 + 1:03d}.png")
            sheet.save(p)
    print({k: len(v) for k, v in groups.items()})


def file_name(rec):
    u = rec["image_url"]
    base = re.sub(r"[^a-z0-9]+", "-", os.path.splitext(os.path.basename(urllib.parse.urlsplit(u).path))[0].lower()).strip("-")
    hst = host_of(u)
    if hst == "gdsets.com":
        kind = urllib.parse.urlsplit(u).path.split("/")[2] if u.count("/") >= 5 else "x"
        return f"gdsets-{kind}-{base}"
    if hst == "deadstubs.com":
        return f"deadstubs-{base}"
    if hst == "deadiverse.com":
        return f"deadiverse-{base}"
    return "sub-" + hashlib.sha1(u.encode()).hexdigest()[:10]


def date_tokens(date):
    y, m, d = date.split("-")
    return {f"{y}-{m}-{d}", f"{y}{m}{d}", f"{y[2:]}{m}{d}", f"{m}{d}{y[2:]}"}


def https_link(u):
    if u.startswith("https://"):
        return u
    return "https://" + u[len("http://"):] if u.startswith("http://") else ""


def stage_build(a):
    recs = read_fetch(a.work)
    cache = json.load(open(os.path.join(a.work, "analysis.json")))
    over = {}
    op = os.path.join(a.work, "overrides.csv")
    if os.path.exists(op):
        over = {r["show_id"]: r for r in csv.DictReader(open(op, encoding="utf-8"))}
    rows = list(csv.DictReader(open(SRC, encoding="utf-8")))
    only_phase = a.phase
    today = _date.today().isoformat()
    outdir = os.path.join(h.ROOT, "docs", "assets", "posters")
    hosted_path = os.path.join(h.DATA, "build", "config", "hosted-substitutes.csv")
    links_path = os.path.join(h.DATA, "substitute-links.csv")
    hosted, links, results, made = [], [], [], {}
    for r in rows:
        rec = recs.get(r["show_id"])
        snippet = r["snippet_only"]
        res = dict(show_id=r["show_id"], date=r["date"], venue=r["venue"], item_type=r["item_type"], snippet_only=snippet, status="", reason="",
                   source_url=r["source_url"], image_url="", hosted_file="", source_px="", hosted_px="", svg_kb="", fallback="")
        if rec is None or (only_phase and rec["phase"] != only_phase):
            res.update(status="pending", reason="not downloaded yet (snippet-only group runs last)" if snippet == "yes" else "not downloaded yet")
            results.append(res)
            continue
        res["image_url"] = rec["image_url"]
        ok = False
        if rec["status"] != "downloaded":
            res.update(status=rec["status"], reason=rec["reason"])
        else:
            an = cache.get(rec["raw"])
            has_date = any(t in rec["image_url"] for t in date_tokens(r["date"]))
            if show := over.get(r["show_id"]):
                res.update(status=show["decision"], reason=show["reason"])
            elif rec.get("generic_page") and host_of(r["source_url"]) == "deadiverse.com" and not has_date:
                res.update(status="mismatch", reason="the show page carries only a generic band photo (Grateful_Dead_1970.jpg), not an ad for this show")
            elif an is None or not an["ok"]:
                res.update(status="failed", reason=(an or {}).get("reason", "not analyzed"))
            else:
                ok = True
        if ok:
            im, size, note = load_image(rec["raw"])
            fn = made.get(rec["raw"])
            if fn is None:
                k = min(1.0, h.FIT / max(im.size))
                if k < 1.0:
                    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
                buf = io.BytesIO()
                im.save(buf, "JPEG", quality=88, optimize=True)
                jpeg = buf.getvalue()
                name = file_name(rec)
                path = os.path.join(outdir, name + ".svg")
                title = f"{LABEL[r['item_type']].capitalize()} for the Grateful Dead show on {r['date']} at {r['venue']}, from {site_name(r['source_url'])} (resized)"
                sha = h.wrap(jpeg, im.width, im.height, title, path)
                fn = made[rec["raw"]] = (name, sha, im.size, os.path.getsize(path), hashlib.sha256(jpeg).hexdigest(), size)
            name, sha, (w, hh), kb, jsha, osize = fn
            res.update(status="hosted", hosted_file=f"assets/posters/{name}.svg", source_px=f"{osize[0]}x{osize[1]}", hosted_px=f"{w}x{hh}", svg_kb=round(kb / 1024))
            page = rec["page_url"] if rec["page_url"] and rec["page_url"] != rec["image_url"] else rec["image_url"]
            sname = site_name(page, r["source_name"])
            who = rec.get("contributor", "")
            state = f"Fetched {today} from {rec['image_url']}. "
            rs = (state + f"The source states no license or reuse terms ({r['license_or_basis'][:230].rstrip()}). Shown as a labeled, credited and linked preview under the project's "
                  f"non-commercial rights policy; the image belongs to its owner. Research rights category: {r['rights_category']}; match: {r['verification']}. "
                  f"Fitted to {w} x {hh} px (original {osize[0]} x {osize[1]}; JPEG SHA-256 {jsha}), stored as an SVG wrapper around the JPEG.")
            hosted.append(dict(show_id=r["show_id"], image_file=f"assets/posters/{name}.svg", source_name=sname, source_kind=r["item_type"], source_id=rec["image_url"],
                               source_url=https_link(page) or https_link(rec["image_url"]) or page, creator=who, rights_statement=rs, license="", license_url="",
                               retrieved_date=today, sha256=sha, card_note=""))
        else:
            link = https_link(rec["page_url"] if rec and rec["page_url"] else r["source_url"])
            if rec and rec["page_url"] and "showlist.php" in rec["page_url"]:
                link = https_link(r["source_url"])
            if link:
                res["fallback"] = "labeled link"
                links.append(dict(show_id=r["show_id"], item_kind=r["item_type"], source_name=site_name(link, r["source_name"]), source_url=link))
            else:
                res["fallback"] = "none (source link is not https)"
        results.append(res)
    hosted.sort(key=lambda x: x["show_id"])
    links.sort(key=lambda x: x["show_id"])
    with open(hosted_path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=h.COLS, lineterminator="\n")
        w.writeheader()
        w.writerows(hosted)
    with open(links_path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["show_id", "item_kind", "source_name", "source_url"], lineterminator="\n")
        w.writeheader()
        w.writerows(links)
    with open(a.results, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(results[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(results)
    from collections import Counter
    c = Counter((x["status"], x["item_type"]) for x in results)
    print("hosted rows", len(hosted), "link rows", len(links), "files", len(made), "MB", round(sum(v[3] for v in made.values()) / 1e6, 1))
    print(sorted(c.items()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("stage", choices=["analyze", "sheets", "build"])
    ap.add_argument("--work", default="/tmp/sub")
    ap.add_argument("--sample", type=int, default=60)
    ap.add_argument("--only", default="")
    ap.add_argument("--phase", type=int, default=0, help="build only rows fetched in this phase (0 = all fetched so far)")
    ap.add_argument("--results", default=RESULTS)
    a = ap.parse_args()
    {"analyze": stage_analyze, "sheets": stage_sheets, "build": stage_build}[a.stage](a)


if __name__ == "__main__":
    main()
