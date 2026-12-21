#!/usr/bin/env python3
"""Build a 1600x900 share image of the map with insets for the shows beyond the lower 48.

Writes src/share-image/share-image.html (dots from data/shows-clean.csv, OpenStreetMap tiles) and,
when Playwright is installed, renders it to the PNG path given on the command line:

    python3 src/share-image/make_share_image.py out.png

The page loads Leaflet and the fonts from docs/assets, so it is served from the repository root.
"""
import functools
import http.server
import json
import os
import sys
import threading

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

# same Okabe-Ito era colors as the page
PAL = {"Pigpen": "#0072B2", "Pigpen & Tom Constanten": "#56B4E9", "Pigpen & Keith Godchaux": "#CC79A7",
       "Keith Godchaux": "#D55E00", "Brent Mydland": "#009E73", "Vince Welnick": "#E69F00",
       "Vince Welnick & Bruce Hornsby": "#F0E442"}
EUROPE = {"United Kingdom", "France", "Denmark", "Germany", "Netherlands", "Luxembourg", "Spain", "Sweden"}


def region(r):
    if r.country_name in EUROPE:
        return "europe"
    if r.country_name in ("Egypt", "Jamaica"):
        return r.country_name.lower()
    if r.country_name == "United States" and r.state_abbr in ("HI", "AK"):
        return {"HI": "hawaii", "AK": "alaska"}[r.state_abbr]
    return "main"


def data():
    s = pd.read_csv(os.path.join(ROOT, "data", "shows-clean.csv"), keep_default_na=False)
    s["region"] = [region(r) for r in s.itertuples()]
    dots = []
    for vid, g in s.groupby("venue_id"):
        era = g.keyboardist.value_counts().sort_index().idxmax()
        r = g.iloc[0]
        dots.append([round(r.lat, 4), round(r.lon, 4), len(g), PAL.get(era, "#777777"), r.region])
    regions = {}
    for key, g in s.groupby("region"):
        y0, y1 = g.year.min(), g.year.max()
        regions[key] = {"n": len(g), "years": str(y0) if y0 == y1 else f"{y0}\u2013{str(y1)[2:]}",
                        "countries": g.country_name.nunique()}
    stats = {"shows": len(s), "venues": s.venue_id.nunique(), "countries": s.country_name.nunique(),
             "beyond": int((s.region != "main").sum() + (s.country_name == "Canada").sum())}
    return dots, regions, stats


PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Share image: every show, with insets</title>
<link rel="stylesheet" href="../../docs/assets/vendor/leaflet/leaflet.css">
<style>
@font-face{font-family:"Poster Wood";src:url(../../docs/assets/fonts/alfa-slab-one.woff2) format("woff2")}
@font-face{font-family:"Poster Road";font-weight:100 900;src:url(../../docs/assets/fonts/overpass.woff2) format("woff2")}
@font-face{font-family:"Poster Hand";font-weight:700;src:url(../../docs/assets/fonts/caveat-700.woff2) format("woff2")}
:root{--plum:#3a1d3f;--poppy:#e2502a;--saffron:#f0b43c;--teal:#1f6f69;--news:#f5e9cf;--asphalt:#2a1530}
*{box-sizing:border-box}
html,body{margin:0}
body{width:1600px;height:900px;overflow:hidden;background:var(--news);font-family:"Poster Road",sans-serif;color:var(--plum);position:relative}
.top{position:absolute;left:0;right:0;top:0;height:132px;background:var(--asphalt);display:flex;align-items:center;gap:26px;padding:0 34px}
.wm{font:400 66px/1 "Poster Wood",serif;color:var(--news);filter:drop-shadow(3px 2.5px 0 rgba(226,80,42,.95));letter-spacing:.005em;white-space:nowrap}
.sub{display:flex;flex-direction:column;gap:6px}
.sub .hand{font:700 40px/1 "Poster Hand",cursive;color:var(--saffron)}
.sub .line{font:700 19px/1.2 "Poster Road",sans-serif;color:var(--news);letter-spacing:.04em;text-transform:uppercase}
.stamp{margin-left:auto;background:var(--poppy);color:var(--news);font:800 20px/1.15 "Poster Road",sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:10px 16px 8px;transform:rotate(-2deg);text-align:center}
.stamp b{display:block;font:400 30px/1 "Poster Wood",serif;letter-spacing:0;text-transform:none}
.frame{position:absolute;border:3px solid var(--plum);background:#ead9b0;box-shadow:5px 5px 0 rgba(42,21,48,.35)}
.frame .map{position:absolute;inset:0}
.frame .leaflet-tile-pane{filter:grayscale(.2) sepia(.55) saturate(1.35) hue-rotate(-6deg) contrast(1) brightness(1.04)}
.tag{position:absolute;left:-3px;top:-3px;z-index:800;background:var(--plum);color:var(--news);padding:5px 10px 4px;font:800 17px/1.15 "Poster Road",sans-serif;white-space:nowrap}
.tag span{color:var(--saffron);font-weight:700}
.main .tag{font-size:19px}
.beyond{position:absolute;left:1092px;top:150px;font:800 18px/1 "Poster Road",sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--poppy)}
.foot{position:absolute;left:34px;right:34px;bottom:12px;display:flex;justify-content:space-between;font:600 15px/1.2 "Poster Road",sans-serif;color:var(--plum)}
.foot b{font-weight:800}
.key{display:flex;gap:14px;align-items:center}
.key i{display:inline-block;width:12px;height:12px;border-radius:50%;border:1.2px solid #26170f;margin-right:5px;vertical-align:-1px}
</style></head>
<body>
<div class="top">
  <div class="wm">Grateful Dead</div>
  <div class="sub"><span class="hand">Touring map</span><span class="line">Every show &sdot; 1965 to 1995 &sdot; __SHOWS__ shows at __VENUES__ venues</span></div>
  <div class="stamp"><b>__COUNTRIES__ countries</b>not just the lower 48</div>
</div>
<div class="frame main" style="left:34px;top:156px;width:1030px;height:676px"><div class="map" id="m-main"></div><div class="tag">Lower 48 and Canada</div></div>
<div class="beyond">Beyond the lower 48</div>
<div class="frame" style="left:1092px;top:180px;width:474px;height:300px"><div class="map" id="m-europe"></div><div class="tag">__T_europe__</div></div>
<div class="frame" style="left:1092px;top:500px;width:228px;height:156px"><div class="map" id="m-egypt"></div><div class="tag">__T_egypt__</div></div>
<div class="frame" style="left:1338px;top:500px;width:228px;height:156px"><div class="map" id="m-jamaica"></div><div class="tag">__T_jamaica__</div></div>
<div class="frame" style="left:1092px;top:676px;width:228px;height:156px"><div class="map" id="m-hawaii"></div><div class="tag">__T_hawaii__</div></div>
<div class="frame" style="left:1338px;top:676px;width:228px;height:156px"><div class="map" id="m-alaska"></div><div class="tag">__T_alaska__</div></div>
<div class="foot">
  <span><b>grateful-dead-touring-map.github.io/grateful-dead-touring-map</b> &sdot; unofficial fan project</span>
  <span class="key">Dot size: shows at the venue. Color: keyboardist era.&nbsp; Map data &copy; OpenStreetMap contributors</span>
</div>
<script src="../../docs/assets/vendor/leaflet/leaflet.js"></script>
<script>
var DOTS = __DOTS__;
var VIEWS = {main: [[23.6, -125.2], [52.2, -66.4]], europe: [[37.2, -8.5], [60.6, 19.5]], egypt: [[26.6, 27.6], [33.0, 35.0]],
  jamaica: [[16.9, -79.6], [19.6, -75.6]], hawaii: [[18.6, -161.2], [22.6, -154.4]], alaska: [[56.5, -163], [67.5, -136]]};
var pending = 0;
function radius(n, k){ return Math.min(3 + 2.6 * Math.sqrt(n), 26) * k; }
Object.keys(VIEWS).forEach(function(key){
  var m = L.map("m-" + key, {zoomControl:false, attributionControl:false, dragging:false, scrollWheelZoom:false, doubleClickZoom:false, boxZoom:false, keyboard:false, touchZoom:false, zoomSnap:0, fadeAnimation:false, zoomAnimation:false, preferCanvas:true});
  m.fitBounds(VIEWS[key], {animate:false, padding:[4, 4]});
  var t = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom:18, crossOrigin:true});
  pending++; t.on("load", function(){ pending--; }); t.addTo(m);
  var k = key === "main" ? .82 : 1.15;
  DOTS.filter(function(d){ return key === "main" ? d[4] === "main" : d[4] === key; })
    .sort(function(a, b){ return b[2] - a[2]; })
    .forEach(function(d){ L.circleMarker([d[0], d[1]], {radius: radius(d[2], k), color:"#26170f", weight:1.2, opacity:.95, fillColor:d[3], fillOpacity:.9}).addTo(m); });
});
document.fonts.ready.then(function(){ (function wait(){ if (pending <= 0) setTimeout(function(){ window.__ready = true; }, 400); else setTimeout(wait, 100); })(); });
</script>
</body></html>
"""


def build():
    dots, regions, stats = data()
    def tag(key, name):
        r = regions[key]
        extra = f"{r['countries']} countries, " if key == "europe" else ""
        return f"{name} <span>{r['n']} show{'s' if r['n'] != 1 else ''} &sdot; {extra}{r['years']}</span>"
    html = (PAGE.replace("__DOTS__", json.dumps(dots))
            .replace("__SHOWS__", f"{stats['shows']:,}").replace("__VENUES__", f"{stats['venues']:,}")
            .replace("__COUNTRIES__", str(stats["countries"]))
            .replace("__T_europe__", tag("europe", "Europe")).replace("__T_egypt__", tag("egypt", "Giza, Egypt"))
            .replace("__T_jamaica__", tag("jamaica", "Jamaica")).replace("__T_hawaii__", tag("hawaii", "Hawaii"))
            .replace("__T_alaska__", tag("alaska", "Alaska")))
    out = os.path.join(HERE, "share-image.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    return out


def render(png):
    from playwright.sync_api import sync_playwright
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            chrome = os.environ.get("CHROME_PATH", "/usr/local/bin/google-chrome")
            b = p.chromium.launch(executable_path=chrome if os.path.exists(chrome) else None, args=["--no-sandbox"])
            pg = b.new_page(viewport={"width": 1600, "height": 900}, device_scale_factor=1)
            pg.goto(f"http://127.0.0.1:{srv.server_port}/src/share-image/share-image.html", wait_until="networkidle")
            pg.wait_for_function("window.__ready === true", timeout=60000)
            pg.screenshot(path=png)
            b.close()
    finally:
        srv.shutdown()
    print("wrote", png)


if __name__ == "__main__":
    print("wrote", build())
    if len(sys.argv) > 1:
        render(sys.argv[1])
