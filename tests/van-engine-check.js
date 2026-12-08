#!/usr/bin/env node
/* Checks the Van view engine against the design's numbers. Run after src/build_page.py:
   node tests/van-engine-check.js */
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "docs", "index.html"), "utf8");
const start = html.indexOf("const D = ") + 10;
const end = html.indexOf(";\n", start);
const D = JSON.parse(html.slice(start, end));
const E = require(path.join(__dirname, "..", "src", "van-engine.js"));
const R = E.build(D);
const count = (f) => R.stops.filter(f).length;
const out = {};
out.shows = R.stops.length;
out.frames = {};
R.stops.forEach((s) => { out.frames[s.frame] = (out.frames[s.frame] || 0) + 1; });
out.busShows = out.frames.van;
out.postcardStops = R.stops.length - out.frames.van;
out.tours = R.main.tours;
out.keyBus = count((s) => s.frame === "van" && s.key);
out.keyOther = count((s) => s.frame !== "van" && s.key);
out.tagged = count((s) => s.landmark || s.noted);
const sum = (k) => R.main.ev.filter((e) => e.k === k).reduce((a, e) => a + e.d, 0);
out.seconds = { open: sum("open"), card: sum("card"), gap: sum("gap"), drive: sum("drive"), arrive: sum("arrive"), key: sum("key"), postcard: sum("postcard"), train: sum("train") };
out.cards = R.main.ev.filter((e) => e.k === "card").length;
out.totalSeconds = R.main.total;
out.totalWithoutOpening = R.main.total - R.pace.open;
out.odometerMiles = Math.round(R.main.miles);
out.hornbyStops = R.hornList.length;
out.hornbyBus = R.hornList.filter((i) => R.stops[i].frame === "van").length;
out.hornbySeconds = R.horn.total;
out.chapters = {};
R.chapters.forEach((c) => {
  const m = R.stops.filter((s) => s.chapters.indexOf(c.id) >= 0);
  const f = {};
  m.forEach((s) => { f[s.frame] = (f[s.frame] || 0) + 1; });
  out.chapters[c.id] = { shows: m.length, frames: f, key: m.filter((s) => s.key).length };
});
const pe = R.main.legInfo;
const peLeg = R.stops.find((s) => s.date === "1970-07-08");
out.portChesterToEdwardsville = peLeg ? { miles: Math.round(pe[peLeg.i].miles), flag: pe[peLeg.i].flag } : null;
// every stop must be its own moment: Prev, Next and jumps seek tl.arrive[i] and must land on stop i
function unreachable(tl) {
  return tl.list.filter((i, k) => {
    const s = E.stateAt(tl, tl.arrive[i]);
    return s.shown !== i || s.e.k === "card" || s.e.k === "gap" || (k > 0 && tl.arrive[i] <= tl.arrive[tl.list[k - 1]]);
  }).map((i) => R.stops[i].date);
}
out.unreachableMain = unreachable(R.main);
out.unreachableHorn = unreachable(R.horn);
const msg = R.stops.find((s) => s.date === "1990-09-20");
out.msg0920 = E.stateAt(R.main, R.main.arrive[msg.i]).shown === msg.i;
console.log(JSON.stringify(out, null, 1));
const checks = [
  ["2,357 shows", out.shows === 2357],
  ["2,284 bus shows", out.busShows === 2284],
  ["73 postcard and train stops", out.postcardStops === 73],
  ["219 bus tours", out.tours === 219],
  ["49 bus key stops", out.keyBus === 49],
  ["10 chapter cards", out.cards === 10],
  ["every stop reachable at its arrive time (main)", out.unreachableMain.length === 0],
  ["every stop reachable at its arrive time (Hornsby only)", out.unreachableHorn.length === 0],
  ["MSG 1990-09-20 lands on itself", out.msg0920],
  ["about 570 s without the opening beat (564 s plus 5 ms stays)", Math.abs(out.totalWithoutOpening - 570) < 1],
  ["opening beat is 2.0 s", out.seconds.open === 2],
  ["odometer about 792,700 estimated miles", Math.abs(out.odometerMiles - 792700) < 300],
  ["92 Hornsby bus shows, 102 in all", out.hornbyBus === 92 && out.hornbyStops === 102],
  ["Port Chester to Edwardsville about 921 miles, weak estimate", out.portChesterToEdwardsville && out.portChesterToEdwardsville.miles === 921 && out.portChesterToEdwardsville.flag === "weak estimate"]
];
let bad = 0;
checks.forEach(([name, ok]) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; });
process.exit(bad ? 1 : 0);
