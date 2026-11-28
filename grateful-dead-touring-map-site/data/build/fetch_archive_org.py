#!/usr/bin/env python3
"""Fetch archive.org GratefulDead collection metadata (date cross-check only).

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
                  "fields": "identifier,date,venue,coverage,title,creator,licenseurl,mediatype",
                  "count": 5000}
        if cursor:
            params["cursor"] = cursor
        r = requests.get("https://archive.org/services/search/v1/scrape", params=params, timeout=180).json()
        rows += r["items"]
        cursor = r.get("cursor")
        if not cursor:
            break
    pd.DataFrame(rows).drop(columns=["mediatype"], errors="ignore").to_csv(OUT, index=False)
    print(f"wrote {len(rows)} items to {OUT}")


if __name__ == "__main__":
    main()
