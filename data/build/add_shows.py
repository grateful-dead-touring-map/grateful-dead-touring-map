#!/usr/bin/env python3
"""Append the user-approved extra shows in config/added-shows.csv to the published data files.

build_dataset.py works from the gdshowsdb snapshot and has no stage that adds a show, so these rows are
added afterwards. Run it after `python3 geocoding/publish_venue_points.py --install` and before
build_setlists.py, estimate_miles.py and build_images.py. It is idempotent: rows already present are
left alone. It writes only the text of the new rows; every other line of the files is untouched.

Writes: data/shows-clean.csv (one row, in date order), data/venues.csv (a venue row, appended when the
venue id is new; for an existing venue id only shows, first_date and last_date are recomputed) and
data/cleaning-log.csv (one row per addition, fix id from config/added-shows.csv).
"""
import csv
import io
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.path.join(HERE, ".."))
CONFIG = os.path.join(HERE, "config")


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.reader(f))


def fmt(row):
    buf = io.StringIO()
    csv.writer(buf, lineterminator="\n").writerow(row)
    return buf.getvalue()


def main():
    adds = list(csv.DictReader(open(os.path.join(CONFIG, "added-shows.csv"), encoding="utf-8", newline="")))
    shows_path = os.path.join(DATA, "shows-clean.csv")
    rows = read(shows_path)
    head, body = rows[0], rows[1:]
    ix = {c: i for i, c in enumerate(head)}
    have = {r[ix["show_id"]] for r in body}
    new = [a for a in adds if a["show_id"] not in have]
    if not new:
        print("nothing to add; all rows in added-shows.csv are already present")
        return
    for a in new:
        r = [""] * len(head)
        for c in head:
            if c in a:
                r[ix[c]] = a[c]
        r[ix["show_seq"]] = str(int(a["show_id"].rsplit("_", 1)[1]))
        r[ix["year"]] = a["date"][:4]
        r[ix["has_setlist"]] = "False"
        r[ix["n_songs"]] = "0"
        r[ix["archive_org_recordings"]] = "0"
        r[ix["cleaning_fixes"]] = a["add_id"]
        body.append(r)
    body.sort(key=lambda r: (r[ix["date"]], int(r[ix["show_seq"]])))
    with open(shows_path, "w", encoding="utf-8", newline="") as f:
        f.write(fmt(head) + "".join(fmt(r) for r in body))

    vpath = os.path.join(DATA, "venues.csv")
    vrows = read(vpath)
    vh, vb = vrows[0], vrows[1:]
    vix = {c: i for i, c in enumerate(vh)}
    for a in new:
        dates = sorted(r[ix["date"]] for r in body if r[ix["venue_id"]] == a["venue_id"])
        existing = [v for v in vb if v[vix["venue_id"]] == a["venue_id"]]
        if existing:
            v = existing[0]
            if (v[vix["venue"]], v[vix["city"]]) != (a["venue"], a["city"]):
                sys.exit(f"venue id {a['venue_id']} exists in venues.csv as {v[vix['venue']]}, {v[vix['city']]}, not {a['venue']}, {a['city']}")
        else:
            v = [""] * len(vh)
            for c in vh:
                if c in a:
                    v[vix[c]] = a[c]
            vb.append(v)
        v[vix["shows"]], v[vix["first_date"]], v[vix["last_date"]] = str(len(dates)), dates[0], dates[-1]
    with open(vpath, "w", encoding="utf-8", newline="") as f:
        f.write(fmt(vh) + "".join(fmt(v) for v in vb))

    lpath = os.path.join(DATA, "cleaning-log.csv")
    lrows = read(lpath)
    lh, lb = lrows[0], lrows[1:]
    for a in new:
        entry = [a["show_id"], a["date"], "(row)", "(none)", f"added: {a['venue']}, {a['city']}", a["add_id"], a["reason"]]
        pos = max((i for i, r in enumerate(lb) if r[5].startswith(("F", "O"))), default=-1) + 1
        lb.insert(pos, entry)
    with open(lpath, "w", encoding="utf-8", newline="") as f:
        f.write(fmt(lh) + "".join(fmt(r) for r in lb))
    print(f"added {len(new)} show(s): {', '.join(a['show_id'] for a in new)}")


if __name__ == "__main__":
    main()
