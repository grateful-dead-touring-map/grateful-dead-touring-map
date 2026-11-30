#!/usr/bin/env python3
"""Estimate distance between consecutive shows (no emissions).

Reads  data/shows-clean.csv
Writes data/travel-legs.csv   one row per show: leg from the previous show
       data/travel-summary.json  totals and sensitivity range used by docs/index.html

Method (all assumptions are stated on the page):
  * Distance = great-circle (haversine) between the coordinates of consecutive shows in
    date order: venue-level points where the venue was located, the GeoNames city point
    otherwise. Moves between venues at the same point are 0.
  * Mode only chooses a route-inefficiency factor: ground legs x GROUND_FACTOR,
    air legs x AIR_FACTOR. The mode rule is by era and leg length (see ERAS).
  * Band travel only. Equipment trucks, crew, side trips and returns home between
    runs of shows are not counted in the central estimate.
  * Range: low = plain great-circle; high = higher factors plus a return to the
    Bay Area home base whenever two consecutive shows are HOME_GAP_DAYS or more apart.
"""
import json
import math
import os
from datetime import date

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")

R_MI = 3958.8
GROUND_FACTOR = 1.2
AIR_FACTOR = 1.05
HIGH_GROUND_FACTOR = 1.35
HIGH_AIR_FACTOR = 1.10
HOME = (37.7749, -122.4194)  # San Francisco, stand-in for the Bay Area home base
HOME_GAP_DAYS = 10

# (first date of era, minimum great-circle miles at which a leg is assumed to be flown, label)
ERAS = [
    ("1965-01-01", 500, "1965 to May 1967: station wagon and truck; flights only for long legs"),
    ("1967-06-01", 200, "June 1967 to 1968: flights for most out-of-region legs"),
    ("1969-01-01", 150, "1969 onward: band flies, equipment goes by truck"),
]


def haversine(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R_MI * math.asin(math.sqrt(h))


def air_threshold(d):
    t = ERAS[0][1]
    for start, thr, _ in ERAS:
        if d >= start:
            t = thr
    return t


def main():
    df = pd.read_csv(os.path.join(DATA, "shows-clean.csv"), dtype={"show_seq": int})
    df = df.sort_values(["date", "show_seq"]).reset_index(drop=True)
    rows = []
    prev = None
    for r in df.itertuples():
        here = (r.lat, r.lon)
        if prev is None:
            rows.append(dict(show_id=r.show_id, date=r.date, prev_show_id="", gap_days="", gc_miles=0.0,
                             mode="start", est_miles=0.0, low_miles=0.0, high_miles=0.0))
        else:
            gc = haversine((prev.lat, prev.lon), here)
            gap = (date.fromisoformat(r.date) - date.fromisoformat(prev.date)).days
            air = gc >= air_threshold(r.date)
            mode = "air" if air else "ground"
            est = gc * (AIR_FACTOR if air else GROUND_FACTOR)
            high_f = HIGH_AIR_FACTOR if air else HIGH_GROUND_FACTOR
            high = gc * high_f
            if gap >= HOME_GAP_DAYS:
                via = haversine((prev.lat, prev.lon), HOME) + haversine(HOME, here)
                if via > gc:
                    # both home legs are long enough to be flown unless short
                    def leg(m):
                        return m * (HIGH_AIR_FACTOR if m >= air_threshold(r.date) else HIGH_GROUND_FACTOR)
                    high = leg(haversine((prev.lat, prev.lon), HOME)) + leg(haversine(HOME, here))
            rows.append(dict(show_id=r.show_id, date=r.date, prev_show_id=prev.show_id, gap_days=gap,
                             gc_miles=round(gc, 1), mode=mode, est_miles=round(est, 1),
                             low_miles=round(gc, 1), high_miles=round(high, 1)))
        prev = r
    legs = pd.DataFrame(rows)
    legs.to_csv(os.path.join(DATA, "travel-legs.csv"), index=False)

    legs["year"] = legs.date.str[:4].astype(int)
    by_year = legs.groupby("year").agg(est=("est_miles", "sum"), low=("low_miles", "sum"),
                                       high=("high_miles", "sum"), shows=("show_id", "size")).round(0)
    by_mode = legs.groupby("mode").est_miles.sum().round(0).to_dict()
    summary = dict(
        legs=int(len(legs) - 1),
        est_total=round(float(legs.est_miles.sum()), -2),
        low_total=round(float(legs.low_miles.sum()), -2),
        high_total=round(float(legs.high_miles.sum()), -2),
        by_mode={k: float(v) for k, v in by_mode.items()},
        by_year={int(y): dict(est=int(r.est), low=int(r.low), high=int(r.high), shows=int(r.shows))
                 for y, r in by_year.iterrows()},
        assumptions=dict(ground_factor=GROUND_FACTOR, air_factor=AIR_FACTOR,
                         high_ground_factor=HIGH_GROUND_FACTOR, high_air_factor=HIGH_AIR_FACTOR,
                         home_gap_days=HOME_GAP_DAYS, home="San Francisco",
                         eras=[dict(start=s, air_min_miles=t, label=l) for s, t, l in ERAS]),
    )
    with open(os.path.join(DATA, "travel-summary.json"), "w") as f:
        json.dump(summary, f, indent=1)
    print({k: v for k, v in summary.items() if k != "by_year"})


if __name__ == "__main__":
    main()
