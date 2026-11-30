#!/usr/bin/env python3
"""Spot-check gdshowsdb setlists against the archive.org recording chosen for the same date.

For a seeded sample of shows (several per keyboardist era, plus a few short early setlists), reads the archive.org item
metadata (track titles and description) and counts how many of the gdshowsdb songs
appear there. Metadata only; no audio is fetched. Writes setlist-spot-check.csv next
to this script. Needs network access.

Run:  python3 spot_check_setlists.py [--per-era 4] [--seed 7]
"""
import argparse
import difflib
import os
import re

import pandas as pd
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.path.join(HERE, "..", "..", "data"))
OUT = os.path.join(HERE, "setlist-spot-check.csv")
MATCH_THRESHOLD = 0.8


def norm(s):
    s = s.lower().replace("&", " and ")
    s = re.sub(r"\b(the|a)\b", " ", s)
    s = re.sub(r"[^a-z0-9 ]", "", s)
    return re.sub(r"\s+", " ", s).strip()


def found(song, titles, text):
    n = norm(song)
    if not n:
        return True
    if n in text:
        return True
    return any(difflib.SequenceMatcher(None, n, t).ratio() >= 0.85 for t in titles)


def archive_text(identifier):
    meta = requests.get(f"https://archive.org/metadata/{identifier}", timeout=120).json()
    titles = []
    for f in meta.get("files", []):
        if f.get("source") == "original" and f.get("title"):
            titles.append(norm(f["title"]))
    desc = meta.get("metadata", {}).get("description", "")
    if isinstance(desc, list):
        desc = " ".join(desc)
    desc = re.sub(r"<[^>]+>", " ", desc)
    return titles, norm(desc) + " " + " ".join(titles)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-era", type=int, default=4)
    ap.add_argument("--early", type=int, default=4, help="extra shows from 1965-1968, where setlists are short")
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()

    shows = pd.read_csv(os.path.join(DATA, "shows-clean.csv"), dtype=str, keep_default_na=False)
    ent = pd.read_csv(os.path.join(DATA, "setlist-entries.csv"), dtype=str, keep_default_na=False)
    rec = pd.read_csv(os.path.join(DATA, "recordings.csv"), dtype=str, keep_default_na=False)
    ent = ent[ent.kind == "song"]
    n_songs = ent.groupby("show_id").size()
    pool = shows[shows.show_id.isin(n_songs[n_songs >= 8].index) & shows.date.isin(rec.date)].copy()
    sample = pd.concat([g.sample(min(args.per_era, len(g)), random_state=args.seed)
                        for _, g in pool.groupby("keyboardist")])
    early = shows[shows.show_id.isin(n_songs[n_songs >= 4].index) & shows.date.isin(rec.date)
                  & (shows.date < "1969") & ~shows.show_id.isin(sample.show_id)]
    sample = pd.concat([sample, early.sample(min(args.early, len(early)), random_state=args.seed)])
    recmap = rec.set_index("date")
    rows = []
    for r in sample.sort_values("date").itertuples():
        rid = recmap.loc[r.date, "identifier"]
        songs = list(dict.fromkeys(ent[ent.show_id == r.show_id].song))
        try:
            titles, text = archive_text(rid)
            hit = [s for s in songs if found(s, titles, text)]
            miss = [s for s in songs if s not in hit]
            err = ""
        except Exception as e:  # network or parse problem: record it, do not guess
            hit, miss, err = [], songs, f"{type(e).__name__}"
        pct = len(hit) / len(songs) if songs else 0
        n_day = int((shows.date == r.date).sum())
        note = ""
        if pct < MATCH_THRESHOLD and not err:
            note = ("two shows on this date and one recording per date: the recording may cover the other show"
                    if n_day > 1 else "the recording appears to cover only part of the show (few tracks listed)")
        rows.append(dict(show_id=r.show_id, date=r.date, venue=r.venue, keyboardist=r.keyboardist, recording=rid,
                         recording_type=recmap.loc[r.date, "source_type"], n_songs=len(songs), n_found=len(hit),
                         pct_found=round(pct, 2), match=("yes" if pct >= MATCH_THRESHOLD else "no"),
                         not_found="; ".join(miss), note=note, error=err))
    out = pd.DataFrame(rows)
    out.to_csv(OUT, index=False, encoding="utf-8")
    print(out[["date", "recording_type", "n_songs", "n_found", "pct_found", "match"]].to_string(index=False))
    print(f"\n{(out.match == 'yes').sum()} of {len(out)} shows matched (>= {MATCH_THRESHOLD:.0%} of songs found)")


if __name__ == "__main__":
    main()
