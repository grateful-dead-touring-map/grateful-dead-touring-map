#!/usr/bin/env node
/* Checks the Van view window plates (venue and city rows of van-plates.csv) and reports coverage.
   Run after src/build_page.py:  node tests/van-plate-check.js */
const fs = require("fs"), path = require("path");
const DOCS = path.join(__dirname, "..", "docs");
const html = fs.readFileSync(path.join(DOCS, "index.html"), "utf8");
const start = html.indexOf("const D = ") + 10;
const D = JSON.parse(html.slice(start, html.indexOf(";\n", start)));
const R = require(path.join(__dirname, "..", "src", "van-engine.js")).build(D);
const csvText = fs.readFileSync(path.join(__dirname, "..", "data", "build", "config", "van-plates.csv"), "utf8");
const parseCsv = (s) => {
  const out = []; let row = [], f = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); out.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out;
};
const [head, ...body] = parseCsv(csvText);
const rows = body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] || ""]))).filter((r) => r.kind === "venue" || r.kind === "city");
const webpSize = (f) => {
  const b = fs.readFileSync(path.join(DOCS, f));
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP") return null;
  const c = b.toString("ascii", 12, 16);
  if (c === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (c === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (c === "VP8L") { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  return null;
};
const plates = D.VAN.venue_plates || {};
const plateFor = (st) => { const r = (plates[st.vi] || []).find((x) => (!x[0] || st.date >= x[0]) && (!x[1] || st.date <= x[1])); return r ? r[2] : ""; };
const bus = R.stops.filter((s) => s.frame === "van");
const files = [...new Set(rows.map((r) => r.file))];
const bad = [], big = [];
for (const f of files) {
  if (!fs.existsSync(path.join(DOCS, f))) { bad.push(f + " (missing)"); continue; }
  const wh = webpSize(f), n = fs.statSync(path.join(DOCS, f)).size;
  if (!wh) { bad.push(f + " (not WebP)"); continue; }
  if (wh[0] > 1376 || Math.abs(wh[0] / wh[1] - 1376 / 768) > 0.01) big.push(f + " " + wh.join("x"));
  if (n > 160 * 1024) big.push(f + " " + Math.round(n / 1024) + " KB");
}
const credited = new Set(rows.filter((r) => /https?:\/\//.test(r.references)).map((r) => r.file));
const uncredited = files.filter((f) => !credited.has(f));
const noNote = rows.filter((r) => !r.label.trim() || !r.notes.trim()).map((r) => r.file + " " + r.key);
const venueKeys = new Set(rows.filter((r) => r.kind === "venue").map((r) => r.key));
const vid = (vi) => "V" + String(vi + 1).padStart(4, "0");
const dropped = bus.filter((s) => venueKeys.has(vid(s.vi)) && !plateFor(s)).map((s) => s.date + " " + s.venue);
const overlaps = [];
for (const [vi, list] of Object.entries(plates)) {
  const r = list.map((x) => [x[0] || "0000", x[1] || "9999"]).sort();
  for (let i = 1; i < r.length; i++) if (r[i][0] <= r[i - 1][1]) overlaps.push(D.V[vi][0]);
}
const first = R.stops[R.main.list[0]], firstPlate = plateFor(first);
const withPlate = bus.filter(plateFor), onVenue = withPlate.filter((s) => /\/venue-/.test(plateFor(s)));
const out = {
  busShows: bus.length, withPlate: withPlate.length, pct: +(100 * withPlate.length / bus.length).toFixed(1), onVenuePlate: onVenue.length,
  onCityPlate: withPlate.length - onVenue.length, plateFiles: files.length, firstStop: first.date + " " + first.venue + " -> " + (firstPlate || "regional"),
  bad, big, uncredited, noNote, dropped, overlaps: [...new Set(overlaps)]
};
console.log(JSON.stringify(out, null, 1));
const checks = [
  ["every plate file exists and is WebP", bad.length === 0],
  ["no plate wider than 1376 px, off the cab aspect, or over 160 KB", big.length === 0],
  ["every plate file is credited with a link in the references", uncredited.length === 0],
  ["every row has a label and a note", noNote.length === 0],
  ["a venue with venue rows covers all its van shows (no fall back to the regional plate)", dropped.length === 0],
  ["no overlapping date ranges for one venue", overlaps.length === 0],
  ["the first stop shows a venue plate", /\/venue-/.test(firstPlate)],
  ["plates load only when shown (no <img> or preload for them)", !/<(img|link)[^>]+assets\/van\/(venue|city)-/.test(html)]
];
let fails = 0;
checks.forEach(([name, ok]) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) fails++; });
process.exit(fails ? 1 : 0);
