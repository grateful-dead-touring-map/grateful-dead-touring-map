#!/usr/bin/env python3
"""Fetch archive.org GratefulDead collection metadata.

Used for the date cross-check and to pick one linked recording per date
(see build_setlists.py). Metadata only; no audio is downloaded.
Uses the public scrape API (no key). Writes ../archive-org-gd-items-raw.csv.
Run with --force to refresh an existing file.
"""
import argparse
import os

import pandas as pd
import requests

OUT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "archive-org-gd-items-raw.csv"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    if os.path.exists(OUT) and not args.force:
        print(f"{OUT} exists; use --force to refresh")
        return
    rows, cursor = [], None
    while True:
        params = {"q": "collection:GratefulDead",
                  "fields": "identifier,date,venue,coverage,title,creator,mediatype,downloads,avg_rating,num_reviews,source,subject",
                  "count": 5000}
        if cursor:
            params["cursor"] = cursor
        r = requests.get("https://archive.org/services/search/v1/scrape", params=params, timeout=180).json()
        rows += r["items"]
        cursor = r.get("cursor")
        if not cursor:
            break
    df = pd.DataFrame(rows).drop(columns=["mediatype"], errors="ignore")
    df["d"] = df["date"].astype(str).str[:10].where(df["date"].notna())
    df["subject"] = df["subject"].map(lambda x: "; ".join(x) if isinstance(x, list) else x)
    cols = ["identifier", "creator", "date", "title", "venue", "coverage", "d",
            "downloads", "avg_rating", "num_reviews", "source", "subject"]
    df.reindex(columns=cols).to_csv(OUT, index=False)
    print(f"wrote {len(rows)} items to {OUT}")


if __name__ == "__main__":
    main()
