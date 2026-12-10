#!/usr/bin/env python3
"""Layout mocks only (never published): wrap the built docs/index.html with one option's mock CSS and JS.

Run src/build_page.py first, then this script, then serve docs/ and open docs/layout-mock-<a|b|c>.html.
"""
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
DOCS = os.path.join(ROOT, "docs")

page = open(os.path.join(DOCS, "index.html"), encoding="utf-8").read()
for opt in ("a", "b", "c"):
    head = f'<link rel="stylesheet" href="mock/common.css">\n<link rel="stylesheet" href="mock/{opt}.css">\n<meta name="robots" content="noindex">\n</head>'
    tail = f'<script src="mock/common.js"></script>\n<script src="mock/{opt}.js"></script>\n</body>'
    out = page.replace("</head>", head, 1).replace("</body>", tail, 1)
    with open(os.path.join(DOCS, f"layout-mock-{opt}.html"), "w", encoding="utf-8") as f:
        f.write(out)
    print("wrote", f"docs/layout-mock-{opt}.html")
