#!/usr/bin/env python3
"""Build setlists and one linked recording per date.

Setlists come from gdshowsdb (MIT), the same source as the show list, so no new
license is involved. Song names are normalized with config/song-name-map.csv.
Recordings are chosen from the cached archive.org GratefulDead metadata
(data/archive-org-gd-items-raw.csv, see fetch_archive_org.py). Only links are
stored; no audio is downloaded, embedded or hosted.

Reads : gdshowsdb clone (--cache), data/shows-clean.csv, config/song-name-map.csv,
        data/archive-org-gd-items-raw.csv
Writes: data/setlist-entries.csv, data/songs.csv, data/recordings.csv,
        data/setlist-summary.json, docs/assets/setlists.json,
        and the S-rows of data/cleaning-log.csv (idempotent: S-rows are replaced)

Run:  python3 build_setlists.py [--cache /tmp/gd-build-cache]
"""
import argparse
import json
import os
import re
import subprocess
import unicodedata
from collections import Counter, OrderedDict

import pandas as pd
import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
DATA = os.path.join(ROOT, "data")
CFG = os.path.join(HERE, "config")
ASSETS = os.path.join(ROOT, "docs", "assets")

PINNED_COMMIT = "2ccd86c1f0db284ed1f3967df17f8defc80a387e"
KIND_CODE = {"song": 0, "segment": 1, "jam": 2, "unidentified": 3}
TYPE_CODE = {"sbd": 0, "matrix": 1, "aud": 2, "unknown": 3}
TYPE_RANK = {"sbd": 0, "matrix": 1, "aud": 2, "unknown": 3}
LABELS = ["Set 1", "Set 2", "Set 3", "Set 4", "Encore", "Set"]
NOT_A_SHOW = {"studio", "interview", "interviews", "outtakes", "tuning", "radiospots", "rehearsal", "soundcheck", "sndchk", "commercial"}
ENCORE_MAX = 3  # last of two or more sets with at most this many entries is labeled Encore


def load_shows(cache):
    repo = os.path.join(cache, "gdshowsdb")
    if not os.path.isdir(repo):
        subprocess.check_call(["git", "clone", "https://github.com/jefmsmit/gdshowsdb.git", repo])
        subprocess.check_call(["git", "-C", repo, "checkout", PINNED_COMMIT])
    commit = subprocess.check_output(["git", "-C", repo, "rev-parse", "HEAD"]).decode().strip()
    ddir = os.path.join(repo, "data", "gdshowsdb")
    out = {}
    for fn in sorted(os.listdir(ddir)):
        if not re.fullmatch(r"\d{4}\.yaml", fn):
            continue
        with open(os.path.join(ddir, fn), encoding="utf-8") as f:
            data = yaml.safe_load(f)
        for key, v in data.items():
            parts = key.split("/")
            sid = "-".join(parts[:3]) + "_" + (parts[3] if len(parts) > 3 else "0")
            out[sid] = [[(g[":name"], bool(g[":segued"])) for g in s[":songs"]] for s in (v.get(":sets") or [])]
    return out, commit


def clean_text(s):
    t = unicodedata.normalize("NFC", s).replace("\u2019", "'").replace("\u2018", "'")
    return re.sub(r"\s+", " ", t).strip()


def classify(row):
    ident = str(row["identifier"]).lower()
    toks = [t for t in re.split(r"[^a-z0-9]+", ident) if t]
    subj = str(row.get("subject") or "").lower()
    src = str(row.get("source") or "").lower()
    if "mtx" in toks or "matrix" in ident or "matrix" in subj:
        return "matrix"
    if any(t.startswith("sbd") for t in toks):
        return "sbd"
    if any(t.startswith("aud") for t in toks):
        return "aud"
    if "soundboard" in subj or re.search(r"\b(sbd|soundboard)\b", src):
        return "sbd"
    if "audience" in subj or re.search(r"\b(aud|audience)\b", src):
        return "aud"
    return "unknown"


def is_show_recording(ident):
    """False for studio, interview, tuning, rehearsal and soundcheck items and for items with an unknown day (-00)."""
    low = ident.lower()
    toks = set(t for t in re.split(r"[^a-z0-9]+", low) if t)
    return not (toks & NOT_A_SHOW) and not re.search(r"\d{2,4}-00(-|\b)", low)


def pick_recordings(ia):
    ia = ia[ia["identifier"].map(is_show_recording)].copy()
    d = ia["d"].where(ia["d"].astype(str).str.fullmatch(r"\d{4}-\d{2}-\d{2}"))
    fallback = ia["identifier"].str.extract(r"(\d{4})-?(\d{2})-?(\d{2})").apply(
        lambda r: "-".join(r) if r.notna().all() else None, axis=1)
    ia["day"] = d.fillna(fallback)
    ia["type"] = ia.apply(classify, axis=1)
    ia["rank"] = ia["type"].map(TYPE_RANK)
    ia["downloads"] = pd.to_numeric(ia["downloads"], errors="coerce").fillna(0)
    ia["avg_rating"] = pd.to_numeric(ia["avg_rating"], errors="coerce").fillna(0)
    ia["num_reviews"] = pd.to_numeric(ia["num_reviews"], errors="coerce").fillna(0)
    ia = ia[ia["day"].notna()].sort_values(
        ["day", "rank", "downloads", "avg_rating", "identifier"], ascending=[True, True, False, False, True])
    rows = []
    for day, g in ia.groupby("day", sort=True):
        best = g.iloc[0]
        rows.append(dict(
            date=day, identifier=best["identifier"],
            details_url="https://archive.org/details/" + best["identifier"],
            source_type=best["type"], downloads=int(best["downloads"]),
            avg_rating=(round(best["avg_rating"], 2) if best["num_reviews"] > 0 else ""),
            num_reviews=int(best["num_reviews"]),
            n_items_for_date=len(g), n_sbd_items=int((g["type"] == "sbd").sum())))
    return pd.DataFrame(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default="/tmp/gd-build-cache")
    args = ap.parse_args()

    shows = pd.read_csv(os.path.join(DATA, "shows-clean.csv"), dtype=str, keep_default_na=False)
    raw, commit = load_shows(args.cache)
    if commit != PINNED_COMMIT:
        print(f"warning: gdshowsdb is at {commit}, not the pinned {PINNED_COMMIT}")

    cmap = pd.read_csv(os.path.join(CFG, "song-name-map.csv"), dtype=str, keep_default_na=False)
    mapping = {r.raw_name: r for r in cmap.itertuples()}

    entries, log_rules, log_segue = [], OrderedDict(), []
    variants = [""]
    for sid, date in zip(shows.show_id, shows.date):
        sets = [s for s in raw.get(sid, []) if s]
        n = len(sets)
        for si, s in enumerate(sets):
            if n == 1:
                lab = "Set"
            elif si == n - 1 and len(s) <= ENCORE_MAX:
                lab = "Encore"
            else:
                lab = LABELS[min(si, 3)]
            for pi, (name, segued) in enumerate(s):
                nm = clean_text(name)
                m = mapping.get(nm)
                song, var, kind = (m.song, m.variant, m.kind) if m else (nm, "", "song")
                if var not in variants:
                    variants.append(var)
                cleared = False
                if segued and pi == len(s) - 1:
                    segued, cleared = False, True
                    log_segue.append((sid, date))
                entries.append(dict(show_id=sid, date=date, set_label=lab, position=pi + 1, raw_name=name,
                                    song=song, variant=var, kind=kind, segue_out=int(segued)))
                if m and m.rule_id in ("S01", "S02", "S03", "S04", "S05"):
                    r = log_rules.setdefault(nm, dict(first=(sid, date), n=0, shows=set(), m=m))
                    r["n"] += 1
                    r["shows"].add(sid)
    ent = pd.DataFrame(entries)
    assert len(variants) <= 16

    songs = (ent.groupby(["song", "kind"]).agg(n_shows=("show_id", "nunique"), n_entries=("show_id", "size"),
                                                  first_date=("date", "min"), last_date=("date", "max"))
             .reset_index().sort_values("song", key=lambda s: s.str.lower()).reset_index(drop=True))
    assert songs.song.is_unique
    songs.insert(0, "song_id", range(len(songs)))
    sidx = dict(zip(songs.song, songs.song_id))
    ent.to_csv(os.path.join(DATA, "setlist-entries.csv"), index=False, encoding="utf-8")
    songs.to_csv(os.path.join(DATA, "songs.csv"), index=False, encoding="utf-8")

    ia = pd.read_csv(os.path.join(DATA, "archive-org-gd-items-raw.csv"), dtype=str, keep_default_na=False)
    ia_all = ia
    rec = pick_recordings(ia)
    rec.to_csv(os.path.join(DATA, "recordings.csv"), index=False, encoding="utf-8")

    # compact JSON loaded lazily by the page
    jshows = OrderedDict()
    for sid, g in ent.groupby("show_id", sort=False):
        sets = OrderedDict()
        for r in g.itertuples():
            v = (sidx[r.song] * 16 + variants.index(r.variant)) * 2 + int(r.segue_out)
            sets.setdefault(r.set_label, []).append(v)
        jshows[sid] = [[LABELS.index(l), vals] for l, vals in sets.items()]
    in_data = set(shows.date)
    jrec = {r.date: [r.identifier, TYPE_CODE[r.source_type], int(r.n_items_for_date)]
            for r in rec.itertuples() if r.date in in_data}
    payload = OrderedDict(v=1, labels=LABELS, variants=variants,
                          songs=[[r.song, KIND_CODE[r.kind], int(r.n_shows)] for r in songs.itertuples()],
                          shows=jshows, rec=jrec)
    os.makedirs(ASSETS, exist_ok=True)
    with open(os.path.join(ASSETS, "setlists.json"), "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    # cleaning log: one row per value-changing rule per song name, one per cleared segue
    log = pd.read_csv(os.path.join(DATA, "cleaning-log.csv"), dtype=str, keep_default_na=False)
    log = log[~log.fix_id.str.startswith("S")]
    rows = []
    for nm, r in log_rules.items():
        m = r["m"]
        new = m.song + (f" ({m.variant})" if m.variant else "")
        rows.append(dict(show_id=r["first"][0], date=r["first"][1], field="setlist song", old_value=nm, new_value=new,
                         fix_id=m.rule_id, reason=f"{m.reason}. Applied to {r['n']} setlist "
                                                  f"entr{'y' if r['n'] == 1 else 'ies'} in {len(r['shows'])} show"
                                                  f"{'' if len(r['shows']) == 1 else 's'}; first one shown"))
    for sid, date in log_segue:
        rows.append(dict(show_id=sid, date=date, field="setlist segue", old_value="segue out of the last song of a set",
                         new_value="no segue", fix_id="S07",
                         reason="A segue flag on the last song of a set has nothing to lead into; flag cleared"))
    log = pd.concat([log, pd.DataFrame(rows)], ignore_index=True)
    log.to_csv(os.path.join(DATA, "cleaning-log.csv"), index=False, encoding="utf-8")

    n_with = shows.show_id.isin(set(jshows)).sum()
    dates_with_rec = len(set(shows.date) & set(jrec))
    shows_with_rec = int(shows.date.isin(set(jrec)).sum())
    kc = songs.kind.value_counts().to_dict()
    summary = OrderedDict(
        gdshowsdb_commit=commit, shows=len(shows), shows_with_setlist=int(n_with),
        shows_without_setlist=int(len(shows) - n_with), setlist_entries=int(len(ent)),
        distinct_songs=int(kc.get("song", 0)), distinct_entries_all_kinds=int(len(songs)),
        kinds={k: int(v) for k, v in kc.items()},
        dates=int(shows.date.nunique()), dates_with_recording=dates_with_rec,
        shows_on_dates_with_recording=shows_with_rec, items_excluded_not_a_show=int((~ia_all.identifier.map(is_show_recording)).sum()),
        recordings_by_type={k: int(v) for k, v in rec[rec.date.isin(in_data)].source_type.value_counts().items()},
        short_setlists_le4=int(ent.groupby("show_id").size().le(4).sum()),
        segue_flags_cleared=len(log_segue), variants=variants[1:])
    with open(os.path.join(DATA, "setlist-summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    print(json.dumps(summary, indent=2))
    print("json bytes:", os.path.getsize(os.path.join(ASSETS, "setlists.json")))


if __name__ == "__main__":
    main()
