#!/usr/bin/env node
/* Browser check for the cockpit's "newest wins" click rule, at 1440 and 390 px:
   - clicking a venue dot while the van plays pauses it without moving the tour clock;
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
    const c = document.getElementById("showCard"), vv = window.__vanView.state(), pc = document.querySelector(".leaflet-popup-content");
    return { popup: pc ? pc.textContent.slice(0, 40) : null, card: c.classList.contains("open") ? document.getElementById("scTitle").textContent : null,
      crew: document.getElementById("crewCard").open, playing: vv.playing, t: vv.t, focus: document.activeElement.id || document.activeElement.className };
  });
  const toMap = () => p.evaluate(() => { const m = document.getElementById("map"); scrollTo(0, m.getBoundingClientRect().top + scrollY - 60); });
  // a venue dot inside the visible map, clear of the show card, nearest the van's stop
  const dot = () => p.evaluate(() => {
    const g = window.__gdmap, m = g.map, r = document.getElementById("map").getBoundingClientRect(), c = document.getElementById("showCard");
    const cr = c.classList.contains("open") ? c.getBoundingClientRect() : null, mid = m.latLngToContainerPoint(m.getCenter());
    const pts = g.venues().map((v) => { const q = m.latLngToContainerPoint(v.ll); return { x: r.left + q.x, y: r.top + q.y, q, d: q.distanceTo(mid) }; })
      .filter((o) => o.q.x > 40 && o.q.y > 40 && o.q.x < r.width - 40 && o.q.y < r.height - 40 && o.y > 70 && o.y < innerHeight - 20 && !(cr && o.x > cr.left - 30 && o.y > cr.top - 30))
      .sort((a, b) => a.d - b.d);
    return pts.slice(0, 6).map((o) => ({ x: o.x, y: o.y }));
  });
  // the van marker can sit on top of the nearest dot, so fall through to the next ones until a popup opens
  const clickDot = async () => {
    for (const d of await dot()) {
      await p.mouse.click(d.x, d.y); await p.waitForTimeout(300);
      if (await p.$(".leaflet-popup-content a.cardlink")) return;
    }
    throw new Error("no clickable venue dot in view");
  };
  const reachable = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(h && h.closest(sel)); }, sel);

  await p.goto(base + "?drive=1977-05-08", { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await toMap(); await p.waitForTimeout(300);

  await p.evaluate(() => window.__vanView.play()); await p.waitForTimeout(400);
  await clickDot(); const a = await st(); await p.waitForTimeout(600); const b = await st();
  check(w, "venue dot pauses the playing van", a.popup && !b.playing && b.t === a.t, { a, b });
  await p.evaluate(() => window.__gdmap.map.closePopup());

  await toMap(); await clickDot();
  await p.locator(".leaflet-popup-content a.cardlink").first().click(); await p.waitForTimeout(500);
  const md = await st();
  check(w, "popup date link opens its card and keeps the popup", md.card && md.popup, md);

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
