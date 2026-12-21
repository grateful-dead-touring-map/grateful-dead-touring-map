#!/usr/bin/env python3
"""Generate docs/index.html from src/page-template.html and the CSVs in data/.

Run `python3 src/estimate_miles.py` and `python3 data/build/build_setlists.py` first. The
output is a single self-contained page (data inlined as JSON); setlists are loaded lazily by
the page from docs/assets/setlists.json. Readers of the page need no build step.
"""
import json
import math
import os
import re
from html import escape as html_escape

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
DATA = os.path.join(ROOT, "data")

TABLEAU_URL = "https://public.tableau.com/app/profile/erikainnovates/viz/GratefulDead/Dashboard1"
REPO_URL = "https://github.com/grateful-dead-touring-map/grateful-dead-touring-map"


def n(x):
    return f"{int(round(x)):,}"


def build_crew(shows, sidx, image_size):
    """Crew caricatures (data/crew.csv, data/crew-notes.csv). Each person is a backstage pass under the map cockpit
    (pass_label is the band printed on the pass) that opens a card with the "card" notes.
    A note placed on a show id also shows in that show's venue popup and show card. Kept apart from notes.csv
    so crew never count as noted shows. A status other than confirmed renders a "Name pending" badge."""
    people = pd.read_csv(os.path.join(DATA, "crew.csv"), keep_default_na=False)
    cnotes = pd.read_csv(os.path.join(DATA, "crew-notes.csv"), keep_default_na=False)
    if people.person_id.duplicated().any() or not people.status.isin(["confirmed", "pending"]).all():
        raise SystemExit("crew.csv: duplicate person_id, or a status that is not confirmed or pending")
    if people.honor.astype(int).sum() > 1 or not people.pass_label.isin(["Promoter", "Crew", "Office"]).all():
        raise SystemExit("crew.csv: more than one place of honor, or a pass_label that is not Promoter, Crew or Office")
    P, order = {}, []
    for r in people.itertuples():
        paths = [os.path.join(ROOT, "docs", f) for f in (r.image_file, r.thumb_file)]
        if not all(os.path.exists(x) for x in paths) or not r.image_alt or not r.credit:
            raise SystemExit(f"crew.csv {r.person_id}: image or thumbnail missing, or no alt text or credit")
        w, h = image_size(paths[0])
        tw, th = image_size(paths[1])
        P[r.person_id] = [r.name, 1 if r.status == "confirmed" else 0, r.role, r.image_file, w, h, r.image_alt, r.credit,
                          r.thumb_file, tw, th, r.pass_label, int(r.honor)]
        order.append(r.person_id)
    N, C, ON = {}, {}, {}
    for r in cnotes.itertuples():
        titles = [x.strip() for x in r.source_titles.split("|")]
        urls = [x.strip() for x in r.source_urls.split("|")]
        if r.person_id not in P or len(titles) != len(urls) or not all(u.startswith("https://") or u.startswith("http://") for u in urls):
            raise SystemExit(f"crew-notes.csv: bad person_id or sources for {r.placement}/{r.person_id}")
        if r.confidence not in {"high", "medium", "low"} or len(r.note_text) > 800 or "  " in r.note_text:
            raise SystemExit(f"crew-notes.csv {r.placement}/{r.person_id}: bad confidence, text over 800 characters or a double space")
        item = [r.person_id, r.note_text, [[t, u] for t, u in zip(titles, urls)], r.confidence]
        if r.placement == "card":
            C.setdefault(r.person_id, []).append(item)
        elif r.placement in sidx:
            N.setdefault(str(sidx[r.placement]), []).append(item)
            ON.setdefault(r.person_id, []).append(sidx[r.placement])
        else:
            raise SystemExit(f"crew-notes.csv: placement {r.placement} is not a show id in shows-clean.csv or card")
    missing = [p for p in order if p not in C]
    if missing:
        raise SystemExit(f"crew-notes.csv: no card note for {missing}")
    return {"P": P, "O": order, "N": N, "C": C, "ON": {k: sorted(v) for k, v in ON.items()}}


def build_credits():
    """Deadheads who helped shape the map (data/credits.csv: name, credit). Row order is page order, so the first row is credited first.
    Returns the list items for the credits section; the text is escaped here, so plain text in the CSV is enough."""
    rows = pd.read_csv(os.path.join(DATA, "credits.csv"), keep_default_na=False)
    if list(rows.columns) != ["name", "credit"] or rows.empty:
        raise SystemExit("credits.csv: needs the columns name, credit and at least one row")
    if rows.name.str.strip().eq("").any() or rows.name.duplicated().any() or rows.credit.str.strip().eq("").any():
        raise SystemExit("credits.csv: every row needs a name (no repeats) and a credit")
    if (rows.credit.str.len() > 300).any() or rows.credit.str.contains("  ").any() or rows.name.str.contains("  ").any():
        raise SystemExit("credits.csv: credit over 300 characters, or a double space")
    items = []
    for i, r in enumerate(rows.itertuples(), 1):
        items.append(f'      <li class="credit"><span class="credit-no" aria-hidden="true">{i}</span>'
                     f'<div class="credit-body"><h3>{html_escape(r.name)}</h3><p>{html_escape(r.credit)}</p></div></li>')
    return "\n".join(items)


def main():
    shows = pd.read_csv(os.path.join(DATA, "shows-clean.csv"), dtype={"show_seq": int}).sort_values(["date", "show_seq"]).reset_index(drop=True)
    venues = pd.read_csv(os.path.join(DATA, "venues.csv"))
    clog = pd.read_csv(os.path.join(DATA, "cleaning-log.csv"))
    legs = pd.read_csv(os.path.join(DATA, "travel-legs.csv")).set_index("show_id")
    summ = json.load(open(os.path.join(DATA, "travel-summary.json")))
    src_rows = len(pd.read_csv(os.path.join(DATA, "gdshowsdb-shows.csv")))
    sl = json.load(open(os.path.join(ROOT, "docs", "assets", "setlists.json"), encoding="utf-8"))
    sl_summ = json.load(open(os.path.join(DATA, "setlist-summary.json")))
    spot = pd.read_csv(os.path.join(ROOT, "data", "build", "setlist-spot-check.csv"))
    bands = pd.read_csv(os.path.join(DATA, "build", "config", "band-eras.csv")).set_index("era_id")
    rec_types = pd.read_csv(os.path.join(DATA, "recordings.csv")).set_index("date").source_type
    landmarks = pd.read_csv(os.path.join(DATA, "landmarks.csv"), keep_default_na=False)
    notes = pd.read_csv(os.path.join(DATA, "notes.csv"), keep_default_na=False)
    images = pd.read_csv(os.path.join(DATA, "images.csv"), keep_default_na=False).set_index("show_id")
    if set(images.index) != set(shows.show_id) or not images.image_status.isin(["hosted", "linked", "none"]).all():
        raise SystemExit("images.csv does not match shows-clean.csv (run data/build/build_images.py) or has a bad image_status")
    plinks = pd.read_csv(os.path.join(DATA, "poster-links.csv"), keep_default_na=False)
    if plinks.show_id.duplicated().any() or not set(plinks.show_id) <= set(shows.show_id):
        raise SystemExit("poster-links.csv has a duplicate show_id or a show_id that is not in shows-clean.csv")
    if not plinks.source_url.str.startswith("https://").all() or not (plinks.thumb_url == "").eq(~plinks.thumb_url.str.startswith("https://")).all():
        raise SystemExit("poster-links.csv: source_url and thumb_url must be https URLs (thumb_url may be empty)")
    pl_ids = set(plinks.show_id)
    kind_poster = set(images.index[(images.image_status == "linked") & (images.source_kind == "poster")])
    if pl_ids != kind_poster:
        raise SystemExit("images.csv poster rows do not match poster-links.csv (run data/build/build_images.py)")
    sub_path = os.path.join(DATA, "substitute-links.csv")
    sublinks = pd.read_csv(sub_path, keep_default_na=False) if os.path.exists(sub_path) else pd.DataFrame(columns=["show_id", "item_kind", "source_name", "source_url"])
    if sublinks.show_id.duplicated().any() or not set(sublinks.show_id) <= set(shows.show_id) or set(sublinks.show_id) & pl_ids:
        raise SystemExit("substitute-links.csv has a duplicate show_id, an unknown show_id or a show that is also in poster-links.csv")
    if not sublinks.source_url.str.startswith("https://").all() or not sublinks.item_kind.isin(["ticket", "ad", "program"]).all():
        raise SystemExit("substitute-links.csv: https source_url and item_kind ticket, ad or program required")
    kind_sub = set(images.index[(images.image_status == "linked") & images.source_kind.isin(["ticket", "ad", "program"])])
    if set(sublinks.show_id) != kind_sub:
        raise SystemExit("images.csv ticket, ad and program link rows do not match substitute-links.csv (run data/build/build_images.py)")
    rec_rows = images[(images.image_status == "linked") & (images.source_kind == "recording")]
    if not (rec_rows.source_name.nunique() == 1 and rec_rows.source_name.iloc[0] == "Internet Archive"):
        raise SystemExit("recording-linked images must all come from Internet Archive recordings; the card builds its link from setlists.json")
    for sid, r in rec_rows.iterrows():
        if sl["rec"].get(sid.split("_")[0], [None])[0] != r.source_id:
            raise SystemExit(f"images.csv source_id for {sid} does not match the recording in setlists.json")
    IMG = ["Archive.org", "recording"]
    hosted = images[images.image_status == "hosted"]
    for sid, r in hosted.iterrows():
        path = os.path.join(ROOT, "docs", r.image_file)
        if not os.path.exists(path):
            raise SystemExit(f"hosted image missing for {sid}: {r.image_file}")
        if not (r.rights_statement and r.sha256 and r.source_url.startswith("https://")):
            raise SystemExit(f"hosted image {sid} lacks a rights statement, source URL or SHA-256")
        if r.source_kind in ("poster", "photo", "clipping") or r.license:
            if not (r.license and r.license_url and r.creator):
                raise SystemExit(f"hosted image {sid} lacks creator, license or license URL")

    # compact data for the page
    kb_labels = list(shows.groupby("keyboardist").date.min().sort_values().index)
    guests = [""] + sorted(shows.keyboardist_guests.dropna().unique())
    vids = list(venues.venue_id)
    vidx = {v: i for i, v in enumerate(vids)}


    labels = list(venues.location_label.drop_duplicates())
    # extra words the venue search also matches: the full state, province or region and the country, plus Europe for the European countries.
    # US shows skip the country name, so "united" does not match nearly every show.
    europe = {"United Kingdom", "France", "Denmark", "Germany", "Netherlands", "Luxembourg", "Spain", "Sweden"}
    def search_words(r):
        words = [r.state_region] + ([] if r.country_name == "United States" else [r.country_name]) + (["Europe"] if r.country_name in europe else [])
        return " ".join(dict.fromkeys(w for w in words if isinstance(w, str) and w))
    V = []
    for r in venues.itertuples():
        reg = r.state_abbr if r.country_name == "United States" else r.country_name
        src = r.geocode_source_url if r.geocode_source_url != "https://www.geonames.org/" else ""
        V.append([r.venue, r.city, reg, round(r.lat, 4), round(r.lon, 4), r.country_name, r.geocode_confidence,
                  labels.index(r.location_label), src, search_words(r)])
    wos_unverified = set(pd.read_csv(os.path.join(DATA, "build", "config", "wos-unverified.csv"))["show_id"])
    wb = bands.loc["wall-of-sound"]
    bad = [i for i in wos_unverified if i not in set(shows.show_id) or not wb.start_date <= shows.set_index("show_id").loc[i, "date"] <= wb.end_date]
    if bad:
        raise SystemExit(f"wos-unverified.csv: not a show inside the Wall of Sound era window: {bad}")
    S = []
    for r in shows.itertuples():
        lg = legs.loc[r.show_id]
        flags = (1 if r.show_id in sl["shows"] else 0) | (2 if r.date in sl["rec"] else 0)
        wos, proto = bands.loc["wall-of-sound"], bands.loc["wall-of-sound-prototype"]
        flags |= (16 if wos.start_date <= r.date <= wos.end_date else 0) | (32 if proto.start_date <= r.date <= proto.end_date else 0)
        flags |= {"hosted": 128, "linked": 64, "none": 0}[images.loc[r.show_id, "image_status"]]
        if r.show_id in wos_unverified:
            flags |= 256
        if r.date in sl["rec"]:
            flags |= sl["rec"][r.date][1] << 2
        S.append([r.date, vidx[r.venue_id], kb_labels.index(r.keyboardist),
                  guests.index(r.keyboardist_guests) if isinstance(r.keyboardist_guests, str) else 0,
                  1 if isinstance(r.show_note, str) else 0,
                  round(float(lg.est_miles)), 1 if lg["mode"] == "air" else 0, 1 if lg["mode"] == "start" else 0,
                  int(r.show_seq), flags])
    eras = []
    for i, lab in enumerate(kb_labels):
        sub = shows[shows.keyboardist == lab]
        eras.append([i, sub.date.min()[:4], sub.date.max()[:4]])
    by_year = [[int(y), v["est"]] for y, v in sorted(summ["by_year"].items(), key=lambda kv: int(kv[0]))]
    wos = bands.loc["wall-of-sound"]
    in_band = shows[(shows.date >= wos.start_date) & (shows.date <= wos.end_date)]
    if in_band.date.min() != wos.start_date or in_band.date.max() != wos.end_date:
        raise SystemExit("Wall of Sound era: first or last date is not a show date in shows-clean.csv")
    sidx = {sid: i for i, sid in enumerate(shows.show_id)}
    lm_cats = [["first_last", "First or last"], ["festival", "Festival or event"], ["venue_opening_closing", "Venue opening or closing"],
               ["recognition", "Recognition"], ["sound_era", "Sound-system era"]]
    cat_ids = [c[0] for c in lm_cats]
    conf_ok = {"high", "medium", "low"}
    LM = []
    for r in landmarks.itertuples():
        also = [x for x in r.also_show_ids.split(";") if x]
        for sid in [r.show_id] + also:
            if sid not in sidx:
                raise SystemExit(f"landmarks.csv {r.landmark_id}: show_id {sid} is not in shows-clean.csv")
        if r.category not in cat_ids or r.confidence not in conf_ok or not r.source_url.startswith("http"):
            raise SystemExit(f"landmarks.csv {r.landmark_id}: bad category, confidence or source_url")
        if not r.kind_label.strip():
            raise SystemExit(f"landmarks.csv {r.landmark_id}: kind_label is empty (the card and popup say what the landmark is for that show)")
        LM.append([r.label, cat_ids.index(r.category), [sidx[r.show_id]] + [sidx[x] for x in also], r.source_url, r.source_url_2, r.confidence, r.kind_label])
    note_cats = {"private", "festival", "venue_opening_closing", "broadcast", "benefit", "first_last", "recording_release", "lineup", "sound_system"}
    NT = {}
    for r in notes.itertuples():
        if r.show_id not in sidx:
            raise SystemExit(f"notes.csv {r.note_id}: show_id {r.show_id} is not in shows-clean.csv")
        if r.category not in note_cats or r.confidence not in conf_ok or not r.source_url.startswith("http"):
            raise SystemExit(f"notes.csv {r.note_id}: bad category, confidence or source_url")
        if len(r.note_text) > 200 or len(r.short_quote.split()) > 25:
            raise SystemExit(f"notes.csv {r.note_id}: note_text over 200 characters or short_quote over 25 words")
        NT.setdefault(str(sidx[r.show_id]), []).append([r.note_text, r.source_title, r.source_url, r.source_type, r.short_quote, r.confidence])
    # Shows from a window when a band member was away (data/build/config/drummer-away.csv): a plain note in the popup and
    # show card, with no band, filter, key or legend item. Kept apart from NT so the van does not treat these shows as
    # noted stops (no extra pause, no "Noted show" line). The window must start and end on show dates.
    AW = []
    # data/build/config/popup-notes.csv uses the same channel for a plain note on one show or a run of shows (for
    # example a venue correction), also without any effect on the van.
    for note_file in ("drummer-away.csv", "popup-notes.csv"):
        away = pd.read_csv(os.path.join(DATA, "build", "config", note_file), keep_default_na=False)
        for r in away.itertuples():
            in_window = shows[(shows.date >= r.first_date) & (shows.date <= r.last_date)]
            if in_window.empty or in_window.date.min() != r.first_date or in_window.date.max() != r.last_date:
                raise SystemExit(f"{note_file} {r.first_date} to {r.last_date}: first or last date is not a show date in shows-clean.csv")
            if len(r.note_text) > 200 or r.confidence not in conf_ok or not r.source_url.startswith("http") or r.source_type not in {"band_archive", "reference_database", "fan_research"}:
                raise SystemExit(f"{note_file} {r.first_date}: note over 200 characters, bad confidence, source_url or source_type")
            AW.append([r.first_date, r.last_date, r.note_text, r.source_title, r.source_url, r.source_type, r.confidence])
    ps_names = list(dict.fromkeys(list(plinks.source_name) + list(sublinks.source_name)))
    PL = {}
    for r in sublinks.itertuples():
        PL[str(sidx[r.show_id])] = [ps_names.index(r.source_name), r.source_url, 0, r.item_kind]
    for r in plinks.itertuples():
        derived = r.source_url[:-5] + ".jpg" if r.source_url.endswith(".html") else None
        PL[str(sidx[r.show_id])] = [ps_names.index(r.source_name), r.source_url, 0 if not r.thumb_url else 1 if r.thumb_url == derived else r.thumb_url]
    def image_size(path):
        if path.endswith(".svg"):
            m = re.search(r'<svg[^>]*\swidth="(\d+)"[^>]*\sheight="(\d+)"', open(path, encoding="utf-8").read(2000))
            return int(m.group(1)), int(m.group(2))
        from PIL import Image
        return Image.open(path).size
    HO = {}
    for sid, r in hosted.iterrows():
        w, h = image_size(os.path.join(ROOT, "docs", r.image_file))
        HO[str(sidx[sid])] = [r.image_file, r.source_name, r.source_url, r.creator, r.license_url, r.license, w, h, r.source_kind, r.card_note if isinstance(r.card_note, str) else ""]
    vp_path = os.path.join(DATA, "venue-photos.csv")
    VP, vp_skipped = {}, []
    if os.path.exists(vp_path):
        for r in pd.read_csv(vp_path, keep_default_na=False).itertuples():
            if r.show_id not in sidx:
                raise SystemExit(f"venue-photos.csv: {r.show_id} is not in shows-clean.csv")
            if r.kind not in ("hosted", "link") or not r.label or not r.source_page.startswith("http"):
                raise SystemExit(f"venue-photos.csv {r.show_id}: bad kind, label or source_page")
            if images.loc[r.show_id, "image_status"] == "hosted" or r.show_id in pl_ids or r.show_id in set(sublinks.show_id):
                vp_skipped.append(r.show_id)
                continue
            w = hh = 0
            if r.kind == "hosted":
                fp = os.path.join(ROOT, "docs", r.image_file)
                if not os.path.exists(fp):
                    raise SystemExit(f"venue photo missing for {r.show_id}: {r.image_file}")
                w, hh = image_size(fp)
            VP[str(sidx[r.show_id])] = [r.image_file if r.kind == "hosted" else "", r.label, r.flag_line, r.source_page, r.holder, r.license, r.license_url, w, hh, r.venue_id]
        if vp_skipped:
            print("venue photos left out because the show now has a poster page or hosted image:", vp_skipped)
    vp_hosted = [v for v in VP.values() if v[0]]
    # Photos that fans shared of their own posters (data/contributed-photos.csv): a labeled, credited image in that show's popup.
    CP = {}
    cp_path = os.path.join(DATA, "contributed-photos.csv")
    if os.path.exists(cp_path):
        for r in pd.read_csv(cp_path, keep_default_na=False).itertuples():
            if r.show_id not in sidx or str(sidx[r.show_id]) in CP:
                raise SystemExit(f"contributed-photos.csv: {r.show_id} is not in shows-clean.csv or appears twice")
            if not (r.label and r.artist and r.credit and r.alt and r.rights):
                raise SystemExit(f"contributed-photos.csv {r.show_id}: label, artist, credit, alt and rights are all required")
            fp = os.path.join(ROOT, "docs", r.image_file)
            if not r.image_file.startswith("assets/contributed/") or not os.path.exists(fp):
                raise SystemExit(f"contributed-photos.csv {r.show_id}: image must be an existing file under docs/assets/contributed/")
            if os.path.getsize(fp) > 300_000:
                raise SystemExit(f"contributed-photos.csv {r.show_id}: image over 300 KB; resize it")
            w, hh = image_size(fp)
            CP[str(sidx[r.show_id])] = [r.image_file, r.label, r.artist, r.credit, r.alt, w, hh]
    CR = build_crew(shows, sidx, image_size)
    van_cfg = json.load(open(os.path.join(DATA, "build", "config", "van-view.json"), encoding="utf-8"))
    van_cfg.pop("_note", None)
    van_cfg["wall_unverified"] = sorted(shows.set_index("show_id").loc[i, "date"] for i in wos_unverified)
    # Wall of Sound reach (data/build/config/wall-reach.csv): one row per Wall-era show with its verification class,
    # confidence and setting. Every era show gets both reach zones; the class only changes the show's wording.
    wr = pd.read_csv(os.path.join(DATA, "build", "config", "wall-reach.csv"), keep_default_na=False)
    wr_classes, wr_conf = ["full", "partial", "setup_not_documented", "unverified"], ["high", "medium", "low", ""]
    if sorted(wr.show_id) != sorted(in_band.show_id) or wr.show_id.duplicated().any():
        raise SystemExit("wall-reach.csv: needs exactly one row per Wall of Sound era show")
    if not set(wr.wall_class) <= set(wr_classes) or not set(wr.confidence) <= set(wr_conf) or not set(wr.setting) <= {"open_air", "indoor"}:
        raise SystemExit("wall-reach.csv: bad wall_class, confidence or setting")
    wr_by = wr.set_index("show_id")
    if sorted(wr_by.index[wr_by.wall_class == "unverified"]) != sorted(wos_unverified):
        raise SystemExit("wall-reach.csv: unverified shows differ from wos-unverified.csv")
    wr_dates = lambda k: sorted(shows.set_index("show_id").loc[list(wr_by.index[wr_by.wall_class == k]), "date"])
    if wr_dates("partial") != sorted(van_cfg["wall_partial"]) or not set(van_cfg["wall_key"]) <= set(wr_dates("full")):
        raise SystemExit("wall-reach.csv: partial or full shows disagree with van-view.json")
    WR = {str(sidx[r.show_id]): [wr_classes.index(r.wall_class), wr_conf.index(r.confidence), 1 if r.setting == "open_air" else 0] for r in wr.itertuples()}
    van_cfg["hornsby_absences"] = sorted(pd.read_csv(os.path.join(DATA, "build", "config", "keyboardist-hornsby-absences.csv")).date)
    vp_cfg = pd.read_csv(os.path.join(DATA, "build", "config", "van-plates.csv"), keep_default_na=False, dtype=str)
    city_of = {r.venue_id: f"{r.city}, {r.state_abbr if isinstance(r.state_abbr, str) and r.state_abbr else r.country_name}" for r in venues.itertuples()}
    by_venue, by_city, by_card, train = {}, {}, {}, {}
    for r in vp_cfg.itertuples():
        if r.kind not in ("venue", "city", "postcard", "train") or not os.path.exists(os.path.join(ROOT, "docs", r.file)):
            raise SystemExit(f"van-plates.csv: bad kind or missing file {r.file}")
        if r.kind in ("venue", "postcard") and r.key not in vidx:
            raise SystemExit(f"van-plates.csv: unknown venue {r.key}")
        if r.kind == "city" and r.key not in set(city_of.values()):
            raise SystemExit(f"van-plates.csv: unknown city {r.key}")
        if r.kind == "train":
            if r.key != "car" and not r.key.isdigit() or r.key in train:
                raise SystemExit(f"van-plates.csv: train key must be car or a unique route order, got {r.key}")
            train[r.key] = r.file
        elif r.kind == "postcard":
            by_card.setdefault(r.key, []).append([r.date_from, r.date_to, r.file, r.label])
        else:
            (by_venue if r.kind == "venue" else by_city).setdefault(r.key, []).append([r.date_from, r.date_to, r.file])
    plates = {}
    for vid, vi in vidx.items():
        rows = by_venue.get(vid) or by_city.get(city_of.get(vid))
        if rows:
            plates[str(vi)] = sorted(rows)
    van_cfg["venue_plates"] = plates
    van_cfg["postcards"] = {str(vidx[vid]): sorted(rows) for vid, rows in by_card.items()}
    views = sorted((int(k), f) for k, f in train.items() if k != "car")
    if views and ("car" not in train or [k for k, _ in views] != list(range(1, len(views) + 1))):
        raise SystemExit("van-plates.csv: train rows need a car row and route orders 1..n")
    van_cfg["train"] = {"car": train.get("car", ""), "views": [f for _, f in views]}
    refs = []
    for r in vp_cfg.itertuples():
        urls = [u.rstrip(".,") for u in re.findall(r"https?://[^\s;]+", r.references)]
        if urls:
            refs.append([("Postcard: " + r.label) if r.kind == "postcard" else r.label, urls])
    van_cfg["plate_refs"] = refs
    vn = pd.read_csv(os.path.join(DATA, "build", "config", "van-stop-notes.csv"), keep_default_na=False)
    if sorted(vn.show_id) != sorted(sidx) or vn.show_id.duplicated().any():
        raise SystemExit("van-stop-notes.csv: needs exactly one row per show in shows-clean.csv")
    if (vn.note.str.strip() == "").any() or (vn.note.str.len() > 200).any() or not set(vn.status) <= {"ok", "needs_content"}:
        raise SystemExit("van-stop-notes.csv: empty note, note over 200 characters, or status other than ok / needs_content")
    notes_by_i, note_src = [""] * len(S), {}
    for r in vn.itertuples():
        notes_by_i[sidx[r.show_id]] = r.note
        urls = [u.rstrip(".,") for u in re.findall(r"https?://[^\s;]+", r.source)] if r.status == "ok" else []
        if urls:
            note_src[str(sidx[r.show_id])] = urls
    van_cfg["notes"], van_cfg["note_src"] = notes_by_i, note_src
    data = dict(y0=int(shows.year.min()), y1=int(shows.year.max()), K=kb_labels, G=guests, V=V, P=labels, S=S, E=eras, Y=by_year,
                W=[wos.label, wos.start_date, wos.end_date, len(in_band)], LC=lm_cats, LM=LM, NT=NT, AW=AW, WR=WR, IMG=IMG, PS=ps_names, PL=PL, HO=HO, VP=VP, CP=CP, CR=CR, VAN=van_cfg)

    # numbers for the text
    conf = shows.geocode_confidence.value_counts()
    prec = shows.location_precision.value_counts()
    vl = ["building", "site", "address", "approximate"]
    rows = len(shows)
    dates = shows.date.nunique()
    ia_have = int((shows.drop_duplicates("date").archive_org_recordings > 0).sum())
    ia_only = len(pd.read_csv(os.path.join(DATA, "archive-org-dates-not-in-gdshowsdb.csv")))
    name_cities = venues.groupby("venue").city.nunique()
    shared = set(name_cities[name_cities > 1].index)
    fix_ids = clog.fix_id.value_counts()
    fix_encoding = int(sum(fix_ids.get(f, 0) for f in ["F01", "F02", "F03", "F04", "F05"]))
    fix_typos = int(sum(fix_ids.get(f, 0) for f in ["F06", "F07", "F08", "F09"]))
    guests_n = shows.keyboardist_guests.value_counts()
    peak = max(summ["by_year"].items(), key=lambda kv: kv[1]["est"])
    est = summ["est_total"]
    air = summ["by_mode"].get("air", 0)
    ten = lambda x: n(round(x, -4))
    vals = {
        "rows": n(rows), "dates": n(dates), "venues": n(venues.venue_id.nunique()),
        "places": n(shows.groupby(["city", "state_region", "country_name"]).ngroups),
        "vl_venues": n((venues.location_precision.isin(vl)).sum()), "vl_venues_pct": f"{venues.location_precision.isin(vl).mean() * 100:.0f}",
        "vl_shows": n(shows.location_precision.isin(vl).sum()), "vl_pct": f"{shows.location_precision.isin(vl).mean() * 100:.0f}",
        "city_venues": n((~venues.location_precision.isin(vl)).sum()),
        "p_building": n(prec.get("building", 0)), "p_site": n(prec.get("site", 0)), "p_approx": n(prec.get("approximate", 0)),
        "p_address": n(prec.get("address", 0)), "p_city": n(prec.get("city", 0)), "p_county": n(prec.get("county", 0)),
        "y0": data["y0"], "y1": data["y1"], "src_rows": n(src_rows),
        "hi_n": n(conf.get("high", 0)), "hi_pct": f"{conf.get('high', 0) / rows * 100:.1f}",
        "med_n": n(conf.get("medium", 0)), "med_pct": f"{conf.get('medium', 0) / rows * 100:.1f}",
        "low_n": n(conf.get("low", 0)),
        "clog_rows": n(len(clog)), "fix_encoding": fix_encoding, "fix_typos": fix_typos,
        "shared_names": len(shared), "shared_rows": n(shows.venue.isin(shared).sum()),
        "kb_multi": n(shows.keyboardist.str.contains("&").sum()),
        "ia_have": n(ia_have), "ia_pct": f"{ia_have / dates * 100:.0f}", "ia_missing": n(dates - ia_have),
        "ia_only": n(ia_only),
        "legs": n(summ["legs"]), "miles_est_short": ten(est), "miles_est_k": ten(est),
        "miles_low_k": ten(summ["low_total"]), "miles_high_k": ten(summ["high_total"]),
        "laps": f"{est / 24901:.0f}", "peak_year": peak[0], "peak_miles": n(round(peak[1]["est"], -3)),
        "air_share": f"{air / est * 100:.0f}",
        "g_lagin": int(guests_n.get("Ned Lagin", 0)), "g_hornsby": int(guests_n.get("Bruce Hornsby", 0)),
        "g_tc": int(guests_n.get("Tom Constanten", 0)),
        "sl_shows": n(sl_summ["shows_with_setlist"]), "sl_pct": f"{sl_summ['shows_with_setlist'] / rows * 100:.0f}",
        "sl_none": n(sl_summ["shows_without_setlist"]), "rec_only": sum(1 for x in S if x[9] & 3 == 2), "sl_entries": n(sl_summ["setlist_entries"]),
        "songs_n": n(sl_summ["distinct_songs"]),
        "rec_dates": n(sl_summ["dates_with_recording"]), "rec_dates_pct": f"{sl_summ['dates_with_recording'] / dates * 100:.0f}",
        "rec_shows": n(sl_summ["shows_on_dates_with_recording"]),
        "rec_sbd_pct": f"{(rec_types.loc[list(sl['rec'])] == 'sbd').mean() * 100:.0f}",
        "spot_n": len(spot), "spot_ok": int((spot.match == "yes").sum()),
        "wos_n": len(in_band), "wos_venues": in_band.venue_id.nunique(), "wos_start": wos.start_date, "wos_end": wos.end_date,
        "wos_key": len(van_cfg["wall_key"]), "hornsby_abs": len(van_cfg["hornsby_absences"]),
        "venue_hand": n(pd.read_csv(os.path.join(DATA, "build", "geocoding", "config", "venue-overrides.csv")).venue_id.nunique()),
        "keith_only": int((pd.read_csv(os.path.join(DATA, "build", "config", "show-overrides.csv")).query("override_id == 'O03' and field == 'keyboardist'")).show_id.nunique()),
        "lm_n": len(landmarks), "lm_pins": int((landmarks.category != "sound_era").sum()), "notes_n": len(notes), "notes_shows": notes.show_id.nunique(), "away_n": sum(len(shows[(shows.date >= r.first_date) & (shows.date <= r.last_date)]) for r in away.itertuples()),
        "img_poster": n(len(plinks)), "img_thumbs": n((plinks.thumb_url != "").sum()), "img_hosted": n(len(hosted)), "img_sublinks": n(len(sublinks)), "img_unlicensed": n((hosted.license == "").sum()), "img_licensed": n((hosted.license != "").sum()),
        "img_rec": n(sl_summ["shows_on_dates_with_recording"]),
        "vp_n": n(len(VP)), "vp_hosted": n(len(vp_hosted)), "vp_link": n(len(VP) - len(vp_hosted)), "vp_images": n(len({v[0] for v in vp_hosted})),
        "vp_venues": n(len({v[9] for v in VP.values()})),
        "tableau_url": TABLEAU_URL, "repo_url": REPO_URL,
        "credits_html": build_credits(),
    }
    html = open(os.path.join(HERE, "page-template.html"), encoding="utf-8").read()
    vals["poster_js"] = open(os.path.join(HERE, "placeholder-poster.js"), encoding="utf-8").read().split("if (typeof module")[0].rstrip()
    for k, v in vals.items():
        html = html.replace("{{" + k + "}}", str(v))
    left = [s for s in html.split("{{")[1:]]
    if left:
        raise SystemExit("unfilled placeholders: " + ", ".join(s.split("}}")[0] for s in left))
    blob = json.dumps(data, separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/")
    html = html.replace("__DATA__", blob)
    for tag, name in (("/*__VAN_ENGINE__*/", "van-engine.js"), ("/*__VAN_NOTEBOOK__*/", "van-notebook.js"), ("/*__VAN_VIEW__*/", "van-view.js")):
        js = open(os.path.join(HERE, name), encoding="utf-8").read().replace("</", "<\\/")
        if tag not in html or "{{" in js:
            raise SystemExit(f"{name}: placeholder missing in the template, or the file contains a double brace")
        html = html.replace(tag, js)
    html = html.replace("/*__VAN_CSS__*/", open(os.path.join(HERE, "van-view.css"), encoding="utf-8").read())
    out = os.path.join(ROOT, "docs", "index.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"wrote {out} ({len(html) / 1024:.0f} KB)")
    print({k: vals[k] for k in ["rows", "venues", "places", "ia_have", "shared_names", "air_share", "peak_year", "laps"]})


if __name__ == "__main__":
    main()
