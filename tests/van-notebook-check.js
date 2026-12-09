#!/usr/bin/env node
/* Checks the Van view notebook pages against the stop notes. Run after src/build_page.py:
   node tests/van-notebook-check.js */
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "docs", "index.html"), "utf8");
const start = html.indexOf("const D = ") + 10;
const D = JSON.parse(html.slice(start, html.indexOf(";\n", start)));
const NB = require(path.join(__dirname, "..", "src", "van-notebook.js"));
const notes = D.VAN.notes, S = D.S;
const hit = (a, b) => !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]);
const sid = (i) => S[i][0] + "_" + S[i][8];
const page = (i) => NB.page({ seed: sid(i), tab: "Brent", head: [S[i][0] + "."], body: notes[i] });
let fit = 0, overlap = [], same = 0, unstable = 0, maxLines = 0, lineTooWide = [];
const seen = {};
for (let i = 0; i < S.length; i++) {
  const p = page(i), q = page(i);
  if (p.svg !== q.svg) unstable++;
  if (p.lines.join(" ") === notes[i].trim().split(/\s+/).join(" ")) fit++;
  maxLines = Math.max(maxLines, p.lines.length);
  p.lines.forEach((ln, k) => { if (NB.textWidth(ln, p.size) > NB.BODY_W[k] + 0.01) lineTooWide.push(sid(i)); });
  const text = p.boxes, marks = p.all.slice(text.length + 1);
  if (marks.some((m) => text.some((t) => hit(t, m)))) overlap.push(sid(i));
  const doodles = p.manifest.join(",");
  if (i > 0 && seen.prev === doodles) same++;
  seen.prev = doodles;
}
const out = { stops: S.length, notes: notes.filter(Boolean).length, fit, unstable, overlap: overlap.length, sameAsPrevious: same, maxLines, lineTooWide: lineTooWide.length };
console.log(JSON.stringify(out, null, 1));
const checks = [
  ["a note for every stop", out.notes === S.length],
  ["every note fits the page without losing words", fit === S.length],
  ["no body line wider than its ruled line", lineTooWide.length === 0],
  ["same stop, same page (stable on replay and scrubbing)", unstable === 0],
  ["no doodle or scrap word over the text", overlap.length === 0],
  ["neighboring stops almost never share a doodle set", same < S.length * 0.01],
  ["no Google Fonts in the page", html.indexOf("fonts.googleapis") < 0 && html.indexOf("fonts.gstatic") < 0],
  ["notebook SVG is aria-hidden", page(0).svg.indexOf('aria-hidden="true"') > 0]
];
let bad = 0;
checks.forEach(([name, ok]) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; });
process.exit(bad ? 1 : 0);
