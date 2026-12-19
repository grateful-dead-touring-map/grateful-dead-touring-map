#!/usr/bin/env node
/* Lists the legs the Van view map draws or drives, from the engine run on the page's embedded data
   (docs/index.html; run src/build_page.py first). Used by data/build/build_routes.py.
   Prints JSON: [[fromShowIndex, toShowIndex, air], ...] for legs between different venues.
   Route legs join consecutive van, hawaii, e72 and egypt stops; drive legs are the engine's drive events.
   A leg is flown only when it changes landmass (mainland, Hawaii, Europe, Egypt): within North America the band
   always travels by bus on the roads, even coast to coast, so the map reads as one road trip. */
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "..", "docs", "index.html"), "utf8");
const start = html.indexOf("const D = ") + 10;
const D = JSON.parse(html.slice(start, html.indexOf(";\n", start)));
const E = require(path.join(__dirname, "..", "..", "src", "van-engine.js"));
const R = E.build(D), S = R.stops, tl = R.main;
const LAND = { van: "na", hawaii: "hi", e72: "eu", egypt: "eg" };
const seen = new Set(), out = [];
function add(a, b) {
  if (S[a].vi === S[b].vi) return;
  const k = a + "-" + b;
  if (seen.has(k)) return;
  seen.add(k);
  out.push([a, b, LAND[S[a].frame] !== LAND[S[b].frame]]);
}
let last = -1;
tl.list.forEach((i) => {
  if (!LAND[S[i].frame]) return;
  if (last >= 0) add(last, i);
  last = i;
});
tl.ev.forEach((e) => { if (e.k === "drive" && e.from != null && e.from >= 0) add(e.from, e.i); });
process.stdout.write(JSON.stringify(out));
