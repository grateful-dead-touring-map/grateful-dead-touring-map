#!/usr/bin/env python3
"""Build shows-clean.csv from public sources only.

Sources
  - gdshowsdb (github.com/jefmsmit/gdshowsdb, MIT) : master list of shows
  - GeoNames cities1000 / cities500 / country dumps (CC BY 4.0) : city coordinates
  - archive.org GratefulDead collection : date cross-check only (cached CSV)

Run:  python3 build_dataset.py [--cache /tmp/gd-build-cache]
Outputs are written to the parent directory (../).
"""
import argparse
import csv
import io
import os
import re
import subprocess
import sys
import unicodedata
import urllib.request
import zipfile
from collections import Counter, OrderedDict

import pandas as pd
import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, ".."))
CFG = os.path.join(HERE, "config")

STATE_NAMES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California",
    "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "Washington, D.C.",
    "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois",
    "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana",
    "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
    "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
    "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon",
    "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota",
    "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia",
    "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}
# gdshowsdb country field -> (display country, ISO code, display region if the source value is a UK nation)
COUNTRY = {
    "US": ("United States", "US", None),
    "Canada": ("Canada", "CA", None),
    "England": ("United Kingdom", "GB", "England"),
    "Scotland": ("United Kingdom", "GB", "Scotland"),
    "Germany": ("Germany", "DE", None),
    "France": ("France", "FR", None),
    "Denmark": ("Denmark", "DK", None),
    "Netherlands": ("Netherlands", "NL", None),
    "Egypt": ("Egypt", "EG", None),
    "Luxembourg": ("Luxembourg", "LU", None),
    "Spain": ("Spain", "ES", None),
    "Jamaica": ("Jamaica", "JM", None),
    "Sweden": ("Sweden", "SE", None),
}
GN_COLS = ["id", "name", "ascii", "alt", "lat", "lon", "fclass", "fcode", "cc", "cc2",
           "a1", "a2", "a3", "a4", "pop", "elev", "dem", "tz", "mod"]


def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\bst\.? ", "saint ", s)
    s = re.sub(r"[^a-z0-9 ]", "", s)
    return re.sub(r"\s+", " ", s).strip()


def download(url, dest):
    if os.path.exists(dest):
        return dest
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "gd-map-build/1.0"})
    with urllib.request.urlopen(req, timeout=300) as r, open(dest, "wb") as f:
        f.write(r.read())
    return dest


def read_gn_zip(path, member):
    with zipfile.ZipFile(path) as z:
        with z.open(member) as f:
            return pd.read_csv(io.TextIOWrapper(f, encoding="utf-8"), sep="\t", names=GN_COLS,
                               dtype=str, keep_default_na=False, quoting=csv.QUOTE_NONE,
                               usecols=range(19))


# ---------------------------------------------------------------- gdshowsdb
def load_gdshowsdb(cache):
    repo = os.path.join(cache, "gdshowsdb")
    if not os.path.isdir(repo):
        subprocess.check_call(["git", "clone", "--depth", "1",
                               "https://github.com/jefmsmit/gdshowsdb.git", repo])
    commit = subprocess.check_output(["git", "-C", repo, "rev-parse", "HEAD"]).decode().strip()
    rows = []
    ddir = os.path.join(repo, "data", "gdshowsdb")
    for fn in sorted(os.listdir(ddir)):
        if not re.fullmatch(r"\d{4}\.yaml", fn):
            continue
        with open(os.path.join(ddir, fn), encoding="utf-8") as f:
            data = yaml.safe_load(f)
        for key, v in data.items():
            parts = key.split("/")
            rows.append(dict(
                date="-".join(parts[:3]),
                show_seq=int(parts[3]) if len(parts) > 3 else 0,
                venue=v.get(":venue"), city=v.get(":city"), state=v.get(":state"),
                country=v.get(":country"),
                n_songs=sum(len(s[":songs"]) for s in (v.get(":sets") or [])),
                gdshowsdb_uuid=v.get(":uuid"),
            ))
    df = pd.DataFrame(rows).sort_values(["date", "show_seq"]).reset_index(drop=True)
    for c in ["venue", "city", "state"]:
        df[c] = df[c].where(df[c].notna(), None)
    return df, commit


def apply_cleaning(df):
    log = []
    fixes = pd.read_csv(os.path.join(CFG, "cleaning-fixes.csv"), dtype=str, keep_default_na=False)
    df["cleaning_fixes"] = ""
    for _, fx in fixes.iterrows():
        mask = df[fx.field] == fx.match_value
        for i in df.index[mask]:
            log.append(dict(show_id=f"{df.at[i, 'date']}_{df.at[i, 'show_seq']}", date=df.at[i, "date"], field=fx.field,
                            old_value=fx.match_value, new_value=fx.new_value,
                            fix_id=fx.fix_id, reason=fx.reason))
            df.at[i, "cleaning_fixes"] = (df.at[i, "cleaning_fixes"] + ";" + fx.fix_id).strip(";")
        df.loc[mask, fx.field] = fx.new_value
    # whitespace normalisation (logged only when something changes)
    for c in ["venue", "city"]:
        for i, v in df[c].items():
            if isinstance(v, str):
                nv = re.sub(r"\s+", " ", v).strip()
                if nv != v:
                    log.append(dict(show_id=f"{df.at[i, 'date']}_{df.at[i, 'show_seq']}", date=df.at[i, "date"], field=c,
                                    old_value=v, new_value=nv, fix_id="F00",
                                    reason="Trimmed/collapsed whitespace"))
                    df.at[i, c] = nv
    return df, log


def add_places(df):
    df["state_abbr"] = [s if c == "US" else None for s, c in zip(df.state, df.country)]
    df["country_code"] = df.country.map(lambda c: COUNTRY[c][1])
    df["country_name"] = df.country.map(lambda c: COUNTRY[c][0])
    reg = []
    for c, s in zip(df.country, df.state):
        if c == "US":
            reg.append(STATE_NAMES.get(s, s))
        else:
            reg.append(COUNTRY[c][2])
    df["state_region"] = reg
    df["region_source"] = ["gdshowsdb" if r else None for r in reg]
    return df


def add_venue_ids(df):
    key = df[["venue", "city", "state_abbr", "country_code"]].fillna("")
    df["_vkey"] = list(map(tuple, key.values))
    first = df.groupby("_vkey").date.min().rename("first_date").reset_index()
    first = first.sort_values(["first_date", "_vkey"]).reset_index(drop=True)
    first["venue_id"] = [f"V{n + 1:04d}" for n in range(len(first))]
    df = df.merge(first[["_vkey", "venue_id"]], on="_vkey", how="left")
    return df


# ---------------------------------------------------------------- keyboardists
def add_keyboardists(df):
    eras = pd.read_csv(os.path.join(CFG, "keyboardist-eras.csv"), dtype=str)
    absent = set(pd.read_csv(os.path.join(CFG, "keyboardist-hornsby-absences.csv"), dtype=str).date)
    guests = pd.read_csv(os.path.join(CFG, "keyboardist-guests.csv"), dtype=str)
    guest_map = guests.groupby("date").guest.apply(lambda s: "; ".join(OrderedDict.fromkeys(s))).to_dict()
    eras = eras.sort_values("start_date")
    label, notes = [], []
    for d in df.date:
        members, note = [], []
        for _, e in eras.iterrows():
            if e.start_date <= d <= e.end_date:
                if e.member == "Bruce Hornsby" and d in absent:
                    note.append("Hornsby absent (documented exception)")
                    continue
                members.append(e.member)
        for _, e in eras.iterrows():
            first = df.loc[(df.date >= e.start_date) & (df.date <= e.end_date)].date.min()
            last = df.loc[(df.date >= e.start_date) & (df.date <= e.end_date)].date.max()
            if d == first and e.member != "Pigpen":
                note.append(f"first show in dataset for {e.member} era")
            if d == last and e.member != "Vince Welnick":
                note.append(f"last show in dataset for {e.member} era")
        label.append(" & ".join(members) if members else None)
        notes.append("; ".join(note) if note else None)
    df["keyboardist"] = label
    df["keyboardist_guests"] = [guest_map.get(d) for d in df.date]
    df["keyboardist_note"] = notes
    return df, eras


# ---------------------------------------------------------------- geocoding
def build_geocoder(cache):
    base = "https://download.geonames.org/export/dump/"
    c1000 = read_gn_zip(download(base + "cities1000.zip", os.path.join(cache, "cities1000.zip")), "cities1000.txt")
    c500 = read_gn_zip(download(base + "cities500.zip", os.path.join(cache, "cities500.zip")), "cities500.txt")
    countries = {}
    for cc in ["US", "CA", "GB", "DE", "FR"]:
        countries[cc] = read_gn_zip(download(base + f"{cc}.zip", os.path.join(cache, f"{cc}.zip")), f"{cc}.txt")
    a1 = pd.read_csv(download(base + "admin1CodesASCII.txt", os.path.join(cache, "admin1CodesASCII.txt")),
                     sep="\t", names=["code", "name", "ascii", "id"], dtype=str)
    admin1_names = dict(zip(a1.code, a1.name))
    return c1000, c500, countries, admin1_names


def prep(df):
    df = df.copy()
    df["pop"] = df["pop"].astype(int)
    df["n_name"] = df.name.map(norm)
    df["n_ascii"] = df.ascii.map(norm)
    return df


def apply_overrides_pre(df, log):
    """User-approved show-level edits that must happen before venue ids and geocoding."""
    ov = pd.read_csv(os.path.join(CFG, "show-overrides.csv"), dtype=str, keep_default_na=False)
    ov = ov[ov.stage == "pre"]
    sid = df["date"] + "_" + df["show_seq"].astype(str)
    for _, o in ov.iterrows():
        idx = df.index[sid == o.show_id]
        if len(idx) != 1:
            sys.exit(f"override {o.override_id}: show {o.show_id} not found")
        i = idx[0]
        old = df.at[i, o.field]
        log.append(dict(show_id=o.show_id, date=df.at[i, "date"], field=o.field,
                        old_value="" if old is None or (isinstance(old, float) and pd.isna(old)) else old,
                        new_value=o.new_value, fix_id=o.override_id, reason=o.reason))
        df.at[i, o.field] = o.new_value
        if o.override_id not in df.at[i, "cleaning_fixes"].split(";"):
            df.at[i, "cleaning_fixes"] = (df.at[i, "cleaning_fixes"] + ";" + o.override_id).strip(";")
    return df, log


def apply_drops(df, log):
    """User-approved removal of shows (stage 'drop'); runs before venue ids so ids stay contiguous."""
    ov = pd.read_csv(os.path.join(CFG, "show-overrides.csv"), dtype=str, keep_default_na=False)
    ov = ov[ov.stage == "drop"]
    sid = df["date"] + "_" + df["show_seq"].astype(str)
    for _, o in ov.iterrows():
        idx = df.index[sid == o.show_id]
        if len(idx) != 1:
            sys.exit(f"override {o.override_id}: show {o.show_id} not found")
        r = df.loc[idx[0]]
        log.append(dict(show_id=o.show_id, date=r["date"], field="(row)",
                        old_value=f"{r['venue']}; {r['city']}; {r['state']}", new_value="dropped",
                        fix_id=o.override_id, reason=o.reason))
        df = df.drop(index=idx[0])
        sid = sid.drop(index=idx[0])
    return df.reset_index(drop=True), log


def apply_overrides_post(df):
    ov = pd.read_csv(os.path.join(CFG, "show-overrides.csv"), dtype=str, keep_default_na=False)
    ov = ov[ov.stage == "post"]
    for c in ov.field.unique():
        if c not in df.columns:
            df[c] = None
    for _, o in ov.iterrows():
        idx = df.index[df["show_id"] == o.show_id]
        if len(idx) != 1:
            sys.exit(f"override {o.override_id}: show {o.show_id} not found")
        df.at[idx[0], o.field] = o.new_value
    return df


def pick(cands):
    """Return (row, n_candidates); largest population wins."""
    cands = cands.sort_values("pop", ascending=False)
    return cands.iloc[0], len(cands)


def geocode_cities(places, c1000, c500, countries, admin1_names, aliases):
    c1000, c500 = prep(c1000), prep(c500)
    full = {cc: prep(d) for cc, d in countries.items()}
    by_id = pd.concat([d[["id", "name", "lat", "lon", "cc", "a1"]] for d in full.values()])
    out = []

    def admin_ok(frame, cc, state, country_raw):
        f = frame[frame.cc == cc]
        if cc == "US":
            f = f[f.a1 == state]
        elif cc == "GB":
            f = f[f.a1 == {"England": "ENG", "Scotland": "SCT"}[country_raw]]
        return f

    def alt_match(frame, key):
        return frame[frame.alt.map(lambda s: key in {norm(x) for x in s.split(",") if x})]

    for _, p in places.iterrows():
        city, state, country_raw, cc = p.city, p.state_abbr, p.country_raw, p.country_code
        if not isinstance(state, str):
            state = None
        res = dict(city=city, state_abbr=state, country_raw=country_raw)
        if not isinstance(city, str):
            res.update(method="none", confidence="none", note="city missing in source")
            out.append(res); continue
        key = norm(city)
        hit = None
        # tier 0: manual alias pointing at a specific GeoNames id (config/geocode-aliases.csv)
        al = aliases[(aliases.gd_city == city) & (aliases.gd_state == (state or "")) &
                     (aliases.gd_country == country_raw)]
        if len(al):
            a = al.iloc[0]
            m = by_id[by_id.id == a.geoname_id]
            if len(m):
                hit = (m.iloc[0], "manual-alias", a.confidence, a.reason)
        # tier 1: cities1000 primary name
        f = admin_ok(c1000, cc, state, country_raw)
        m = f[(f.n_name == key) | (f.n_ascii == key)]
        if hit is None and len(m):
            row, n = pick(m)
            hit = (row, "cities1000-name", "high" if n == 1 else "medium",
                   "single GeoNames candidate" if n == 1 else f"{n} candidates, largest population chosen")
        # tier 2: cities1000 alternate names
        if hit is None:
            m = alt_match(f, key)
            if len(m):
                row, n = pick(m)
                hit = (row, "cities1000-altname", "medium",
                       f"matched alternate name of '{row['name']}' ({n} candidate(s))")
        # tier 4: cities500
        if hit is None:
            f5 = admin_ok(c500, cc, state, country_raw)
            m = f5[(f5.n_name == key) | (f5.n_ascii == key)]
            if len(m):
                row, n = pick(m)
                hit = (row, "cities500-name", "high" if n == 1 else "medium",
                       "not in cities1000; matched in cities500" + ("" if n == 1 else f" ({n} candidates)"))
            else:
                m = alt_match(f5, key)
                if len(m):
                    row, n = pick(m)
                    hit = (row, "cities500-altname", "medium", f"matched alternate name of '{row['name']}' in cities500")
        # tier 5: full country gazetteer (populated places, counties, lakes) -> low confidence
        if hit is None and cc in full:
            ff = admin_ok(full[cc], cc, state, country_raw)
            m = ff[((ff.n_name == key) | (ff.n_ascii == key)) & ff.fclass.isin(["P"])]
            if not len(m):
                m = ff[((ff.n_name == key) | (ff.n_ascii == key)) & ff.fclass.isin(["A"])]
            if not len(m):
                m = ff[((ff.n_name == key) | (ff.n_ascii == key)) & ff.fclass.isin(["H", "T", "L"])]
            if len(m):
                row, n = pick(m)
                conf = "medium" if (row["fclass"] == "P" and n == 1) else "low"
                hit = (row, f"gazetteer-{row['fclass']}.{row['fcode']}", conf,
                       f"not in cities1000/cities500; matched in the full {cc} GeoNames dump ({n} candidate(s))")
        if hit is None:
            res.update(method="none", confidence="none", note="no GeoNames match")
        else:
            row, method, conf, note = hit
            res.update(lat=float(row["lat"]), lon=float(row["lon"]), geoname_id=row["id"],
                       geoname_name=row["name"], method=method, confidence=conf, note=note,
                       geoname_admin1=admin1_names.get(f"{row['cc']}.{row['a1']}"),
                       geoname_cc=row["cc"])
        out.append(res)
    return pd.DataFrame(out)


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default="/tmp/gd-build-cache")
    args = ap.parse_args()
    os.makedirs(args.cache, exist_ok=True)

    df, commit = load_gdshowsdb(args.cache)
    n_source = len(df)
    df, clog = apply_cleaning(df)
    df, clog = apply_overrides_pre(df, clog)
    df, clog = apply_drops(df, clog)
    df = add_places(df)
    df["country_raw"] = df["country"]
    df = add_venue_ids(df)
    df, eras = add_keyboardists(df)

    # geocoding at (city, state, country) level
    places = df[["city", "state_abbr", "country_code", "country_raw"]].drop_duplicates().reset_index(drop=True)
    c1000, c500, countries, admin1_names = build_geocoder(args.cache)
    aliases = pd.read_csv(os.path.join(CFG, "geocode-aliases.csv"), dtype=str, keep_default_na=False)
    geo = geocode_cities(places, c1000, c500, countries, admin1_names, aliases)
    places = pd.concat([places, geo.drop(columns=["city", "state_abbr", "country_raw"])], axis=1)
    df = df.merge(places, on=["city", "state_abbr", "country_code", "country_raw"], how="left")
    df = df.sort_values(["date", "show_seq"]).reset_index(drop=True)

    # region for non-US places from GeoNames admin1 when the source gives none
    need = df.state_region.isna() & df.geoname_admin1.notna()
    df.loc[need, "state_region"] = df.loc[need, "geoname_admin1"]
    df.loc[need, "region_source"] = "geonames-admin1"

    # archive.org date cross-check (cached file; fetched earlier from the public scrape API)
    ia = pd.read_csv(os.path.join(OUT, "archive-org-gd-items-raw.csv"))
    ia["d"] = ia["date"].astype(str).str[:10]
    ia_counts = ia.groupby("d").size().rename("archive_org_recordings")
    df = df.merge(ia_counts, left_on="date", right_index=True, how="left")
    df["archive_org_recordings"] = df.archive_org_recordings.fillna(0).astype(int)

    # flags for incomplete source rows
    flags = []
    for v, c, s, ctry in zip(df.venue, df.city, df.state, df.country):
        f = []
        if isinstance(v, str) and v.strip().lower() == "unknown":
            f.append("unknown_venue")
        if not isinstance(c, str):
            f.append("missing_city")
        if ctry == "US" and not isinstance(s, str):
            f.append("missing_state")
        flags.append(";".join(f) if f else None)
    df["data_flags"] = flags
    df["has_setlist"] = df.n_songs > 0
    df["show_id"] = df.date + "_" + df.show_seq.astype(str)
    df["year"] = df.date.str[:4].astype(int)
    df["show_note"] = None
    df["claim_tags"] = None

    cols = ["show_id", "date", "show_seq", "year", "venue_id", "venue", "city", "state_region", "state_abbr",
            "country_name", "country_code", "keyboardist", "keyboardist_guests", "keyboardist_note",
            "lat", "lon", "geocode_confidence", "geocode_method", "geoname_id", "geoname_name", "geocode_note",
            "has_setlist", "n_songs", "archive_org_recordings", "data_flags", "show_note", "claim_tags",
            "cleaning_fixes", "gdshowsdb_uuid"]
    df = df.rename(columns={"confidence": "geocode_confidence", "method": "geocode_method",
                            "note": "geocode_note"})
    df = apply_overrides_post(df)
    out = df[cols].copy()
    out.to_csv(os.path.join(OUT, "shows-clean.csv"), index=False, encoding="utf-8")

    # venue table
    v = (df.groupby("venue_id")
         .agg(venue=("venue", "first"), city=("city", "first"), state_region=("state_region", "first"),
              state_abbr=("state_abbr", "first"), country_name=("country_name", "first"),
              shows=("show_id", "size"), first_date=("date", "min"), last_date=("date", "max"),
              lat=("lat", "first"), lon=("lon", "first"),
              geocode_confidence=("geocode_confidence", "first")).reset_index())
    v.to_csv(os.path.join(OUT, "venues.csv"), index=False, encoding="utf-8")

    # city lookup used for geocoding
    places.drop(columns=["country_raw"]).to_csv(os.path.join(OUT, "geocode-city-lookup.csv"), index=False, encoding="utf-8")

    # cleaning log
    pd.DataFrame(clog)[["show_id", "date", "field", "old_value", "new_value", "fix_id", "reason"]].to_csv(
        os.path.join(OUT, "cleaning-log.csv"), index=False, encoding="utf-8")

    # incomplete / unknown shows in gdshowsdb itself, with hand-researched evidence
    inc = out[out.data_flags.notna()][["show_id", "date", "venue", "city", "state_abbr", "country_name",
                                       "n_songs", "archive_org_recordings", "data_flags", "gdshowsdb_uuid"]]
    ev = pd.read_csv(os.path.join(CFG, "incomplete-shows-evidence.csv"), dtype=str, keep_default_na=False)
    inc = inc.merge(ev, on="show_id", how="left")
    missing = inc[inc.issue.isna()].show_id.tolist()
    if missing:
        sys.exit(f"flagged shows without an evidence row in config/incomplete-shows-evidence.csv: {missing}")
    inc.to_csv(os.path.join(OUT, "gdshowsdb-incomplete-shows.csv"), index=False, encoding="utf-8")

    # archive.org vs gdshowsdb date cross-check
    ia_dates = ia.groupby("d").agg(items=("identifier", "size"),
                                   ia_venue=("venue", lambda x: x.dropna().mode().iat[0] if x.notna().any() else None),
                                   ia_coverage=("coverage", lambda x: x.dropna().mode().iat[0] if x.notna().any() else None)).reset_index()
    gd_dates = set(df.date)
    only_ia = ia_dates[~ia_dates.d.isin(gd_dates)].rename(columns={"d": "date"})
    only_ia.to_csv(os.path.join(OUT, "archive-org-dates-not-in-gdshowsdb.csv"), index=False, encoding="utf-8")

    stats = dict(
        gdshowsdb_commit=commit, source_rows=n_source, rows=len(out),
        distinct_dates=out.date.nunique(), venues=out.venue_id.nunique(),
        geocode_counts=out.geocode_confidence.fillna("none").value_counts().to_dict(),
        geocode_methods=out.geocode_method.value_counts().to_dict(),
        archive_dates=len(ia_dates), gd_dates_in_archive=len(gd_dates & set(ia_dates.d)),
        archive_only_dates=len(only_ia), cleaning_rows=len(clog),
    )
    print(stats)


if __name__ == "__main__":
    main()
