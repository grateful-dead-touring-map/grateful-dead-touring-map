/* Van view notebook: one pocket-notebook page per stop, drawn as a single inline SVG string.
   Pure, no DOM: the page depends only on its inputs, so a stop always draws the same page
   (Play, Prev, Next and scrubbing all land on the same drawing) and neighbors differ because
   the seed is the show_id. Layout uses Caveat advance widths, so it is the same on every device.
   Inlined into the page by build_page.py and loadable in Node (tests/van-notebook-check.js). */
(function (root) {
  "use strict";

  // Caveat Medium (500) and Bold (700) advance widths, per 1000 em, for U+0020 to U+007E.
  // Regenerate from docs/assets/fonts/caveat-*.woff2 if the font files change.
  var W500 = [242,210,237,559,450,600,564,117,330,330,363,446,198,326,198,330,450,450,450,450,450,445,457,449,450,446,198,198,446,446,446,374,643,505,521,474,581,531,458,489,567,403,309,501,426,723,606,499,465,499,539,489,458,482,490,720,524,504,522,330,330,330,446,446,353,440,438,358,396,328,294,358,467,190,207,368,172,563,453,356,378,377,360,344,331,370,331,517,343,341,315,330,330,330,446];
  var W700 = [242,210,237,559,450,600,564,117,330,330,363,446,198,326,198,330,450,450,450,450,450,434,471,446,450,438,198,198,446,446,446,374,643,511,523,477,587,534,466,494,574,409,315,508,426,729,619,505,468,492,544,495,458,482,490,720,524,504,522,330,330,330,446,446,353,446,444,364,402,334,300,364,473,196,213,374,178,569,459,362,378,377,360,350,331,370,331,517,343,341,315,330,330,330,446];
  var FONT = "'Van Caveat', cursive";
  var INK = "#243a8c", RED = "#9a2a1f";
  var VW = 276, VH = 176, TX = 38, TXR = 270;
  var PEN = [146, 146, 276, 176];
  var TAB_Y = 20, HD_Y = 42, BODY_Y = [63, 84, 105, 126, 147, 168];
  var BODY_W = BODY_Y.map(function (y) { return y + 4 >= PEN[1] ? PEN[0] - 8 - TX : TXR - TX; });
  var TAB_SIZE = 14.5, TAB_LS = 0.9;

  function cw(c, tab) {
    var k = c.charCodeAt(0);
    if (k >= 32 && k < 127) return tab[k - 32];
    if (c === "\u2018" || c === "\u2019") return tab[7];
    if (c === "\u201c" || c === "\u201d") return tab[2];
    var b = c.normalize ? c.normalize("NFD").charAt(0) : c;
    k = b.charCodeAt(0);
    return k >= 32 && k < 127 ? tab[k - 32] : 500;
  }
  function textWidth(s, size, bold, ls) {
    var t = bold ? W700 : W500, w = 0;
    for (var i = 0; i < s.length; i++) w += cw(s.charAt(i), t);
    return w * size / 1000 + (ls || 0) * s.length;
  }
  function wrap(text, size, widths) {
    var words = String(text).trim().split(/\s+/), lines = [], cur = "";
    for (var i = 0; i < words.length; i++) {
      var tryS = cur ? cur + " " + words[i] : words[i];
      if (textWidth(tryS, size) <= widths[lines.length]) { cur = tryS; continue; }
      if (!cur) return null;
      lines.push(cur); cur = words[i];
      if (lines.length >= widths.length || textWidth(cur, size) > widths[lines.length]) return null;
    }
    if (cur) lines.push(cur);
    return lines.length <= widths.length ? lines : null;
  }

  function xmur3(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
    return function () { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return (h ^= h >>> 16) >>> 0; };
  }
  function mulberry32(a) {
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function seeded(seed) {
    var hs = xmur3(String(seed)), r = mulberry32(hs() ^ Math.imul(hs(), 2654435761));
    for (var i = 0; i < 16; i++) r();
    return r;
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/[<]/g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }

  // ---- doodle pool: original single-stroke marks in local coordinates (no logos, skulls, roses, bears)
  function pool(rnd) {
    var R = function (a, b) { return a + (b - a) * rnd(); };
    var J = 0.55;
    var jit = function (v) { return v + (rnd() - 0.5) * 2 * J; };
    function path(pts, close) { return "M" + pts.map(function (p) { return f1(jit(p[0])) + "," + f1(jit(p[1])); }).join(" L") + (close ? " Z" : ""); }
    function curve(fn, n) { var pts = []; for (var i = 0; i <= n; i++) pts.push(fn(i / n)); return pts; }
    function ellipse(cx, cy, rx, ry, n, start, sweep) {
      n = n || 18; start = start || 0; sweep = sweep == null ? Math.PI * 2.1 : sweep;
      return curve(function (t) { return [cx + rx * Math.cos(start + sweep * t), cy + ry * Math.sin(start + sweep * t)]; }, n);
    }
    var P = Math.PI;
    var D = {
      star5: function (s) { return { w: s, h: s, d: [path([0, 2, 4, 1, 3, 0].map(function (i) { return [s / 2 + s / 2 * Math.cos(-P / 2 + i * P * 2 / 5), s / 2 + s / 2 * Math.sin(-P / 2 + i * P * 2 / 5)]; }))] }; },
      asterisk: function (s) { return { w: s, h: s, d: [0, 1, 2].map(function (i) { var a = i * P / 3 + R(-0.15, 0.15); return path([[s / 2 - Math.cos(a) * s / 2, s / 2 - Math.sin(a) * s / 2], [s / 2 + Math.cos(a) * s / 2, s / 2 + Math.sin(a) * s / 2]]); }) }; },
      spiral: function (s) { return { w: s, h: s, d: [path(curve(function (t) { var th = t * P * 5.2, r = s / 2 * t; return [s / 2 + r * Math.cos(th), s / 2 + r * Math.sin(th)]; }, 46))] }; },
      flower: function (s) {
        var cx = s / 2, cy = s * 0.34, d = [path(ellipse(cx, cy, s * 0.1, s * 0.1, 10))];
        for (var i = 0; i < 5; i++) { var a = -P / 2 + i * P * 2 / 5; d.push(path(ellipse(cx + Math.cos(a) * s * 0.22, cy + Math.sin(a) * s * 0.22, s * 0.13, s * 0.13, 10, 0, P * 2.05))); }
        d.push(path(curve(function (t) { return [cx + Math.sin(t * 2.6) * s * 0.07, cy + s * 0.12 + t * s * 0.62]; }, 8)));
        d.push(path([[cx, cy + s * 0.5], [cx + s * 0.2, cy + s * 0.34], [cx + s * 0.3, cy + s * 0.5], [cx, cy + s * 0.52]]));
        return { w: s, h: s * 1.02, d: d };
      },
      bolt: function (s) { return { w: s * 0.6, h: s, d: [path([[s * 0.38, 0], [s * 0.1, s * 0.52], [s * 0.36, s * 0.48], [s * 0.14, s]])] }; },
      sun: function (s) { var c = s / 2, d = [path(ellipse(c, c, s * 0.2, s * 0.2, 14))]; for (var i = 0; i < 8; i++) { var a = i * P / 4 + R(-0.1, 0.1); d.push(path([[c + Math.cos(a) * s * 0.3, c + Math.sin(a) * s * 0.3], [c + Math.cos(a) * s * 0.48, c + Math.sin(a) * s * 0.48]])); } return { w: s, h: s, d: d }; },
      heart: function (s) { return { w: s, h: s * 0.9, d: [path(curve(function (t) { var a = t * P * 2, x = 16 * Math.pow(Math.sin(a), 3), y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)); return [s / 2 + x * s / 36, s * 0.45 + y * s / 36]; }, 30))] }; },
      note: function (s) { return { w: s * 0.8, h: s, d: [path(ellipse(s * 0.22, s * 0.82, s * 0.18, s * 0.12, 10)), path([[s * 0.4, s * 0.8], [s * 0.4, s * 0.1], [s * 0.75, s * 0.28]])] }; },
      check: function (s) { return { w: s, h: s * 0.7, d: [path([[0, s * 0.35], [s * 0.3, s * 0.7], [s, 0]])] }; },
      arrow: function (s) { return { w: s * 1.5, h: s * 0.6, d: [path(curve(function (t) { return [t * s * 1.4, s * 0.3 - Math.sin(t * P) * s * 0.22]; }, 10)), path([[s * 1.2, s * 0.02], [s * 1.42, s * 0.14], [s * 1.18, s * 0.34]])] }; },
      waveline: function (s) { return { w: s * 2.2, h: s * 0.3, d: [path(curve(function (t) { return [t * s * 2.2, s * 0.15 + Math.sin(t * P * 6) * s * 0.09]; }, 28))] }; },
      underline: function (s) { return { w: s * 2, h: s * 0.22, d: [path([[0, s * 0.08], [s * 2, s * 0.04]]), path([[s * 0.15, s * 0.2], [s * 1.7, s * 0.16]])] }; },
      scribble: function (s) { return { w: s, h: s * 0.5, d: [path([0, 1, 2, 3, 4, 5, 6].map(function (i) { return [i * s / 6 + R(-1, 1), (i % 2 ? s * 0.5 : 0) + R(-1, 1)]; }))] }; },
      boxx: function (s) { return { w: s, h: s, d: [path([[0, 0], [s, s * 0.05], [s * 0.97, s], [s * 0.03, s * 0.95]], true), path([[s * 0.2, s * 0.2], [s * 0.8, s * 0.8]]), path([[s * 0.8, s * 0.2], [s * 0.2, s * 0.8]])] }; },
      ttt: function (s) { return { w: s, h: s, d: [path([[s * 0.33, 0], [s * 0.35, s]]), path([[s * 0.66, 0], [s * 0.64, s]]), path([[0, s * 0.33], [s, s * 0.35]]), path([[0, s * 0.66], [s, s * 0.64]]), path([[s * 0.04, s * 0.04], [s * 0.28, s * 0.28]]), path([[s * 0.28, s * 0.04], [s * 0.04, s * 0.28]]), path(ellipse(s * 0.5, s * 0.5, s * 0.1, s * 0.1, 10))] }; },
      smiley: function (s) { return { w: s, h: s, d: [path(ellipse(s / 2, s / 2, s * 0.46, s * 0.46, 22)), path(ellipse(s * 0.34, s * 0.4, 0.8, 0.8, 5)), path(ellipse(s * 0.66, s * 0.4, 0.8, 0.8, 5)), path(curve(function (t) { return [s * 0.3 + t * s * 0.4, s * 0.58 + Math.sin(t * P) * s * 0.14]; }, 8))] }; },
      loops: function (s) { return { w: s * 2, h: s * 0.5, d: [path(curve(function (t) { return [t * s * 2 + Math.sin(t * P * 10) * s * 0.16, s * 0.25 - Math.cos(t * P * 10) * s * 0.2]; }, 60))] }; },
      cube: function (s) { return { w: s, h: s, d: [path([[s * 0.1, s * 0.3], [s * 0.55, s * 0.3], [s * 0.55, s * 0.9], [s * 0.1, s * 0.9]], true), path([[s * 0.1, s * 0.3], [s * 0.4, s * 0.05], [s * 0.88, s * 0.05], [s * 0.55, s * 0.3]]), path([[s * 0.88, s * 0.05], [s * 0.88, s * 0.62], [s * 0.55, s * 0.9]])] }; },
      zig: function (s) { var pts = []; for (var i = 0; i <= 8; i++) pts.push([i * s * 0.2, i % 2 ? s * 0.4 : 0]); return { w: s * 1.6, h: s * 0.4, d: [path(pts)] }; }
    };
    return { D: D, R: R, path: path, ellipse: ellipse };
  }
  var SIZES = { star5: [13, 20], asterisk: [12, 18], spiral: [18, 26], flower: [28, 40], bolt: [20, 30], sun: [20, 30], heart: [13, 19], note: [18, 26], check: [12, 18], arrow: [17, 24], waveline: [20, 30], underline: [30, 50], scribble: [22, 30], boxx: [13, 19], ttt: [20, 28], smiley: [17, 23], loops: [22, 32], cube: [18, 26], zig: [16, 24] };
  var FEATURE = ["flower", "bolt", "spiral", "sun", "smiley", "cube", "star5", "heart"];
  var SCRAP = ["oops", "hmm", "wait", "nope", "um"];
  var OPT = { minN: 4, maxN: 7, ringP: 0.5, crossP: 0.6 };

  function hit(a, b) { return !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]); }

  // a handwritten line: per-glyph rotation and baseline drift, a slight slant, seeded
  function hand(text, x, y, size, bold, fill, ls, rnd) {
    var n = text.length, rot = [], dy = [], drift = 0, prev = 0;
    for (var i = 0; i < n; i++) {
      drift += (rnd() - 0.5) * 0.35;
      var target = (drift + (rnd() - 0.5) * 0.9) * 0.8;
      dy.push(f1(target - prev)); prev = target;
      rot.push(f1((rnd() - 0.5) * 4.2));
    }
    var base = (rnd() - 0.5) * 1.4, sk = -5 - rnd() * 3;
    return '<text x="0" y="0" font-size="' + size + '"' + (bold ? ' font-weight="700"' : ' font-weight="500"') + ' fill="' + fill + '"' +
      (ls ? ' letter-spacing="' + ls + '"' : "") + ' rotate="' + rot.join(" ") + '" dy="' + dy.join(" ") + '"' +
      ' transform="translate(' + f1(x) + "," + f1(y) + ") rotate(" + base.toFixed(2) + ") skewX(" + sk.toFixed(1) + ')">' + esc(text) + "</text>";
  }

  // o: { seed, tab, head:[candidates, longest first], body }. Returns { svg, manifest, lines, size }.
  function page(o) {
    var rnd = seeded(o.seed), occ = [], textSvg = "", man = [];
    function box(x, y, w, size) { occ.push([x - 3, y - size * 0.8 - 2, x + w * 1.05 + 5, y + size * 0.3 + 2]); }
    var tab = (o.tab || "").toUpperCase();
    if (tab) { textSvg += hand(tab, TX, TAB_Y, TAB_SIZE, true, RED, TAB_LS, rnd); box(TX, TAB_Y, textWidth(tab, TAB_SIZE, true, TAB_LS), TAB_SIZE); }
    var heads = o.head || [], hd = "", hs = 24;
    for (var h = 0; h < heads.length && !hd; h++) {
      if (textWidth(heads[h], 24, true) <= TXR - TX) { hd = heads[h]; hs = 24; }
      else if (textWidth(heads[h], 21, true) <= TXR - TX) { hd = heads[h]; hs = 21; }
    }
    if (hd) { textSvg += hand(hd, TX, HD_Y, hs, true, INK, 0, rnd); box(TX, HD_Y, textWidth(hd, hs, true), hs); }
    var lines = null, size = 18, sizes = [18, 16.5, 15, 13.5];
    for (var k = 0; k < sizes.length && !lines; k++) { size = sizes[k]; lines = wrap(o.body || "", size, BODY_W); }
    if (!lines) { lines = [String(o.body || "")]; size = 13.5; }
    lines.forEach(function (ln, i) { textSvg += hand(ln, TX, BODY_Y[i], size, false, INK, 0, rnd); box(TX, BODY_Y[i], textWidth(ln, size), size); });
    var textBoxes = occ.slice();
    occ.push(PEN);

    var pl = pool(rnd), R = pl.R, D = pl.D;
    var ring = "";
    if (rnd() < OPT.ringP) {
      var rr = R(15, 21), spots = [[262, 18], [258, 160], [60, 164], [250, 92]];
      var order = spots.map(function (s) { return [rnd(), s]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
      for (var q = 0; q < order.length; q++) {
        var cx = order[q][0], cy = order[q][1], bx = [cx - rr, cy - rr, cx + rr, cy + rr];
        if (occ.some(function (b) { return hit(b, bx); })) continue;
        ring = '<g fill="none" stroke="#7a4b24" opacity=".3"><path d="' + pl.path(pl.ellipse(cx, cy, rr, rr * 0.94, 26, R(0, 6), Math.PI * R(1.7, 1.95))) + '" stroke-width="2.6"/>' +
          '<path d="' + pl.path(pl.ellipse(cx + 0.8, cy + 0.6, rr - 1.8, rr * 0.94 - 1.8, 24, R(0, 6), Math.PI * R(1.3, 1.7))) + '" stroke-width="1.1"/></g>';
        man.push("coffee ring");
        break;
      }
    }
    function place(w, hh) {
      for (var t = 0; t < 80; t++) {
        var x = R(27, 272 - w), y = R(2, 174 - hh), b = [x - 2, y - 2, x + w + 2, y + hh + 2];
        if (!occ.some(function (c) { return hit(c, b); })) { occ.push(b); return [x, y]; }
      }
      return null;
    }
    var ink = "", scrap = "";
    if (rnd() < OPT.crossP) {
      var word = SCRAP[Math.floor(rnd() * SCRAP.length)], ww = 10 + word.length * 6.2, pos = place(ww, 16);
      if (pos) {
        scrap = '<g transform="translate(' + f1(pos[0]) + "," + f1(pos[1]) + ") rotate(" + R(-4, 3).toFixed(1) + ')"><text x="1" y="12" font-size="17" font-weight="500" fill="' + INK + '" opacity=".85">' + word + "</text>" +
          [[0, 9, ww, 5], [1, 5, ww - 1, 11]].map(function (l) { return '<path class="dw" pathLength="1" d="M' + l[0] + "," + f1(l[1] + R(-0.5, 0.5)) + " L" + f1(l[2]) + "," + f1(l[3] + R(-0.5, 0.5)) + '" stroke="' + INK + '" stroke-width="1.3" fill="none" stroke-linecap="round"/>'; }).join("") + "</g>";
        man.push('crossed-out "' + word + '"');
      }
    }
    var names = Object.keys(D).map(function (n) { return [rnd(), n]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
    var lead = names.filter(function (n) { return FEATURE.indexOf(n) >= 0; })[0];
    names = [lead].concat(names.filter(function (n) { return n !== lead; }));
    var count = OPT.minN + Math.floor(rnd() * (OPT.maxN - OPT.minN + 1)), placed = 0;
    for (var m = 0; m < names.length && placed < count; m++) {
      var nm = names[m], sz = R(SIZES[nm][0], SIZES[nm][1]), dd = D[nm](sz), p = place(dd.w, dd.h);
      if (!p) continue;
      ink += '<g transform="translate(' + f1(p[0]) + "," + f1(p[1]) + ") rotate(" + R(-14, 14).toFixed(1) + " " + f1(dd.w / 2) + " " + f1(dd.h / 2) + ')" stroke-width="' + R(1.2, 1.8).toFixed(2) + '">' +
        dd.d.map(function (d) { return '<path class="dw" pathLength="1" d="' + d + '"/>'; }).join("") + "</g>";
      man.push(nm); placed++;
    }

    var rules = "", coil = "";
    for (var r = 0; r < 8; r++) rules += '<line x1="24" x2="276" y1="' + (23 + r * 21) + '" y2="' + (23 + r * 21) + '"/>';
    for (var c = 0; c < 8; c++) {
      var yy = 8 + c * 22;
      coil += '<ellipse cx="24" cy="' + yy + '" rx="3.4" ry="3.2" fill="#2c2418"/><path d="M2,' + (yy + 2) + " C9," + (yy - 7) + " 22," + (yy - 7) + " 29," + yy + '" stroke="url(#vnbMetal)" stroke-width="3.4" fill="none" stroke-linecap="round"/>';
    }
    var pen = '<g transform="translate(150,163) rotate(-7 65 5.5) scale(.8667 .9167)"><path d="M0,6 L14,2.5 L14,9.5 Z" fill="#cfcfcf" stroke="#222" stroke-width="1"/><rect x="14" y="2" width="100" height="8" rx="2" fill="#1d3a6b" stroke="#111" stroke-width="1"/><rect x="14" y="3.4" width="100" height="1.6" fill="#4a6ea8" opacity=".8"/>' +
      '<rect x="114" y="3" width="34" height="6" rx="2.5" fill="#2a2a2e" stroke="#111" stroke-width="1"/><rect x="104" y="1" width="3" height="10" fill="#cfcfcf" stroke="#222" stroke-width=".8"/></g>';
    var svg = '<svg class="vnb-svg" viewBox="0 0 ' + VW + " " + VH + '" aria-hidden="true" focusable="false" font-family="' + FONT + '">' +
      '<defs><filter id="vnbRough" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="0.9"/></filter>' +
      '<linearGradient id="vnbMetal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f4f1"/><stop offset=".5" stop-color="#9c9a94"/><stop offset="1" stop-color="#46433e"/></linearGradient>' +
      '<radialGradient id="vnbShade" cx=".5" cy=".5" r=".75"><stop offset=".6" stop-color="#96783c" stop-opacity="0"/><stop offset="1" stop-color="#96783c" stop-opacity=".22"/></radialGradient>' +
      '<clipPath id="vnbClip"><rect x="24" y="0" width="252" height="176" rx="5"/></clipPath></defs>' +
      '<rect x="24" y="0" width="252" height="176" rx="5" fill="#f7f0dc"/><rect x="24" y="0" width="252" height="176" rx="5" fill="url(#vnbShade)"/>' +
      '<g stroke="rgba(98,140,175,.55)" stroke-width="1">' + rules + '</g><line x1="50" x2="50" y1="0" y2="176" stroke="rgba(190,70,60,.65)" stroke-width="1"/>' +
      '<g clip-path="url(#vnbClip)">' + ring + '<g filter="url(#vnbRough)">' + textSvg + scrap +
      '<g fill="none" stroke="' + INK + '" stroke-linecap="round" stroke-linejoin="round" opacity=".88">' + ink + "</g></g></g>" + coil + pen + "</svg>";
    return { svg: svg, manifest: man, lines: lines, size: size, head: hd, tab: tab, boxes: textBoxes, all: occ };
  }

  root.VanNotebook = { page: page, textWidth: textWidth, wrap: wrap, BODY_W: BODY_W, PEN: PEN };
  if (typeof module !== "undefined" && module.exports) module.exports = root.VanNotebook;
})(typeof window !== "undefined" ? window : globalThis);
