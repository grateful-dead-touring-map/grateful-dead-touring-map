#!/usr/bin/env python3
"""Write data/images.csv: one row per show with its image_status.

image_status is one of
  hosted  a real image is hosted in this repository (rows in data/build/config/hosted-posters.csv;
          the image file, creator, verbatim rights statement, license, retrieval date and SHA-256 are recorded)
  linked  no hosted image, but a source page exists that the show card links to: a poster page from
          data/poster-links.csv (source_kind "poster") or, where there is none, the Internet Archive
          recording for the date (source_kind "recording", from data/recordings.csv)
  none    no image and no source page, so the card shows the placeholder caption only

The per-image fields (image_file, creator, rights_statement, license, license_url, retrieved_date,
sha256) are empty except on hosted rows. Whether a recording exists is independent of image_status:
the card shows the recording link for every date that has one (data/recordings.csv).

Run from the repository root after build_dataset.py and before src/build_page.py:
    python3 data/build/build_images.py
"""
import os

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.path.join(HERE, ".."))

COLUMNS = ["show_id", "image_status", "source_name", "source_kind", "source_id", "source_url",
           "image_file", "creator", "rights_statement", "license", "license_url", "retrieved_date", "sha256", "card_note"]


def main():
    shows = pd.read_csv(os.path.join(DATA, "shows-clean.csv"), usecols=["show_id", "date", "show_seq"]).sort_values(["date", "show_seq"])
    rec = pd.read_csv(os.path.join(DATA, "recordings.csv")).set_index("date")
    hosted = pd.read_csv(os.path.join(DATA, "build", "config", "hosted-posters.csv"), keep_default_na=False).set_index("show_id")
    plinks = pd.read_csv(os.path.join(DATA, "poster-links.csv"), keep_default_na=False).set_index("show_id")
    both = set(hosted.index) & set(plinks.index)
    if both:
        raise SystemExit(f"shows both hosted and in poster-links.csv: {sorted(both)}")
    rows = []
    for r in shows.itertuples():
        row = dict.fromkeys(COLUMNS, "")
        row["show_id"] = r.show_id
        if r.show_id in hosted.index:
            row.update(hosted.loc[r.show_id].to_dict())
            row["image_status"] = "hosted"
        elif r.show_id in plinks.index:
            x = plinks.loc[r.show_id]
            row.update(image_status="linked", source_name=x.source_name, source_kind="poster", source_url=x.source_url)
        elif r.date in rec.index:
            x = rec.loc[r.date]
            row.update(image_status="linked", source_name="Internet Archive", source_kind="recording",
                       source_id=x.identifier, source_url=x.details_url)
        else:
            row["image_status"] = "none"
        rows.append(row)
    out = pd.DataFrame(rows, columns=COLUMNS)
    path = os.path.join(DATA, "images.csv")
    out.to_csv(path, index=False, lineterminator="\n")
    kinds = out[out.image_status == "linked"].source_kind.value_counts().to_dict()
    print(f"wrote {path}: {out.image_status.value_counts().to_dict()} (linked by kind: {kinds})")


if __name__ == "__main__":
    main()
