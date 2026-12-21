#!/usr/bin/env node
/* Browser check for the map following the van during Play, at 1440 and 390 px:
   - starting at map zoom 3, 4 and 8, the van is in view (and not under the open reach panel) for the whole run, with no console errors;
   - the camera zooms in at close stops and out for long legs, and not in a rapid flicker;
   - a drag or a wheel zoom by hand during Play suspends following, shows "Follow the van", and the camera then leaves the map alone;
   - panning while paused does not suspend following; Reset clears it;
   - "Follow the van" resumes following, hides itself, and brings the van back into view.
   Needs playwright-core and Chrome. Run after src/build_page.py:
     NODE_PATH=/path/to/node_modules node tests/van-follow-check.js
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

async function open(browser, base, w, zoom) {
  const mob = w < 800;
  const ctx = await browser.newContext({ viewport: { width: w, height: mob ? 844 : 900 }, isMobile: mob, hasTouch: mob });
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.goto(base, { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await p.evaluate(() => { const m = document.getElementById("map"); scrollTo(0, m.getBoundingClientRect().top + scrollY - 40); });
  await p.evaluate(() => { const b = document.getElementById("vBegin"); if (b) b.click(); });
  await p.waitForTimeout(2300);
  await p.evaluate(() => { const s = document.getElementById("vSkip"); if (s && !s.closest("[hidden]")) s.click(); });
  if (zoom) await p.evaluate((z) => { window.__gdmap.map.setZoom(z, { animate: false }); }, zoom);
  return { ctx, p, errs };
}
const playAt = (p, frac) => p.evaluate((f) => { const v = window.__vanView; v.pause(); v.seek(v.state().total * f); v.play(); }, frac);
// true while the van marker is on the map and not covered by an open overlay (the reach panel)
const vanSeen = (p) => p.evaluate(() => {
  const bus = document.querySelector(".van-bus"); if (!bus) return null;
  const q = bus.getBoundingClientRect(), m = window.__gdmap.map.getContainer().getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
  const inside = x > m.left && x < m.right && y > m.top && y < m.bottom, top = inside ? document.elementFromPoint(x, y) : null;
  return { inside, covered: !!(top && top.closest("#reach")), z: window.__gdmap.map.getZoom(), c: window.__gdmap.map.getCenter() };
});
const info = (p) => p.evaluate(() => { const s = window.__vanView.state(), b = document.querySelector(".van-follow"); return { playing: s.playing, following: s.following, t: s.t, btn: !!b && !b.hidden, z: window.__gdmap.map.getZoom(), c: window.__gdmap.map.getCenter() }; });
const same = (a, b) => Math.abs(a.c.lat - b.c.lat) < 1e-6 && Math.abs(a.c.lng - b.c.lng) < 1e-6 && a.z === b.z;

async function run(browser, base, w) {
  // 1. the van stays in view from each starting zoom, at a dense early stretch and a later one
  for (const z of [3, 4, 8]) {
    for (const frac of [0.02, 0.4]) {
      const { ctx, p, errs } = await open(browser, base, w, z);
      await playAt(p, frac);
      let n = 0, bad = [], zs = [];
      for (let i = 0; i < 60; i++) {
        await p.waitForTimeout(250);
        const s = await vanSeen(p); if (!s) continue;
        n++; zs.push(s.z);
        if (i >= 4 && (!s.inside || s.covered)) bad.push({ i, s });   // the first second is the camera settling from the starting zoom
      }
      const runs = zs.filter((v, k) => k && v !== zs[k - 1]).length;
      const st = await info(p);
      check(w, `start zoom ${z}, tour at ${Math.round(frac * 100)}%: the van stays in view (${n} samples)`, n > 40 && bad.length === 0, bad.slice(0, 2));
      check(w, `start zoom ${z}, tour at ${Math.round(frac * 100)}%: still playing and following, "Follow the van" not shown`, st.playing && st.following && !st.btn && st.t > 0, st);
      check(w, `start zoom ${z}, tour at ${Math.round(frac * 100)}%: zoom changes are few (${runs} in 15 s)`, runs <= 8, { zs });
      check(w, `start zoom ${z}, tour at ${Math.round(frac * 100)}%: no console errors`, errs.length === 0, errs);
      await ctx.close();
    }
  }

  // 2. a hand drag suspends following and the camera lets go
  {
    const { ctx, p, errs } = await open(browser, base, w, 5);
    await playAt(p, 0.02); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => { const m = document.getElementById("map").getBoundingClientRect(); return { x: m.left + m.width / 2, y: m.top + m.height / 2 }; });
    await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.mouse.move(r.x + 40, r.y + 30, { steps: 6 }); await p.mouse.up();
    await p.waitForTimeout(250);
    const a = await info(p);
    check(w, "dragging the map during play suspends following and shows Follow the van", a.playing && !a.following && a.btn, a);
    await p.waitForTimeout(2500);
    const b = await info(p);
    check(w, "after a hand move the camera leaves the map alone while the tour keeps playing", same(a, b) && b.playing && b.t > a.t, { a, b });
    const ctl = await p.evaluate(() => { const e = document.querySelector(".van-follow"), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { h: Math.round(r.height), reach: !!(h && h.closest(".van-follow")) }; });
    check(w, "Follow the van is tappable (44 px or more) and not covered", ctl.h >= 44 && ctl.reach, ctl);
    await p.click(".van-follow"); await p.waitForTimeout(250);
    const c = await info(p);
    check(w, "Follow the van resumes following and hides itself", c.playing && c.following && !c.btn, c);
    let bad = 0;
    for (let i = 0; i < 16; i++) { await p.waitForTimeout(250); const s = await vanSeen(p); if (i >= 6 && s && (!s.inside || s.covered)) bad++; }
    check(w, "after resuming, the van is back in view", bad === 0, { bad });
    check(w, "drag and resume: no console errors", errs.length === 0, errs);
    await ctx.close();
  }

  // 3. a wheel zoom suspends too; Reset clears the suspension
  {
    const { ctx, p, errs } = await open(browser, base, w, 5);
    await playAt(p, 0.02); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => { const m = document.getElementById("map").getBoundingClientRect(); return { x: m.left + m.width / 2, y: m.top + m.height / 2 }; });
    await p.mouse.move(r.x, r.y); await p.mouse.wheel(0, -400); await p.waitForTimeout(500);
    const a = await info(p);
    check(w, "a wheel zoom during play suspends following", !a.following && a.btn, a);
    await p.evaluate(() => window.__vanView.reset()); await p.waitForTimeout(300);
    const b = await info(p);
    check(w, "Reset clears the suspension and hides Follow the van", !b.btn && !b.playing, b);
    check(w, "wheel and reset: no console errors", errs.length === 0, errs);
    await ctx.close();
  }

  // 4. panning while paused does not suspend; Play then follows
  {
    const { ctx, p, errs } = await open(browser, base, w, 5);
    await playAt(p, 0.02); await p.waitForTimeout(800);
    await p.evaluate(() => window.__vanView.pause());
    const r = await p.evaluate(() => { const m = document.getElementById("map").getBoundingClientRect(); return { x: m.left + m.width / 2, y: m.top + m.height / 2 }; });
    await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.mouse.move(r.x + 40, r.y + 30, { steps: 6 }); await p.mouse.up();
    await p.waitForTimeout(250);
    const a = await info(p);
    check(w, "panning while paused does not show Follow the van", !a.btn && !a.playing, a);
    await p.evaluate(() => window.__vanView.play());
    let bad = 0;
    for (let i = 0; i < 16; i++) { await p.waitForTimeout(250); const s = await vanSeen(p); if (i >= 6 && s && (!s.inside || s.covered)) bad++; }
    const b = await info(p);
    check(w, "Play after a paused pan follows the van again", bad === 0 && b.following && !b.btn, { bad, b });
    check(w, "paused pan: no console errors", errs.length === 0, errs);
    await ctx.close();
  }
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = "http://localhost:" + server.address().port + "/";
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/local/bin/google-chrome", args: ["--no-sandbox"] });
  try { for (const w of [1440, 390]) await run(browser, base, w); }
  catch (e) { console.log("FAIL test crashed: " + e.message); fails++; }
  await browser.close(); server.close();
  console.log(fails ? fails + " follow check(s) failed" : "all van follow checks passed");
  process.exit(fails ? 1 : 0);
})();
