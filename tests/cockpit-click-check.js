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
    const pts = g.venues().filter((v) => (!opt.other || v.v !== curV) && true).map((v) => { const q = m.latLngToContainerPoint(v.ll); return { x: r.left + q.x, y: r.top + q.y, q, d: q.distanceTo(mid) }; })
      .filter((o) => o.q.x > 40 && o.q.y > 40 && o.q.x < r.width - 40 && o.q.y < r.height - 40 && o.y > 70 && o.y < innerHeight - 20 && !(cr && o.x > cr.left - 30 && o.y > cr.top - 30))
      .sort((a, b) => a.d - b.d);
    return pts.slice(0, 6).map((o) => ({ x: o.x, y: o.y }));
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
  await p.evaluate(() => window.__gdmap.map.closePopup());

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

  await toMap(); await clickDot();
  await p.locator(".leaflet-popup-content a.cardlink").first().click(); await p.waitForTimeout(500);
  const md = await st();
  check(w, "popup date link opens its card and keeps the popup", md.card && md.popup, md);

  await p.keyboard.press("Escape"); await p.evaluate(() => window.__gdmap.map.closePopup()); await p.waitForTimeout(400);
  await toMap();
  await p.evaluate(() => { const o = window.__gdmap.venues().filter((v) => v.n > 2)[0]; window.__gdmap.map.setView(o.ll, window.__gdmap.map.getZoom(), { animate: false }); o.m.fire("click"); });
  await p.waitForTimeout(400);
  const dates = await p.evaluate(() => [...document.querySelectorAll(".leaflet-popup-content details")].map((d) => +d.getAttribute("data-i")));
  const atClick = await st(), want = dates.find((i) => i !== atClick.stop);
  await p.evaluate((i) => document.querySelector('.leaflet-popup-content details[data-i="' + i + '"]').setAttribute("open", ""), want); await p.waitForTimeout(300);
  const ex = await st();
  check(w, "a popup date moves the van to that exact show and stays paused", dates.length > 1 && ex.stop === want && !ex.playing && ex.popup, { dates, want, atClick, ex });
  await p.evaluate(() => window.__gdmap.map.closePopup()); await p.waitForTimeout(400);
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
  await p.evaluate(() => window.__gdmap.map.closePopup());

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
  await q.evaluate(() => window.__gdmap.venues()[0].m.fire("click")); await q.waitForTimeout(300);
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
