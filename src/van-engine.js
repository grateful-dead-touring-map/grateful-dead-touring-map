/* Van view timeline engine: pure logic, no DOM. Inlined into the page by build_page.py and
   also loadable in Node for tests (see tests/van-engine-check.js). Inputs are the page's compact
   data arrays (S, V, LM, NT) plus D.VAN (config). Output is the stop list, the event timeline
   with its pacing, the odometer values and the chapter lanes. */
(function (root) {
  "use strict";

  // stay: the shortest dwell. Back-to-back nights at one venue (and postcards in one hall) would otherwise share one
  // instant, so Prev, Next and jumps could not land on nights 2 and later of a run.
  var PACE = { arrive: 0.6, drive: 0.139, gapScale: 0.5, key: 1.0, card: 2.0, off: 0.4, open: 2.0, stay: 0.005 };
  var FE_FROM = "1970-06-27", FE_TO = "1970-07-04";
  var E72_FROM = "1972-04-07", E72_TO = "1972-05-26";
  var EGYPT_FROM = "1978-09-14", EGYPT_TO = "1978-09-16";
  var POSTCARD_TOTALS = { e72: 9.8, egypt: 5.0, hawaii: 3.0 };

  // Chapters in lane order. `card` says whether the chapter gets its own 2.0 s card (10 of 11; see the build notes).
  var CHAPTERS = [
    { id: "pigpen", name: "Pigpen", lane: "Keyboards", from: "1965-05-05", to: "1972-06-17", card: true, chip: "Pigpen" },
    { id: "tc", name: "Tom Constanten", lane: "Keyboards", from: "1968-11-25", to: "1970-01-31", card: true, chip: "Tom Constanten" },
    { id: "keith", name: "Keith", lane: "Keyboards", from: "1971-10-19", to: "1979-02-17", card: true, chip: "Keith" },
    { id: "brent", name: "Brent", lane: "Keyboards", from: "1979-04-22", to: "1990-07-23", card: true, chip: "Brent" },
    { id: "vince", name: "Vince", lane: "Keyboards", from: "1990-09-07", to: "1995-07-09", card: true, chip: "Vince" },
    { id: "hornsby", name: "With Bruce Hornsby", lane: "Keyboards", from: "1990-09-15", to: "1992-03-24", card: true, chip: "Hornsby", row2: true },
    { id: "donna", name: "Donna Jean Godchaux", lane: "Vocals", from: "1971-12-31", to: "1979-02-17", card: true, chip: "Donna Jean" },
    { id: "mickey", name: "Without Mickey Hart", lane: "Drums", from: "1971-02-19", to: "1974-10-19", card: true, chip: "Without Mickey" },
    { id: "wall", name: "Wall of Sound", lane: "Sound", from: "1974-03-23", to: "1974-10-20", card: true, chip: "Wall of Sound" },
    { id: "e72", name: "Europe '72", lane: "Abroad", from: E72_FROM, to: E72_TO, card: true, chip: "Europe '72" },
    { id: "egypt", name: "Egypt '78", lane: "Abroad", from: EGYPT_FROM, to: EGYPT_TO, card: false, chip: "Egypt '78" }
  ];
  var LANES = ["Keyboards", "Vocals", "Drums", "Sound", "Abroad"];

  var CARD_TEXT = {
    pigpen: "Pigpen. Ron \u201cPigpen\u201d McKernan, organ and vocals, from the first show with the band, Magoo\u2019s Pizza Parlor, May 5, 1965.",
    tc: "Tom Constanten joins on keyboards. First show as a full-time member, Athens, Ohio, November 25, 1968.",
    mickey: "Without Mickey Hart. The drummer steps away after February 18, 1971; the band plays on with one drummer.",
    keith: "Keith Godchaux joins on keyboards. First show with the band, Northrop Auditorium, Minneapolis, October 19, 1971.",
    donna: "Donna Jean Godchaux joins on vocals. First show with the band, Winterland, December 31, 1971; full-time from March 25, 1972.",
    e72: "Europe \u201972. The band flies to Europe; the van waits in the shop at home.",
    wall: "Wall of Sound era, March 23 to October 20, 1974.",
    brent: "Brent Mydland joins on keyboards. First show with the band, Spartan Stadium, San Jose, April 22, 1979.",
    vince: "Vince Welnick joins on keyboards. First show with the band, Richfield Coliseum, September 7, 1990.",
    hornsby: "With Bruce Hornsby. He sits in on keyboards from his first show, Madison Square Garden, September 15, 1990, to March 24, 1992."
  };

  function rad(x) { return x * Math.PI / 180; }
  function hav(la1, lo1, la2, lo2) {
    var a = Math.sin(rad(la2 - la1) / 2), b = Math.sin(rad(lo2 - lo1) / 2);
    var h = a * a + Math.cos(rad(la1)) * Math.cos(rad(la2)) * b * b;
    return 2 * 3958.8 * Math.asin(Math.sqrt(h));
  }
  function dayNum(d) { return Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000); }
  function between(d, a, b) { return d >= a && d <= b; }

  var REGION_OF = {
    CA: null, WA: "Pacific NW", OR: "Pacific NW", AK: "Pacific NW", HI: "Pacific NW",
    CO: "Rockies", UT: "Rockies", MT: "Rockies", ID: "Rockies", WY: "Rockies", NV: "Rockies",
    AZ: "SoCal", NM: "SoCal",
    ND: "Plains", SD: "Plains", NE: "Plains", KS: "Plains", MN: "Plains", IA: "Plains", MO: "Plains",
    MI: "Great Lakes", OH: "Great Lakes", IL: "Great Lakes", IN: "Great Lakes", WI: "Great Lakes",
    NY: "Mid-Atlantic", NJ: "Mid-Atlantic", PA: "Mid-Atlantic", DE: "Mid-Atlantic", MD: "Mid-Atlantic", DC: "Mid-Atlantic", VA: "Mid-Atlantic", WV: "Mid-Atlantic",
    CT: "New England", RI: "New England", MA: "New England", VT: "New England", NH: "New England", ME: "New England",
    NC: "Southeast", SC: "Southeast", GA: "Southeast", FL: "Southeast", AL: "Southeast", TN: "Southeast", KY: "Southeast",
    TX: "Gulf", LA: "Gulf", MS: "Gulf", AR: "Gulf", OK: "Gulf"
  };
  function regionOf(v) {
    var c = v[5];
    if (c === "Canada") return v[4] < -110 ? "Pacific NW" : v[4] > -76 ? "New England" : "Great Lakes";
    if (c !== "United States") return null;
    if (v[2] === "CA") return v[3] >= 36 ? "Bay Area" : "SoCal";
    return REGION_OF[v[2]] || "Plains";
  }
  function seasonOf(d) { var m = +d.slice(5, 7); return m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "fall"; }

  function frameOf(d, v) {
    if (v[5] === "Canada" && between(d, FE_FROM, FE_TO)) return "train";
    if (v[5] === "United States") return v[2] === "HI" ? "hawaii" : "van";
    if (v[5] === "Canada") return "van";
    if (between(d, E72_FROM, E72_TO)) return "e72";
    if (between(d, EGYPT_FROM, EGYPT_TO)) return "egypt";
    return "abroad";
  }

  // ---- stops: one per show, in the page's order
  function makeStops(D) {
    var S = D.S, V = D.V, cfg = D.VAN || {};
    var wallKey = {}, partial = {}, unver = {}, hornAbs = {}, tagged = {};
    (cfg.wall_key || []).forEach(function (x) { wallKey[x] = 1; });
    (cfg.wall_partial || []).forEach(function (x) { partial[x] = 1; });
    (cfg.wall_unverified || []).forEach(function (x) { unver[x] = 1; });
    (cfg.hornsby_absences || []).forEach(function (x) { hornAbs[x] = 1; });
    var lmLabel = {};
    (D.LM || []).forEach(function (lm) { lm[2].forEach(function (i) { tagged[i] = 1; (lmLabel[i] = lmLabel[i] || []).push(lm[0]); }); });
    Object.keys(D.NT || {}).forEach(function (i) { tagged[i] = tagged[i] || 2; });
    var fx = {};
    (cfg.festival_express_lines || []).forEach(function (r) { fx[r[0]] = r[1]; });
    var stops = S.map(function (s, i) {
      var v = V[s[1]], d = s[0], fr = frameOf(d, v);
      var st = {
        i: i, date: d, seq: s[8], vi: s[1], venue: v[0], city: v[1], place: v[2], country: v[5], lat: v[3], lon: v[4],
        frame: fr, est: s[5], air: !!s[6], region: regionOf(v), season: seasonOf(d), year: +d.slice(0, 4),
        landmark: lmLabel[i] ? lmLabel[i][0] : "", noted: !!(D.NT && D.NT[i]),
        key: !!tagged[i] || !!wallKey[d], wall: between(d, "1974-03-23", "1974-10-20"),
        wallClass: !between(d, "1974-03-23", "1974-10-20") ? "" : unver[d] ? "unverified" : partial[d] ? "partial" : "era",
        fe: fr === "train" ? (fx[d] || "") : ""
      };
      st.chapters = CHAPTERS.filter(function (c) {
        return between(d, c.from, c.to) && !(c.id === "hornsby" && hornAbs[d]);
      }).map(function (c) { return c.id; });
      return st;
    });
    return stops;
  }

  var ANCH = { spokaneLat: 47.6664, spokaneLon: -117.4216, dawsonLat: 55.7596, dawsonLon: -120.2353 };

  // ---- legs between consecutive stops of the list `idx` (indexes into stops) that are bus stops
  function legMiles(stops, a, b, adjacent) {
    var pa = stops[a], pb = stops[b];
    var gc = hav(pa.lat, pa.lon, pb.lat, pb.lon);
    var info = { miles: 0, flag: "" };
    if (pb.city === "Anchorage" && pa.city !== "Anchorage") {
      info.miles = hav(ANCH.spokaneLat, ANCH.spokaneLon, ANCH.dawsonLat, ANCH.dawsonLon) * 1.3 + 1279 + 328; info.flag = "road estimate"; return info;
    }
    if (pa.city === "Anchorage" && pb.city !== "Anchorage") { info.miles = 328 + 1279 + 853 + 1135; info.flag = "road estimate"; return info; }
    var ca = pa.country === "Canada" || pb.country === "Canada";
    if (ca) { info.miles = gc * 1.2; info.flag = "estimate"; if (gc > 2000) info.flag = "weak estimate"; return info; }
    if (adjacent) { info.miles = pb.est; return info; }
    info.miles = gc * (gc >= 150 ? 1.05 : 1.2); info.flag = "estimate";
    if (pa.date === "1970-06-24") info.flag = "weak estimate";
    return info;
  }

  // ---- timeline over a list of stop indexes
  function timeline(stops, list, o) {
    o = o || {};
    var ev = [], t = 0, n = stops.length;
    var cum = 0, lastVan = -1, lastCov = -1, fromCum = {};
    var arrive = {}, depart = {}, endT = {}, cumAt = {}, legInfo = {}, tripBase = {};
    var tourStart = {}, tours = 0, tripAt = 0;
    var postN = { e72: 0, egypt: 0 };
    list.forEach(function (i) { var f = stops[i].frame; if (postN[f] != null) postN[f]++; });
    var inList = {}; list.forEach(function (i) { inList[i] = 1; });
    var cardSet = o.cards || null;   // chapter ids that get cards in this timeline
    var chStart = {};
    list.forEach(function (i) {
      stops[i].chapters.forEach(function (c) { if (chStart[c] == null) chStart[c] = i; });
    });
    var cardAt = {};
    CHAPTERS.forEach(function (c) {
      if (chStart[c.id] == null) return;
      if (cardSet ? cardSet.indexOf(c.id) < 0 : !c.card) return;
      (cardAt[chStart[c.id]] = cardAt[chStart[c.id]] || []).push(c.id);
    });
    var boundaryAt = {}; CHAPTERS.forEach(function (c) { if (chStart[c.id] != null) boundaryAt[chStart[c.id]] = 1; });
    var hawaiiRun = {}, hRun = [];
    list.forEach(function (i) {
      if (stops[i].frame === "hawaii") hRun.push(i);
      else { hRun.forEach(function (m) { hawaiiRun[m] = hRun.length; }); hRun = []; }
    });
    hRun.forEach(function (m) { hawaiiRun[m] = hRun.length; });

    function push(k, d, i, extra) {
      var e = { k: k, t: t, d: d, i: i };
      if (extra) for (var x in extra) e[x] = extra[x];
      ev.push(e); t += d; return e;
    }
    if (!o.noOpen) push("open", PACE.open, -1);
    var base = 0;
    list.forEach(function (i, li) {
      var st = stops[i];
      depart[i] = t;
      if (cardAt[i]) push("card", PACE.card, i, { ch: cardAt[i] });
      if (boundaryAt[i]) base = cum;
      tripBase[i] = base;
      var d, cov = st.frame === "van" || st.frame === "hawaii" || st.frame === "e72" || st.frame === "egypt";
      var covLeg = { miles: 0, flag: "" };
      if (cov && lastCov >= 0) covLeg = legMiles(stops, lastCov, i, lastCov === i - 1);
      if (cov) { fromCum[i] = cum; cum += covLeg.miles; legInfo[i] = covLeg; lastCov = i; }
      if (st.frame === "van") {
        var newTour = lastVan < 0 || dayNum(st.date) - dayNum(stops[lastVan].date) >= 10;
        if (newTour && lastVan >= 0) {
          var gap = dayNum(st.date) - dayNum(stops[lastVan].date);
          push("gap", PACE.gapScale * (0.6 + 0.6 * Math.log2(gap / 10)), i, { days: gap, from: lastVan });
        }
        var dl = lastVan >= 0 ? legMiles(stops, lastVan, i, lastVan === i - 1) : { miles: 0 };
        var newVenue = lastVan < 0 || stops[lastVan].vi !== st.vi;
        if (lastVan >= 0) {
          d = newVenue && dl.miles >= 0.5 ? PACE.drive * Math.min(0.35 + 0.30 * Math.sqrt(dl.miles / 100), 2.4) : PACE.stay;
          push("drive", d, i, { from: lastVan, miles: dl.miles });
        }
        if (newTour) { tours++; tourStart[i] = 1; push("arrive", PACE.arrive, i); }
        arrive[i] = t;
        if (st.key) push("key", PACE.key, i);
        else if (li + 1 < list.length) {
          var nx = list[li + 1], ns = stops[nx];
          if (ns.frame !== "van" || cardAt[nx] || dayNum(ns.date) - dayNum(st.date) >= 10) push("stay", PACE.stay, i);
        }
        lastVan = i;
      } else {
        var dwell;
        if (st.frame === "e72") dwell = POSTCARD_TOTALS.e72 / postN.e72;
        else if (st.frame === "egypt") dwell = POSTCARD_TOTALS.egypt / postN.egypt;
        else if (st.frame === "hawaii") dwell = POSTCARD_TOTALS.hawaii / hawaiiRun[i];
        else if (st.key) dwell = PACE.key;
        else {
          var p = li > 0 ? stops[list[li - 1]] : null;
          dwell = p && p.frame === st.frame && p.vi === st.vi ? PACE.stay : PACE.off;
        }
        push(st.frame === "train" ? "train" : "postcard", dwell, i);
        arrive[i] = t - dwell;
      }
      cumAt[i] = cum;
      endT[i] = t;
    });
    return { ev: ev, total: t, tours: tours, arrive: arrive, depart: depart, endT: endT, cumAt: cumAt, legInfo: legInfo, tripBase: tripBase, fromCum: fromCum, tourStart: tourStart, list: list, chStart: chStart, miles: cum };
  }

  function build(D) {
    var stops = makeStops(D);
    var all = stops.map(function (s) { return s.i; });
    var main = timeline(stops, all);
    var horn = all.filter(function (i) { return stops[i].chapters.indexOf("hornsby") >= 0; });
    var hornTl = timeline(stops, horn, { noOpen: true, cards: ["hornsby"] });
    return { stops: stops, main: main, horn: hornTl, hornList: horn, chapters: CHAPTERS, lanes: LANES, pace: PACE, cardText: CARD_TEXT };
  }

  // time to index lookups
  function eventIndexAt(ev, t) {
    var lo = 0, hi = ev.length - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (ev[mid].t <= t) lo = mid; else hi = mid - 1; }
    return lo;
  }

  // what the view shows at time t: the event, its progress, and the stop on screen (-1 before the first stop)
  function stateAt(tl, tm) {
    var ev = tl.ev, e = ev[eventIndexAt(ev, tm)], p = e.d > 0 ? Math.max(0, Math.min(1, (tm - e.t) / e.d)) : 1;
    var s = { e: e, p: p, k: e.k, stop: e.i, shown: e.i };
    var prev = function (i) { var k = tl.list.indexOf(i); return k > 0 ? tl.list[k - 1] : -1; };
    if (e.k === "open") s.shown = -1;
    else if (e.k === "card" || e.k === "gap") s.shown = prev(e.i);
    else if (e.k === "drive") s.shown = p < 0.5 && e.from != null ? e.from : e.i;
    return s;
  }

  root.VanEngine = { build: build, eventIndexAt: eventIndexAt, stateAt: stateAt, hav: hav, CHAPTERS: CHAPTERS, LANES: LANES, PACE: PACE, CARD_TEXT: CARD_TEXT, dayNum: dayNum, regionOf: regionOf, seasonOf: seasonOf };
  if (typeof module !== "undefined" && module.exports) module.exports = root.VanEngine;
})(typeof window !== "undefined" ? window : globalThis);
