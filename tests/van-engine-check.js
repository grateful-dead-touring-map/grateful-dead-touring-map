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
const hornList = R.stops.filter((s) => s.chapters.indexOf("hornsby") >= 0);
out.hornbyStops = hornList.length;
out.hornbyBus = hornList.filter((s) => s.frame === "van").length;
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
const msg = R.stops.find((s) => s.date === "1990-09-20");
out.msg0920 = E.stateAt(R.main, R.main.arrive[msg.i]).shown === msg.i;
console.log(JSON.stringify(out, null, 1));
const checks = [
  ["2,358 shows", out.shows === 2358],
  ["2,285 bus shows", out.busShows === 2285],
  ["73 postcard and train stops", out.postcardStops === 73],
  ["219 bus tours", out.tours === 219],
  ["50 bus key stops", out.keyBus === 50],
  ["9 cards: 8 chapter cards plus the first-show card", out.cards === 9],
  ["the first card is the first-show card at stop 1, right after the opening, with no Pigpen chapter card", (() => { const c = R.main.ev.filter((e) => e.k === "card"); return c[0].first === true && c[0].i === R.main.list[0] && c[0].t === R.pace.open && c[0].d === R.pace.card && c.filter((e) => e.first).length === 1 && !c.some((e) => e.ch.indexOf("pigpen") >= 0) && !R.cardText.pigpen; })()],
  ["first-show card wording", R.firstCard.label === "The first show" && R.firstCard.text === "Magoo\u2019s Pizza Parlor, May 5, 1965: the Warlocks, who became the Grateful Dead, play their first show."],
  ["one start button: Get on the bus on the cover, no Play button on the first-show card and no hold there", (() => { const v = fs.readFileSync(path.join(__dirname, "..", "src", "van-view.js"), "utf8"); return v.indexOf('id="vBegin">Get on the bus<') > 0 && v.indexOf("vPopPlay") < 0 && v.indexOf("firstEv") < 0; })()],
  ["Pigpen stays a Keyboards chapter from the first stop", R.chapters[0].id === "pigpen" && R.chapters[0].lane === "Keyboards" && R.stops[R.main.list[0]].chapters.indexOf("pigpen") >= 0],
  ["no Without Mickey Hart chapter, Drums lane, card or chip (the away period is a plain note on each show)", !R.chapters.some((c) => /mickey|hart/i.test(c.id + c.name + c.chip)) && R.lanes.indexOf("Drums") < 0 && !/mickey/i.test(JSON.stringify(R.cardText))],
  ["every stop reachable at its arrive time (main)", out.unreachableMain.length === 0],
  ["MSG 1990-09-20 lands on itself", out.msg0920],
  ["about 630 s without the opening beat (every show holds the same fixed beat; no pause for days off)", Math.abs(out.totalWithoutOpening - 630) < 1],
  ["no between-tour pauses: days off never add time", out.seconds.gap === 0 && out.seconds.arrive === 0],
  ["opening beat is 2.0 s", out.seconds.open === 2],
  ["odometer about 792,700 estimated miles", Math.abs(out.odometerMiles - 792700) < 300],
  ["92 Hornsby bus shows, 102 in all", out.hornbyBus === 92 && out.hornbyStops === 102],
  ["Port Chester to Edwardsville about 921 miles, weak estimate", out.portChesterToEdwardsville && out.portChesterToEdwardsville.miles === 921 && out.portChesterToEdwardsville.flag === "weak estimate"],
  ["reach data (D.WR) covers exactly the 37 Wall of Sound chapter stops", (() => { const w = R.stops.filter((s) => s.chapters.indexOf("wall") >= 0); const k = Object.keys(D.WR || {}).map(Number); return w.length === 37 && k.length === 37 && w.every((s) => D.WR[s.i]); })()],
  ["reach classes agree with the van config: partial, unverified and Roanoke setup-not-documented; 7 open-air shows", (() => { const W = D.WR; return R.stops.filter((s) => W[s.i]).every((s) => { const c = W[s.i][0]; return s.wallClass === "partial" ? c === 1 : s.wallClass === "unverified" ? c === 3 : c === 0 || c === 2; }) && Object.keys(W).filter((i) => W[i][0] === 2).map((i) => D.S[i][0]).join() === "1974-07-27" && Object.keys(W).filter((i) => W[i][2] === 1).length === 7; })()]
];
let bad = 0;
checks.forEach(([name, ok]) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; });
process.exit(bad ? 1 : 0);
