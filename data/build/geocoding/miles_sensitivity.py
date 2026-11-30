#!/usr/bin/env python3
"""Step 7 (information only): how much does the travel-miles estimate move with the published venue points?

  python3 miles_sensitivity.py    # run after publish_venue_points.py

Re-runs the central, low and high estimates of src/estimate_miles.py in memory, once with the
city centroids in data/shows-clean.csv, once with the city-level points after the three city fixes
(config/city-fixes.csv), and once with out/published-shows-clean.csv (venue-level points, decision D6).
Run it before `publish_venue_points.py --install`, while data/shows-clean.csv is still city-level.
The estimator module is imported read-only; nothing in src/ or data/ is written.
"""
import importlib.util
import json
import os
from datetime import date

import pandas as pd

from geo_common import CONFIG, DATA, HERE, OUT, ROOT

spec = importlib.util.spec_from_file_location("estimate_miles", os.path.join(ROOT, "src", "estimate_miles.py"))
em = importlib.util.module_from_spec(spec)
spec.loader.exec_module(em)


def totals(df):
    """Same leg rules as estimate_miles.main(), returning (central, low, high, same-city legs > 0 mi)."""
    df = df.sort_values(["date", "show_seq"]).reset_index(drop=True)
    est = low = high = 0.0
    nonzero_same_city = 0
    prev = None
    for r in df.itertuples():
        if prev is not None:
            here = (r.lat, r.lon)
            gc = em.haversine((prev.lat, prev.lon), here)
            gap = (date.fromisoformat(r.date) - date.fromisoformat(prev.date)).days
            air = gc >= em.air_threshold(r.date)
            est += gc * (em.AIR_FACTOR if air else em.GROUND_FACTOR)
            h = gc * (em.HIGH_AIR_FACTOR if air else em.HIGH_GROUND_FACTOR)
            if gap >= em.HOME_GAP_DAYS:
                a, b = em.haversine((prev.lat, prev.lon), em.HOME), em.haversine(em.HOME, here)
                if a + b > gc:
                    def leg(m):
                        return m * (em.HIGH_AIR_FACTOR if m >= em.air_threshold(r.date) else em.HIGH_GROUND_FACTOR)
                    h = leg(a) + leg(b)
            high += h
            low += gc
            if r.city == prev.city and gc > 0:
                nonzero_same_city += 1
        prev = r
    return est, low, high, nonzero_same_city


def main():
    shows = pd.read_csv(os.path.join(DATA, "shows-clean.csv"), dtype={"show_seq": int})
    published = pd.read_csv(os.path.join(OUT, "published-shows-clean.csv"), dtype={"show_seq": int})
    assert list(published.show_id) == list(shows.show_id) and published.lat.notna().all()
    city = totals(shows)
    venue = totals(published)
    fixes = pd.read_csv(os.path.join(CONFIG, "city-fixes.csv")).set_index("venue_id")
    cshows = shows.copy()
    m = cshows.venue_id.isin(fixes.index)
    for col in ("lat", "lon", "city"):
        cshows.loc[m, col] = cshows.loc[m, "venue_id"].map(fixes[col if col != "city" else "city_new"])
    only_fixes = totals(cshows)
    out = dict(
        city_level=dict(central=round(city[0]), low=round(city[1]), high=round(city[2])),
        published_file="published-shows-clean.csv",
        venue_level=dict(central=round(venue[0]), low=round(venue[1]), high=round(venue[2])),
        change_central_miles=round(venue[0] - city[0]),
        change_central_pct=round(100 * (venue[0] - city[0]) / city[0], 3),
        change_low_miles=round(venue[1] - city[1]),
        change_high_miles=round(venue[2] - city[2]),
        change_central_from_city_fixes_only=round(only_fixes[0] - city[0]),
        same_city_legs_now_nonzero=venue[3],
        shows=len(shows),
    )
    with open(os.path.join(HERE, "miles-sensitivity.json"), "w") as f:
        json.dump(out, f, indent=1)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
