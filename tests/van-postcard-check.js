#!/usr/bin/env node
/* Checks that every Van view postcard stop has a painted postcard and that the train ride has its views.
   Run after src/build_page.py:  node tests/van-postcard-check.js */
const fs = require("fs"), path = require("path");
const DOCS = path.join(__dirname, "..", "docs");
const html = fs.readFileSync(path.join(DOCS, "index.html"), "utf8");
const start = html.indexOf("const D = ") + 10;
const D = JSON.parse(html.slice(start, html.indexOf(";\n", start)));
const R = require(path.join(__dirname, "..", "src", "van-engine.js")).build(D);
const cards = D.VAN.postcards || {}, train = D.VAN.train || { car: "", views: [] };
const cardFor = (st) => (cards[st.vi] || []).find((r) => (!r[0] || st.date >= r[0]) && (!r[1] || st.date <= r[1]));
const webpSize = (f) => {
  const b = fs.readFileSync(path.join(DOCS, f));
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP") return null;
  const c = b.toString("ascii", 12, 16);
  if (c === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (c === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (c === "VP8L") { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  return null;
};
const post = R.stops.filter((s) => s.frame !== "van" && s.frame !== "train");
const trainStops = R.stops.filter((s) => s.frame === "train");
const missing = post.filter((s) => !cardFor(s)).map((s) => s.date + " " + s.venue);
const files = [...new Set(post.map(cardFor).filter(Boolean).map((r) => r[2]))];
const bad = [], big = [];
let bytes = 0;
for (const f of files.concat(train.car ? [train.car] : [], train.views)) {
  const p = path.join(DOCS, f);
  if (!fs.existsSync(p)) { bad.push(f + " (missing)"); continue; }
  const wh = webpSize(f), n = fs.statSync(p).size;
  if (!wh) bad.push(f + " (not WebP)");
  else if (wh[0] > 1280) big.push(f + " " + wh.join("x"));
  if (n > 160 * 1024) big.push(f + " " + Math.round(n / 1024) + " KB");
  bytes += n;
}
const noCaption = post.filter((s) => cardFor(s) && !String(cardFor(s)[3] || "").trim()).map((s) => s.date);
const refLabels = new Set((D.VAN.plate_refs || []).map((r) => r[0]));
const uncredited = Object.values(cards).flat().filter((r) => !refLabels.has("Postcard: " + r[3])).map((r) => r[2]);
const out = {
  postcardStops: post.length, withImage: post.length - missing.length, postcardFiles: files.length, trainStops: trainStops.length,
  trainViews: train.views.length, imageKB: Math.round(bytes / 1024), missing, bad, big, noCaption, uncredited
};
console.log(JSON.stringify(out, null, 1));
const checks = [
  ["68 postcard stops (73 minus the 5 Festival Express train stops)", post.length === 68],
  ["every postcard stop has a postcard image", missing.length === 0],
  ["every postcard has a printed caption", noCaption.length === 0],
  ["every postcard is credited in the references list", uncredited.length === 0],
  ["5 Festival Express stops ride the train", trainStops.length === 5],
  ["the train has a car overlay and at least 4 route views", !!train.car && train.views.length >= 4],
  ["every postcard and train file exists and is WebP", bad.length === 0],
  ["no image wider than 1280 px or over 160 KB", big.length === 0],
  ["images load only when shown (no <img> or preload for them)", !/<(img|link)[^>]+(postcard-|trainview-|train-car-)/.test(html)],
  ["no ?pcmock hooks left", html.indexOf("pcmock") < 0 && html.indexOf("mockPostHtml") < 0]
];
let fails = 0;
checks.forEach(([name, ok]) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) fails++; });
process.exit(fails ? 1 : 0);
