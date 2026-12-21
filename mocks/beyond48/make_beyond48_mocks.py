#!/usr/bin/env python3
"""Build the "Beyond the lower 48" preview pages from the built docs/index.html.

Writes docs/beyond-48-option-{a,b,c}.html (noindex previews, not linked from the page).
Run `python3 src/build_page.py` first. Each option adds its HTML, CSS and JS to a copy of the
page; the map, filters, van view and Wall of Sound panel are left as they are.
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
DOCS = os.path.join(ROOT, "docs")

# where each option's HTML goes: before the map grid (a, b) or inside the map box (c)
ANCHOR_GRID = '    <div class="ck-grid">'
ANCHOR_MAP = '          <div id="map" role="region" aria-label="Interactive map of Grateful Dead shows"></div>\n'
OPTIONS = {
    "a": ("Chips above the map", "before", ANCHOR_GRID),
    "b": ("Postcard insets above the map", "before", ANCHOR_GRID),
    "c": ("Highway sign on the map", "after", ANCHOR_MAP),
}
MAP_LINE = 'var map = L.map("map", '


def read(name):
    return open(os.path.join(HERE, name), encoding="utf-8").read()


def main():
    page = open(os.path.join(DOCS, "index.html"), encoding="utf-8").read()
    common = read("common.js")
    for key, (title, where, anchor) in OPTIONS.items():
        html = page
        if html.count(anchor) != 1:
            raise SystemExit(f"option {key}: anchor not found exactly once")
        block = read(f"option-{key}.html")
        html = html.replace(anchor, block + anchor if where == "before" else anchor + block, 1)
        # expose the map to the mock script (the page keeps it inside a closure)
        i = html.index(MAP_LINE)
        j = html.index("\n", i)
        html = html[:j] + " window.__gdMap = map;" + html[j:]
        html = html.replace("</head>", '<meta name="robots" content="noindex">\n<style>\n' + read(f"option-{key}.css") + "</style>\n</head>", 1)
        html = html.replace("<title>", f"<title>Preview B48-{key.upper()} ({title}) \u2013 ", 1)
        html = html.replace("</body>", "<script>\n" + common + read(f"option-{key}.js") + "</script>\n</body>", 1)
        out = os.path.join(DOCS, f"beyond-48-option-{key}.html")
        with open(out, "w", encoding="utf-8") as f:
            f.write(html)
        print("wrote", out)


if __name__ == "__main__":
    main()
