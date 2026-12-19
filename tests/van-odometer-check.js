#!/usr/bin/env node
/* Checks the Van view odometer: the mile counter behind the wheel is the one instrument, a wide pod of mileage drums
   sitting inside the art and clear of the notebook. Run after src/build_page.py: node tests/van-odometer-check.js */
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "docs", "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "src", "van-view.css"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "..", "src", "van-view.js"), "utf8");
// Art units (1070 x 510): the notebook starts at about x 690; the bezel adds 8 around the pod.
const NOTEBOOK_LEFT = 690, ART_W = 1070, ART_H = 510;
const g = /var OX = ([\d.]+), OY = ([\d.]+), OW = ([\d.]+), OH = ([\d.]+)/.exec(js);
const [ox, oy, ow, oh] = g ? g.slice(1).map(Number) : [];
const out = { pod: g ? { ox, oy, ow, oh } : null };
console.log(JSON.stringify(out));
const checks = [
  ["mile counter geometry found", !!g],
  ["a mile counter, not a dial: wider than tall, no needle", g && ow > 2 * oh && js.indexOf("vNeedle") < 0],
  ["the whole pod and bezel sit inside the art", g && ox - ow / 2 - 8 >= 0 && oy - oh / 2 - 8 >= 0 && oy + oh / 2 + 8 <= ART_H && ox + ow / 2 + 8 <= ART_W],
  ["clear of the notebook", g && ox + ow / 2 + 8 < NOTEBOOK_LEFT],
  ["one instrument: no separate odometer panel or years dial", css.indexOf(".van-odo") < 0 && js.indexOf("odoSvg") < 0 && js.indexOf("vOd_s") < 0 && js.indexOf("vOd_nd") < 0],
  ["no style switch, ?odo parameter or setOdoStyle", js.indexOf("odo=") < 0 && js.indexOf("setOdoStyle") < 0 && js.indexOf("vOdoB") < 0 && css.indexOf("odosw") < 0],
  ["six mileage drums in the pod", /drumsSvg\("vOd_m", n,/.test(js) && /n = 6/.test(js)],
  ["odometer is in the built page, labeled for screen readers", /id="vOdo"[^>]*role="img"/.test(html) || /id=\\?"vOdo\\?"[^>]*role=\\?"img/.test(html)]
];
let bad = 0;
checks.forEach(([name, ok]) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; });
process.exit(bad ? 1 : 0);
