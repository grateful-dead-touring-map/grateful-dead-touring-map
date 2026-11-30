#!/usr/bin/env python3
"""Step 3 support: find demolition evidence in each matched venue's English Wikipedia article.

Wikidata rarely flags demolished arenas (state-of-use P5817 is sparse), so this reads the article text
(cached, wikipedia-research) and keeps the sentences that mention demolition, implosion or razing.
The hand verdicts built from this file live in config/demolition-review.csv and are applied by
resolve_venues.py.

  python3 demolition_check.py      # reads venue-geocodes.csv, writes demolition-evidence.csv
"""
import csv
import os
import re

from geo_common import HERE
from research import text
from resolve_venues import wd_entities

DEMOLISH_RE = re.compile(r"\b(demolish\w*|razed|implo\w+|torn down|tore down|wrecking ball|leveled|levelled|"
                         r"destroyed by (a )?fire|burned down|dismantled)\b", re.I)


def main():
    ents = wd_entities()
    with open(os.path.join(HERE, "venue-geocodes.csv"), encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    out = []
    for r in rows:
        qid = r["wikidata_id"]
        if not qid or qid not in ents:
            continue
        title = ents[qid].get("sitelinks", {}).get("enwiki", {}).get("title")
        if not title:
            continue
        _, extract, _, _ = text(title)
        hits = [s.strip() for s in re.split(r"(?<=[.!?])\s+", extract) if DEMOLISH_RE.search(s)]
        out.append(dict(venue_id=r["venue_id"], venue=r["venue"], city=r["city"], wikidata_id=qid,
                        enwiki=title, match_type=r["match_type"], n_hits=len(hits),
                        evidence=" | ".join(h[:300] for h in hits[:3])))
    path = os.path.join(HERE, "demolition-evidence.csv")
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
        w.writeheader()
        w.writerows(out)
    print(f"{len(out)} articles read, {sum(1 for o in out if o['n_hits'])} mention demolition -> {path}")


if __name__ == "__main__":
    main()
