#!/usr/bin/env python3
"""Write data/images.csv: one row per show with its image_status.

image_status is one of
  hosted  a real image is hosted in this repository (none yet; a later pass)
  linked  no hosted image, but a source page exists that the show card links to
  none    no image and no source page, so the card shows the placeholder caption only

Today the only source with a page for a show is the Internet Archive recording chosen for its date
(data/recordings.csv), so a show is "linked" when its date has a recording and "none" otherwise.
The roadmap's per-image fields (image_file, creator, rights_statement, license, license_url,
retrieved_date, sha256) are present and stay empty until an image is hosted.

Run from the repository root after build_dataset.py and before src/build_page.py:
    python3 data/build/build_images.py
"""
import os

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.path.join(HERE, ".."))

COLUMNS = ["show_id", "image_status", "source_name", "source_kind", "source_id", "source_url",
           "image_file", "creator", "rights_statement", "license", "license_url", "retrieved_date", "sha256"]


def main():
    shows = pd.read_csv(os.path.join(DATA, "shows-clean.csv"), usecols=["show_id", "date", "show_seq"]).sort_values(["date", "show_seq"])
    rec = pd.read_csv(os.path.join(DATA, "recordings.csv")).set_index("date")
    rows = []
    for r in shows.itertuples():
        row = dict.fromkeys(COLUMNS, "")
        row["show_id"] = r.show_id
        if r.date in rec.index:
            x = rec.loc[r.date]
            row.update(image_status="linked", source_name="Internet Archive", source_kind="recording",
                       source_id=x.identifier, source_url=x.details_url)
        else:
            row["image_status"] = "none"
        rows.append(row)
    out = pd.DataFrame(rows, columns=COLUMNS)
    path = os.path.join(DATA, "images.csv")
    out.to_csv(path, index=False, lineterminator="\n")
    print(f"wrote {path}: {out.image_status.value_counts().to_dict()}")


if __name__ == "__main__":
    main()
