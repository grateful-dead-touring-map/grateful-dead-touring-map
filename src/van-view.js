/* Van view: the header band above the map. Runs inside the page's closure (uses $, esc, fmt, map, L, openCard, reduced).
   Pure timeline logic is in van-engine.js (window.VanEngine). Scenery is drawn here as generated, original SVG. */
(function () {
  var host = $("van"), toggle = $("vanToggle"), statusEl = $("vanStatus");
  if (!host || !toggle || !window.VanEngine) return;
  var R = VanEngine.build(D), stops = R.stops, CH = R.chapters, byId = {};
  CH.forEach(function (c) { byId[c.id] = c; });
  var STORE = "gd-van-view";
  // Swappable guide slot: {id, name, credit, href, alt, w, h, poses:{idle,left,right,wave}}; null is the guide-free state.
  // Only the point-right pose is drawn so far; every other pose falls back to it (left is the same drawing mirrored).
  var GUIDE = {
    id: "bear-a", name: "The marching bear",
    credit: "The marching bear (often called the dancing bear), named for Owsley 'Bear' Stanley; art by Bob Thomas, 1973. This drawing is a fresh echo of that icon. The marching bear is a Grateful Dead Productions trademark, not owned by this project.",
    href: "https://www.dead.net/bonus-bear-drops-whats-bears", hrefLabel: "dead.net",
    alt: "", w: 153, h: 207,
    poses: { right: "assets/van/guide-bear-a.svg" }
  };
  function guidePose(name) { return GUIDE && (GUIDE.poses[name] || GUIDE.poses.right); }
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
  function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  function mix(a, b, k) { var x = hex(a), y = hex(b); return "#" + [0, 1, 2].map(function (i) { var v = Math.round(x[i] + (y[i] - x[i]) * k); return (v < 16 ? "0" : "") + v.toString(16); }).join(""); }

  var REG = {
    "Bay Area": { sky: ["#8fc3dd", "#f6e9cf"], far: "#8fa38a", mid: "#a8a45a", gnd: "#6f8a4e", kind: "hills" },
    "SoCal": { sky: ["#6fb9e6", "#fbe3b0"], far: "#b79a7a", mid: "#c9a56b", gnd: "#a9a15d", kind: "palms" },
    "Pacific NW": { sky: ["#8fb0c0", "#dbe4e4"], far: "#5b7480", mid: "#3f6150", gnd: "#3d5f45", kind: "firs" },
    "Rockies": { sky: ["#6ea6d9", "#e8efe8"], far: "#7c8796", mid: "#8c7a62", gnd: "#8d8a5a", kind: "peaks" },
    "Plains": { sky: ["#80b8e6", "#f4ecd0"], far: "#c8b878", mid: "#c4ad57", gnd: "#b79d46", kind: "flat" },
    "Great Lakes": { sky: ["#8db5d6", "#e6e3d4"], far: "#7e9aa8", mid: "#6c8b52", gnd: "#5f7f48", kind: "lake" },
    "Mid-Atlantic": { sky: ["#93b8d4", "#ece3d0"], far: "#8c9fa0", mid: "#6e8c58", gnd: "#5f7d4b", kind: "rows" },
    "New England": { sky: ["#98bdd6", "#efe5d2"], far: "#7f968a", mid: "#7b8f4f", gnd: "#62803f", kind: "steeple" },
    "Southeast": { sky: ["#9bcade", "#f4ebd0"], far: "#8aa684", mid: "#5e8b4f", gnd: "#53803f", kind: "pines" },
    "Gulf": { sky: ["#83c6e0", "#f7e6c0"], far: "#9fb89c", mid: "#6a9a5a", gnd: "#5f9150", kind: "water" },
    "San Francisco": { sky: ["#b8c7cc", "#eadfcd"], far: "#9aa7a4", mid: "#8d9a85", gnd: "#7e8a76", kind: "sf" }
  };
  var TOD = [{ n: "morning", a: "#f1b9a0", b: "#cfe3ee", sun: [150, 120, "#fff1c4"], k: 0.0 }, { n: "day", a: null, b: null, sun: [330, 56, "#fffbe6"], k: 0 }, { n: "late afternoon", a: "#f2a65a", b: "#fbe0b0", sun: [420, 110, "#ffe3a0"], k: 0.0 }, { n: "dusk", a: "#3d3a63", b: "#e8a06a", sun: [90, 140, "#ffd9a0"], k: 0.0 }];
  function seasonTint(season, p) {
    var g = p.gnd, m = p.mid, f = "#4f8f3a";
    if (season === "winter") { g = mix(g, "#f1f4f8", 0.78); m = mix(m, "#d4dce2", 0.6); f = "#7d858b"; }
    else if (season === "fall") { g = mix(g, "#b98a3a", 0.35); m = mix(m, "#b4742f", 0.4); f = "#c4561d"; }
    else if (season === "spring") { g = mix(g, "#8fd070", 0.28); m = mix(m, "#8fd070", 0.22); f = "#86c565"; }
    else { f = mix(p.mid, "#3f8a2f", 0.45); }
    return { gnd: g, mid: m, fol: f };
  }
  function eraStyle(y) {
    if (y < 1970) return { wall: ["#e9b1c4", "#f2d27a", "#9fd3c4"], roof: "#7a4a3a", awn: "#d94f6a" };
    if (y < 1980) return { wall: ["#c98a4b", "#d8b46a", "#a8693a"], roof: "#5a3a2a", awn: "#c06a1e" };
    if (y < 1990) return { wall: ["#6bb7b0", "#e07aa0", "#cfd3da"], roof: "#4a4a5a", awn: "#2a9d9a" };
    return { wall: ["#c5cad3", "#9fb0c4", "#d8d2c4"], roof: "#4a5260", awn: "#44668f" };
  }
  function poly(pts, fill, extra) { return '<polygon points="' + pts.map(function (p) { return p[0].toFixed(0) + "," + p[1].toFixed(0); }).join(" ") + '" fill="' + fill + '"' + (extra || "") + "/>"; }
  function tri(x, y, w, h, fill) { return poly([[x - w / 2, y], [x, y - h], [x + w / 2, y]], fill); }
  function tree(x, y, s, fol, bare) {
    return '<g><rect x="' + (x - 2 * s) + '" y="' + (y - 18 * s) + '" width="' + 4 * s + '" height="' + 18 * s + '" fill="#4a3426"/>' +
      (bare ? '<path d="M' + x + ',' + (y - 16 * s) + ' l-' + 9 * s + ',-' + 10 * s + ' M' + x + ',' + (y - 20 * s) + ' l' + 8 * s + ',-' + 9 * s + ' M' + x + ',' + (y - 12 * s) + ' l' + 9 * s + ',-' + 6 * s + '" stroke="#4a3426" stroke-width="' + 2 * s + '" fill="none"/>' :
        '<ellipse cx="' + x + '" cy="' + (y - 26 * s) + '" rx="' + 13 * s + '" ry="' + 14 * s + '" fill="' + fol + '"/>') + "</g>";
  }
  function farLayer(p, r, base, W, x0) {
    var s = "", i, x, h;
    var f = p.far;
    if (p.kind === "peaks") {
      var pts = [[x0, base]]; for (x = 0; x <= W; x += 38) { h = 30 + r() * 80; pts.push([x0 + x, base - h]); pts.push([x0 + x + 19, base - h * 0.4]); } pts.push([x0 + W, base]);
      s += poly(pts, f) + poly(pts.filter(function (q, k) { return k % 2 === 1 && q[1] < base - 70; }).map(function (q) { return [q[0] - 8, q[1] + 18]; }).concat([]), "none");
      for (i = 1; i < pts.length - 1; i += 2) if (pts[i][1] < base - 75) s += poly([[pts[i][0], pts[i][1]], [pts[i][0] - 11, pts[i][1] + 22], [pts[i][0] + 11, pts[i][1] + 22]], "#f4f6f8");
    } else if (p.kind === "firs") {
      s += poly([[x0, base], [x0, base - 40], [x0 + W * 0.25, base - 90], [x0 + W * 0.5, base - 50], [x0 + W * 0.75, base - 105], [x0 + W, base - 45], [x0 + W, base]], f);
      for (x = 0; x < W; x += 22) s += tri(x0 + x + r() * 8, base, 20, 30 + r() * 24, "#2f4b3c");
    } else if (p.kind === "rows") {
      for (x = 0; x < W; x += 30) { h = 24 + r() * 56; s += '<rect x="' + (x0 + x) + '" y="' + (base - h) + '" width="26" height="' + h + '" fill="' + f + '"/>'; }
      for (x = 0; x < W; x += 30) { s += '<rect x="' + (x0 + x + 5) + '" y="' + (base - 20) + '" width="5" height="6" fill="#e9e1b0" opacity=".55"/>'; }
    } else if (p.kind === "lake") {
      s += '<rect x="' + x0 + '" y="' + (base - 22) + '" width="' + W + '" height="22" fill="#7fa6c0"/>';
      for (x = 20; x < W; x += 90) s += '<rect x="' + (x0 + x) + '" y="' + (base - 52) + '" width="8" height="34" fill="#7a7f86"/><rect x="' + (x0 + x + 16) + '" y="' + (base - 40) + '" width="8" height="22" fill="#7a7f86"/>';
    } else if (p.kind === "water") {
      s += '<rect x="' + x0 + '" y="' + (base - 16) + '" width="' + W + '" height="16" fill="#86bfd4"/>';
      s += '<rect x="' + (x0 + W * 0.7) + '" y="' + (base - 66) + '" width="4" height="52" fill="#8a8f95"/><ellipse cx="' + (x0 + W * 0.7 + 2) + '" cy="' + (base - 70) + '" rx="16" ry="11" fill="#9aa0a6"/>';
    } else if (p.kind === "flat") {
      s += '<rect x="' + x0 + '" y="' + (base - 10) + '" width="' + W + '" height="10" fill="' + f + '"/>';
      s += '<rect x="' + (x0 + W * 0.3) + '" y="' + (base - 46) + '" width="12" height="38" fill="#b9b3a5"/><ellipse cx="' + (x0 + W * 0.3 + 6) + '" cy="' + (base - 47) + '" rx="6" ry="5" fill="#b9b3a5"/>';
      s += '<path d="M' + (x0 + W * 0.74) + ',' + (base - 10) + ' l0,-34 M' + (x0 + W * 0.74 - 14) + ',' + (base - 44) + ' l28,0" stroke="#8a8f95" stroke-width="3"/>';
    } else if (p.kind === "steeple") {
      s += poly([[x0, base], [x0, base - 30], [x0 + W * 0.3, base - 55], [x0 + W * 0.6, base - 35], [x0 + W, base - 60], [x0 + W, base]], f);
      s += '<rect x="' + (x0 + W * 0.45) + '" y="' + (base - 44) + '" width="14" height="30" fill="#f2efe6"/>' + tri(x0 + W * 0.45 + 7, base - 44, 14, 34, "#f2efe6");
    } else if (p.kind === "pines") {
      s += '<rect x="' + x0 + '" y="' + (base - 20) + '" width="' + W + '" height="20" fill="' + f + '"/>';
      for (x = 0; x < W; x += 14) s += '<rect x="' + (x0 + x) + '" y="' + (base - 48 - r() * 10) + '" width="3" height="40" fill="#3f5f36"/>' + '<ellipse cx="' + (x0 + x + 1.5) + '" cy="' + (base - 56 - r() * 8) + '" rx="8" ry="6" fill="#4b7440"/>';
    } else if (p.kind === "palms") {
      s += poly([[x0, base], [x0, base - 35], [x0 + W * 0.3, base - 60], [x0 + W * 0.6, base - 40], [x0 + W, base - 58], [x0 + W, base]], f);
      for (x = 30; x < W; x += 70) s += '<path d="M' + (x0 + x) + ',' + base + ' q4,-34 0,-62" stroke="#6a4a2e" stroke-width="3" fill="none"/><path d="M' + (x0 + x) + ',' + (base - 62) + ' q-18,-4 -26,8 M' + (x0 + x) + ',' + (base - 62) + ' q18,-4 26,8 M' + (x0 + x) + ',' + (base - 62) + ' q-8,-14 -20,-14 M' + (x0 + x) + ',' + (base - 62) + ' q8,-14 20,-14" stroke="#3f7a3a" stroke-width="3" fill="none"/>';
    } else if (p.kind === "sf") {
      s += poly([[x0, base], [x0, base - 70], [x0 + W * 0.35, base - 34], [x0 + W * 0.7, base - 80], [x0 + W, base - 40], [x0 + W, base]], f);
      for (x = 0; x < W; x += 24) { h = 20 + r() * 26; s += '<rect x="' + (x0 + x) + '" y="' + (base - h - 4) + '" width="20" height="' + h + '" fill="' + ["#e9d7b8", "#d7b9a8", "#b9c9c6", "#e4c98c"][Math.floor(r() * 4)] + '"/>' + tri(x0 + x + 10, base - h - 4, 20, 9, "#7a5a4a"); }
    } else {
      s += poly([[x0, base], [x0, base - 30], [x0 + W * 0.25, base - 56], [x0 + W * 0.55, base - 34], [x0 + W * 0.8, base - 58], [x0 + W, base - 32], [x0 + W, base]], f);
      s += '<rect x="' + x0 + '" y="' + (base - 22) + '" width="' + W + '" height="22" fill="#e9eef0" opacity=".38"/>';
    }
    return s;
  }
  function sceneSvg(o) {
    var p = REG[o.region] || REG["Plains"], st = seasonTint(o.season, p), era = eraStyle(o.year), td = TOD[o.tod];
    var skyA = td.a || p.sky[0], skyB = td.b || p.sky[1];
    if (o.season === "winter") { skyA = mix(skyA, "#b9c3c8", 0.5); skyB = mix(skyB, "#e6eaec", 0.5); }
    var r = rng(hash(o.region + o.season + o.year + o.tod)), id = "g" + (hash(o.region + o.season + o.year + o.tod) % 99999);
    var W = 500, H = 300, hor = 150, s = "";
    s += '<svg viewBox="0 0 1000 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><defs><linearGradient id="' + id + 's" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + skyA + '"/><stop offset="1" stop-color="' + skyB + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b6e72"/><stop offset="1" stop-color="#3b3d40"/></linearGradient></defs>';
    s += '<rect width="1000" height="' + hor + '" fill="url(#' + id + 's)"/>';
    s += '<circle cx="' + td.sun[0] + '" cy="' + td.sun[1] + '" r="' + (o.tod === 3 ? 26 : 18) + '" fill="' + td.sun[2] + '" opacity=".9"/>';
    if (o.season !== "winter" && o.tod !== 3) s += '<ellipse cx="' + (120 + r() * 200) + '" cy="40" rx="60" ry="12" fill="#fff" opacity=".75"/><ellipse cx="' + (600 + r() * 260) + '" cy="62" rx="70" ry="13" fill="#fff" opacity=".65"/>';
    if (o.season === "winter") s += '<ellipse cx="260" cy="44" rx="130" ry="14" fill="#dfe5e8" opacity=".8"/><ellipse cx="760" cy="60" rx="120" ry="12" fill="#dfe5e8" opacity=".8"/>';
    var pp = { far: p.far, kind: p.kind };
    s += farLayer(pp, r, hor, 500, 0) + farLayer(pp, rng(hash(o.region + "R")), hor, 500, 500);
    s += '<rect y="' + (hor - 6) + '" width="1000" height="' + (H - hor + 6) + '" fill="' + st.gnd + '"/>';
    s += '<path d="M0,' + (hor + 4) + ' Q130,' + (hor - 24) + ' 260,' + (hor + 6) + ' T500,' + (hor + 4) + '" fill="' + st.mid + '" opacity=".95"/>';
    s += '<path d="M500,' + (hor + 6) + ' Q640,' + (hor - 18) + ' 760,' + (hor + 8) + ' T1000,' + (hor + 2) + ' L1000,' + (hor + 40) + ' L500,' + (hor + 40) + 'Z" fill="' + st.mid + '" opacity=".9"/>';
    // left pane: the road ahead
    s += poly([[236, hor + 2], [264, hor + 2], [470, H], [30, H]], "url(#" + id + "r)");
    s += poly([[238, hor + 2], [262, hor + 2], [270, hor + 4], [230, hor + 4]], "#8a8d91");
    for (var d = 0; d < 6; d++) { var yy = hor + 6 + d * d * 4.4 + d * 6, w = 2 + d * 1.9, hh = 5 + d * 4; s += '<rect x="' + (250 - w / 2) + '" y="' + yy + '" width="' + w + '" height="' + hh + '" fill="#f1e3a0"/>'; }
    if (o.season === "winter") s += poly([[0, H], [30, H], [236, hor + 2], [226, hor + 2], [0, H - 40]], "#f4f7fa") + poly([[500, H], [470, H], [264, hor + 2], [274, hor + 2], [500, H - 40]], "#f4f7fa");
    for (var k = 0; k < 7; k++) { var tx = 14 + k * 24 + r() * 10, tyy = hor + 18 + (k % 3) * 8; if (tx < 200) s += tree(tx, tyy + 30 + k * 6, 0.9 + k * 0.1, st.fol, o.season === "winter"); }
    for (k = 0; k < 6; k++) { var ux = 480 - k * 22 - r() * 8; if (ux > 300) s += tree(ux, hor + 40 + k * 8, 0.85 + k * 0.1, st.fol, o.season === "winter"); }
    // right pane: the roadside
    var x0 = 520, a, b;
    s += '<rect x="' + x0 + '" y="' + (hor + 40) + '" width="480" height="' + (H - hor - 40) + '" fill="' + mix(st.gnd, "#3a3a3a", 0.12) + '"/>';
    s += '<rect x="' + x0 + '" y="' + (H - 30) + '" width="480" height="30" fill="#4a4b4e"/><rect x="' + x0 + '" y="' + (H - 31) + '" width="480" height="3" fill="#cfcfcf"/>';
    for (k = 0; k < 6; k++) {
      var bx = x0 + 14 + k * 78 + r() * 14, bh = 46 + r() * 44, bw = 54 + r() * 14, col = era.wall[(k + o.year) % 3];
      if (o.region === "Plains" && k % 2) continue;
      s += '<rect x="' + bx + '" y="' + (H - 30 - bh) + '" width="' + bw + '" height="' + bh + '" fill="' + col + '" stroke="rgba(0,0,0,.25)"/>';
      s += poly([[bx - 4, H - 30 - bh], [bx + bw / 2, H - 30 - bh - 16], [bx + bw + 4, H - 30 - bh]], era.roof);
      for (a = 0; a < 2; a++) for (b = 0; b < 2; b++) s += '<rect x="' + (bx + 8 + a * (bw / 2 - 2)) + '" y="' + (H - 30 - bh + 10 + b * 20) + '" width="10" height="12" fill="' + (o.tod === 3 ? "#ffe9a8" : "#9fc3d6") + '"/>';
      if (o.year < 1970 && k % 2 === 0) s += '<rect x="' + (bx + 2) + '" y="' + (H - 30 - bh + bh - 16) + '" width="' + (bw - 4) + '" height="8" fill="' + era.awn + '"/><rect x="' + (bx + 2) + '" y="' + (H - 30 - bh + bh - 16) + '" width="' + (bw - 4) + '" height="3" fill="#fff" opacity=".6"/>';
      else s += '<rect x="' + (bx + 2) + '" y="' + (H - 30 - bh + bh - 14) + '" width="' + (bw - 4) + '" height="6" fill="' + era.awn + '"/>';
    }
    s += '<rect x="' + (x0 + 300) + '" y="70" width="110" height="52" fill="#f1ead8" stroke="#6a5a42" stroke-width="3"/><rect x="' + (x0 + 305) + '" y="122" width="4" height="60" fill="#6a5a42"/><rect x="' + (x0 + 400) + '" y="122" width="4" height="60" fill="#6a5a42"/>';
    s += '<path d="M' + (x0 + 312) + ',100 q18,-16 32,0 t30,0" stroke="' + era.awn + '" stroke-width="5" fill="none"/>';
    for (k = 0; k < 3; k++) s += tree(x0 + 40 + k * 190 + r() * 20, H - 28, 1.1 + r() * 0.3, st.fol, o.season === "winter");
    s += '<rect x="' + (x0 + 130) + '" y="60" width="5" height="' + (H - 90) + '" fill="#5a4636"/><rect x="' + (x0 + 110) + '" y="72" width="46" height="4" fill="#5a4636"/><path d="M' + x0 + ',92 Q' + (x0 + 130) + ',116 ' + (x0 + 480) + ',84" stroke="#2a2a2a" stroke-width="1.5" fill="none"/>';
    if (o.season === "winter") s += '<rect x="' + x0 + '" y="' + (H - 32) + '" width="480" height="5" fill="#f4f7fa"/>';
    if (o.tod === 3) s += '<rect width="1000" height="300" fill="#1b1f4a" opacity=".22"/>';
    if (o.tod === 2) s += '<rect width="1000" height="300" fill="#ffb15a" opacity=".1"/>';
    return s + "</svg>";
  }
  function sfSvg() { return sceneSvg({ region: "San Francisco", season: "summer", year: 1970, tod: 2 }); }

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
    var p = REG["Plains"], r = rng(hash("train" + st.date)), s = '<svg viewBox="0 0 1000 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">';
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
  function frameSvg() {
    var c = "#2b4a50", c2 = "#3a7f86";
    return '<svg class="van-frame" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="vfg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c2 + '"/><stop offset="1" stop-color="' + c + '"/></linearGradient></defs>' +
      '<path fill-rule="evenodd" fill="url(#vfg)" d="M0,0H1000V300H0Z M26,16 L486,12 Q494,12 494,22 L494,252 L26,266 Q18,266 18,258 L18,26 Q18,16 26,16Z M514,12 L974,16 Q982,16 982,26 L982,258 Q982,266 974,266 L514,252Z"/>' +
      '<path d="M26,16 L486,12 Q494,12 494,22 L494,252 L26,266 Q18,266 18,258 L18,26 Q18,16 26,16Z M514,12 L974,16 Q982,16 982,26 L982,258 Q982,266 974,266 L514,252Z" fill="none" stroke="#0b1f22" stroke-width="3"/>' +
      '<path d="M0,266 L1000,252 L1000,300 L0,300Z" fill="#1b2326"/><path d="M0,268 L1000,254" stroke="#6d7a7e" stroke-width="3"/>' +
      '<path d="M120,262 L420,100" stroke="#101313" stroke-width="5" stroke-linecap="round" opacity=".8"/><rect x="496" y="14" width="16" height="240" fill="#2b4a50"/></svg>';
  }
  function frameSvgPhone() {
    return '<svg class="van-frame fr-p" viewBox="0 0 500 300" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="vfp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a7f86"/><stop offset="1" stop-color="#2b4a50"/></linearGradient></defs>' +
      '<path fill-rule="evenodd" fill="url(#vfp)" d="M0,0H500V300H0Z M14,12 L486,10 Q492,10 492,18 L492,252 L14,266 Q8,266 8,258 L8,20 Q8,12 14,12Z"/>' +
      '<path d="M14,12 L486,10 Q492,10 492,18 L492,252 L14,266 Q8,266 8,258 L8,20 Q8,12 14,12Z" fill="none" stroke="#0b1f22" stroke-width="3"/><path d="M0,266 L500,252 L500,300 L0,300Z" fill="#1b2326"/><path d="M0,268 L500,254" stroke="#6d7a7e" stroke-width="3"/></svg>';
  }

  // ---------- DOM
  function build() {
    if (built) return;
    built = true;
    host.classList.toggle("reduced", isRed());
    host.innerHTML =
      '<div class="van-shield" id="vShield">' +
        '<div class="van-scene" id="vScene"><div class="van-layer" id="vLayerA"></div><div class="van-layer out" id="vLayerB"></div></div>' +
        '<div id="vFrameBox"></div>' +
        '<button type="button" class="van-sign" id="vSign" hidden></button>' +
        '<div class="van-guide' + (GUIDE ? ' has-bear' : '') + '" id="vGuide"><span class="gb"><span class="glow" aria-hidden="true"></span>' + (GUIDE ? '<img class="gimg" id="vGimg" src="' + guidePose("right") + '" alt="' + esc(GUIDE.alt) + '" width="' + GUIDE.w + '" height="' + GUIDE.h + '" decoding="async">' : '') + '</span><span class="say" id="vSay"></span></div>' +
        '<div class="van-post" id="vPost" hidden></div>' +
        '<div class="trainwin" id="vTrain" hidden></div>' +
        '<div class="van-pop" id="vPop" hidden><div class="card"><b id="vPopK"></b><p id="vPopT"></p></div></div>' +
        '<div class="van-open" id="vOpen"><img src="assets/van/opening-scene-welcome-a.svg" alt="" width="992" height="550" decoding="async">' +
          '<div class="ob"><h3>Get on the bus</h3><div class="bt"><button type="button" class="go" id="vBegin">Begin</button><button type="button" class="skip" id="vSkip">Skip the opening</button><button type="button" class="office" id="vOffice">Meet the ticket office</button></div></div></div>' +
      '</div>' +
      '<div class="van-dash">' +
        '<div class="van-row">' +
          '<div class="van-ctl" role="group" aria-label="Playback">' +
            '<button type="button" class="vbtn" id="vPlay" aria-label="Play">Play</button>' +
            '<button type="button" class="vbtn" id="vPrev" aria-label="Previous stop">&#9664; Prev</button>' +
            '<button type="button" class="vbtn" id="vNext" aria-label="Next stop">Next &#9654;</button>' +
            '<span class="van-x1" title="Playback speed">1x</span>' +
          '</div>' +
          '<svg class="gauge" viewBox="0 0 58 40" aria-hidden="true" focusable="false"><path d="M6,36 A23,23 0 0 1 52,36" fill="#050707" stroke="#6d7a7e" stroke-width="2"/><g stroke="#9aa6a9" stroke-width="1.5"><path d="M8,30 l3,-1"/><path d="M12,18 l3,2"/><path d="M29,12 l0,4"/><path d="M46,18 l-3,2"/><path d="M50,30 l-3,-1"/></g><line id="vNeedle" x1="29" y1="36" x2="12" y2="36" stroke="#f2b705" stroke-width="2.4" stroke-linecap="round"/><circle cx="29" cy="36" r="3" fill="#cfd7d9"/></svg>' +
          '<div class="van-odos">' +
            '<div class="odo"><span class="ol" id="vTripL">Trip</span><span class="ov" id="vTrip">0</span><span class="on">estimated miles</span></div>' +
            '<div class="odo"><span class="ol">Total</span><span class="ov" id="vTotal">0</span><span class="on">estimated miles</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="van-ticket" id="vTicket"><div class="tk-main" id="vTkMain"></div><button type="button" class="tk-open" id="vOpenCard">Open card</button></div>' +
        '<div class="van-lanes" id="vLanes"></div>' +
        '<input type="range" class="van-scrub" id="vScrub" min="0" max="1" step="0.01" value="0" aria-label="Position in the tour">' +
        '<div class="van-foot"><button type="button" class="vbtn" id="vHorn" aria-pressed="false">Hornsby shows only: <span id="vHornS">Off</span></button><span id="vTotalTxt"></span><span>Miles are estimates. The band flew most legs; the van keeps the log.</span></div>' +
      '</div>' +
      '<div class="van-officebar"><button type="button" class="van-thumb" id="vOfficeThumb"><img src="assets/van/opening-scene-welcome-a.svg" alt="" width="96" height="53" loading="lazy" decoding="async"><span>The ticket office: meet the people who answered the mail</span></button></div>' +
      '<details class="van-log" id="vLog"><summary>Journey log: every stop as plain text</summary><ol id="vLogList"></ol></details>' +
      (GUIDE ? '<p class="van-credit">Guide: ' + esc(GUIDE.credit) + ' Source: <a href="' + GUIDE.href + '">' + esc(GUIDE.hrefLabel) + '</a>.</p>' : '');
    ["vShield", "vScene", "vLayerA", "vLayerB", "vFrameBox", "vSign", "vGuide", "vSay", "vPost", "vTrain", "vPop", "vPopK", "vPopT", "vOpen", "vBegin", "vSkip", "vPlay", "vPrev", "vNext", "vNeedle", "vTrip", "vTotal", "vTripL", "vTicket", "vTkMain", "vOpenCard", "vLanes", "vScrub", "vHorn", "vHornS", "vTotalTxt", "vLog", "vLogList", "vOffice", "vOfficeThumb"].forEach(function (id) { els[id] = $(id); });
    els.vFrameBox.innerHTML = frameSvg().replace('class="van-frame"', 'class="van-frame fr-d"') + frameSvgPhone();
    els.vPlay.addEventListener("click", function () { playing ? pause() : play(); });
    els.vPrev.addEventListener("click", function () { pause(); step(-1); });
    els.vNext.addEventListener("click", function () { pause(); step(1); });
    els.vBegin.addEventListener("click", function () { if (isRed()) { seek(R.pace.open); } else play(); });
    els.vSkip.addEventListener("click", function () { seek(R.pace.open); });
    els.vOffice.addEventListener("click", function () { openOffice(els.vOffice); });
    els.vOfficeThumb.addEventListener("click", function () { openOffice(els.vOfficeThumb); });
    els.vSign.addEventListener("click", function () { var i = +els.vSign.getAttribute("data-i"); if (i >= 0) { pause(); openCard(i, { trigger: els.vSign }); } });
    els.vOpenCard.addEventListener("click", function () { var i = +els.vOpenCard.getAttribute("data-i"); if (i >= 0) { pause(); openCard(i, { trigger: els.vOpenCard }); } });
    els.vScrub.addEventListener("input", function () { pause(); seek(+els.vScrub.value); });
    els.vHorn.addEventListener("click", function () { setHorn(!hornOnly); });
    els.vLog.addEventListener("toggle", function () { if (els.vLog.open && !els.vLogList.firstChild) fillLog(); });
    host.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && playing) { pause(); } });
  }
  function firstArrive() { return tl.arrive[tl.list[0]] || 0; }

  // ---------- ticket office popup (opened from the opening scene and the journey-log bar; playback keeps running)
  var officeDlg = null, officeTrigger = null;
  function buildOffice() {
    if (officeDlg) return officeDlg;
    var d = document.createElement("dialog");
    d.className = "van-dialog";
    d.setAttribute("aria-labelledby", "vOfficeTitle");
    d.innerHTML = '<div class="vd-head"><h2 id="vOfficeTitle">Meet the ticket office</h2><button type="button" class="vd-x" id="vOfficeX">Close</button></div>' +
      '<div class="vd-body"><p>Grateful Dead Ticket Sales was the band&rsquo;s mail-order ticket office in San Rafael, California, from 1983 until it closed in March 1996. Its successor, GDTSTOO, carried on. Three of the people who worked there:</p>' +
      (D.CR.TO || []).map(function (c) { return crewCard(c); }).join("") +
      '<p class="vd-cred">The scene and the welcome envelope are original illustrations in the style of the decorated envelopes fans mailed in. They copy no real envelope or archive item. The 5-5-65 postmark is an easter egg, not a historical claim. Calico is drawn as a caricature; the people marked &ldquo;name pending&rdquo; are not yet confirmed.</p></div>';
    document.body.appendChild(d);
    d.querySelector("#vOfficeX").addEventListener("click", function () { d.close(); });
    d.addEventListener("click", function (ev) { if (ev.target === d) d.close(); });
    d.addEventListener("close", function () { var tr = officeTrigger; officeTrigger = null; if (tr && document.body.contains(tr) && tr.focus) tr.focus({ preventScroll: true }); });
    officeDlg = d;
    return d;
  }
  function openOffice(trigger) {
    var d = buildOffice();
    officeTrigger = trigger || null;
    if (!d.open) d.showModal();
  }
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
  function prevOf(i) { var k = listPos(i); return k > 0 ? tl.list[k - 1] : -1; }
  function stateAt(tm) {
    var ev = tl.ev, e = ev[VanEngine.eventIndexAt(ev, tm)], p = e.d > 0 ? Math.max(0, Math.min(1, (tm - e.t) / e.d)) : 1;
    var s = { e: e, p: p, k: e.k, stop: e.i, shown: e.i };
    if (e.k === "open") { s.shown = -1; }
    else if (e.k === "card" || e.k === "gap") { s.shown = prevOf(e.i); }
    else if (e.k === "drive") { s.shown = p < 0.5 && e.from != null ? e.from : e.i; }
    return s;
  }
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

  // ---------- scene
  var layerFlip = false, sceneKey = "";
  function setScene(svg, key) {
    if (key === sceneKey) return;
    sceneKey = key;
    var inL = layerFlip ? els.vLayerA : els.vLayerB, outL = layerFlip ? els.vLayerB : els.vLayerA;
    inL.innerHTML = svg;
    if (isRed()) { inL.classList.remove("out"); outL.classList.add("out"); }
    else { inL.classList.remove("out"); outL.classList.add("out"); }
    layerFlip = !layerFlip;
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
    if (prevI < 0 || !st) { sg.hidden = true; return; }
    var p = stops[prevI], kind = st.frame === "train" ? "station" : st.frame === "van" ? "" : "postmark";
    sg.hidden = false; sg.className = "van-sign" + (kind ? " " + kind : "");
    sg.setAttribute("data-i", String(prevI));
    sg.setAttribute("aria-label", (kind === "postmark" ? "Previous postmark: " : "Last stop: ") + p.venue + ", " + placeOf(p) + ". Opens its show card.");
    if (kind === "postmark") sg.innerHTML = '<span class="sg-k">Postmark</span><span class="sg-v">' + esc(p.city.toUpperCase() + " " + p.date.slice(8) + " " + MONTHS[+p.date.slice(5, 7) - 1].toUpperCase() + " " + p.date.slice(2, 4)) + "</span>";
    else sg.innerHTML = '<span class="sg-k">' + (kind === "station" ? "Station: last stop" : "Last stop") + '</span><span class="sg-v">' + esc(p.venue) + ", " + esc(p.city) + "</span>";
  }

  // ---------- postcards, train, garage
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
    var key = st.i + "";
    if (key !== lastPostKey) { els.vPost.innerHTML = postHtml(st); lastPostKey = key; }
  }
  function showTrain(st, on) {
    if (!on) { els.vTrain.hidden = true; return; }
    els.vTrain.hidden = false;
    if (!els.vTrain.firstChild) els.vTrain.innerHTML = trainSvg(st);
  }

  // ---------- guide
  function guideFor(st, kind) {
    var g = els.vGuide, say = els.vSay;
    var text = st.landmark ? "Landmark: " + st.landmark : st.noted ? "Noted show: see card." : "";
    g.classList.toggle("lit", !!text && kind !== "card" && kind !== "open");
    say.textContent = text;
    g.setAttribute("aria-hidden", text ? "false" : "true");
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
    var disp = e.k === "drive" ? stops[e.i] : cur;
    var dispI = e.k === "drive" ? e.i : shown;
    // scene
    var sc = disp || stops[tl.list[0]];
    var isTrain = disp && disp.frame === "train" && e.k !== "gap" && e.k !== "card";
    var isPost = disp && (disp.frame === "e72" || disp.frame === "egypt" || disp.frame === "hawaii" || disp.frame === "abroad") && e.k !== "gap" && e.k !== "card";
    var parkedI = parkedVan(dispI >= 0 ? dispI : -1), ps = parkedI >= 0 ? stops[parkedI] : stops[tl.list[0]];
    var sceneStop = (disp && disp.frame === "van") ? disp : ps;
    var sfPark = e.k === "gap";
    var tod = todFor(sfPark ? e.i : (dispI >= 0 ? dispI : tl.list[0]));
    var yb = Math.floor(sceneStop.year / 3);
    var key = sfPark ? "sf" + tod : (sceneStop.region || "Plains") + "|" + sceneStop.season + "|" + yb + "|" + tod;
    if (!isTrain && !isPost) setScene(sfPark ? sfSvg() : sceneSvg({ region: sceneStop.region || "Plains", season: sceneStop.season, year: sceneStop.year, tod: tod }), key);
    showPost(disp, isPost);
    showTrain(disp, isTrain);
    els.vShield.classList.toggle("roadside", (kind === "key" || kind === "arrive") && wide() === false);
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
    els.vNeedle.setAttribute("transform", "rotate(" + (moving ? 70 : 0) + " 29 36)");
    els.vTrip.textContent = fmtOdo(trip); els.vTotal.textContent = fmtOdo(total);
    els.vTripL.textContent = e.k === "card" ? "Trip (reset: new chapter)" : "Trip";
    // ticket, sign, guide, map: only when the shown stop or kind changes (or throttled)
    if (force || shown !== lastShown.stop || kind !== lastShown.kind) {
      if (force || now - lastDomT > 70 || kind === "key" || kind === "postcard" || kind === "train" || kind === "card" || kind === "gap" || kind === "open" || !playing) {
        lastDomT = now;
        var ti = e.k === "drive" ? shown : shown;
        setTicket(showOpen ? -1 : (shown >= 0 ? shown : (e.k === "card" ? e.i : -1)));
        setSign(shown >= 0 ? prevOf(shown) : -1, st);
        if (st) guideFor(st, kind); else guideFor({ landmark: "", noted: false }, kind);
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
      if (mq[1] === "drive") { for (var q = 0; q < stops.length; q++) if (stops[q].date === key) { at = q; break; } if (at >= 0) seek(tl.arrive[at]); }
      else { var ch = byId[key]; if (ch) { var f = tl.list.filter(function (i) { return stops[i].chapters.indexOf(ch.id) >= 0; })[0]; if (f != null) seek(tl.depart[f]); } }
    }
  } else { enabled = false; toggle.setAttribute("aria-pressed", "false"); toggle.querySelector(".van-toggle-state").textContent = "Off"; }
  window.__vanView = { engine: R, setOn: setOn, play: play, pause: pause, seek: seek, state: function () { return { t: t, total: tl.total, enabled: enabled, playing: playing, horn: hornOnly }; }, setHorn: setHorn, jumpDate: function (d) { for (var q = 0; q < stops.length; q++) if (stops[q].date === d) { seek(tl.arrive[q]); return q; } return -1; } };
})();
