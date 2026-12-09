#!/usr/bin/env node
/* Checks the Van view odometer: one gauge-pod instrument, no style switch, seated in the dash clear of the wheel.
   Run after src/build_page.py: node tests/van-odometer-check.js */
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "docs", "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "src", "van-view.css"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "..", "src", "van-view.js"), "utf8");
// Art units (1070 x 510): the steering wheel rim reaches x 482 at dash height; the notebook starts at about x 690.
const WHEEL_RIGHT = 482, NOTEBOOK_LEFT = 690, DASH_TOP = 330, DASH_BOTTOM = 440;
const m = /\.van-odo\{position:absolute;left:calc\(var\(--p\) \* ([\d.]+)\);top:calc\(var\(--p\) \* ([\d.]+)\);width:calc\(var\(--p\) \* ([\d.]+)\);height:calc\(var\(--p\) \* ([\d.]+)\)\}/.exec(css);
const box = m ? m.slice(1).map(Number) : null;
const out = { box, svgCount: (js.match(/class="odo-svg/g) || []).length };
console.log(JSON.stringify(out));
const checks = [
  ["odometer box found in the CSS", !!box],
  ["clear of the steering wheel", box && box[0] > WHEEL_RIGHT],
  ["clear of the notebook", box && box[0] + box[2] <= NOTEBOOK_LEFT],
  ["inside the dash band", box && box[1] >= DASH_TOP && box[1] + box[3] <= DASH_BOTTOM],
  ["box keeps the instrument's 232 x 84 proportions", box && Math.abs(box[2] / box[3] - 232 / 84) < 0.01],
  ["one instrument, no second style", out.svgCount === 1 && js.indexOf("odo-b") < 0 && js.indexOf("data-style") < 0],
  ["no style switch, ?odo parameter or setOdoStyle", js.indexOf("odo=") < 0 && js.indexOf("setOdoStyle") < 0 && js.indexOf("vOdoB") < 0 && css.indexOf("odosw") < 0],
  ["six mileage drums and four show drums", /drumsSvg\("vOd_m", 6,/.test(js) && /drumsSvg\("vOd_s", 4,/.test(js)],
  ["odometer is in the built page", html.indexOf('id="vOdo"') > 0 && html.indexOf("vOd_nd") > 0]
];
let bad = 0;
checks.forEach(([name, ok]) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; });
process.exit(bad ? 1 : 0);
