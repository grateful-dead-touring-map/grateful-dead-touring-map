#!/usr/bin/env python3
"""Regenerate ../gdshowsdb-incomplete-shows.csv from shows-clean.csv (read-only) and
config/incomplete-shows-evidence.csv, without rebuilding or touching shows-clean.csv."""
import os
import sys

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, ".."))

shows = pd.read_csv(os.path.join(OUT, "shows-clean.csv"))
inc = shows[shows.data_flags.notna()][["show_id", "date", "venue", "city", "state_abbr", "country_name",
                                       "n_songs", "archive_org_recordings", "data_flags", "show_note", "claim_tags", "gdshowsdb_uuid"]]
ev = pd.read_csv(os.path.join(HERE, "config", "incomplete-shows-evidence.csv"), dtype=str, keep_default_na=False)
inc = inc.merge(ev, on="show_id", how="left")
missing = inc[inc.issue.isna()].show_id.tolist()
if missing:
    sys.exit(f"flagged shows without an evidence row: {missing}")
inc.to_csv(os.path.join(OUT, "gdshowsdb-incomplete-shows.csv"), index=False, encoding="utf-8")
print(f"wrote {len(inc)} rows")
