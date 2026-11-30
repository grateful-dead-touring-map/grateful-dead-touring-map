#!/usr/bin/env python3
"""Step 5: list the venues that need Erika's review, one row per venue, with the evidence.

  python3 build_review_list.py    # run after resolve_venues.py and validate_venues.py

Priority 1: a decision or a data fix (config/review-decisions.csv, wrong-city distance verdicts,
            several venue ids on one building).
Priority 2: a venue-level point at low confidence, or a spot check that was not confirmed.
Priority 3: city fallback, where an address from Erika's own sources would let us place the venue.

Each decision in config/review-decisions.csv closes the reasons in its closes column, for one venue or, with
venue_id '*', for every venue. status is 'decided' when every reason for the venue is closed, otherwise 'open'.
"""
import csv
import os
from collections import defaultdict

from collect_candidates import load_venues
from geo_common import CONFIG, HERE


def load(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def main():
    geo = {g["venue_id"]: g for g in load(os.path.join(HERE, "venue-geocodes.csv"))}
    venues = {v["venue_id"]: v for v in load_venues()}
    items = defaultdict(list)  # venue_id -> [(priority, reason, question, evidence)]
    decided = defaultdict(dict)  # venue_id -> {reason: "D1: decision text"}
    blanket = {}

    for d in load(os.path.join(CONFIG, "review-decisions.csv")):
        text = f"{d['decision_id']}: {d['decision']}" if d["decision"] else ""
        target = blanket if d["venue_id"] == "*" else decided[d["venue_id"]]
        for reason in filter(None, d["closes"].split(";")):
            target[reason] = text
        if d["venue_id"] != "*":
            items[d["venue_id"]].append((1, "decision", d["question"], d["evidence"]))
    for d in load(os.path.join(HERE, "validation-distance.csv")):
        if d["verdict"] == "wrong_city" and not any(r == "decision" for _, r, _, _ in items[d["venue_id"]]):
            items[d["venue_id"]].append((1, "wrong_city", "Fix the city field?", d["explanation"]))
    for s in load(os.path.join(HERE, "shared-points.csv")):
        ids = s["venue_ids"].split("; ")
        campus = all(geo[i]["match_type"] == "campus_or_grounds" for i in ids)
        for vid in ids:
            others = ", ".join(i for i in ids if i != vid)
            if campus:
                items[vid].append((2, "shared_campus_point",
                                   f"Shares one campus or grounds point with {others}; the separate buildings are "
                                   f"not mapped. Accept?", s["venues"]))
                continue
            items[vid].append((1, "shared_building",
                               f"Same building as {others}. Keep the separate venue ids (they record the name "
                               f"used at the time) or merge them?", s["venues"]))
    for s in load(os.path.join(HERE, "spot-check.csv")):
        if s["verdict"] != "match":
            items[s["venue_id"]].append((2, f"spot_check_{s['verdict']}", "Confirm the point?", s["hand_note"]))
    for vid, g in geo.items():
        if g["match_type"] == "city_fallback":
            items[vid].append((3, "city_fallback",
                               "Do you know the address or the building? Any address lets us place it.", g["note"]))
        elif g["confidence"] == "low":
            items[vid].append((2, "low_confidence", "Confirm or correct the point.", g["note"]))
        elif g["match_type"] == "campus_or_grounds":
            items[vid].append((2, "campus_or_grounds",
                               "Accept a campus or grounds point (the building is not mapped)?", g["note"]))

    rows = []
    for vid, its in items.items():
        g, v = geo[vid], venues[vid]
        its.sort(key=lambda t: t[0])
        closed = {r: decided[vid].get(r) or blanket.get(r) for _, r, _, _ in its}
        open_reasons = [r for r, t in closed.items() if not t]
        prio = min(t[0] for t in its if t[1] in open_reasons) if open_reasons else its[0][0]
        rows.append(dict(priority=prio, status="open" if open_reasons else "decided",
                         open_reasons="; ".join(open_reasons),
                         decision=" | ".join(dict.fromkeys(t for t in closed.values() if t)), venue_id=vid, venue=g["venue"], city=g["city"], state=g["state"],
                         country=g["country"], shows=g["shows"], first_date=v["first_date"],
                         last_date=v["last_date"], lat=g["lat"], lon=g["lon"], match_type=g["match_type"],
                         confidence=g["confidence"], reasons="; ".join(t[1] for t in its),
                         question=" | ".join(dict.fromkeys(t[2] for t in its)),
                         evidence=" | ".join(dict.fromkeys(t[3] for t in its if t[3])),
                         source=g["source"], source_url=g["source_url"]))
    rows.sort(key=lambda r: (r["status"] != "open", r["priority"], -int(r["shows"]), r["venue_id"]))
    path = os.path.join(HERE, "review-list.csv")
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    by_p = defaultdict(int)
    for r in rows:
        by_p[(r["status"], r["priority"])] += 1
    print(f"{len(rows)} venues -> {path}; by status and priority: {dict(sorted(by_p.items()))}")


if __name__ == "__main__":
    main()
