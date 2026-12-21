#!/usr/bin/env node
/* Browser check for the cockpit's "newest wins" click rule, at 1440 and 390 px:
   - clicking a venue dot while the van plays pauses it and moves the van to that venue's stop (the one nearest the clock),
     and a popup date moves it to that exact show; the van stays paused either way;
   - the windshield stub replaces map details (show card swapped, venue popup closed);
   - a venue dot closes an open show card; a popup's own date link keeps that popup;
   - a crew pass closes the show card and popup; Escape returns focus; next and play still work.
   Needs playwright-core and Chrome. Run after src/build_page.py:
     NODE_PATH=/path/to/node_modules node tests/cockpit-click-check.js
   CHROME_PATH overrides the browser (default /usr/local/bin/google-chrome). Exits 1 on a failed check. */
const fs = require("fs"), path = require("path"), http = require("http");
let chromium;
try { ({ chromium } = require("playwright-core")); }
catch (e) { console.log("SKIP: playwright-core is not installed (npm i playwright-core, then set NODE_PATH)."); process.exit(0); }

const DOCS = path.join(__dirname, "..", "docs");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  let f = path.join(DOCS, decodeURIComponent(req.url.split("?")[0]));
  if (!f.startsWith(DOCS)) { res.writeHead(403); return res.end(); }
  if (f.endsWith(path.sep)) f = path.join(f, "index.html");
  fs.readFile(f, (err, b) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); res.end(b);
  });
});

let fails = 0;
const check = (w, name, ok, info) => { console.log((ok ? "PASS " : "FAIL ") + w + "px " + name + (ok ? "" : "  " + JSON.stringify(info))); if (!ok) fails++; };

async function run(browser, base, w) {
  const mob = w < 800;
  const ctx = await browser.newContext({ viewport: { width: w, height: mob ? 844 : 900 }, isMobile: mob, hasTouch: mob });
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  const st = () => p.evaluate(() => {
    const cs = +document.getElementById("vOpenCard").getAttribute("data-i");
    const c = document.getElementById("showCard"), vv = window.__vanView.state(), pc = document.querySelector(".leaflet-popup-content");
    return { popup: pc ? pc.textContent.slice(0, 40) : null, card: c.classList.contains("open") ? document.getElementById("scTitle").textContent : null,
      crew: document.getElementById("crewCard").open, playing: vv.playing, t: vv.t, stop: cs, stopVenue: cs >= 0 ? D.V[D.S[cs][1]][0] : null, popupVenue: pc && pc.querySelector("h4") ? pc.querySelector("h4").textContent : null, focus: document.activeElement.id || document.activeElement.className };
  });
  const toMap = () => p.evaluate(() => { const m = document.getElementById("map"); scrollTo(0, m.getBoundingClientRect().top + scrollY - 60); });
  // a venue dot inside the visible map, clear of the show card, nearest the van's stop
  const dot = (opt) => p.evaluate((opt) => {
    opt = opt || {};
    const cur = +document.getElementById("vOpenCard").getAttribute("data-i"), curV = cur >= 0 ? D.S[cur][1] : -1;
    const g = window.__gdmap, m = g.map, r = document.getElementById("map").getBoundingClientRect(), c = document.getElementById("showCard");
    const cr = c.classList.contains("open") ? c.getBoundingClientRect() : null, mid = m.latLngToContainerPoint(m.getCenter());
    const curVen = g.venues().filter((v) => v.v === curV)[0], curPt = curVen ? m.latLngToContainerPoint(curVen.ll) : null;
    const pts = g.venues().filter((v) => (!opt.other || v.v !== curV) && true).map((v) => { const q = m.latLngToContainerPoint(v.ll); return { x: r.left + q.x, y: r.top + q.y, q, d: q.distanceTo(mid) }; })
      .filter((o) => !curPt || o.q.distanceTo(curPt) > 26)
      .filter((o) => o.q.x > 40 && o.q.y > 40 && o.q.x < r.width - 40 && o.q.y < r.height - 40 && o.y > 70 && o.y < innerHeight - 20 && !(cr && o.x > cr.left - 30 && o.y > cr.top - 30))
      .sort((a, b) => a.d - b.d);
    const seen = {}, uniq = pts.filter((o) => { const k = Math.round(o.x / 8) + "," + Math.round(o.y / 8); return seen[k] ? false : (seen[k] = 1); });
    return uniq.slice(0, 12).map((o) => ({ x: o.x, y: o.y }));
  }, opt);
  // the van marker can sit on top of the nearest dot, so fall through to the next ones until a popup opens
  const clickDot = async (opt) => {
    for (const d of await dot(opt)) {
      await p.mouse.click(d.x, d.y); await p.waitForTimeout(300);
      if (await p.$(".leaflet-popup-content a.cardlink") ) return;
    }
    throw new Error("no clickable venue dot in view");
  };
  const reachable = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(h && h.closest(sel)); }, sel);

  await p.goto(base + "?drive=1977-05-08", { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await toMap(); await p.waitForTimeout(300);

  await p.evaluate(() => window.__vanView.play()); await p.waitForTimeout(400);
  const before = await st();
  await clickDot({ other: true }); const a = await st(); await p.waitForTimeout(600); const b = await st();
  check(w, "venue dot pauses the playing van, no autoplay", a.popup && !a.playing && !b.playing && b.t === a.t, { a, b });
  check(w, "venue dot moves the van to that venue's stop", a.popupVenue && a.stopVenue === a.popupVenue && a.t !== before.t, { before, a });
  await p.evaluate(() => { window.__gdmap.map.closePopup(); });

  const nearest = await p.evaluate(() => {
    const vv = window.__vanView, R = vv.engine, ar = R.main.arrive, vi = R.stops[0].vi;
    const multi = R.main.list.reduce((m, i) => (m[R.stops[i].vi] = (m[R.stops[i].vi] || []).concat(i), m), {});
    const vs = Object.keys(multi).filter((k) => multi[k].length >= 3).map(Number), v = vs[0], list = multi[v];
    const mid = list[1], tt = ar[mid] + 0.02;
    vv.seek(tt);
    const got = vv.goStop(null, v);
    const exp = list.slice().sort((x, y) => Math.abs(ar[x] - tt) - Math.abs(ar[y] - tt) || ar[x] - ar[y])[0];
    vv.seek(0); const far = vv.goStop(null, v);
    return { got, exp, far, first: list[0], playing: vv.state().playing };
  });
  check(w, "venue click picks the stop nearest the clock, the earliest from the start", nearest.got === nearest.exp && nearest.far === nearest.first && !nearest.playing, nearest);
  await p.evaluate(() => window.__vanView.seek(window.__vanView.state().t));

  await p.waitForTimeout(900); await toMap(); await clickDot();
  await p.locator(".leaflet-popup-content a.cardlink").first().click(); await p.waitForTimeout(500);
  const md = await st();
  check(w, "popup date link opens its card and keeps the popup", md.card && md.popup, md);

  await p.keyboard.press("Escape"); await p.evaluate(() => { window.__gdmap.map.closePopup(); }); await p.waitForTimeout(400);
  await toMap();
  await p.evaluate(() => { const o = window.__gdmap.venues().filter((v) => v.n > 2)[0]; window.__gdmap.map.setView(o.ll, window.__gdmap.map.getZoom(), { animate: false }); o.m.fire("click"); });
  await p.waitForTimeout(400);
  const dates = await p.evaluate(() => [...document.querySelectorAll(".leaflet-popup-content details")].map((d) => +d.getAttribute("data-i")));
  const atClick = await st(), want = dates.find((i) => i !== atClick.stop);
  await p.evaluate((i) => document.querySelector('.leaflet-popup-content details[data-i="' + i + '"]').setAttribute("open", ""), want); await p.waitForTimeout(300);
  const ex = await st();
  check(w, "a popup date moves the van to that exact show and stays paused", dates.length > 1 && ex.stop === want && !ex.playing && ex.popup, { dates, want, atClick, ex });
  await p.evaluate(() => { window.__gdmap.map.closePopup(); }); await p.waitForTimeout(400);
  await toMap(); await clickDot();
  await p.locator(".leaflet-popup-content a.cardlink").first().click(); await p.waitForTimeout(500);

  await p.evaluate(() => window.__vanView.jumpDate("1977-05-08"));
  if (!mob) {
    await p.locator("#vSign").click(); await p.waitForTimeout(500);
    const s = await st();
    check(w, "stub replaces map details", s.card && s.card !== md.card && !s.popup, s);
  }

  await toMap(); await clickDot(); const dc = await st();
  check(w, "venue dot closes the open show card", dc.popup && !dc.card, dc);
  await p.evaluate(() => { window.__gdmap.map.closePopup(); });

  await toMap(); await clickDot();
  await p.locator(".leaflet-popup-content a.cardlink").first().click(); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector(".pass-btn").click()); await p.waitForTimeout(300);
  const cr = await st();
  check(w, "crew pass closes the show card and popup", cr.crew && !cr.card && !cr.popup, cr);
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  const cc = await st();
  check(w, "Escape closes the crew card and returns focus to its pass", !cc.crew && /pass-btn/.test(cc.focus), cc);

  await p.locator("#vSign").focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(400);
  const k1 = await st(); await p.keyboard.press("Escape"); await p.waitForTimeout(300); const k2 = await st();
  check(w, "Enter on the stub opens its card, Escape returns focus to the stub", k1.card && !k2.card && k2.focus === "vSign", { k1, k2 });

  const t0 = (await st()).t;
  if (await reachable("#vNext")) await p.locator("#vNext").click(); else await p.evaluate(() => document.getElementById("vNext").click());
  await p.waitForTimeout(200); const t1 = (await st()).t;
  await p.evaluate(() => document.getElementById("vPlay").click()); await p.waitForTimeout(600); const pl = await st();
  await p.evaluate(() => document.getElementById("vPlay").click());
  check(w, "van next and play still work", t1 > t0 && pl.playing && pl.t > t1, { t0, t1, pl });

  // every other way to open a show card moves the van to that exact show, paused
  const target = async (pick) => p.evaluate((pick) => {
    const cur = +document.getElementById("vOpenCard").getAttribute("data-i"), links = [...document.querySelectorAll(pick)];
    const a = links.filter((x) => +x.getAttribute("data-i") !== cur && +x.getAttribute("data-i") > 20)[3];
    return a ? +a.getAttribute("data-i") : -1;
  }, pick);
  const landed = (name, i, s0) => async () => {
    await p.waitForTimeout(500); const s = await st();
    check(w, name + " moves the van to that show and stays paused, card open", s.stop === i && !s.playing && s.card === (await p.evaluate((i) => D.S[i][0], i)) && s.t !== s0.t, { i, s0, s });
  };
  await p.evaluate(() => { window.__vanView.jumpDate("1977-05-08"); window.__vanView.play(); }); await p.waitForTimeout(300);
  let s0 = await st(), ti = await target("#tbl a.cardlink");
  await p.evaluate((i) => document.querySelector('#tbl a.cardlink[data-i="' + i + '"]').click(), ti);
  await landed("show table row", ti, s0)();
  await p.keyboard.press("Escape");

  await p.evaluate(() => { window.__vanView.jumpDate("1977-05-08"); window.__vanView.play(); document.getElementById("vLog").open = true; }); await p.waitForTimeout(300);
  s0 = await st(); ti = await target("#vLogList a[data-i]");
  await p.evaluate((i) => document.querySelector('#vLogList a[data-i="' + i + '"]').click(), ti);
  await landed("journey log entry", ti, s0)();
  await p.keyboard.press("Escape");

  await p.evaluate(() => { window.__vanView.jumpDate("1977-05-08"); window.__vanView.play(); }); await p.waitForTimeout(300);
  s0 = await st();
  const cw = await p.evaluate(() => { const b = [...document.querySelectorAll(".pass-btn")].find((x) => CR_ON(x)); function CR_ON(x) { return D.CR.ON[x.getAttribute("data-id")] && D.CR.ON[x.getAttribute("data-id")].length; } b.click(); const a = document.querySelector("#crewCard a.cd-show"); return a ? +a.getAttribute("data-i") : -1; });
  const pausedByPass = await st();
  check(w, "crew pass card pauses the van where it is", pausedByPass.crew && !pausedByPass.playing && pausedByPass.stop === s0.stop && Math.abs(pausedByPass.t - s0.t) < 1, { s0, pausedByPass });
  await p.evaluate(() => document.querySelector("#crewCard a.cd-show").click());
  await landed("crew card show link", cw, s0)();

  // a show date in the address bar: on load, and when the hash changes on the page
  const stOf = (pg) => pg.evaluate(() => {
    const v = window.__vanView.state(), i = +document.getElementById("vOpenCard").getAttribute("data-i");
    return { playing: v.playing, enabled: v.enabled, t: v.t, stop: i >= 0 ? D.S[i][0] : null, card: document.getElementById("showCard").classList.contains("open") ? document.getElementById("scTitle").textContent : null, popup: !!document.querySelector(".leaflet-popup"), focus: document.activeElement.id || document.activeElement.className };
  });
  const fresh = async (url) => { const q = await ctx.newPage(); q.on("pageerror", (e) => errs.push(e.message)); await q.goto(base + url, { waitUntil: "networkidle" }); await q.waitForTimeout(900); return q; };
  let q = await fresh("#1969-02-27"), h = await stOf(q);
  check(w, "#date on load moves the van to that show, paused, card open", h.stop === "1969-02-27" && h.card === "1969-02-27" && !h.playing, h); await q.close();
  q = await fresh("?drive=1977-05-08#1969-02-27"); h = await stOf(q);
  check(w, "#date wins over ?drive= on load", h.stop === "1969-02-27" && !h.playing, h); await q.close();
  q = await fresh("?drive=1977-05-08#map-section"); h = await stOf(q);
  check(w, "?drive= with a #map-section anchor still lands on the drive stop, no card", h.stop === "1977-05-08" && !h.card && !h.playing, h); await q.close();
  q = await fresh("#1969-02-27_9"); h = await stOf(q);
  check(w, "an unknown #date leaves the van at the start", h.stop === null && h.t === 0 && !h.card, h); await q.close();

  q = await fresh("?drive=1977-05-08");
  await q.evaluate(() => { window.__vanView.play(); const m = document.getElementById("map"); scrollTo(0, m.getBoundingClientRect().top + scrollY - 60); }); await q.waitForTimeout(400);
  await q.evaluate(() => { window.__gdmap.venues()[0].m.fire("click"); }); await q.waitForTimeout(300);
  const pre = await stOf(q);
  await q.evaluate(() => { location.hash = "#1973-02-26"; }); await q.waitForTimeout(700);
  h = await stOf(q);
  check(w, "hash change while playing moves the van to that show, paused, card open, popup closed", pre.popup && h.stop === "1973-02-26" && h.card === "1973-02-26" && !h.playing && !h.popup, { pre, h });
  await q.keyboard.press("Escape"); await q.waitForTimeout(400);
  const es = await stOf(q);
  check(w, "Escape closes the card and the van stays put", !es.card && es.stop === "1973-02-26" && !es.playing && es.focus === "map", es);
  await q.evaluate(() => { location.hash = "#map-section"; }); await q.waitForTimeout(400);
  h = await stOf(q);
  check(w, "a #map-section anchor change does not move the van or open a card", h.stop === "1973-02-26" && !h.card, h);
  await q.evaluate(() => window.__vanView.setOn(false)); const off0 = await stOf(q);
  await q.evaluate(() => { location.hash = "#1966-05-19"; }); await q.waitForTimeout(600);
  h = await stOf(q);
  check(w, "with the van view off a hash change opens the card and does not touch the van", h.card === "1966-05-19" && !h.enabled && h.t === off0.t, { off0, h });
  await q.close();

  // Reset button: map filters and the van view both go back to the start
  q = await fresh("?drive=1977-05-08");
  const rs = () => q.evaluate(() => {
    const v = window.__vanView.state(), open = document.getElementById("vOpen"), nb = document.getElementById("vNb"), sg = document.getElementById("vSign");
    return { t: v.t, playing: v.playing, enabled: v.enabled, openCard: !open.hidden, notebook: !nb.hidden, stub: !sg.hidden,
      odo: document.getElementById("vOdo").getAttribute("aria-label"), card: document.getElementById("showCard").classList.contains("open"),
      popup: !!document.querySelector(".leaflet-popup"), crew: document.getElementById("crewCard").open, hash: location.hash,
      yFrom: document.getElementById("yFrom").value, yTo: document.getElementById("yTo").value, search: document.getElementById("q").value,
      route: document.getElementById("route").checked, toggle: document.querySelector(".van-toggle-state").textContent };
  });
  await q.evaluate(() => { const m = document.getElementById("map"); scrollTo(0, m.getBoundingClientRect().top + scrollY - 60); });
  await q.evaluate(() => window.__vanView.play());
  await q.waitForTimeout(600);
  await q.evaluate(() => { window.__vanView.goStop(1025); window.__gdmap.venues()[0].m.fire("click"); });
  await q.waitForTimeout(300);
  await q.evaluate(() => document.getElementById("vSign").click()); await q.waitForTimeout(500);
  await q.evaluate(() => {
    const y = document.getElementById("yFrom"); y.value = "1972"; y.dispatchEvent(new Event("change", { bubbles: true }));
    const s = document.getElementById("q"); s.value = "Cornell"; s.dispatchEvent(new Event("input", { bubbles: true }));
    const r = document.getElementById("route"); r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await q.waitForTimeout(300);
  const busy = await rs();
  check(w, "before Reset: the van is mid-tour, a card is open and the filters are changed", !busy.openCard && busy.stub && busy.card && busy.t > 0 && busy.yFrom !== busy.yTo && busy.search === "Cornell" && busy.route, busy);
  await q.evaluate(() => document.getElementById("reset").click()); await q.waitForTimeout(700);
  const after = await rs();
  check(w, "Reset returns the van to the Begin card, paused at the start, stub and notebook cleared", after.openCard && after.t === 0 && !after.playing && !after.notebook && !after.stub && /^0 estimated miles so far.*Show 0 of/.test(after.odo), after);
  check(w, "Reset closes the popup and the show card and clears the hash", !after.popup && !after.card && !after.crew && after.hash === "", after);
  check(w, "Reset still resets the map filters", after.yFrom === "1965" && after.yTo === "1995" && after.search === "" && !after.route, after);
  check(w, "Reset leaves the Van view on", after.enabled && after.toggle === "On", after);
  await q.evaluate(() => window.__vanView.goStop(1025)); await q.evaluate(() => document.querySelector(".pass-btn").click()); await q.waitForTimeout(300);
  await q.evaluate(() => { document.getElementById("crewCard").close(); window.__vanView.goStop(1025); document.querySelector(".pass-btn").click(); });
  await q.evaluate(() => document.getElementById("reset").click()); await q.waitForTimeout(500);
  const cr2 = await rs();
  check(w, "Reset closes an open crew card", !cr2.crew && cr2.openCard, cr2);
  await q.evaluate(() => { window.__vanView.goStop(1025); window.__gdmap.venues()[0].m.fire("click"); }); await q.waitForTimeout(300);
  const pp = await rs();
  await q.evaluate(() => document.getElementById("reset").click()); await q.waitForTimeout(500);
  const pa = await rs();
  check(w, "Reset closes an open map popup", pp.popup && !pa.popup && pa.openCard && pa.t === 0, { pp, pa });
  await q.evaluate(() => { window.__vanView.goStop(1025); window.__vanView.setOn(false); });
  await q.evaluate(() => document.getElementById("reset").click()); await q.waitForTimeout(400);
  const off = await rs();
  check(w, "with the Van view off, Reset leaves it off", !off.enabled && off.toggle === "Off", off);
  await q.evaluate(() => window.__vanView.setOn(true)); await q.waitForTimeout(400);
  const back = await rs();
  check(w, "turning it back on shows the opening state", back.openCard && back.t === 0 && !back.playing, back);
  await q.close();

  // Mickey Hart's away period (Feb 19, 1971 to Oct 19, 1974): a plain note in the show card and the venue popup, nothing else
  const AWAY = "Mickey Hart was away from the band at this time (February 1971 to October 1974).";
  q = await fresh("#1973-06-10"); await q.evaluate(() => { window.__vanView.setOn(true); window.__vanView.jumpDate("1973-06-10"); document.getElementById("map-section").scrollIntoView(); }); await q.waitForTimeout(700); h = await q.evaluate(() => ({ card: document.getElementById("showCard").innerText, tl: document.querySelector(".van-dash").innerText, van: document.getElementById("van").innerText }));
  check(w, "away show: the card carries the plain note once", h.card.split("Mickey Hart was away from the band").length === 2 && h.card.indexOf("Mickey Hart was away from the band at this time (February 1971 to October 1974).") >= 0, h.card.slice(0, 200));
  check(w, "away show: the tour clock and van have no Without Mickey bar, chip, Drums row or legend item", !/mickey/i.test(h.tl + h.van) && !/\bdrums\b/i.test(h.tl), h.tl.slice(0, 300));
  const pop = await q.evaluate(() => { const g = window.__gdmap, o = g.venues().filter((v) => D.V[v.v][0] === "Robert F. Kennedy Stadium")[0]; o.m.fire("click"); const pc = document.querySelector(".leaflet-popup-content"); pc.querySelectorAll("details").forEach((d) => { d.open = true; }); return pc.innerText; });
  check(w, "away show: the venue popup carries the note under its date", pop.indexOf("February 1971 to October 1974") >= 0, pop.slice(0, 200));
  const edges = await q.evaluate(() => ["1971-02-18", "1971-02-19", "1974-10-19", "1974-10-20"].map((d) => { const i = D.S.findIndex((s) => s[0] === d); return { d, n: D.AW.some((a) => D.S[i][0] >= a[0] && D.S[i][0] <= a[1]) }; }));
  check(w, "the note runs from the first show without him to the last, and not on the shows around it", JSON.stringify(edges.map((e) => e.n)) === "[false,true,true,false]", edges);
  const away = await q.evaluate(() => ({ n: D.S.filter((s) => s[0] >= "1971-02-19" && s[0] <= "1974-10-19").length, noted: window.__vanView.engine.stops.filter((x) => x.date >= "1971-02-19" && x.date <= "1974-10-19" && x.noted).length, notesN: Object.keys(D.NT).length }));
  check(w, "the away note does not make stops noted or key (no extra pauses; NT is untouched)", away.n === 274 && away.noted === 8 && away.notesN === 34, away);
  await q.close();

  // First-show card at stop 1: its own wording, held while playing until Play or Next; later chapter cards unchanged
  const pop1 = (pg) => pg.evaluate(() => { const v = window.__vanView.state(), i = +document.getElementById("vOpenCard").getAttribute("data-i"); return { on: !document.getElementById("vPop").hidden, k: document.getElementById("vPopK").textContent, txt: document.getElementById("vPopT").textContent, playing: v.playing, t: +v.t.toFixed(2), stop: i >= 0 ? D.S[i][0] : null }; });
  const FIRST = "Magoo\u2019s Pizza Parlor, May 5, 1965: the Warlocks, who became the Grateful Dead, play their first show. Press Play to ride along.";
  q = await fresh(""); await q.evaluate(() => { window.__vanView.setOn(true); document.getElementById("vShield").scrollIntoView(); }); await q.waitForTimeout(300);
  await q.evaluate(() => document.getElementById("vBegin").click()); await q.waitForTimeout(5200);
  h = await pop1(q);
  check(w, "Begin plays the opening, then the first-show card holds (paused) past its 2.0 s slot", h.on && h.k === "The first show" && h.txt === FIRST && !h.playing && Math.abs(h.t - 2) < 0.05, h);
  const pb = await q.evaluate(() => { const e = document.getElementById("vPopPlay"), r = e.getBoundingClientRect(), cs = getComputedStyle(e), art = document.getElementById("vArt").getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), c = (x) => x.match(/\d+/g).slice(0, 3).map(Number);
    return { shown: !e.hidden, text: e.textContent, w: r.width, h: r.height, bg: c(cs.backgroundColor), fg: c(cs.color), inArt: r.top >= art.top - 1 && r.bottom <= art.bottom + 1 && r.left >= art.left && r.right <= art.right, onTop: h === e, enabled: !e.disabled }; });
  const lum = (a) => { const f = a.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const pbContrast = (lum(pb.bg) > lum(pb.fg) ? lum(pb.bg) + .05 : lum(pb.fg) + .05) / (lum(pb.bg) > lum(pb.fg) ? lum(pb.fg) + .05 : lum(pb.bg) + .05);
  check(w, "first-show card has a large gold Play button inside the windshield, fully visible and tappable (44 px or more, contrast 7:1 or more)", pb.shown && pb.text === "Play" && pb.h >= 44 && pb.w >= 120 && pb.bg[0] > 200 && pb.bg[2] < 100 && pbContrast >= 7 && pb.inArt && pb.onTop && pb.enabled, { pb, pbContrast });
  await q.evaluate(() => document.getElementById("vPopPlay").click()); await q.waitForTimeout(600);
  const hp = await pop1(q);
  check(w, "Play moves on from the first-show card and keeps playing", !hp.on && hp.playing && hp.t > 4, hp);
  const pp2 = await q.evaluate(() => ({ pop: !document.getElementById("vPop").hidden, clock: document.getElementById("vPlay").textContent, label: document.getElementById("vPlay").getAttribute("aria-pressed") }));
  check(w, "the card's Play does what the Tour clock Play does: the card goes away, the tour plays and the Tour clock button reads Pause", !pp2.pop && pp2.clock === "Pause" && pp2.label === "true", pp2);
  await q.evaluate(() => document.getElementById("vPlay").click());
  const pp3 = await q.evaluate(() => { window.__vanView.seek(0.5); return { btn: !document.getElementById("vPopPlay").hidden, txt: document.getElementById("vPopPlay").textContent }; });
  check(w, "back at the first card, paused: the button is there again and reads Play", pp3.btn && pp3.txt === "Play", pp3);
  const lat = await q.evaluate(() => { const vv = window.__vanView, c = vv.engine.main.ev.filter((e) => e.k === "card" && !e.first)[0]; vv.seek(c.t + 0.1); return !document.getElementById("vPop").hidden && document.getElementById("vPopPlay").hidden; });
  check(w, "later chapter cards have no Play button", lat, lat);
  await q.evaluate(() => { window.__vanView.seek(0.5); window.__vanView.play(); }); await q.waitForTimeout(300);
  const hp0 = await pop1(q);
  check(w, "pressing Tour clock Play from the first card behaves the same (card goes away, keeps playing)", !hp0.on && hp0.playing, hp0);
  await q.close();
  q = await fresh(""); await q.evaluate(() => { window.__vanView.setOn(true); document.getElementById("vBegin").click(); }); await q.waitForTimeout(4600);
  await q.evaluate(() => document.getElementById("vNext").click()); await q.waitForTimeout(400);
  h = await pop1(q);
  check(w, "Next from the first-show card goes to the first stop, paused", !h.on && h.stop === "1965-05-05" && !h.playing, h);
  const later = await q.evaluate(() => { const vv = window.__vanView, c = vv.engine.main.ev.filter((e) => e.k === "card" && e.ch.indexOf("keith") >= 0)[0]; vv.seek(c.t + 0.1); return { k: document.getElementById("vPopK").textContent, txt: document.getElementById("vPopT").textContent, from: c.t }; });
  check(w, "later chapter cards keep their label and wording", later.k === "New chapter" && /^Keith Godchaux joins on keyboards/.test(later.txt), later);
  await q.evaluate((c) => { window.__vanView.seek(c - 0.2); window.__vanView.play(); }, later.from); await q.waitForTimeout(2800);
  h = await pop1(q);
  check(w, "a later chapter card does not hold: playback runs through it", h.playing && h.t > later.from + 2, { h, from: later.from });
  await q.close();

  // Wall of Sound reach: both claim-based zones for every Wall of Sound show, true to scale up close, a fixed-size stand-in at country scale
  const ROANOKE = "The Wall of Sound was used at this show, but no source documents how much of it was set up. The zones show the full system\u2019s claimed reach, not a measurement here. The reach claims are for open air. This was an indoor show.";
  q = await fresh("?drive=1974-07-21");
  const rinfo = () => q.evaluate(() => {
    const g = window.__gdmap, m = g.map, it = g.reach.items(), L0 = g.layer, box = document.getElementById("reach");
    const on = (x) => m.hasLayer(x);
    return { z: m.getZoom(), n: it.length, insetHidden: box.hidden, insetShown: getComputedStyle(box).display !== "none",
      pixel: it.filter((x) => on(x.pIn) && on(x.pOut)).length, tru: it.filter((x) => on(x.inn) && on(x.out)).length, labels: it.filter((x) => on(x.lIn) && on(x.lOut)).length,
      radii: it.length ? [it[0].inn.getRadius(), it[0].out.getRadius()] : [], wIn: it.length ? it[0].inn.options.weight : 0, wOut: it.length ? it[0].out.options.weight : 0,
      dashIn: it.length ? it[0].inn.options.dashArray : 0, dashOut: it.length ? it[0].out.options.dashArray : 0 };
  });
  await q.evaluate(() => document.getElementById("wosBtn").click()); await q.waitForTimeout(500);
  let r1 = await rinfo();
  const nWR = await q.evaluate(() => Object.keys(D.WR).length);
  check(w, "the reach inset is shown (no longer a hidden placeholder)", !r1.insetHidden && r1.insetShown, r1);
  check(w, "Wall of Sound era: every one of its 28 venues (37 shows) gets zones, as fixed-size rings at country scale", nWR === 37 && r1.n === 28 && r1.pixel === 28 && r1.tru === 0 && r1.labels === 0, { nWR, r1 });
  const hb = await q.evaluate(() => D.V.findIndex((v) => v[0] === "Hollywood Bowl"));
  await q.evaluate((v) => window.__gdmap.reach.see(v), hb); await q.waitForTimeout(400);
  r1 = await rinfo();
  check(w, "See the reach: street level, both zones at true scale (183 m and 805 m), labeled", r1.z >= 13 && r1.tru === 28 && r1.pixel === 0 && r1.labels === 28 && r1.radii[0] === 183 && r1.radii[1] === 805, r1);
  check(w, "default line style: solid inner ring heavier than the dashed outer ring", !r1.dashIn && !!r1.dashOut && r1.wIn > r1.wOut, r1);
  const zv = await q.evaluate((v) => { const m = window.__gdmap.map, c = m.latLngToContainerPoint([D.V[v][3], D.V[v][4]]), s = m.getSize(), it = window.__gdmap.reach.items().filter((x) => x.v === v)[0], b = it.out.getBounds(); return { center: Math.abs(c.x - s.x / 2) < 30 && Math.abs(c.y - s.y / 2) < 30, fits: m.getBounds().contains(b) }; }, hb);
  check(w, "the whole half-mile zone fits in view, centered on the venue", zv.center && zv.fits, zv);
  const lbl = await q.evaluate(() => [...document.querySelectorAll(".reach-lbl span")].map((e) => e.textContent).slice(0, 2).sort());
  check(w, "zone labels name the figure and its source", lbl[0] === "To about 600 ft: the band\u2019s own 1974 claim" && lbl[1] === "To about half a mile: Owsley Stanley\u2019s 2006 recollection", lbl);
  await q.evaluate(() => window.__gdmap.reach.setStyle("line")); r1 = await rinfo();
  check(w, "line-only style keeps solid versus dashed at equal weight", !r1.dashIn && !!r1.dashOut && r1.wIn === r1.wOut, r1);
  await q.evaluate(() => window.__gdmap.reach.setStyle("weight"));
  await q.evaluate(() => { const y = document.getElementById("yFrom"); y.value = "1975"; y.dispatchEvent(new Event("change", { bubbles: true })); }); await q.waitForTimeout(400);
  r1 = await rinfo();
  check(w, "no zones when no Wall of Sound show is in the filters", r1.n === 0, r1);
  await q.close();

  q = await fresh("?drive=1974-07-21");
  await q.evaluate(() => { const g = window.__gdmap, o = g.venues().filter((v) => D.V[v.v][0] === "Hollywood Bowl")[0]; o.m.fire("click"); }); await q.waitForTimeout(300);
  h = await q.evaluate(() => { const pc = document.querySelector(".leaflet-popup-content"); pc.querySelectorAll("details").forEach((d) => { d.open = true; }); return { btn: !!pc.querySelector(".wos-note .reach-go[data-v]"), txt: pc.innerText }; });
  check(w, "popup: the Wall of Sound note has a See the reach button and the date carries its reach wording", h.btn && h.txt.indexOf("The Wall of Sound was used at this show. The zones show the full system\u2019s claimed reach, not a measurement here.") >= 0 && h.txt.indexOf("indoor") < 0, h.txt.slice(0, 300));
  await q.evaluate(() => document.querySelector(".leaflet-popup-content .reach-go").click()); await q.waitForTimeout(400);
  r1 = await rinfo();
  check(w, "popup button closes the popup and zooms to street level", r1.z >= 13 && !(await q.$(".leaflet-popup")), r1);
  await q.close();

  const cardTxt = async (d) => { q = await fresh("#" + d); await q.waitForTimeout(500); const t = await q.evaluate(() => { const s = document.querySelector("#showCard .sc-reach"); return s ? s.innerText : ""; }); return t; };
  let ct = await cardTxt("1974-07-27");
  check(w, "card: Roanoke carries the approved setup-not-documented wording with the indoor caveat", ct.indexOf(ROANOKE) >= 0, ct);
  await q.evaluate(() => document.querySelector("#showCard .sc-reach .reach-go").click()); await q.waitForTimeout(400);
  r1 = await rinfo();
  check(w, "card button closes the card and shows the reach at street level", r1.z >= 13 && !(await q.evaluate(() => document.getElementById("showCard").classList.contains("open"))), r1);
  await q.close();
  ct = await cardTxt("1974-06-22"); await q.close();
  check(w, "card: Miami 6/22 says no source independently confirms the Wall", ct.indexOf("No source independently confirms that the Wall of Sound was used at this show.") >= 0, ct);
  ct = await cardTxt("1974-03-23"); await q.close();
  check(w, "card: Cow Palace says partial or test setup", ct.indexOf("A partial or test setup of the Wall of Sound was used at this show.") >= 0, ct);
  ct = await cardTxt("1974-08-06"); await q.close();
  check(w, "card: an open-air show has no indoor caveat", ct.length > 0 && ct.indexOf("indoor") < 0, ct);
  ct = await cardTxt("1977-05-08"); await q.close();
  check(w, "card: a show outside the Wall of Sound era has no reach section", ct === "", ct);

  check(w, "no console errors", errs.length === 0, errs);
  await ctx.close();
}

server.listen(0, "127.0.0.1", async () => {
  const base = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/local/bin/google-chrome", args: ["--no-sandbox"] });
  try { for (const w of [1440, 390]) await run(browser, base, w); }
  catch (e) { console.log("FAIL " + e.message); fails++; }
  await browser.close(); server.close();
  console.log(fails ? fails + " check(s) failed" : "all cockpit click checks passed");
  process.exit(fails ? 1 : 0);
});
