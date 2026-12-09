/* Van view: the header band above the map. Runs inside the page's closure (uses $, esc, fmt, map, L, openCard, reduced).
   Pure timeline logic is in van-engine.js (window.VanEngine). Scenery is drawn here as generated, original SVG. */
(function () {
  var host = $("van"), toggle = $("vanToggle"), statusEl = $("vanStatus");
  if (!host || !toggle || !window.VanEngine || !window.VanNotebook) return;
  var R = VanEngine.build(D), stops = R.stops, CH = R.chapters, byId = {};
  CH.forEach(function (c) { byId[c.id] = c; });
  var STORE = "gd-van-view";
  var CH_COL = { pigpen: "#0072B2", tc: "#56B4E9", keith: "#D55E00", brent: "#009E73", vince: "#E69F00", hornsby: "#F0E442", donna: "#CC79A7", mickey: "#9aa3a6", wall: "#5b7cff", e72: "#e5546b", egypt: "#c98a4b" };
  var CH_DARK = { pigpen: 1, wall: 1 };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dlabel(d) { return MONTHS[+d.slice(5, 7) - 1] + " " + (+d.slice(8, 10)) + ", " + d.slice(0, 4); }
  function placeOf(st) { return st.place && st.country === "United States" ? st.city + ", " + st.place : st.city + (st.country !== "United States" ? ", " + st.country : ""); }
  function isRed() { return reduced(); }

  // ---------- state
  var tl = R.main, hornOnly = false, t = 0, playing = false, raf = 0, lastTs = 0;
  var built = false, enabled = false, lastShown = { stop: -2, kind: "", sceneKey: "", t: -1 };
  var els = {}, vanLayer = null, busMk = null, routeLine = null, litMk = null, posOf = {};
  var routePts = [], routeCount = 0, routeStamp = 0, lastBusLL = null, lastDomT = 0, routeFaint = null, faintStamp = 0, tourQ = [];

  // ---------- art: a 1965 split-window bus, original
  function busSvg(open) {
    return '<svg viewBox="0 0 70 42" aria-hidden="true" focusable="false">' +
      '<ellipse cx="36" cy="39" rx="30" ry="2.4" fill="rgba(0,0,0,.25)"/>' +
      '<path d="M6 30 Q5 14 12 11 L52 9 Q62 9 64 20 L65 31 Z" fill="#3a7f86" stroke="#13353a" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<path d="M7 24 L64 23 L65 31 L6 31 Z" fill="#efe6cf" stroke="#13353a" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M10 13 L52 11.5 Q58 12 60 19 L9 20 Q8 15 10 13Z" fill="#efe6cf"/>' +
      '<g fill="#9fd0d8" stroke="#13353a" stroke-width="1"><rect x="12" y="13.5" width="10" height="6" rx="1"/><rect x="24" y="13" width="10" height="6" rx="1"/><rect x="36" y="12.6" width="10" height="6" rx="1"/><path d="M48 12.4 L56 12.2 Q59 14 60 18.5 L48 18.8Z"/></g>' +
      '<path d="M60 19 L65 22 L65 31 L62 31Z" fill="#3a7f86" stroke="#13353a" stroke-width="1"/>' +
      (open ? '<path d="M7 24 L2 15 L16 14 L18 24Z" fill="#3a7f86" stroke="#13353a" stroke-width="1.2" stroke-linejoin="round"/>' : "") +
      '<circle cx="63.5" cy="26.5" r="2.2" fill="#f7e27a" stroke="#13353a" stroke-width=".8"/>' +
      '<g fill="#1b1b1b" stroke="#000" stroke-width="1"><circle cx="19" cy="33" r="6.5"/><circle cx="50" cy="33" r="6.5"/></g>' +
      '<g fill="#cfd6d6"><circle cx="19" cy="33" r="2.6"/><circle cx="50" cy="33" r="2.6"/></g></svg>';
  }

  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function poly(pts, fill, extra) { return '<polygon points="' + pts.map(function (p) { return p[0].toFixed(0) + "," + p[1].toFixed(0); }).join(" ") + '" fill="' + fill + '"' + (extra || "") + "/>"; }
  function tri(x, y, w, h, fill) { return poly([[x - w / 2, y], [x, y - h], [x + w / 2, y]], fill); }
  // postcards: destination art
  function cardArt(st) {
    var c = st.country, city = st.city, s = '<svg viewBox="0 0 400 270" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">';
    if (st.frame === "egypt") {
      s += '<rect width="400" height="270" fill="#27305e"/><circle cx="300" cy="62" r="30" fill="#e8d9a8"/><circle cx="312" cy="56" r="26" fill="#27305e" opacity=".55"/>';
      s += '<rect y="190" width="400" height="80" fill="#c9a062"/>' + poly([[40, 200], [150, 90], [260, 200]], "#d6b270") + poly([[150, 90], [260, 200], [205, 200]], "#b88f50") + poly([[220, 208], [290, 130], [360, 208]], "#d6b270") + poly([[290, 130], [360, 208], [325, 208]], "#b88f50");
      for (var i = 0; i < 24; i++) s += '<circle cx="' + ((i * 73) % 400) + '" cy="' + ((i * 37) % 120) + '" r="1.4" fill="#fff"/>';
    } else if (st.frame === "hawaii") {
      s += '<rect width="400" height="270" fill="#8fd3ea"/><circle cx="320" cy="62" r="26" fill="#fff4b0"/><rect y="170" width="400" height="100" fill="#2d9cb8"/>' + poly([[0, 170], [90, 120], [200, 170]], "#4d7a4a") + '<path d="M0,215 q40,-18 80,0 t80,0 t80,0 t80,0 t80,0" stroke="#fff" stroke-width="4" fill="none" opacity=".7"/>';
      s += '<path d="M70,260 q10,-80 -6,-130" stroke="#6a4a2e" stroke-width="7" fill="none"/><path d="M64,130 q-34,-6 -50,16 M64,130 q34,-6 50,16 M64,130 q-14,-28 -40,-28 M64,130 q14,-28 40,-28" stroke="#2f8f3a" stroke-width="6" fill="none"/>';
    } else if (/London|Newcastle|Manchester|Leycett|Reading/.test(city)) {
      s += '<rect width="400" height="270" fill="#a9b8c6"/><rect y="200" width="400" height="70" fill="#6f7a78"/>' + '<rect x="60" y="80" width="26" height="130" fill="#b9a67a"/>' + poly([[60, 80], [73, 40], [86, 80]], "#7a6a44") + '<circle cx="73" cy="104" r="9" fill="#f4ecd8" stroke="#3a2d1e" stroke-width="2"/><rect x="150" y="130" width="180" height="80" fill="#a8695a"/>' + poly([[140, 130], [240, 90], [340, 130]], "#5a3a30");
      for (i = 0; i < 6; i++) s += '<rect x="' + (170 + i * 26) + '" y="150" width="14" height="20" fill="#e9e1b0"/>';
    } else if (/Paris|Dijon|Lyon/.test(city)) {
      s += '<rect width="400" height="270" fill="#c8d4e6"/><rect y="210" width="400" height="60" fill="#8a8f95"/>' + poly([[140, 220], [200, 30], [260, 220]], "none", ' stroke="#4a4f57" stroke-width="5"') + '<path d="M165,150 L235,150 M155,190 L245,190 M185,90 L215,90" stroke="#4a4f57" stroke-width="4"/>';
    } else {
      s += '<rect width="400" height="270" fill="#b4cadb"/><rect y="200" width="400" height="70" fill="#7d8f6a"/>' + poly([[40, 200], [40, 120], [90, 90], [140, 120], [140, 200]], "#b99f7a") + '<rect x="190" y="110" width="30" height="90" fill="#c4b08a"/>' + poly([[190, 110], [205, 60], [220, 110]], "#7a3f33") + '<rect x="250" y="140" width="110" height="60" fill="#d1bd96"/>' + poly([[245, 140], [305, 100], [365, 140]], "#7a3f33");
    }
    return s + "</svg>";
  }
  function stampSvg() {
    return '<svg viewBox="0 0 54 66" class="pc-stamp" aria-hidden="true" focusable="false"><rect x="1" y="1" width="52" height="64" fill="#fbf4e0" stroke="#b9ab86" stroke-width="1.5" stroke-dasharray="3 2"/><rect x="7" y="7" width="40" height="40" fill="#9fd0d8"/>' + poly([[7, 47], [20, 24], [32, 40], [38, 32], [47, 47]], "#3a7f86") + '<circle cx="36" cy="17" r="6" fill="#f2b705"/><rect x="10" y="52" width="34" height="6" fill="#c0392b"/></svg>';
  }
  function garageSvg() {
    return '<svg viewBox="0 0 230 120" aria-hidden="true" focusable="false"><rect width="230" height="120" fill="#cbc3a8"/><rect y="86" width="230" height="34" fill="#8e8776"/><rect x="150" y="30" width="70" height="8" fill="#6a5a42"/><rect x="154" y="38" width="5" height="48" fill="#6a5a42"/><rect x="211" y="38" width="5" height="48" fill="#6a5a42"/><rect x="160" y="14" width="14" height="16" fill="#b8493c"/><rect x="182" y="22" width="22" height="8" fill="#5a6a72"/><circle cx="34" cy="26" r="9" fill="#e8d9a8"/><rect x="26" y="35" width="16" height="30" fill="#4a6aa0"/>' +
      '<g transform="translate(34,38) scale(1.6)">' + busSvg(true).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "") + "</g></svg>";
  }
  function trainSvg(st) {
    var r = rng(hash("train" + st.date)), s = '<svg viewBox="0 0 1000 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">';
    s += '<defs><linearGradient id="twsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb4e0"/><stop offset="1" stop-color="#f6e3b4"/></linearGradient></defs><rect width="1000" height="300" fill="#2b2118"/>';
    s += '<g transform="translate(120,24)"><clipPath id="twc"><rect width="760" height="226" rx="14"/></clipPath><g clip-path="url(#twc)"><rect width="760" height="226" fill="url(#twsky)"/>';
    s += '<circle cx="560" cy="62" r="20" fill="#fff0b8"/><g class="tw-land"><rect x="0" y="120" width="1400" height="110" fill="#b39a4a"/><path d="M0,128 Q120,100 240,126 T480,124 T720,128 T960,122 T1200,128 T1440,124 L1440,150 L0,150Z" fill="#9aa86a"/>';
    for (var x = 20; x < 1400; x += 150) s += '<rect x="' + x + '" y="' + (96 + r() * 12) + '" width="3" height="46" fill="#5a4636"/><path d="M' + (x - 30) + ',112 Q' + x + ',120 ' + (x + 120) + ',112" stroke="#2a2a2a" fill="none" stroke-width="1.2"/>';
    s += '<rect x="300" y="86" width="8" height="46" fill="#9a9288"/><ellipse cx="304" cy="84" rx="12" ry="9" fill="#9a9288"/><rect x="900" y="100" width="70" height="32" fill="#a8483a"/>' + poly([[894, 100], [935, 80], [976, 100]], "#5a2f26");
    s += '</g></g><rect width="760" height="226" rx="14" fill="none" stroke="#6b4a2e" stroke-width="16"/><rect x="8" y="8" width="744" height="210" rx="10" fill="none" stroke="#3a2a1c" stroke-width="3"/></g>';
    s += '<rect x="0" y="250" width="1000" height="50" fill="#3a2a1c"/><rect x="20" y="236" width="110" height="64" rx="10" fill="#7c2f2a"/><rect x="20" y="236" width="110" height="10" fill="#9a4a3e"/>';
    s += '<path d="M130,80 q-20,30 0,70" stroke="#e8d9a8" stroke-width="3" fill="none" opacity=".6"/>';
    return s + "</svg>";
  }
  function gaugeSvg() {
    var cx = 343, cy = 398, r = 50, k, a, ticks = "";
    for (k = 0; k <= 10; k++) {
      a = (210 - k * 24) * Math.PI / 180;
      var big = k % 5 === 0, r2 = big ? r - 14 : r - 11;
      ticks += '<line x1="' + (cx + (r - 6) * Math.cos(a)).toFixed(1) + '" y1="' + (cy - (r - 6) * Math.sin(a)).toFixed(1) + '" x2="' + (cx + r2 * Math.cos(a)).toFixed(1) + '" y2="' + (cy - r2 * Math.sin(a)).toFixed(1) + '" stroke="#2a2014" stroke-width="' + (big ? 2 : 1.2) + '"/>';
    }
    return '<svg class="van-gauge" viewBox="0 0 1070 510" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><radialGradient id="vgf" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="#f7f0dc"/><stop offset="1" stop-color="#d9ccaa"/></radialGradient><linearGradient id="vgc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f7"/><stop offset=".5" stop-color="#9aa3a6"/><stop offset="1" stop-color="#e3e7e8"/></linearGradient></defs>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r + 7) + '" fill="url(#vgc)" stroke="#2a2a2a" stroke-width="2"/><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="url(#vgf)" stroke="#2a2014" stroke-width="2"/>' + ticks +
      '<g id="vNeedle"><path d="M' + cx + ',' + cy + ' L' + (cx - r * 0.62 * Math.cos(Math.PI / 6)).toFixed(1) + ',' + (cy + r * 0.62 * 0.5).toFixed(1) + '" stroke="#b8402c" stroke-width="2.4" stroke-linecap="round"/></g><circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="#2a2014"/></svg>';
  }
  // ---------- odometer: gauge pod recessed into the dash panel between the wheel and the notebook. Local units 232 x 84 (scaled into art x 484..688, y 354..428).
  var ODO_DIGITS = "0123456789".split("").concat(["0"]), odoLast = { m: -1, s: -1, f: -1 };
  function drumsSvg(id, n, x, y, w, h, gap, bg, ink, size, weight) {
    var out = "", k, j;
    for (k = 0; k < n; k++) {
      var cx = x + k * (w + gap), cid = id + "c" + k;
      out += '<clipPath id="' + cid + '"><rect x="' + cx + '" y="' + y + '" width="' + w + '" height="' + h + '"/></clipPath>' +
        '<rect x="' + cx + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + bg + '"/><g clip-path="url(#' + cid + ')"><g id="' + id + (n - 1 - k) + '">';
      for (j = 0; j < ODO_DIGITS.length; j++) out += '<text x="' + (cx + w / 2) + '" y="' + (y + h * j + h * 0.5 + size * 0.36).toFixed(2) + '" text-anchor="middle" font-size="' + size + '" font-weight="' + (weight || 700) + '" fill="' + ink + '">' + ODO_DIGITS[j] + "</text>";
      out += '</g></g><rect x="' + cx + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="url(#vOd_cyl)"/>';
    }
    return out;
  }
  function odoSvg() {
    var s = '<svg class="odo-svg" viewBox="0 0 232 84" aria-hidden="true" focusable="false"><defs>' +
      '<filter id="vOd_tx" filterUnits="userSpaceOnUse" x="-20" y="-6" width="260" height="104"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .32  0 0 0 0 .18  0 0 0 .5 -.12"/><feComposite in2="SourceGraphic" operator="in"/></filter>' +
      '<filter id="vOd_fe" filterUnits="userSpaceOnUse" x="-30" y="-12" width="290" height="112"><feGaussianBlur stdDeviation="2.4"/></filter>' +
      '<filter id="vOd_bl" x="-.1" y="-.3" width="1.2" height="1.6"><feGaussianBlur stdDeviation="1.2"/></filter>' +
      '<mask id="vOd_mk" maskUnits="userSpaceOnUse" x="-30" y="-12" width="290" height="112"><rect x="-12" y="1" width="244" height="91" rx="14" fill="#fff" filter="url(#vOd_fe)"/></mask>' +
      '<linearGradient id="vOd_dp" gradientUnits="userSpaceOnUse" x1="0" y1="-6" x2="0" y2="98"><stop offset="0" stop-color="#ecd8ae"/><stop offset=".68" stop-color="#e5cb9e"/><stop offset=".88" stop-color="#c8a882"/><stop offset="1" stop-color="#ab8b6c"/></linearGradient>' +
      '<linearGradient id="vOd_wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5e4128"/><stop offset=".45" stop-color="#a5825a"/><stop offset="1" stop-color="#f7e8c4"/></linearGradient>' +
      '<linearGradient id="vOd_ch" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9aa3a8"/><stop offset=".3" stop-color="#e3e8ea"/><stop offset=".62" stop-color="#bcc5ca"/><stop offset="1" stop-color="#f1f4f5"/></linearGradient>' +
      '<radialGradient id="vOd_face" cx=".45" cy=".7" r=".85"><stop offset="0" stop-color="#25282c"/><stop offset="1" stop-color="#0c0e10"/></radialGradient>' +
      '<linearGradient id="vOd_in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".7"/><stop offset=".3" stop-color="#000" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="vOd_cyl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset=".22" stop-color="#000" stop-opacity=".08"/><stop offset=".5" stop-color="#fff" stop-opacity=".06"/><stop offset=".78" stop-color="#000" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></linearGradient>' +
      '</defs>' +
      // dash paint over the panel, feathered into the art
      '<g class="odo-patch" mask="url(#vOd_mk)"><rect x="-20" y="-6" width="260" height="104" fill="url(#vOd_dp)"/><ellipse cx="70" cy="80" rx="100" ry="10" fill="#c99f6e" opacity=".12"/><ellipse cx="150" cy="10" rx="80" ry="9" fill="#fff6dc" opacity=".3"/><rect x="-20" y="-6" width="260" height="104" fill="#fff" filter="url(#vOd_tx)"/></g>' +
      // the cut in the dash: shaded upper wall, lit lower lip, inked edge like the art
      '<path d="M24,80 H208" stroke="#fff6dc" stroke-width="2.4" stroke-linecap="round" opacity=".75" filter="url(#vOd_bl)"/>' +
      '<rect x="8" y="6" width="216" height="72" rx="28" fill="url(#vOd_wall)" stroke="#3b2a1c" stroke-width="1.3"/>' +
      '<rect x="11.5" y="10" width="209" height="64.5" rx="24.5" fill="url(#vOd_ch)" stroke="#2c2a26" stroke-width=".8"/>' +
      '<rect x="15.5" y="14" width="201" height="57" rx="20.5" fill="url(#vOd_face)" stroke="#050505" stroke-width="1"/>' +
      '<g font-family="DejaVu Sans,Verdana,Arial,sans-serif" fill="#e9e2cc">' +
      '<text x="27" y="24.6" font-size="6.2" font-weight="700" letter-spacing=".8">MILES SO FAR</text>' +
      '<text x="27" y="52.2" font-size="5.1" fill="#c4bca6" letter-spacing=".3">ESTIMATED, WHOLE TOUR</text>' +
      '<text x="27" y="65.2" font-size="6.2" font-weight="700" letter-spacing=".8">SHOW</text>' +
      '<text x="89" y="65.2" font-size="6.2" font-weight="700" letter-spacing=".4">OF ' + fmt(stops.length) + "</text></g>" +
      '<rect x="25" y="26.3" width="99" height="20" rx="1.5" fill="#050505"/>' +
      '<g font-family="DejaVu Sans Mono,Menlo,Consolas,monospace">' + drumsSvg("vOd_m", 6, 26.5, 27.3, 14.5, 18, 1.6, "#181a1c", "#f2eedf", 13.5) +
      '<rect x="52" y="57.1" width="34" height="10" rx="1" fill="#050505"/>' + drumsSvg("vOd_s", 4, 53, 57.8, 7.4, 8.6, .7, "#181a1c", "#f2eedf", 6.8) + "</g>";
    var cx = 178, cy = 53, r = 20.5, k, tk = "";
    for (k = 0; k <= 10; k++) {
      var a = Math.PI - k * Math.PI / 10, big = k % 5 === 0, r1 = r - (big ? 6 : 4);
      tk += '<line x1="' + (cx + r * Math.cos(a)).toFixed(2) + '" y1="' + (cy - r * Math.sin(a)).toFixed(2) + '" x2="' + (cx + r1 * Math.cos(a)).toFixed(2) + '" y2="' + (cy - r1 * Math.sin(a)).toFixed(2) + '" stroke="#e9e2cc" stroke-width="' + (big ? 1.3 : .7) + '"/>';
    }
    s += '<circle cx="' + cx + '" cy="' + (cy - 7) + '" r="24" fill="#1b1e21" stroke="url(#vOd_ch)" stroke-width="1.8"/>' + tk +
      '<g font-family="DejaVu Sans,Verdana,Arial,sans-serif" fill="#e9e2cc" font-size="4.4" font-weight="700"><text x="' + (cx - r + 4) + '" y="' + (cy + 5) + '" text-anchor="middle">1</text><text x="' + (cx + r - 2.5) + '" y="' + (cy + 5) + '" text-anchor="end">' + fmt(stops.length) + '</text><text x="' + cx + '" y="' + (cy - 9) + '" text-anchor="middle" letter-spacing=".8">TOUR</text></g>' +
      '<g id="vOd_nd" transform="rotate(0 ' + cx + " " + cy + ')"><path d="M' + (cx - 3) + "," + cy + " L" + (cx - r + 3) + "," + cy + '" stroke="#e0552c" stroke-width="1.6" stroke-linecap="round"/></g><circle cx="' + cx + '" cy="' + cy + '" r="2.6" fill="#c8ccce" stroke="#222" stroke-width=".6"/>' +
      // the dash overhang shades the top of the face; faint glass glare
      '<rect x="15.5" y="14" width="201" height="57" rx="20.5" fill="url(#vOd_in)"/>' +
      '<path d="M40,68 L70,17 H96 L66,68Z" fill="#fff" opacity=".045"/></svg>';
    return s;
  }
  function rollDrums(id, n, v, fracOn, h) {
    var whole = Math.floor(v), frac = fracOn ? v - whole : 0, k, p = 1;
    for (k = 0; k < n; k++) {
      var d = Math.floor(whole / p) % 10, f = 0;
      if (k === 0) f = frac;
      else if (fracOn && whole % p === p - 1) f = frac;
      var g = document.getElementById(id + k);
      if (g) g.setAttribute("transform", "translate(0 " + (-(d + f) * h).toFixed(2) + ")");
      p *= 10;
    }
  }
  function setOdo(total, showNo, rolling) {
    var m = Math.min(Math.max(total, 0), 999999.99), pr = showNo / stops.length, fr = rolling ? Math.round(m * 20) / 20 : Math.floor(m);
    if (fr !== odoLast.m) { odoLast.m = fr; rollDrums("vOd_m", 6, fr, rolling, 18); }
    if (showNo !== odoLast.s) {
      odoLast.s = showNo;
      rollDrums("vOd_s", 4, showNo, false, 8.6);
      var nd = document.getElementById("vOd_nd");
      if (nd) nd.setAttribute("transform", "rotate(" + (pr * 180).toFixed(2) + " 178 53)");
    }
    var label = fmtOdo(total) + " estimated miles so far, whole tour. Show " + fmt(showNo) + " of " + fmt(stops.length) + ".";
    if (label !== odoLast.l) { odoLast.l = label; els.vOdo.setAttribute("aria-label", label); }
  }
  // ---------- DOM
  function build() {
    if (built) return;
    built = true;
    host.classList.toggle("reduced", isRed());
    host.innerHTML =
      '<div class="van-shield" id="vShield">' +
        '<div class="van-art" id="vArt">' +
          '<div class="van-scene" id="vScene"><div class="van-layer" id="vLayerA"></div><div class="van-layer out" id="vLayerB"></div></div>' +
          '<div class="van-cab" id="vCab" aria-hidden="true"></div>' +
          gaugeSvg() +
          '<div class="van-post" id="vPost" hidden></div>' +
          '<div class="trainwin" id="vTrain" hidden></div>' +
          '<div class="van-pop" id="vPop" hidden><div class="card"><b id="vPopK"></b><p id="vPopT"></p></div></div>' +
          '<div class="van-open" id="vOpen"><img src="assets/van/opening-scene-welcome-a.svg" alt="" width="992" height="550" decoding="async">' +
            '<div class="ob"><h3>Get on the bus</h3><div class="bt"><button type="button" class="go" id="vBegin">Begin</button><button type="button" class="skip" id="vSkip">Skip the opening</button></div></div></div>' +
        '</div>' +
        '<div class="van-onglass">' +
          '<button type="button" class="van-stub" id="vSign" hidden><svg class="stub-bg" viewBox="0 0 236 122" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M4,6 H232 V50 a8,8 0 0 0 0,22 V116 H4 V72 a8,8 0 0 0 0,-22Z" fill="#f4ecd8" stroke="#6a4a2e" stroke-width="2"/><line x1="168" y1="8" x2="168" y2="114" stroke="#6a4a2e" stroke-width="1.5" stroke-dasharray="4 4"/><rect x="-8" y="-2" width="54" height="16" fill="rgba(230,215,150,.75)" transform="rotate(-8 20 6)"/><rect x="196" y="0" width="54" height="16" fill="rgba(230,215,150,.75)" transform="rotate(10 220 8)"/><text x="200" y="64" text-anchor="middle" font-weight="700" font-size="10" fill="#7d2a22" transform="rotate(90 200 64)">ADMIT ONE</text></svg><span class="stub-txt" id="vStubTxt"></span></button>' +
          '<span class="stub-hint" id="vStubHint" hidden>Click the stub to open that show card</span>' +
          '<div class="van-odo" id="vOdo" role="img" aria-label="Odometer">' + odoSvg() + '</div>' +
          '<div class="van-nb" id="vNb" hidden><div class="vnb-art" id="vNbArt"></div><p class="sr-only" id="vNbTxt"></p></div>' +
        '</div>' +
      '</div>' +
      '<div class="van-dash">' +
        '<div class="van-row">' +
          '<div class="van-ctl" role="group" aria-label="Playback">' +
            '<button type="button" class="vbtn" id="vPlay" aria-label="Play">Play</button>' +
            '<button type="button" class="vbtn" id="vPrev" aria-label="Previous stop">&#9664; Prev</button>' +
            '<button type="button" class="vbtn" id="vNext" aria-label="Next stop">Next &#9654;</button>' +
            '<span class="van-x1" title="Playback speed">1x</span>' +
          '</div>' +
        '</div>' +
        '<div class="van-ticket" id="vTicket"><div class="tk-main" id="vTkMain"></div><button type="button" class="tk-open" id="vOpenCard">Open card</button></div>' +
        '<div class="van-lanes" id="vLanes"></div>' +
        '<input type="range" class="van-scrub" id="vScrub" min="0" max="1" step="0.01" value="0" aria-label="Position in the tour">' +
        '<div class="van-foot"><button type="button" class="vbtn" id="vHorn" aria-pressed="false">Hornsby shows only: <span id="vHornS">Off</span></button><span id="vTotalTxt"></span><span>Miles are estimates. The band flew most legs; the van keeps the log.</span></div>' +
      '</div>' +
      '<details class="van-log" id="vLog"><summary>Journey log: every stop as plain text</summary><ol id="vLogList"></ol></details>' +
      '<p class="van-credit">Van view art: the cab, scenery and opening-scene illustrations are AI-generated for this project. They are not photographs. The venue and city window scenes are AI-generated paintings made from period photographs (references below); the regional scenes do not show real places. Notebook handwriting: <a href="https://github.com/googlefonts/caveat">Caveat</a> (SIL Open Font License), bundled with the page.</p>' +
        plateRefsHtml();
    ["vShield", "vScene", "vLayerA", "vLayerB", "vSign", "vStubTxt", "vStubHint", "vNb", "vNbArt", "vNbTxt", "vOdo", "vCab", "vPost", "vTrain", "vPop", "vPopK", "vPopT", "vOpen", "vBegin", "vSkip", "vPlay", "vPrev", "vNext", "vNeedle", "vTicket", "vTkMain", "vOpenCard", "vLanes", "vScrub", "vHorn", "vHornS", "vTotalTxt", "vLog", "vLogList"].forEach(function (id) { els[id] = $(id); });
    els.vPlay.addEventListener("click", function () { playing ? pause() : play(); });
    els.vPrev.addEventListener("click", function () { pause(); step(-1); });
    els.vNext.addEventListener("click", function () { pause(); step(1); });
    els.vBegin.addEventListener("click", function () { if (isRed()) { seek(R.pace.open); } else play(); });
    els.vSkip.addEventListener("click", function () { seek(R.pace.open); });
    els.vSign.addEventListener("click", function () { var i = +els.vSign.getAttribute("data-i"); if (i >= 0) { pause(); openCard(i, { trigger: els.vSign }); } });
    els.vOpenCard.addEventListener("click", function () { var i = +els.vOpenCard.getAttribute("data-i"); if (i >= 0) { pause(); openCard(i, { trigger: els.vOpenCard }); } });
    els.vScrub.addEventListener("input", function () { pause(); seek(+els.vScrub.value); });
    els.vHorn.addEventListener("click", function () { setHorn(!hornOnly); });
    els.vLog.addEventListener("toggle", function () { if (els.vLog.open && !els.vLogList.firstChild) fillLog(); });
    host.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && playing) { pause(); } });
  }
  function firstArrive() { return tl.arrive[tl.list[0]] || 0; }

  // ---------- lanes
  function fillLanes() {
    var total = tl.total, rows = {}, html = "";
    var chs = hornOnly ? [byId.hornsby] : CH;
    function span(c) {
      var first = -1, last = -1;
      tl.list.forEach(function (i, k) { if (stops[i].chapters.indexOf(c.id) >= 0) { if (first < 0) first = k; last = k; } });
      if (first < 0) return null;
      return [tl.depart[tl.list[first]], tl.endT[tl.list[last]], tl.list[first]];
    }
    var lanes = hornOnly ? ["Keyboards"] : R.lanes;
    lanes.forEach(function (ln) {
      var items = chs.filter(function (c) { return c.lane === ln; }).map(function (c) { return { c: c, s: span(c) }; }).filter(function (x) { return x.s; });
      items.sort(function (a, b) { return a.s[0] - b.s[0]; });
      var tracks = [];
      items.forEach(function (x) {
        var k = 0; while (tracks[k] != null && tracks[k] > x.s[0] + 0.0001) k++;
        tracks[k] = x.s[1]; x.k = k;
      });
      var n = Math.max(1, tracks.length), bars = "";
      items.forEach(function (x) {
        var l = x.s[0] / total * 100, w = Math.max((x.s[1] - x.s[0]) / total * 100, 0.5), c = x.c;
        bars += '<button type="button" class="' + (CH_DARK[c.id] ? "dark" : "") + '" data-first="' + x.s[2] + '" style="left:' + l.toFixed(3) + '%;width:' + w.toFixed(3) + '%;top:' + (x.k * 16 + 1) + 'px;background:' + CH_COL[c.id] + '" aria-label="' + esc(c.name + ", " + c.from + " to " + c.to + ". Jump to its first stop.") + '" title="' + esc(c.name + ": " + c.from + " to " + c.to) + '">' + esc(c.id === "hornsby" ? "with Bruce Hornsby" : c.name) + "</button>";
      });
      var ticks = "";
      if (ln === "Abroad" && !hornOnly) stops.forEach(function (s) { if (s.frame === "train" && tl.depart[s.i] != null) ticks += '<i class="tick" style="left:' + (tl.depart[s.i] / total * 100).toFixed(3) + '%;background:#9fd0d8" title="Festival Express 1970 (train)"></i>'; });
      html += '<div class="lane"><span class="lane-n">' + esc(ln) + '</span><div class="lane-t" style="height:' + (n * 16 + 2) + 'px">' + bars + ticks + "</div></div>";
    });
    els.vLanes.innerHTML = html + '<div class="playhead" id="vHead"></div>';
    els.vHead = $("vHead");
    els.vLanes.querySelectorAll("button[data-first]").forEach(function (b) { b.addEventListener("click", function () { pause(); seek(tl.arrive[+b.getAttribute("data-first")] != null ? tl.depart[+b.getAttribute("data-first")] : 0); }); });
    els.vScrub.max = String(total.toFixed(2));
  }
  function placeHead() {
    if (!els.vHead) return;
    var lane = els.vLanes.querySelector(".lane-t"); if (!lane) return;
    var lx = lane.offsetLeft, lw = lane.clientWidth;
    els.vHead.style.left = (lx + lw * Math.min(t / tl.total, 1)) + "px";
  }

  // ---------- state at time t
  function listPos(i) { return tl.list.indexOf(i); }
  function stateAt(tm) { return VanEngine.stateAt(tl, tm); }
  // the band's previous show for the Last show stub, from the full tour even when the Hornsby filter is on
  function lastShowOf(i) { var k = R.main.list.indexOf(i); return k > 0 ? R.main.list[k - 1] : -1; }
  function parkedVan(i) {
    var k = listPos(i); while (k >= 0) { if (stops[tl.list[k]].frame === "van") return tl.list[k]; k--; } return -1;
  }

  // ---------- map layer
  function ensureMap() {
    if (vanLayer) return;
    vanLayer = L.layerGroup().addTo(map);
    routeFaint = L.polyline([], { color: "#f2b705", weight: 1, opacity: .22, interactive: false }).addTo(vanLayer);
    routeLine = L.polyline([], { color: "#f2b705", weight: 3, opacity: .95, interactive: false }).addTo(vanLayer);
    litMk = L.circleMarker([0, 0], { radius: 12, color: "#f2b705", weight: 3.5, fill: false, interactive: false });
    busMk = L.marker([0, 0], { icon: L.divIcon({ className: "van-bus", html: busSvg(false), iconSize: [30, 20], iconAnchor: [28, 3] }), interactive: false, keyboard: false, zIndexOffset: 1000 });
    ensureMapRoute();
  }
  function dropMap() {
    if (vanLayer) { map.removeLayer(vanLayer); vanLayer = null; busMk = null; litMk = null; routeLine = null; routeFaint = null; }
    lastBusLL = null; routeCount = -1;
    dimOthers(false);
  }
  function pinLL(i) {
    var s = stops[i], vs = window.__gdmap && window.__gdmap.venues ? window.__gdmap.venues() : [];
    for (var k = 0; k < vs.length; k++) if (vs[k].v === s.vi && vs[k].ll) return { ll: vs[k].ll, r: vs[k].r };
    return { ll: L.latLng(s.lat, s.lon), r: 6 };
  }
  var hornVenues = null;
  function dimOthers(on) {
    var vs = window.__gdmap && window.__gdmap.venues ? window.__gdmap.venues() : [];
    if (on && !hornVenues) { hornVenues = {}; R.hornList.forEach(function (i) { hornVenues[stops[i].vi] = 1; }); }
    vs.forEach(function (o) {
      if (!o.m) return;
      var lit = !on || hornVenues[o.v];
      o.m.setStyle({ opacity: lit ? 0.95 : 0.22, fillOpacity: lit ? 0.88 : 0.14 });
    });
  }
  vanAfterDraw = function () { if (enabled && hornOnly) dimOthers(true); };
  function updateMap(sh, st) {
    if (!vanLayer) return;
    var van = parkedVan(sh.shown >= 0 ? sh.shown : -1);
    var pos = null, dir = 0;
    if (sh.k === "drive" && sh.e.from != null && sh.e.from >= 0) {
      var a = stops[sh.e.from], b = stops[sh.e.i];
      pos = L.latLng(a.lat + (b.lat - a.lat) * sh.p, a.lon + (b.lon - a.lon) * sh.p); dir = b.lon - a.lon;
    } else if (van >= 0) { pos = pinLL(van).ll; }
    if (pos) {
      busMk.setLatLng(pos);
      if (!map.hasLayer(busMk)) busMk.addTo(vanLayer);
      if (dir) { var el = busMk.getElement(); if (el) el.classList.toggle("flip", dir < 0); }
    } else if (map.hasLayer(busMk)) vanLayer.removeLayer(busMk);
    var el2 = busMk.getElement();
    if (el2) {
      var garage = shownStop(sh) && (stops[shownStop(sh)].frame === "e72" || stops[shownStop(sh)].frame === "egypt");
      el2.classList.toggle("dim", !!garage);
      el2.setAttribute("role", "img");
      el2.setAttribute("aria-label", van >= 0 ? "Van at " + stops[van].venue + ", " + placeOf(stops[van]) + ", " + dlabel(stops[van].date) : "Van not yet on the road");
    }
    var cur = sh.shown >= 0 ? sh.shown : -1;
    if (cur >= 0) {
      var pl = pinLL(cur);
      litMk.setLatLng(pl.ll); litMk.setRadius(pl.r + 5);
      if (!map.hasLayer(litMk)) litMk.addTo(vanLayer);
      litMk.bringToFront();
      if (lastShown.stop !== cur && !map.getBounds().pad(-0.12).contains(pl.ll)) map.panTo(pl.ll, { animate: false });
    } else if (map.hasLayer(litMk)) vanLayer.removeLayer(litMk);
    var idx = 0;
    if (cur >= 0) { for (var q = 0; q < routePts.length && routePts[q][0] <= cur; q++) idx = q + 1; }
    var now = performance.now();
    if (idx !== routeCount && (now - routeStamp > 140 || !playing)) {
      var q0 = idx > 0 ? tourQ[idx - 1] : 0, ll = function (r) { return [r[1], r[2]]; };
      routeLine.setLatLngs(routePts.slice(q0, idx).map(ll));
      if (!playing || now - faintStamp > 1500) { routeFaint.setLatLngs(routePts.slice(0, Math.max(idx - 1, 0)).map(ll)); faintStamp = now; }
      routeCount = idx; routeStamp = now;
    }
  }
  function shownStop(sh) { return sh.shown >= 0 ? sh.shown : null; }
  map.on("zoomend", function () { if (enabled && vanLayer) { lastShown.stop = -2; render2(); } });

  // ---------- scene: painted plates behind the cab frame. Region and season pick the plate; era and time of day are color grading.
  var PLATE_URL = function (id) { return "assets/van/plate-" + id + ".svg"; };
  function plateFor(region, season) {
    var snowy = season === "winter", fall = season === "fall";
    switch (region) {
      case "Bay Area": return season === "winter" || season === "spring" ? "bayarea-green" : "bayarea-gold";
      case "SoCal": return "socal";
      case "Pacific NW": return fall ? "pnw-fall" : "pnw";
      case "Rockies": return snowy ? "snow-mountain" : "rockies";
      case "Great Lakes": return snowy ? "snow-flat" : fall ? "fall-east" : "greatlakes";
      case "Mid-Atlantic": return snowy ? "snow-flat" : fall ? "fall-east" : "midatlantic";
      case "New England": return snowy ? "snow-flat" : fall ? "fall-east" : "newengland";
      case "Southeast": return "southeast";
      case "Gulf": return "gulf";
      case "San Francisco": return "sf";
      default: return snowy ? "snow-flat" : "plains";
    }
  }
  var VENUE_PLATE = (D.VAN && D.VAN.venue_plates) || {};
  function plateRefsHtml() {
    var refs = (D.VAN && D.VAN.plate_refs) || [];
    if (!refs.length) return "";
    return '<details class="van-refs"><summary>Window scene references (' + refs.length + ')</summary><ul>' + refs.map(function (r) {
      return "<li>" + esc(r[0]) + ": " + r[1].map(function (u) { return '<a href="' + esc(u) + '" rel="noopener">' + esc(u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) + "</a>"; }).join(", ") + "</li>";
    }).join("") + "</ul></details>";
  }
  function placePlate(st) {
    var rows = VENUE_PLATE[st.vi], k;
    if (!rows) return "";
    for (k = 0; k < rows.length; k++) if ((!rows[k][0] || st.date >= rows[k][0]) && (!rows[k][1] || st.date <= rows[k][1])) return rows[k][2];
    return "";
  }
  function plateHtml(o) {
    if (o.venuePlate) return '<div class="vp vp-real" style="background-image:url(' + o.venuePlate + ')"></div>';
    var yb = o.year < 1970 ? 0 : o.year < 1980 ? 1 : o.year < 1990 ? 2 : 3;
    return '<div class="vp tod' + o.tod + ' era' + yb + ' ss-' + o.season + '" style="background-image:url(' + PLATE_URL(plateFor(o.region, o.season)) + ')"></div>';
  }
  var layerFlip = false, sceneKey = "", sceneTok = 0, plateSeen = {};
  function setScene(html, key) {
    if (key === sceneKey) return;
    sceneKey = key;
    var tok = ++sceneTok, m = /url\(([^)]+)\)/.exec(html), url = m ? m[1] : "";
    function swap() {
      if (tok !== sceneTok) return;
      var inL = layerFlip ? els.vLayerA : els.vLayerB, outL = layerFlip ? els.vLayerB : els.vLayerA;
      inL.innerHTML = html;
      inL.classList.remove("out"); outL.classList.add("out");
      layerFlip = !layerFlip;
    }
    if (!url || plateSeen[url]) { swap(); return; }
    var im = new Image();
    im.onload = im.onerror = function () { plateSeen[url] = 1; swap(); };
    im.src = url;
  }
  function tourIndexOf(i) { var n = 0; for (var k = 0; k <= listPos(i); k++) if (tl.tourStart[tl.list[k]]) n = k; return n; }
  function todFor(i) { return hash("tod" + tourIndexOf(i)) % 4; }

  // ---------- ticket
  function chipHtml(st) {
    var labels = st.chapters.map(function (c) { return byId[c].chip; });
    return labels.map(function (l) { return '<span class="tk-chip">' + esc(l) + "</span>"; }).join("");
  }
  function legText(i) {
    var st = stops[i], lg = tl.legInfo[i];
    if (!lg || !(st.frame === "van" || st.frame === "hawaii" || st.frame === "e72" || st.frame === "egypt")) return "";
    if (!lg.miles) return "";
    return "leg " + fmt(lg.miles) + " mi (" + (lg.flag || "est.") + (lg.flag === "estimate" || lg.flag === "weak estimate" || lg.flag === "road estimate" ? "" : "") + ")";
  }
  function ticketHtml(i) {
    var st = stops[i], extra = [];
    var line2 = [];
    if (st.frame === "train") line2.push("Festival Express (train)");
    if (st.fe) line2.push(st.fe);
    if (st.frame === "e72" || st.frame === "egypt" || st.frame === "hawaii" || st.frame === "abroad") line2.push("Postcard stop: the van waits");
    var lt = legText(i); if (lt) line2.push(lt);
    if (st.wallClass === "partial") extra.push("Wall of Sound era, a test or smaller setup");
    else if (st.wallClass === "unverified") extra.push("Wall of Sound era, Wall not verified for this night");
    else if (st.wallClass === "era") extra.push("Wall of Sound era");
    if (st.landmark) extra.push("Landmark: " + st.landmark);
    else if (st.noted) extra.push("Noted show: see card");
    return '<b>' + esc(dlabel(st.date)) + " &middot; " + esc(st.venue) + ", " + esc(placeOf(st)) + '</b>' +
      '<div class="tk-sub">' + esc(line2.join(" \u00b7 ")) + (extra.length ? (line2.length ? " \u00b7 " : "") + esc(extra.join(" \u00b7 ")) : "") + "</div>" +
      '<div class="tk-chips">' + chipHtml(st) + "</div>";
  }
  function setTicket(i) {
    if (i < 0) {
      els.vTkMain.innerHTML = "<b>The ticket envelope is open.</b><div class=\"tk-sub\">Press Begin. The first stop is May 5, 1965, Magoo\u2019s Pizza Parlor, Menlo Park, CA.</div>";
      els.vOpenCard.setAttribute("data-i", "-1"); els.vOpenCard.disabled = true; return;
    }
    els.vTkMain.innerHTML = ticketHtml(i);
    els.vOpenCard.setAttribute("data-i", String(i)); els.vOpenCard.disabled = false;
    els.vOpenCard.setAttribute("aria-label", "Open show card for " + dlabel(stops[i].date) + ", " + stops[i].venue);
  }

  function setSign(prevI, st) {
    var sg = els.vSign;
    if (prevI < 0 || !st) { sg.hidden = true; els.vStubHint.hidden = true; return; }
    var p = stops[prevI];
    sg.hidden = false; els.vStubHint.hidden = false;
    sg.setAttribute("data-i", String(prevI));
    sg.setAttribute("aria-label", "Last show: " + p.venue + ", " + placeOf(p) + ", " + dlabel(p.date) + ". Opens its show card.");
    els.vStubTxt.innerHTML = '<span class="st-k">Last show</span><span class="st-v' + (p.venue.length > 22 ? " xl" : p.venue.length > 14 ? " lg" : "") + '" title="' + esc(p.venue) + '">' + esc(p.venue) + '</span><span class="st-c">' + esc(placeOf(p)) + '</span><span class="st-c">' + esc(dlabel(p.date)) + "</span>";
  }

  // ---------- postcards, train, garage

  // ---------- postcard frame mocks (?pcmock=a|b|c|t). Not live: nothing here runs without the query.
  var MOCK = (/[?&]pcmock=([abct])\b/.exec(location.search) || [])[1] || "";
  var PC_BASE = "assets/van/";
  var PC_ART = {
    egypt: { img: "postcard-giza-1978.webp", greet: "GIZA", print: "Giza. The Sound and Light Theater", hand: "Giza tonight. Pyramids are enormous. The van waits at home.", pos: "50% 50%" },
    amsterdam: { img: "postcard-concertgebouw-1972.webp", greet: "AMSTERDAM", print: "Amsterdam. The Concertgebouw", hand: "Amsterdam, the Concertgebouw. Wish you were here. The van is in the shop.", pos: "50% 45%" },
    hawaii: { img: "postcard-waikiki-1970.webp", greet: "HONOLULU", print: "Honolulu. Waikiki and Diamond Head", hand: "Sunshine and a show. The van is parked on the mainland.", pos: "50% 55%" }
  };
  function pcArt(st) {
    if (st.frame === "egypt") return PC_ART.egypt;
    if (st.frame === "hawaii") return PC_ART.hawaii;
    if (st.frame === "e72" && st.city === "Amsterdam") return PC_ART.amsterdam;
    return null;
  }
  function mockOf(st) {
    if (!MOCK || !st) return "";
    if (st.frame === "train") return MOCK === "t" ? "t" : "";
    return MOCK !== "t" && pcArt(st) ? MOCK : "";
  }
  function deckle(seed) {
    var r = rng(hash(seed)), pts = [], i, n = 46, m = 34, a = 0.9;
    function j() { return (r() - 0.5) * 2 * a; }
    for (i = 0; i < n; i++) pts.push([(i / n) * 100, 0.7 + j()]);
    for (i = 0; i < m; i++) pts.push([99.3 + j() * 0.5, (i / m) * 100]);
    for (i = 0; i < n; i++) pts.push([100 - (i / n) * 100, 99.3 + j()]);
    for (i = 0; i < m; i++) pts.push([0.7 + j() * 0.5, 100 - (i / m) * 100]);
    return "polygon(" + pts.map(function (q) { return q[0].toFixed(2) + "% " + q[1].toFixed(2) + "%"; }).join(",") + ")";
  }
  function pcMarkText(st) { return st.city.toUpperCase() + " " + st.date.slice(8) + " " + MONTHS[+st.date.slice(5, 7) - 1].toUpperCase() + " " + st.date.slice(2, 4); }
  function pcImg(a) { return 'style="background-image:url(' + PC_BASE + a.img + ');background-position:' + a.pos + '"'; }
  function mockPostHtml(st, a, m) {
    var mark = esc(pcMarkText(st));
    if (m === "a") {
      return '<div class="pcA flip">' +
        '<div class="pcA-back" style="clip-path:' + deckle(st.date + "b") + '"><div class="pcA-bk-h">POST CARD</div>' +
          '<p class="pcA-hand">' + esc(a.hand) + '</p><div class="pcA-addr"><i></i><i></i><i></i></div>' +
          stampSvg() + '<div class="pcA-mark">' + mark + '</div></div>' +
        '<div class="pcA-front"><div class="pcA-img" ' + pcImg(a) + '></div><div class="pcA-cap">' + esc(a.print) + '</div></div></div>';
    }
    if (m === "b") {
      return '<div class="pcB flip"><div class="pcB-card"><div class="pcB-img" ' + pcImg(a) + '></div><div class="pcB-cap">' + esc(a.print) + '</div><div class="pcB-gloss"></div></div><i class="pcB-foot"></i></div>';
    }
    return '<div class="pcC flip"><div class="pcC-card"><div class="pcC-img" ' + pcImg(a) + '></div>' +
      '<div class="pcC-greet"><span class="g1">Greetings from</span><span class="g2">' + esc(a.greet) + '</span></div>' +
      '<div class="pcC-cap">' + esc(a.print) + '</div></div></div>';
  }
  function postHtml(st) {
    var garage = st.frame === "e72" || st.frame === "egypt";
    var where = st.frame === "hawaii" ? "Hawaii" : st.country;
    var cap = st.frame === "egypt" ? "Giza, by the pyramids. " + st.venue + " tonight. The van waits at home." :
      st.frame === "hawaii" ? "Sunshine and a show: " + st.venue + ". The van is parked on the mainland." :
      st.frame === "e72" ? st.venue + ", " + st.city + ". Wish you were here. The van is in the shop." :
      st.venue + ", " + st.city + " tonight. The van stays home.";
    var mark = esc(st.city.toUpperCase() + " " + st.date.slice(8) + " " + MONTHS[+st.date.slice(5, 7) - 1].toUpperCase() + " " + st.date.slice(2, 4));
    return '<div class="pc flip"><div class="pc-art">' + cardArt(st) + '</div><div class="pc-back">' + stampSvg() + '<div class="pc-mark">' + mark + '</div>' +
      '<div class="pc-where">Postcard from ' + esc(where) + "</div><p class=\"pc-cap\">" + esc(cap) + '</p><div class="pc-lines"><i></i><i></i></div></div></div>' +
      (garage ? '<div class="garage">' + garageSvg() + (st.frame === "e72" ? "While the band plays Europe, the van is in the shop in San Francisco." : "The van waits in the shop at home.") + "</div>" : "");
  }
  var lastPostKey = "";
  function showPost(st, on) {
    if (!on) { els.vPost.hidden = true; lastPostKey = ""; return; }
    els.vPost.hidden = false;
    var m = mockOf(st), key = st.i + "|" + m;
    if (key !== lastPostKey) {
      els.vPost.className = "van-post" + (m ? " mock-" + m : "");
      els.vPost.innerHTML = m ? mockPostHtml(st, pcArt(st), m) : postHtml(st);
      lastPostKey = key;
    }
  }
  var lastTrainMock = null;
  function showTrain(st, on) {
    if (!on) { els.vTrain.hidden = true; return; }
    els.vTrain.hidden = false;
    var m = mockOf(st);
    if (!els.vTrain.firstChild || lastTrainMock !== m) {
      els.vTrain.className = "trainwin" + (m ? " tw-mock" : "");
      els.vTrain.innerHTML = m ? '<div class="tw-img" style="background-image:url(' + PC_BASE + 'trainwin-cn-1970.webp)"></div>' : trainSvg(st);
      lastTrainMock = m;
    }
  }

  // ---------- notebook: one page per stop, seeded from the show_id (see van-notebook.js)
  var NOTES = (D.VAN && D.VAN.notes) || [], nbShown = -2;
  var NB_TAB_FIRST = ["wall", "e72", "egypt"], TAB_MAX = VanNotebook.BODY_W[0];
  function tabFits(s) { return VanNotebook.textWidth(s.toUpperCase(), 14.5, true, 0.9) <= TAB_MAX; }
  function nbTab(st) {
    var c = st.chapters, k;
    for (k = 0; k < NB_TAB_FIRST.length; k++) if (c.indexOf(NB_TAB_FIRST[k]) >= 0) return byId[NB_TAB_FIRST[k]].name;
    var parts = c.filter(function (id) { return byId[id].lane === "Keyboards" || byId[id].lane === "Vocals"; }).map(function (id) { return byId[id].chip; });
    var tab = parts.join(" + ");
    while (parts.length > 1 && !tabFits(tab)) { parts.pop(); tab = parts.join(" + "); }
    if (c.indexOf("mickey") >= 0 && tabFits(tab + " + without Mickey")) tab += " + without Mickey";
    return tab;
  }
  function setNotebook(i) {
    if (i === nbShown) return;
    nbShown = i;
    if (i < 0 || !NOTES[i]) { els.vNb.hidden = true; els.vNbTxt.textContent = ""; return; }
    var st = stops[i], d = dlabel(st.date);
    var pg = VanNotebook.page({ seed: st.date + "_" + st.seq, tab: nbTab(st), head: [d + ". " + st.venue.split(",")[0] + ".", d + "."], body: NOTES[i] });
    els.vNbArt.innerHTML = pg.svg;
    els.vNb.hidden = false;
    els.vNb.classList.remove("ink-in");
    if (!isRed() && !playing) { void els.vNb.offsetWidth; els.vNb.classList.add("ink-in"); }
    els.vNbTxt.textContent = "Notebook, " + d + ": " + NOTES[i];
  }

  // ---------- render
  function fmtOdo(n) { return fmt(Math.max(0, n)); }
  function render2() { applyState(stateAt(t), true); }
  function applyState(sh, force) {
    var e = sh.e, shown = sh.shown, st = shown >= 0 ? stops[shown] : null, now = performance.now();
    var showOpen = e.k === "open" && !hornOnly;
    els.vOpen.hidden = !showOpen;
    var popOn = e.k === "card";
    els.vPop.hidden = !popOn;
    if (popOn) {
      var cardIds = e.ch;
      els.vPopK.textContent = cardIds.length > 1 ? "New chapters" : "New chapter";
      els.vPopT.textContent = cardIds.map(function (c) { return R.cardText[c]; }).join(" ");
    }
    var cur = st;
    var kind = e.k;
    var ahead = e.k === "drive" && shown !== e.from;
    var disp = ahead ? stops[e.i] : cur;
    var dispI = ahead ? e.i : shown;
    // scene
    var sc = disp || stops[tl.list[0]];
    var isTrain = disp && disp.frame === "train" && e.k !== "gap" && e.k !== "card";
    var isPost = disp && (disp.frame === "e72" || disp.frame === "egypt" || disp.frame === "hawaii" || disp.frame === "abroad") && e.k !== "gap" && e.k !== "card";
    var parkedI = parkedVan(dispI >= 0 ? dispI : -1), ps = parkedI >= 0 ? stops[parkedI] : stops[tl.list[0]];
    var sceneStop = (disp && disp.frame === "van") ? disp : ps;
    var sfPark = e.k === "gap";
    var tod = todFor(sfPark ? e.i : (dispI >= 0 ? dispI : tl.list[0]));
    var yb = Math.floor(sceneStop.year / 3);
    var vplate = sfPark ? "" : placePlate(sceneStop);
    var key = sfPark ? "sf" + tod : vplate ? "venue|" + vplate : (sceneStop.region || "Plains") + "|" + sceneStop.season + "|" + yb + "|" + tod;
    var pcm = isPost ? mockOf(disp) : "";
    if (pcm === "a" || pcm === "b") setScene(plateHtml({ region: "San Francisco", season: "summer", year: 1970, tod: tod }), "sf" + tod);
    else if (!isTrain && !isPost) setScene(plateHtml(sfPark ? { region: "San Francisco", season: "summer", year: 1970, tod: tod } : { region: sceneStop.region || "Plains", season: sceneStop.season, year: sceneStop.year, tod: tod, venuePlate: vplate }), key);
    showPost(disp, isPost);
    showTrain(disp, isTrain);
    els.vShield.classList.toggle("ovl", !!(isPost || isTrain));
    // odometer, gauge
    var total = 0, trip = 0;
    if (dispI >= 0 || e.k === "drive") {
      var ci = dispI >= 0 ? dispI : e.i;
      if (e.k === "drive") {
        var a = tl.fromCum[e.i] != null ? tl.fromCum[e.i] : 0, b = tl.cumAt[e.i];
        total = a + (b - a) * sh.p;
      } else if (e.k === "card" || e.k === "gap") total = shown >= 0 ? tl.cumAt[shown] : 0;
      else total = tl.cumAt[ci] != null ? tl.cumAt[ci] : 0;
      var bi = e.k === "drive" || e.k === "arrive" || e.k === "key" || e.k === "postcard" || e.k === "train" ? e.i : shown;
      trip = total - (tl.tripBase[bi] != null ? tl.tripBase[bi] : 0);
      if (e.k === "card") trip = 0;
    }
    var moving = e.k === "drive" && e.d > 0 && !isRed();
    els.vNeedle.setAttribute("transform", "rotate(" + (moving ? 130 : 0) + " 343 398)");
    var showNo = shown >= 0 ? shown + 1 : 0;
    setOdo(total, showNo, moving && playing);
    // ticket, sign, callout, map: only when the shown stop or kind changes (or throttled)
    if (force || shown !== lastShown.stop || kind !== lastShown.kind) {
      if (force || now - lastDomT > 70 || kind === "key" || kind === "postcard" || kind === "train" || kind === "card" || kind === "gap" || kind === "open" || !playing) {
        lastDomT = now;
        var ti = e.k === "drive" ? shown : shown;
        setTicket(showOpen ? -1 : (shown >= 0 ? shown : (e.k === "card" ? e.i : -1)));
        setSign(shown >= 0 ? lastShowOf(shown) : -1, st);
        setNotebook(st && !showOpen ? shown : -1);
        statusStop(shown);
        lastShown.stop = shown; lastShown.kind = kind;
        updateMap(sh, st);
      }
    } else if (e.k === "drive") updateMap(sh, st);
    if (kind === "gap") {
      els.vTkMain.innerHTML = '<b>Off the road for ' + e.days + ' days</b><div class="tk-sub">The van is parked in San Francisco. Next stop: ' + esc(dlabel(stops[e.i].date)) + ', ' + esc(stops[e.i].venue) + ".</div>";
    }
    els.vScrub.value = String(t.toFixed(2));
    els.vTotalTxt.textContent = "Tour time " + fmtTime(t) + " of " + fmtTime(tl.total);
    placeHead();
    els.vPrev.disabled = t <= 0.001; els.vNext.disabled = t >= tl.total - 0.001;
    var rm = isRed(); els.vPlay.disabled = rm; els.vPlay.title = rm ? "Motion is reduced on this device: step with Previous and Next" : "";
    host.classList.toggle("reduced", rm);
  }
  function fmtTime(s) { var m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ":" + (r < 10 ? "0" : "") + r; }
  var statusT = 0;
  function statusStop(i) { /* the bus icon's aria-label carries the live position; no extra announcements while playing */ }

  // ---------- playback
  function play() {
    if (isRed()) return;
    if (t >= tl.total - 0.01) t = 0;
    playing = true; els.vPlay.textContent = "Pause"; els.vPlay.setAttribute("aria-label", "Pause"); els.vPlay.setAttribute("aria-pressed", "true");
    lastTs = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  function pause() {
    playing = false; cancelAnimationFrame(raf);
    if (built && odoLast.m % 1) { odoLast.m = Math.floor(odoLast.m); rollDrums("vOd_m", 6, odoLast.m, false, 18); }
    if (els.vPlay) { els.vPlay.textContent = "Play"; els.vPlay.setAttribute("aria-label", "Play"); els.vPlay.setAttribute("aria-pressed", "false"); }
  }
  function tick(ts) {
    if (!playing) return;
    var dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.1) : 0; lastTs = ts;
    t = Math.min(t + dt, tl.total);
    render2();
    if (t >= tl.total) { pause(); return; }
    raf = requestAnimationFrame(tick);
  }
  function seek(tm) { t = Math.max(0, Math.min(tm, tl.total)); lastShown.stop = -2; render2(); }
  function hasCardAt(i) { var e = tl.ev[VanEngine.eventIndexAt(tl.ev, tl.depart[i] + 0.0001)]; return e && e.k === "card" && e.i === i; }
  function step(dir) {
    var list = tl.list, cur = -1, k, EPS = 0.0005;
    for (k = 0; k < list.length; k++) { if (tl.arrive[list[k]] <= t + EPS) cur = k; else break; }
    if (dir > 0) {
      var target = Math.min(cur + 1, list.length - 1), ti = list[target], at = tl.ev[VanEngine.eventIndexAt(tl.ev, t + 0.0001)];
      if (t < tl.arrive[ti] - EPS && hasCardAt(ti) && !(at.k === "card" && at.i === ti)) { seek(tl.depart[ti] + 0.0001); return; }
      seek(tl.arrive[ti]);
    } else {
      var tgt = cur;
      if (cur >= 0 && Math.abs(tl.arrive[list[cur]] - t) < EPS) tgt = cur - 1;
      if (tgt < 0) { seek(0); return; }
      seek(tl.arrive[list[tgt]]);
    }
  }
  function setHorn(on) {
    hornOnly = on; pause();
    tl = on ? R.horn : R.main;
    els.vHorn.setAttribute("aria-pressed", on ? "true" : "false"); els.vHornS.textContent = on ? "On" : "Off";
    t = 0; routeCount = -1; lastShown = { stop: -2, kind: "", sceneKey: "", t: -1 };
    ensureMapRoute(); fillLanes(); dimOthers(on); if (on && !isRed()) { t = 0; }
    render2();
    announce(on ? "Hornsby shows only: on. The map keeps every pin; the other pins are dimmed." : "Hornsby shows only: off.");
  }
  function ensureMapRoute() {
    routePts = []; tourQ = [];
    var q0 = 0;
    tl.list.forEach(function (i) {
      var s = stops[i];
      if (s.frame === "van" || s.frame === "hawaii" || s.frame === "e72" || s.frame === "egypt") {
        if (tl.tourStart[i]) q0 = routePts.length;
        routePts.push([i, s.lat, s.lon]); tourQ.push(q0);
      }
    });
    routeCount = -1;
  }
  function announce(msg) { statusEl.textContent = ""; setTimeout(function () { statusEl.textContent = msg; }, 30); }

  // ---------- journey log
  function fillLog() {
    var h = "", i, st, lines;
    R.main.list.forEach(function (i) {
      st = stops[i];
      lines = esc(dlabel(st.date)) + ", " + esc(st.venue) + ", " + esc(placeOf(st)) + ' <span class="lg-m">(' + esc(st.chapters.map(function (c) { return byId[c].chip; }).join(", ") || "no chapter") + ")</span>";
      var lt = legText(i); if (lt) lines += ' <span class="lg-m">' + esc(lt) + "</span>";
      if (st.frame === "train") lines += ' <span class="lg-m">Festival Express (train): the band rides a train across Canada; the van waits at Port Chester.</span>';
      else if (st.frame === "e72") lines += ' <span class="lg-m">While the band plays Europe, the van is in the shop in San Francisco.</span>';
      else if (st.frame !== "van") lines += ' <span class="lg-m">Postcard stop.</span>';
      if (st.landmark) lines += ' <span class="lg-m">Landmark: ' + esc(st.landmark) + ".</span>";
      else if (st.noted) lines += ' <span class="lg-m">Noted show: see card.</span>';
      h += '<li><a href="#' + (st.seq ? st.date + "_" + st.seq : st.date) + '">Show card</a> ' + lines + "</li>";
    });
    els.vLogList.innerHTML = h;
  }

  // ---------- on, off, persistence
  function setOn(on, opts) {
    opts = opts || {};
    enabled = on;
    toggle.setAttribute("aria-pressed", on ? "true" : "false");
    toggle.querySelector(".van-toggle-state").textContent = on ? "On" : "Off";
    try { localStorage.setItem(STORE, on ? "on" : "off"); } catch (e) {}
    if (on) {
      build(); host.hidden = false; ensureMap();
      if (!els.vLanes.firstChild) fillLanes();
      lastShown = { stop: -2, kind: "", sceneKey: "", t: -1 }; sceneKey = "";
      render2();
      if (hornOnly) dimOthers(true);
      if (!opts.silent) announce("Van view on. Press Begin or Play to ride the tour.");
    } else {
      var inside = host.contains(document.activeElement);
      pause(); host.hidden = true; dropMap(); hornOnly = false; tl = R.main;
      if (built) { els.vHorn.setAttribute("aria-pressed", "false"); els.vHornS.textContent = "Off"; fillLanes(); }
      if (inside) toggle.focus();
      if (!opts.silent) announce("Van view off. The map is unchanged.");
    }
  }
  toggle.addEventListener("click", function () { setOn(!enabled); });

  // a date (YYYY-MM-DD) or a show_id (YYYY-MM-DD_n); only stops in the current timeline (main or Hornsby-only)
  function jumpDate(d) {
    var m = /^(\d{4}-\d{2}-\d{2})(?:_(\d+))?$/.exec(d || ""); if (!m) return -1;
    for (var k = 0; k < tl.list.length; k++) {
      var q = tl.list[k];
      if (stops[q].date === m[1] && (m[2] == null || +stops[q].seq === +m[2])) { pause(); seek(tl.arrive[q]); return q; }
    }
    return -1;
  }

  // ---------- start: saved choice, then ?drive= or ?chapter=
  var saved = null;
  try { saved = localStorage.getItem(STORE); } catch (e) {}
  var qs = location.search, mq = /[?&](drive|chapter)=([^&]+)/.exec(qs);
  var startOn = saved !== "off";
  if (mq) startOn = true;
  if (startOn) {
    setOn(true, { silent: true });
    if (mq) {
      var key = decodeURIComponent(mq[2]), at = -1;
      if (mq[1] === "drive") jumpDate(key);
      else { var ch = byId[key]; if (ch) { var f = tl.list.filter(function (i) { return stops[i].chapters.indexOf(ch.id) >= 0; })[0]; if (f != null) seek(tl.depart[f]); } }
    }
  } else { enabled = false; toggle.setAttribute("aria-pressed", "false"); toggle.querySelector(".van-toggle-state").textContent = "Off"; }
  window.__vanView = { engine: R, setOn: setOn, play: play, pause: pause, seek: seek, state: function () { return { t: t, total: tl.total, enabled: enabled, playing: playing, horn: hornOnly }; }, setHorn: setHorn, jumpDate: jumpDate };
})();
