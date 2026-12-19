/* Van view: the windshield and tour clock beside the map in the cockpit. Runs inside the page's closure (uses $, esc, fmt, map, L, openCard, reduced).
   Pure timeline logic is in van-engine.js (window.VanEngine). Scenery is drawn here as generated, original SVG.
   Each change of the shown stop fires a "vanstop" event on #van (detail: {i: show index or -1, date}) for other cockpit parts. */
(function () {
  var host = $("van"), statusEl = $("vanStatus");
  if (!host || !window.VanEngine || !window.VanNotebook) return;
  var R = VanEngine.build(D), stops = R.stops, CH = R.chapters, byId = {};
  CH.forEach(function (c) { byId[c.id] = c; });
  var CH_COL = { pigpen: "#0072B2", tc: "#56B4E9", keith: "#D55E00", brent: "#009E73", vince: "#E69F00", hornsby: "#F0E442", donna: "#CC79A7", wall: "#5b7cff", e72: "#e5546b", egypt: "#c98a4b" };
  var CH_DARK = { pigpen: 1, wall: 1 };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dlabel(d) { return MONTHS[+d.slice(5, 7) - 1] + " " + (+d.slice(8, 10)) + ", " + d.slice(0, 4); }
  function placeOf(st) { return st.place && st.country === "United States" ? st.city + ", " + st.place : st.city + (st.country !== "United States" ? ", " + st.country : ""); }
  function isRed() { return reduced(); }

  // ---------- state
  var tl = R.main, t = 0, playing = false, raf = 0, lastTs = 0;
  var built = false, enabled = false, lastShown = { stop: -2, kind: "", sceneKey: "", t: -1 };
  var els = {}, vanLayer = null, busMk = null, routeLine = null, litMk = null, posOf = {};
  var routePts = [], routeCount = 0, routeStamp = 0, lastBusLL = null, lastDomT = 0, routeFaint = null, faintStamp = 0, tourQ = [], lastStopEv = -2, lastStarted = false, curStop = -1;
  var routeLive = null, liveS = 0;   // the leg being driven, drawn from its start up to the van (liveS: distance along it)
  // route geometry (assets/van-routes.json, loaded when the view first opens): RT.g road polylines by venue pair,
  // RT.a flown legs by show pair. legs caches each leg's points and cumulative lengths; routeLL is the whole
  // drawn route, routeOff[q] the index in it of routePts[q]'s stop.
  var RT = null, rtState = "", legs = {}, routeLL = [], routeOff = [];
  var busIcon = null, planeIcon = null, busFly = false, busWest = false, sLat = 0, sLon = 0;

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
  // the band in the air, seen from above with the nose up (rotated to the flight's heading)
  function planeSvg() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M12 1.6c1 0 1.5 1.2 1.5 2.6V9.2l8.2 4.7v2.3l-8.2-2.4v4.9l2.4 1.8V22.3L12 21.3l-3.9 1v-1.8l2.4-1.8v-4.9l-8.2 2.4v-2.3l8.2-4.7V4.2c0-1.4.5-2.6 1.5-2.6z" fill="#efe6cf" stroke="#13353a" stroke-width="1.1" stroke-linejoin="round"/>' +
      '<path d="M12 3.4v15.2M5 13.6l7-2.6 7 2.6" fill="none" stroke="#3a7f86" stroke-width="1.5" stroke-linecap="round"/></svg>';
  }

  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function poly(pts, fill, extra) { return '<polygon points="' + pts.map(function (p) { return p[0].toFixed(0) + "," + p[1].toFixed(0); }).join(" ") + '" fill="' + fill + '"' + (extra || "") + "/>"; }
  function tri(x, y, w, h, fill) { return poly([[x - w / 2, y], [x, y - h], [x + w / 2, y]], fill); }
  function stampSvg() {
    return '<svg viewBox="0 0 54 66" class="pc-stamp" aria-hidden="true" focusable="false"><rect x="1" y="1" width="52" height="64" fill="#fbf4e0" stroke="#b9ab86" stroke-width="1.5" stroke-dasharray="3 2"/><rect x="7" y="7" width="40" height="40" fill="#9fd0d8"/>' + poly([[7, 47], [20, 24], [32, 40], [38, 32], [47, 47]], "#3a7f86") + '<circle cx="36" cy="17" r="6" fill="#f2b705"/><rect x="10" y="52" width="34" height="6" fill="#c0392b"/></svg>';
  }
  // the mile counter behind the wheel is the van's one instrument: a wide chrome-bezel pod over the art's gauge
  // housing, seen through the wheel (cab-wheel.webp redraws the wheel on top), whose drums roll the estimated miles so
  // far (art units, 1070 x 510; OX, OY is the pod's centre)
  var OX = 342, OY = 392, OW = 214, OH = 80, DRUM_H = 34;
  function gaugeSvg() {
    var n = 6, dw = 25, gap = 2.5, ww = n * dw + (n - 1) * gap, wx = OX - ww / 2, wy = OY - 6, x0 = OX - OW / 2, y0 = OY - OH / 2;
    return '<svg class="van-gauge" id="vOdo" viewBox="0 0 1070 510" preserveAspectRatio="none" role="img" aria-label="Odometer" focusable="false"><defs>' +
      '<linearGradient id="vgc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f7"/><stop offset=".45" stop-color="#9aa3a6"/><stop offset=".55" stop-color="#7d8689"/><stop offset="1" stop-color="#e3e7e8"/></linearGradient>' +
      '<linearGradient id="vgf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2d2f"/><stop offset="1" stop-color="#0b0c0d"/></linearGradient>' +
      '<linearGradient id="vOd_cyl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset=".22" stop-color="#000" stop-opacity=".08"/><stop offset=".5" stop-color="#fff" stop-opacity=".06"/><stop offset=".78" stop-color="#000" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></linearGradient>' +
      '<linearGradient id="vgl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<filter id="vgsh" x="-20%" y="-30%" width="140%" height="160%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#2a1a08" flood-opacity=".45"/></filter></defs>' +
      '<rect x="' + (x0 - 8) + '" y="' + (y0 - 8) + '" width="' + (OW + 16) + '" height="' + (OH + 16) + '" rx="' + (OH / 2 + 8) + '" fill="url(#vgc)" stroke="#2a2a2a" stroke-width="2.5" filter="url(#vgsh)"/>' +
      '<rect x="' + x0 + '" y="' + y0 + '" width="' + OW + '" height="' + OH + '" rx="' + OH / 2 + '" fill="url(#vgf)" stroke="#000" stroke-width="2"/>' +
      '<text x="' + OX + '" y="' + (wy - 9) + '" text-anchor="middle" font-family="DejaVu Sans,Verdana,Arial,sans-serif" font-size="11.5" font-weight="700" letter-spacing="3" fill="#efe9d8">MILES ON THE ROAD</text>' +
      '<rect x="' + (wx - 4) + '" y="' + (wy - 3) + '" width="' + (ww + 8) + '" height="' + (DRUM_H + 6) + '" rx="3" fill="#050607" stroke="#4a4e52" stroke-width="1.2"/>' +
      '<g font-family="DejaVu Sans Mono,Menlo,Consolas,monospace">' + drumsSvg("vOd_m", n, wx, wy, dw, DRUM_H, gap, "#181a1c", "#f2eedf", 26) + '</g>' +
      '<rect x="' + x0 + '" y="' + y0 + '" width="' + OW + '" height="' + OH + '" rx="' + OH / 2 + '" fill="url(#vgl)" pointer-events="none"/>' +
      '</svg>';
  }
  var ODO_DIGITS = "0123456789".split("").concat(["0"]), odoLast = { m: -1 };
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
    var m = Math.min(Math.max(total, 0), 999999.99), fr = rolling ? Math.round(m * 20) / 20 : Math.floor(m);
    if (fr !== odoLast.m) { odoLast.m = fr; rollDrums("vOd_m", 6, fr, rolling, DRUM_H); }
    var label = fmtOdo(total) + " estimated miles so far. Show " + fmt(showNo) + " of " + fmt(stops.length) + ".";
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
          // the driver's seat: the windshield, cab, speedometer and wheel are framed close on the wheel
          '<div class="van-zoom">' +
            '<div class="van-scene" id="vScene"><div class="van-layer" id="vLayerA"></div><div class="van-layer out" id="vLayerB"></div></div>' +
            '<div class="van-cab" id="vCab" aria-hidden="true"></div>' +
            gaugeSvg() +
            '<div class="van-cab van-wheel" aria-hidden="true"></div>' +
          '</div>' +
          '<div class="van-post" id="vPost" hidden></div>' +
          '<div class="trainwin" id="vTrain" hidden></div>' +
          '<div class="van-pop" id="vPop" hidden><div class="card"><b id="vPopK"></b><p id="vPopT"></p></div></div>' +
        '</div>' +
        '<div class="van-onglass">' +
          '<button type="button" class="van-nb" id="vNb" hidden><span class="vnb-art" id="vNbArt"></span><span class="sr-only" id="vNbTxt"></span></button>' +
          '<span class="nb-hint" id="vNbHint" hidden>Click the note for the setlist and recordings</span>' +
        '</div>' +
        // the cover: a portrait scene of Calico at the mail desk fills the panel until the reader gets on the bus, the one way
        // to start the tour. The button sits at the panel's foot, right above the tour clock's Play/Pause that takes over from it.
        '<div class="van-open" id="vOpen"><img src="assets/van/opening-scene-calico-v3-mobile.webp" alt="Calico, ticket office staff from 1983 to 2008, at the mail desk opening the envelopes fans mailed in, holding one that reads Get on the bus" width="800" height="1000" decoding="async">' +
          '<div class="ob"><p class="ob-sub">30 years, ' + fmt(stops.length) + ' shows, about ' + Math.round(realAt(tl.total) / 60) + ' minutes</p><button type="button" class="go" id="vBegin">Get on the bus</button></div></div>' +
      '</div>' +
      // wide screens: a tab on the side panel's edge folds it away to give the map the whole stage (hidden on phones)
      '<button type="button" class="van-fold" id="vFold" aria-expanded="true" aria-controls="vShield" aria-label="Collapse the side panel"></button>' +
      '<div class="van-dash">' +
        '<div class="van-row">' +
          '<div class="van-ctl" role="group" aria-label="Tour clock playback">' +
            '<button type="button" class="vbtn vplay" id="vPlay" aria-label="Play">Play</button>' +
            '<button type="button" class="vbtn vstep" id="vPrev" aria-label="Previous stop">&#9664;</button>' +
            '<button type="button" class="vbtn vstep" id="vNext" aria-label="Next stop">&#9654;</button>' +
            '<button type="button" class="vbtn vrate" id="vRate" aria-label="Playback speed 1x">1x</button>' +
          '</div>' +
          // on the road the map's colour legend gives way to the Keyboards lane below; the full key stays a click away
          '<button type="button" class="vbtn vkey" id="vKey" aria-controls="keyPanel">Map key</button>' +
          '<span class="van-time" id="vTotalTxt"></span>' +
        '</div>' +
        '<div class="van-lanes" id="vLanes"></div>' +
        '<input type="range" class="van-scrub" id="vScrub" min="0" max="1" step="0.01" value="0" aria-label="Position in the tour">' +
      '</div>' +
      '<div class="van-more">' +
        '<details class="van-log" id="vLog"><summary>Journey log: every stop as plain text</summary><ol id="vLogList"></ol></details>' +
        plateRefsHtml() +
      '</div>';
    // the map's stat line (shows, venues, places, countries so far) sits at the foot of the panel, under the note
    var statEl = $("stats");
    if (statEl) host.querySelector(".van-onglass").insertAdjacentElement("afterend", statEl);
    ["vShield", "vScene", "vLayerA", "vLayerB", "vNb", "vNbHint", "vNbArt", "vNbTxt", "vOdo", "vCab", "vPost", "vTrain", "vPop", "vPopK", "vPopT", "vOpen", "vBegin", "vPlay", "vPrev", "vNext", "vRate", "vLanes", "vScrub", "vTotalTxt", "vLog", "vLogList", "vFold", "vKey"].forEach(function (id) { els[id] = $(id); });
    els.vFold.addEventListener("click", function () {
      var f = host.classList.toggle("folded");
      els.vFold.setAttribute("aria-expanded", f ? "false" : "true");
      els.vFold.setAttribute("aria-label", f ? "Expand the side panel" : "Collapse the side panel");
      els.vShield.inert = f;
      // once the panel has slid, the next framing fits the tour to the map it now leaves uncovered
      setTimeout(function () { camKey = ""; }, 320);
    });
    els.vKey.addEventListener("click", function () { var k = $("keyBtn"); if (k) k.click(); });
    els.vPlay.addEventListener("click", function () { playing ? pause() : play(); });
    els.vPrev.addEventListener("click", function () { pause(); step(-1); });
    els.vNext.addEventListener("click", function () { pause(); step(1); });
    els.vRate.addEventListener("click", function () {
      MULT = RATES[(RATES.indexOf(MULT) + 1) % RATES.length];
      els.vRate.textContent = MULT + "x"; els.vRate.setAttribute("aria-label", "Playback speed " + MULT + "x");
      render2();
    });
    // straight past the opening slot to the first-show card, then on the road (reduced motion: the first stop, paused)
    els.vBegin.addEventListener("click", function () { seek(R.pace.open); if (isRed()) step(1); else play(); });
    els.vNb.addEventListener("click", function () { if (nbShown >= 0) { pause(); openCard(nbShown, { trigger: els.vNb }); } });
    els.vScrub.addEventListener("input", function () { pause(); seek(+els.vScrub.value); });
    els.vLogList.addEventListener("click", function (ev) {
      var a = ev.target.closest && ev.target.closest("a[data-i]");
      if (a && !ev.button && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey) goStop(+a.getAttribute("data-i"));
    });
    els.vLog.addEventListener("toggle", function () { if (els.vLog.open && !els.vLogList.firstChild) fillLog(); });
    host.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && playing) { pause(); } });
  }
  function firstArrive() { return tl.arrive[tl.list[0]] || 0; }

  // ---------- lanes
  function fillLanes() {
    var total = tl.total, rows = {}, html = "";
    function span(c) {
      var first = -1, last = -1;
      tl.list.forEach(function (i, k) { if (stops[i].chapters.indexOf(c.id) >= 0) { if (first < 0) first = k; last = k; } });
      if (first < 0) return null;
      return [tl.depart[tl.list[first]], tl.endT[tl.list[last]], tl.list[first]];
    }
    var lanes = R.lanes;
    lanes.forEach(function (ln) {
      var items = CH.filter(function (c) { return c.lane === ln; }).map(function (c) { return { c: c, s: span(c) }; }).filter(function (x) { return x.s; });
      items.sort(function (a, b) { return a.s[0] - b.s[0]; });
      var tracks = [];
      items.forEach(function (x) {
        var k = 0; while (tracks[k] != null && tracks[k] > x.s[0] + 0.0001) k++;
        tracks[k] = x.s[1]; x.k = k;
      });
      var n = Math.max(1, tracks.length), bars = "";
      items.forEach(function (x) {
        var l = x.s[0] / total * 100, w = Math.max((x.s[1] - x.s[0]) / total * 100, 0.5), c = x.c;
        bars += '<button type="button" class="' + (CH_DARK[c.id] ? "dark" : "") + '" data-first="' + x.s[2] + '" style="left:' + l.toFixed(3) + '%;width:' + w.toFixed(3) + '%;top:' + (x.k * 16 + 1) + 'px;background:' + CH_COL[c.id] + '" aria-label="' + esc(c.name + ", " + c.from + " to " + c.to + ". Jump to its first stop.") + '" title="' + esc(c.name + ": " + c.from + " to " + c.to) + '">' + esc(c.id === "hornsby" ? "Bruce Hornsby" : c.name) + "</button>";
      });
      var ticks = "";
      if (ln === "Abroad") stops.forEach(function (s) { if (s.frame === "train" && tl.depart[s.i] != null) ticks += '<i class="tick" style="left:' + (tl.depart[s.i] / total * 100).toFixed(3) + '%;background:#9fd0d8" title="Festival Express 1970 (train)"></i>'; });
      html += '<div class="lane lane-' + ln.toLowerCase() + '"><span class="lane-n">' + esc(ln) + (ln === "Keyboards" ? '<small class="lane-sub">map dot colors</small>' : "") + '</span><div class="lane-t" style="height:' + (n * 16 + 2) + 'px">' + bars + ticks + "</div></div>";
    });
    els.vLanes.innerHTML = html + '<div class="playhead" id="vHead" aria-hidden="true"></div>';
    els.vHead = $("vHead");
    // drag the playhead (or press anywhere on the lanes off a chapter bar) to scrub; the range input below stays the
    // keyboard and screen-reader control
    els.vLanes.onpointerdown = function (ev) {
      if (ev.button !== 0 || ev.target.closest("button")) return;
      var lane = els.vLanes.querySelector(".lane-t"); if (!lane) return;
      var r = lane.getBoundingClientRect();
      function at(x) { seek(Math.max(0, Math.min(1, (x - r.left) / r.width)) * tl.total); }
      ev.preventDefault();
      pause();
      els.vLanes.setPointerCapture(ev.pointerId);
      els.vLanes.classList.add("scrubbing");
      at(ev.clientX);
      els.vLanes.onpointermove = function (m) { at(m.clientX); };
      els.vLanes.onpointerup = els.vLanes.onpointercancel = function () {
        els.vLanes.onpointermove = els.vLanes.onpointerup = els.vLanes.onpointercancel = null;
        els.vLanes.classList.remove("scrubbing");
      };
    };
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
  function parkedVan(i) {
    var k = listPos(i); while (k >= 0) { if (stops[tl.list[k]].frame === "van") return tl.list[k]; k--; } return -1;
  }

  // ---------- map layer
  // ---------- camera: while the tour plays, the tour is cut into shots and the map holds still for each one.
  // Shows close together form a stay (each within METRO_MI of the stay's first show: a run at the Fillmore, a week
  // around the Bay Area), framed tight, at metro zoom. A stay that goes by too fast to hold a shot (under SHOT_MIN
  // seconds of playback) joins its quick neighbors into a swing (a week of one-nighters across the Northeast), framed
  // wide enough for the whole swing, as long as it stays under SWING_MI across. A stop too brief to fly to (under
  // SHOT_FLY s) folds into a held neighbor when that leaves the neighbor under PASS_MI across (Stockton between two
  // Fillmore runs). The camera moves only when the band heads for the next shot: the flight starts with the drive,
  // pulls out over the country (or the ocean) and settles on the new shot. The windshield card can float over the
  // left of the map, so every framing keeps the shows in the part of the map it leaves uncovered.
  // A stay that holds the screen for DEEP_S seconds or more (the long Bay Area stretches of the early years) may zoom
  // in to CAM_DEEPZ, close enough to see the streets around the venue; a briefer one stops at CAM_MAXZ, so a quick
  // stop doesn't dive in only to pull straight back out.
  // If the reader zooms or drags the map while the tour plays, the camera leaves them be for the rest of the current
  // shot, then picks the van back up when the band heads for the next one (the reader can look around San Bernardino;
  // the camera still takes them to Seattle).
  var camBusy = false, camKey = "", camHold = null, camShot = null;
  var METRO_MI = 35, SHOT_MIN = 4, SHOT_FLY = 2, PASS_MI = 300, SWING_MI = 1200, CAM_MAXZ = 10, CAM_MINZ = 3;
  var DEEP_S = 8, CAM_DEEPZ = 13;
  var shotOf = null, shots = [];
  map.on("moveend", function () { camBusy = false; });
  // a plain scroll or a one-finger swipe passes over the map to the page, so neither counts as taking the camera
  ["wheel", "gesturestart", "mousedown", "touchstart", "keydown", "dblclick"].forEach(function (k) {
    map.getContainer().addEventListener(k, function (e) {
      if (k === "wheel" && !e.ctrlKey && !e.metaKey) return;
      if (k === "touchstart" && e.touches.length < 2) return;
      if (playing && camShot != null) camHold = camShot;
    }, { passive: true, capture: true });   // capture: Leaflet stops these at its zoom buttons
  });
  function miles(a, b) {
    var R = 3958.8, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r;
    var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function box(a, b) { return { s: Math.min(a.s, b.s), n: Math.max(a.n, b.n), w: Math.min(a.w, b.w), e: Math.max(a.e, b.e) }; }
  function across(b) { return miles({ lat: b.s, lon: b.w }, { lat: b.n, lon: b.e }); }
  function buildShots() {
    shots = [];
    tl.list.forEach(function (i) {
      var s = stops[i], c = shots[shots.length - 1], at = { s: s.lat, n: s.lat, w: s.lon, e: s.lon };
      if (c && miles(stops[c.m[0]], s) <= METRO_MI) { c.m.push(i); c.b = box(c.b, at); }
      else shots.push({ m: [i], b: at });
    });
    // len: seconds of playback, from setting out for the shot's first show to leaving its last
    shots.forEach(function (c) { c.len = realAt(tl.endT[c.m[c.m.length - 1]]) - realAt(tl.depart[c.m[0]]); });
    // the briefest shot joins a neighbor first, until every shot holds long enough or has nothing it may join
    for (;;) {
      var best = -1, mate = -1, bestLen = SHOT_MIN;
      shots.forEach(function (c, k) {
        if (c.len >= bestLen) return;
        var pick = -1, cost = Infinity;
        [k - 1, k + 1].forEach(function (j) {
          var o = shots[j]; if (!o) return;
          var wide = across(box(c.b, o.b)), quick = o.len < SHOT_MIN;
          if (wide > (quick ? SWING_MI : c.len < SHOT_FLY ? PASS_MI : -1)) return;
          var w = quick ? wide : wide + 1e5;   // another quick stay before a held one, then the tighter frame
          if (w < cost) { cost = w; pick = j; }
        });
        if (pick >= 0) { best = k; mate = pick; bestLen = c.len; }
      });
      if (best < 0) break;
      var k0 = Math.min(best, mate), a = shots[k0], b = shots[k0 + 1];
      shots.splice(k0, 2, { m: a.m.concat(b.m), b: box(a.b, b.b), len: a.len + b.len });
    }
    shotOf = {};
    shots.forEach(function (c, k) { c.m.forEach(function (i) { shotOf[i] = k; }); });
  }
  // map pixels the windshield card covers at the left of the map (0 when it sits beside or above the map, or is hidden),
  // read at each framing because the reader can hide the windshield
  function camInset() { return Math.min(cardInset(), map.getSize().x * 0.6); }
  // the part of the map the reader can see past the card
  function seenBounds(inset) {
    var sz = map.getSize();
    return L.latLngBounds(map.containerPointToLatLng([inset, sz.y]), map.containerPointToLatLng([sz.x, 0]));
  }
  // center and zoom that fit bounds b into the uncovered part of the map, with a margin
  // (or, given a zoom, the center at that zoom; null when the bounds would not fit at it); maxZ defaults to CAM_MAXZ
  function camView(b, inset, atZ, maxZ) {
    var sz = map.getSize(), px = Math.min(60, (sz.x - inset) * .1), py = Math.min(60, sz.y * .12);
    var topLeft = L.point(inset + px, py), botRight = L.point(px, py), llb = L.latLngBounds([b.s, b.w], [b.n, b.e]);
    var fit = map.getBoundsZoom(llb, false, topLeft.add(botRight));
    if (atZ != null && fit < atZ) return null;
    var z = atZ != null ? atZ : Math.max(CAM_MINZ, Math.min(fit, maxZ || CAM_MAXZ));
    var sw = map.project(llb.getSouthWest(), z), ne = map.project(llb.getNorthEast(), z);
    return { b: llb, z: z, c: map.unproject(sw.add(ne).divideBy(2).add(botRight.subtract(topLeft).divideBy(2)), z) };
  }
  function frame(sh) {
    if (!shotOf) buildShots();
    // heading somewhere (a drive) frames where the band is going, so the flight starts with the drive
    var i = sh.k === "drive" ? sh.e.i : sh.shown;
    if (i == null || i < 0 || shotOf[i] == null) return;
    // a long drive out to another shot (leaving California for Portland, a flight east) first pulls back to show the
    // whole leg while the van is on it; arriving then settles on the new shot
    var e = sh.e, from = sh.k === "drive" && e.from != null && e.from >= 0 ? e.from : -1;
    if (from >= 0 && shotOf[from] !== shotOf[i] && driveReal(e)) {
      var legKey = "leg" + from + "-" + i;
      if (legKey === camKey) return;
      camKey = legKey;
      var a = stops[from], b = stops[i], leg = camView(box({ s: a.lat, n: a.lat, w: a.lon, e: a.lon }, { s: b.lat, n: b.lat, w: b.lon, e: b.lon }), camInset());
      var seenL = seenBounds(camInset());
      if (Math.abs(leg.z - map.getZoom()) < 0.35 && seenL.pad(-0.05).contains(leg.b)) return;
      camBusy = true;
      if (isRed()) { map.setView(leg.c, leg.z, { animate: false }); camBusy = false; return; }
      map.flyTo(leg.c, leg.z, { duration: Math.max(0.8, driveReal(e) * (1 - sh.p) * 0.4) / MULT });
      return;
    }
    if ("shot" + shotOf[i] === camKey) return;
    camKey = "shot" + shotOf[i];
    var shot = shots[shotOf[i]], inset = camInset(), v = camView(shot.b, inset, null, shot.len >= DEEP_S ? CAM_DEEPZ : CAM_MAXZ), zNow = map.getZoom(), seen = seenBounds(inset);
    // zoom is continuous, so "the same zoom" means within a third of a level
    if (Math.abs(v.z - zNow) < 0.35 && seen.pad(-0.1).contains(v.b)) return;   // already a good frame: hold still
    camBusy = true;
    if (isRed()) { map.setView(v.c, v.z, { animate: false }); camBusy = false; return; }
    // the flight lasts as long as the drive (or, landing after a long leg's overview, a short settle), but lands with
    // time to spare in a short shot
    var flight = Math.min(sh.k === "drive" ? Math.min(Math.max(driveReal(sh.e) * (1 - sh.p), 1.8), 3.25) : 1.6, Math.max(1.2, shot.len * 0.45)) / MULT;
    // a shot next door at the same zoom (or one that still fits one level out) glides over; any other flies,
    // pulling out and settling back in. Small zoom changes are where a camera feels twitchy, so they are avoided.
    var z = v.z, c = v.c;
    if (v.z > zNow && v.z - zNow <= 1.25) { var keep = camView(shot.b, inset, zNow); if (keep) { z = zNow; c = keep.c; } }
    if (Math.abs(z - zNow) < 0.35 && seen.pad(0.6).contains(c)) map.panTo(c, { animate: true, duration: Math.min(1.6, flight), easeLinearity: 0.2 });
    else map.flyTo(c, z, { duration: flight });
  }
  // jump (no flight) to the shot framing the stop at sh; used while paused, where a flight per drag step would lag
  function snapTo(sh, pos) {
    if (!shotOf) buildShots();
    var i = sh.k === "drive" ? sh.e.i : sh.shown;
    if (i == null || i < 0 || shotOf[i] == null) return;
    // mid-drive between two shots, the frame takes in the van as well as where it is headed
    var shot = shots[shotOf[i]], b = pos ? box(shot.b, { s: pos.lat, n: pos.lat, w: pos.lng, e: pos.lng }) : shot.b;
    var v = camView(b, camInset(), null, shot.len >= DEEP_S ? CAM_DEEPZ : CAM_MAXZ);
    camKey = "shot" + shotOf[i]; camShot = shotOf[i]; camHold = null; camBusy = false;
    // already there (the zoomend this fires re-renders once more): nothing to do, so no loop
    if (Math.abs(v.z - map.getZoom()) < 0.05 && map.getCenter().distanceTo(v.c) < 50) return;
    map.stop(); map.setView(v.c, v.z, { animate: false });
  }
  function follow(sh, ll) {
    var i = sh.k === "drive" ? sh.e.i : sh.shown;
    camShot = i != null && i >= 0 && shotOf && shotOf[i] != null ? shotOf[i] : camShot;
    if (camHold != null) {
      if (camHold === camShot) return;
      camHold = null; camKey = ""; camBusy = false;   // the band is off to the next shot: take the camera back
    }
    frame(sh);   // a new shot interrupts any flight still under way
    if (camBusy || !ll) return;
    var inset = camInset();
    if (seenBounds(inset).pad(-0.08).contains(ll)) return;
    // bring the bus back to the middle of the uncovered map
    camBusy = true;
    map.panTo(map.unproject(map.project(ll).subtract([inset / 2, 0])), { animate: !isRed(), duration: 1.3, easeLinearity: 0.2 });
  }
  function ensureMap() {
    if (vanLayer) return;
    vanLayer = L.layerGroup().addTo(map);
    routeFaint = L.polyline([], { color: "#f2b705", weight: 1, opacity: .13, interactive: false }).addTo(vanLayer);
    routeLine = L.polyline([], { color: "#f2b705", weight: 3, opacity: .95, interactive: false }).addTo(vanLayer);
    routeLive = L.polyline([], { color: "#f2b705", weight: 3, opacity: .95, interactive: false }).addTo(vanLayer);
    litMk = L.circleMarker([0, 0], { radius: 12, color: "#f2b705", weight: 3.5, fill: false, interactive: false });
    // anchored where the wheels meet the road (the svg rotates about the same point), so the van rides on the line
    busIcon = L.divIcon({ className: "van-bus", html: busSvg(false), iconSize: [30, 20], iconAnchor: [15, 17] });
    planeIcon = L.divIcon({ className: "van-bus", html: planeSvg(), iconSize: [24, 24], iconAnchor: [12, 12] });
    busFly = false;
    busMk = L.marker([0, 0], { icon: busIcon, interactive: false, keyboard: false, zIndexOffset: 1000 });
    ensureMapRoute();
    loadRoutes();
  }
  // road and flight geometry; until it loads (or if it cannot, as on a page opened from disk) legs are straight
  function loadRoutes() {
    if (rtState) return;
    rtState = "loading";
    fetch("assets/van-routes.json").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (d) {
      var a = {};
      d.a.forEach(function (k) { a[k] = 1; });
      RT = { g: d.g, a: a }; rtState = "ok"; legs = {}; realCum = null;   // flights now known: their real time changes
      if (vanLayer) { ensureMapRoute(); if (enabled) { lastShown.stop = -2; render2(); } }
    }).catch(function () { rtState = "failed"; });
  }
  function decodePl(s) {
    var pts = [], i = 0, lat = 0, lon = 0;
    while (i < s.length) {
      for (var c = 0; c < 2; c++) {
        var shift = 0, res = 0, b;
        do { b = s.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
        var v = res & 1 ? ~(res >> 1) : res >> 1;
        if (c) lon += v; else lat += v;
      }
      pts.push([lat / 1e5, lon / 1e5]);
    }
    return pts;
  }
  // great-circle arc, longitudes unwrapped so the line never jumps across the map
  function arcPts(la1, lo1, la2, lo2) {
    var r = Math.PI / 180, c1 = Math.cos(la1 * r), c2 = Math.cos(la2 * r);
    var x1 = c1 * Math.cos(lo1 * r), y1 = c1 * Math.sin(lo1 * r), z1 = Math.sin(la1 * r);
    var x2 = c2 * Math.cos(lo2 * r), y2 = c2 * Math.sin(lo2 * r), z2 = Math.sin(la2 * r);
    var d = Math.acos(Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2))), N = 48, pts = [], prev = lo1;
    if (d < 1e-6) return [[la1, lo1], [la2, lo2]];
    for (var k = 0; k <= N; k++) {
      var f = k / N, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      var x = A * x1 + B * x2, y = A * y1 + B * y2, z = A * z1 + B * z2, lon = Math.atan2(y, x) / r;
      while (lon - prev > 180) lon -= 360;
      while (lon - prev < -180) lon += 360;
      pts.push([Math.atan2(z, Math.sqrt(x * x + y * y)) / r, lon]); prev = lon;
    }
    return pts;
  }
  // a leg from stop a to stop b: its points (lat, lon, LatLngs) and cumulative length (degrees, longitude scaled by latitude)
  function legOf(a, b, fly) {
    var key = a + "-" + b + (fly ? "a" : ""), g = legs[key];
    if (g) return g;
    var A = stops[a], B = stops[b], air = !!fly || !!(RT && RT.a[a + "-" + b]), pts = null;
    if (air) pts = arcPts(A.lat, A.lon, B.lat, B.lon);
    else if (RT) {
      var enc = RT.g[A.vi + "-" + B.vi];
      if (enc) pts = decodePl(enc);
      else if ((enc = RT.g[B.vi + "-" + A.vi])) pts = decodePl(enc).reverse();
    }
    if (!pts) pts = [[A.lat, A.lon], [B.lat, B.lon]];
    var n = pts.length, lat = new Float64Array(n), lon = new Float64Array(n), cum = new Float64Array(n), ll = new Array(n), r = Math.PI / 180;
    for (var k = 0; k < n; k++) {
      lat[k] = pts[k][0]; lon[k] = pts[k][1]; ll[k] = L.latLng(lat[k], lon[k]);
      if (k) { var dy = lat[k] - lat[k - 1], dx = (lon[k] - lon[k - 1]) * Math.cos((lat[k] + lat[k - 1]) * r / 2); cum[k] = cum[k - 1] + Math.sqrt(dx * dx + dy * dy); }
    }
    return (legs[key] = { air: air, lat: lat, lon: lon, cum: cum, ll: ll, total: cum[n - 1] });
  }
  // the point a distance s along leg g, into sLat, sLon
  function sample(g, s) {
    var c = g.cum, lo = 0, hi = c.length - 1;
    if (s <= 0 || hi === 0) { sLat = g.lat[0]; sLon = g.lon[0]; return; }
    if (s >= c[hi]) { sLat = g.lat[hi]; sLon = g.lon[hi]; return; }
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    var f = c[hi] > c[lo] ? (s - c[lo]) / (c[hi] - c[lo]) : 0;
    sLat = g.lat[lo] + (g.lat[hi] - g.lat[lo]) * f; sLon = g.lon[lo] + (g.lon[hi] - g.lon[lo]) * f;
  }
  // bus or plane at progress p along leg g: points it along the road (screen direction, Mercator-scaled) and returns its LatLng
  function moveAlong(g, p) {
    // a plane eases off the runway and settles into the landing; a van keeps its road speed
    if (g.air) p = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
    var s = g.total * p, w = g.total * 0.015;
    liveS = s;
    sample(g, Math.min(s + w, g.total)); var la1 = sLat, lo1 = sLon;
    sample(g, Math.max(s - w, 0)); var dx = lo1 - sLon, dy = -(la1 - sLat) / Math.cos((la1 + sLat) * Math.PI / 360);
    sample(g, s);
    setBusMode(g.air);
    var el = busMk.getElement(), svg = el && el.firstChild;
    if (svg && (dx || dy)) {
      if (g.air) svg.style.transform = "rotate(" + (Math.atan2(dx, -dy) * 180 / Math.PI).toFixed(1) + "deg)";
      else {
        // heading relative to the way the van faces; it turns around only once the road bends 15° past vertical,
        // so winding north-south roads don't flip it back and forth
        var tilt = Math.atan2(dy, busWest ? -dx : dx) * 180 / Math.PI;
        if (Math.abs(tilt) > 105) { busWest = !busWest; tilt = Math.atan2(dy, busWest ? -dx : dx) * 180 / Math.PI; }
        svg.style.transform = (busWest ? "scaleX(-1) " : "") + "rotate(" + tilt.toFixed(1) + "deg)";
        el.classList.toggle("flip", busWest);
      }
    }
    return L.latLng(sLat, sLon);
  }
  // swap the bus and plane icons (only when the mode changes); a parked bus sits level, facing its last way
  function setBusMode(fly) {
    var el = busMk.getElement();
    if (fly !== busFly) { busFly = fly; busMk.setIcon(fly ? planeIcon : busIcon); el = busMk.getElement(); }
    if (el && !fly) el.classList.toggle("flip", busWest);
  }
  function parkBus() {
    setBusMode(false);
    var el = busMk.getElement();
    if (el && el.firstChild) el.firstChild.style.transform = busWest ? "scaleX(-1)" : "";
  }
  function dropMap() {
    if (vanLayer) { map.removeLayer(vanLayer); vanLayer = null; busMk = null; litMk = null; routeLine = null; routeFaint = null; routeLive = null; }
    lastBusLL = null; routeCount = -1;
  }
  function pinLL(i) {
    var s = stops[i], vs = window.__gdmap && window.__gdmap.venues ? window.__gdmap.venues() : [];
    for (var k = 0; k < vs.length; k++) if (vs[k].v === s.vi && vs[k].ll) return { ll: vs[k].ll, r: vs[k].r };
    return { ll: L.latLng(s.lat, s.lon), r: 6 };
  }
  // a trip abroad (London, Cairo, Montego Bay) opens on its first card or postcard while the band flies over from the
  // last show at home: that event plays as a flight (a plane along the great-circle arc, easing out of the take-off and
  // into the landing, the camera pulled back over the ocean) instead of a jump cut
  function hopOf(sh) {
    var from = hopFrom(sh.e);
    if (from < 0) return null;
    return { k: "drive", p: sh.p, shown: sh.shown, e: { k: "drive", from: from, i: sh.e.i, d: sh.e.d, hop: hopReal(sh.e) } };
  }
  function updateMap(sh, st) {
    if (!vanLayer) return;
    var hop = hopOf(sh);
    if (hop) sh = hop;
    var van = parkedVan(sh.shown >= 0 ? sh.shown : -1);
    var pos = null, drive = sh.k === "drive" && sh.e.from != null && sh.e.from >= 0;
    if (!map.hasLayer(busMk) && (drive || van >= 0)) busMk.addTo(vanLayer);
    var leg = drive ? legOf(sh.e.from, sh.e.i, !!hop) : null;
    if (drive) pos = moveAlong(leg, sh.p);
    else if (van >= 0) { pos = pinLL(van).ll; parkBus(); }
    // the line trails the van the whole way: the leg's points it has passed, then the van itself
    if (leg) {
      var k = 0;
      while (k + 1 < leg.cum.length && leg.cum[k + 1] <= liveS) k++;
      var trail = leg.ll.slice(0, k + 1); trail.push(pos);
      routeLive.setLatLngs(trail);
    } else if (routeLive.getLatLngs().length) routeLive.setLatLngs([]);
    if (pos) busMk.setLatLng(pos);
    else if (map.hasLayer(busMk)) vanLayer.removeLayer(busMk);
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
    } else if (map.hasLayer(litMk)) vanLayer.removeLayer(litMk);
    // paused (scrubbing, dragging the playhead, stepping): when the van or the lit show leaves the view, cut straight to
    // that stretch's shot so the van is always on screen
    var seeAt = pos || (cur >= 0 ? pinLL(cur).ll : null);
    if (!playing && seeAt && !seenBounds(camInset()).pad(-0.08).contains(seeAt)) snapTo(sh, pos);
    // keep the bus in view only while it is on the road with the band (abroad it waits at home; the map stays on the shows)
    if (playing) follow(sh, sh.k === "drive" && pos ? pos : cur >= 0 && stops[cur].frame === "van" ? pinLL(cur).ll : null);
    var idx = 0;
    if (cur >= 0) { for (var q = 0; q < routePts.length && routePts[q][0] <= cur; q++) idx = q + 1; }
    var now = performance.now();
    if (idx !== routeCount && (now - routeStamp > 140 || !playing)) {
      // this tour so far bright, everything before the last stop faint
      routeLine.setLatLngs(idx > 0 ? routeLL.slice(routeOff[tourQ[idx - 1]], routeOff[idx - 1] + 1) : []);
      if (!playing || now - faintStamp > 1500) { routeFaint.setLatLngs(idx > 1 ? routeLL.slice(0, routeOff[idx - 2] + 1) : []); faintStamp = now; }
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
    return '<details class="van-refs"><summary>About the art: AI-generated illustrations' + (refs.length ? ", with " + refs.length + " scene references" : "") + '</summary>' +
      '<p class="van-credit">The cab, scenery and opening-scene illustrations are AI-generated for this project. They are not photographs. The venue and city window scenes are AI-generated paintings made from period photographs; the postcards and the train-window views are AI-generated paintings made from photographs of the places, mostly later ones (references below). The regional scenes do not show real places. Notebook handwriting: <a href="https://github.com/googlefonts/caveat">Caveat</a> (SIL Open Font License), bundled with the page.</p>' +
      (refs.length ? "<ul>" + refs.map(function (r) {
        return "<li>" + esc(r[0]) + ": " + r[1].map(function (u) { return '<a href="' + esc(u) + '" rel="noopener">' + esc(u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) + "</a>"; }).join(", ") + "</li>";
      }).join("") + "</ul>" : "") + "</details>";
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

  function legText(i) {
    var st = stops[i], lg = tl.legInfo[i];
    if (!lg || !(st.frame === "van" || st.frame === "hawaii" || st.frame === "e72" || st.frame === "egypt")) return "";
    if (!lg.miles) return "";
    return "leg " + fmt(lg.miles) + " mi (" + (lg.flag || "est.") + ")";
  }

  // ---------- postcards, train, garage

  var CARDS = (D.VAN && D.VAN.postcards) || {}, TRAIN = (D.VAN && D.VAN.train) || { car: "", views: [] };
  function cardFor(st) {
    var rows = CARDS[st.vi], k;
    if (!rows) return null;
    for (k = 0; k < rows.length; k++) if ((!rows[k][0] || st.date >= rows[k][0]) && (!rows[k][1] || st.date <= rows[k][1])) return { img: rows[k][2], print: rows[k][3] };
    return null;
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
  // the postmark ring holds about 12 capitals per line
  function pcCity(st) { return st.city.length > 12 ? st.city.split(/[- ]/)[0] : st.city; }
  var PC_HAND = {
    e72: ["{c} tonight. Wish you were here. The van is in the shop.", "Greetings from {c}! Europe is grand. The van is in the shop back home.", "Another night, another city: {c}. The van is in the shop."],
    egypt: ["Giza tonight. The pyramids are enormous. The van waits at home."],
    hawaii: ["Sunshine and a show in {c}. The van is parked on the mainland."],
    abroad: ["{c} tonight. Wish you were here. The van stays home.", "Greetings from {c}! The van is parked back home, waiting.", "Another night, another city: {c}. The van stays home."]
  };
  function pcHand(st) { var h = PC_HAND[st.frame] || PC_HAND.abroad; return h[hash(st.date + "_" + st.seq) % h.length].replace("{c}", pcCity(st)); }
  function postHtml(st) {
    var c = cardFor(st), mark = pcCity(st).toUpperCase() + " " + st.date.slice(8) + " " + MONTHS[+st.date.slice(5, 7) - 1].toUpperCase() + " " + st.date.slice(2, 4);
    var img = c ? ' style="background-image:url(' + c.img + ')"' : "";
    return '<div class="pcA flip">' +
      '<div class="pcA-back" style="clip-path:' + deckle(st.date + "b") + '"><div class="pcA-bk-h">POST CARD</div>' +
        '<p class="pcA-hand">' + esc(pcHand(st)) + '</p><div class="pcA-addr"><i></i><i></i><i></i></div>' +
        stampSvg() + '<div class="pcA-mark" style="font-size:calc(var(--p) * ' + Math.min(10, 74 / pcCity(st).length).toFixed(2) + ')">' + esc(mark) + "</div></div>" +
      '<div class="pcA-front"><div class="pcA-img"' + img + '></div><div class="pcA-cap">' + esc(c ? c.print : st.city) + "</div></div></div>";
  }
  var lastPostKey = -1;
  function showPost(st, on) {
    if (!on) { els.vPost.hidden = true; lastPostKey = -1; return; }
    els.vPost.hidden = false;
    if (st.i !== lastPostKey) {
      els.vPost.innerHTML = postHtml(st);
      els.vPost.setAttribute("role", "img");
      els.vPost.setAttribute("aria-label", "Postcard: " + (cardFor(st) || { print: st.city }).print + ". " + pcHand(st));
      lastPostKey = st.i;
      var nx = tl.list[listPos(st.i) + 1], nc = nx != null ? cardFor(stops[nx]) : null;
      if (nc && !plateSeen[nc.img]) { plateSeen[nc.img] = 1; new Image().src = nc.img; }
    }
  }
  // The train ride: [train stop order, progress in that stop, view]. Between two keys with different views the
  // window crossfades; time comes from the timeline, so scrubbing lands on the same mix every time.
  var TRAIN_KEYS = [[0, 0, 0], [2, 0.35, 0], [2, 0.8, 1], [3, 0.05, 1], [3, 0.35, 2], [3, 0.6, 2], [3, 0.95, 3], [4, 0.05, 3], [4, 0.4, 4], [4, 1, 4]];
  var trainRun = null, twShown = ["", ""];
  function trainTimes() {
    if (trainRun && trainRun.tl === tl) return trainRun;
    var evs = tl.ev.filter(function (e) { return e.k === "train"; }), nv = TRAIN.views.length, keys = [];
    if (evs.length && nv) {
      var src = nv === 5 && evs.length === 5 ? TRAIN_KEYS : TRAIN.views.map(function (_, j) { var x = j * (evs.length - 1e-6) / Math.max(1, nv - 1); return [Math.floor(x), x - Math.floor(x), j]; });
      keys = src.map(function (k) { var e = evs[Math.min(k[0], evs.length - 1)]; return [e.t + k[1] * e.d, k[2]]; });
    }
    var span = {};
    keys.forEach(function (k) { var s = span[k[1]] || (span[k[1]] = [k[0], k[0]]); s[0] = Math.min(s[0], k[0]); s[1] = Math.max(s[1], k[0]); });
    for (var j in span) { var lo = keys.filter(function (k) { return k[0] < span[j][0]; }).pop(), hi = keys.filter(function (k) { return k[0] > span[j][1]; })[0]; if (lo) span[j][0] = lo[0]; if (hi) span[j][1] = hi[0]; }
    trainRun = { tl: tl, keys: keys, span: span, evs: evs };
    return trainRun;
  }
  function trainMix(tm) {
    var k = trainTimes().keys, n;
    if (!k.length) return null;
    if (tm <= k[0][0]) return { a: k[0][1], b: k[0][1], w: 0 };
    for (n = 1; n < k.length; n++) if (tm <= k[n][0]) {
      var x = (tm - k[n - 1][0]) / Math.max(1e-6, k[n][0] - k[n - 1][0]);
      return { a: k[n - 1][1], b: k[n][1], w: k[n - 1][1] === k[n][1] ? 0 : x * x * (3 - 2 * x) };
    }
    return { a: k[k.length - 1][1], b: k[k.length - 1][1], w: 0 };
  }
  function twPan(j, tm) {
    var s = trainTimes().span[j];
    if (!s) return 0;
    return -12 * Math.max(0, Math.min(1, (tm - s[0]) / Math.max(1e-6, s[1] - s[0])));
  }
  function showTrain(st, on, tm) {
    if (!on) { els.vTrain.hidden = true; return; }
    els.vTrain.hidden = false;
    if (!els.vTrain.firstChild) {
      els.vTrain.innerHTML = '<div class="tw-x"></div><div class="tw-x"></div><div class="tw-car" style="background-image:url(' + TRAIN.car + ')"></div>';
      twShown = ["", ""];
      TRAIN.views.forEach(function (u) { new Image().src = u; });
    }
    if (tm == null) { var ev = trainTimes().evs.filter(function (e) { return e.i === st.i; })[0]; tm = ev ? ev.t : 0; }
    var m = trainMix(tm), L = els.vTrain.children;
    if (!m) return;
    [[m.a, 1], [m.b, m.w]].forEach(function (v, n) {
      var url = TRAIN.views[v[0]] || "";
      if (twShown[n] !== url) { L[n].style.backgroundImage = url ? "url(" + url + ")" : "none"; twShown[n] = url; }
      L[n].style.opacity = n ? v[1].toFixed(3) : "1";
      L[n].style.transform = "translateX(" + twPan(v[0], tm).toFixed(2) + "%)";
    });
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
    return tab;
  }
  function setNotebook(i) {
    if (i === nbShown) return;
    nbShown = i;
    if (i < 0 || !NOTES[i]) { els.vNb.hidden = true; els.vNbHint.hidden = true; els.vNbTxt.textContent = ""; return; }
    var st = stops[i], d = dlabel(st.date);
    var pg = VanNotebook.page({ seed: st.date + "_" + st.seq, tab: nbTab(st), head: [d + ". " + st.venue.split(",")[0] + ".", d + "."], body: NOTES[i] });
    els.vNbArt.innerHTML = pg.svg;
    els.vNb.hidden = false; els.vNbHint.hidden = false;
    els.vNb.classList.remove("ink-in", "fade-in");
    // paused: the page inks itself in; playing: the next page settles in with a soft fade, never a hard swap
    if (!isRed()) { void els.vNb.offsetWidth; els.vNb.classList.add(playing ? "fade-in" : "ink-in"); }
    els.vNbTxt.textContent = "Notebook, " + d + ", " + st.venue + ": " + NOTES[i] + " Opens its show card.";
  }

  // ---------- render
  function fmtOdo(n) { return fmt(Math.max(0, n)); }
  function render2() { applyState(stateAt(t), true); }
  function applyState(sh, force) {
    var e = sh.e, shown = sh.shown, st = shown >= 0 ? stops[shown] : null, now = performance.now();
    var showOpen = e.k === "open";
    els.vOpen.hidden = !showOpen;
    var popOn = e.k === "card";
    els.vPop.hidden = !popOn;
    if (popOn) {
      var cardIds = e.ch;
      els.vPopK.textContent = e.first ? R.firstCard.label : cardIds.length > 1 ? "New chapters" : "New chapter";
      els.vPopT.textContent = e.first ? R.firstCard.text : cardIds.map(function (c) { return R.cardText[c]; }).join(" ");
    }
    var cur = st;
    var kind = e.k;
    var ahead = e.k === "drive" && shown !== e.from;
    var disp = ahead ? stops[e.i] : cur;
    var dispI = ahead ? e.i : shown;
    // scene
    var sc = disp || stops[tl.list[0]];
    var isTrain = disp && disp.frame === "train" && e.k !== "card";
    var isPost = disp && (disp.frame === "e72" || disp.frame === "egypt" || disp.frame === "hawaii" || disp.frame === "abroad") && e.k !== "card";
    var parkedI = parkedVan(dispI >= 0 ? dispI : -1), ps = parkedI >= 0 ? stops[parkedI] : stops[tl.list[0]];
    var sceneStop = (disp && disp.frame === "van") ? disp : ps;
    var tod = todFor(dispI >= 0 ? dispI : tl.list[0]);
    var yb = Math.floor(sceneStop.year / 3);
    var vplate = placePlate(sceneStop);
    var key = vplate ? "venue|" + vplate : (sceneStop.region || "Plains") + "|" + sceneStop.season + "|" + yb + "|" + tod;
    if (isPost) setScene(plateHtml({ region: "San Francisco", season: "summer", year: 1970, tod: tod }), "sf" + tod);
    else if (!isTrain) setScene(plateHtml({ region: sceneStop.region || "Plains", season: sceneStop.season, year: sceneStop.year, tod: tod, venuePlate: vplate }), key);
    showPost(disp, isPost);
    showTrain(disp, isTrain, e.k === "train" ? e.t + sh.p * e.d : null);
    els.vShield.classList.toggle("ovl", !!(isPost || isTrain));
    // odometer, gauge
    var total = 0, trip = 0;
    if (dispI >= 0 || e.k === "drive") {
      var ci = dispI >= 0 ? dispI : e.i;
      if (e.k === "drive") {
        var a = tl.fromCum[e.i] != null ? tl.fromCum[e.i] : 0, b = tl.cumAt[e.i];
        total = a + (b - a) * sh.p;
      } else if (e.k === "card") total = shown >= 0 ? tl.cumAt[shown] : 0;
      else total = tl.cumAt[ci] != null ? tl.cumAt[ci] : 0;
      var bi = e.k === "drive" || e.k === "key" || e.k === "postcard" || e.k === "train" ? e.i : shown;
      trip = total - (tl.tripBase[bi] != null ? tl.tripBase[bi] : 0);
      if (e.k === "card") trip = 0;
    }
    var moving = e.k === "drive" && e.d > 0 && !isRed();
    var showNo = shown >= 0 ? shown + 1 : 0;
    setOdo(total, showNo, moving && playing);
    // notebook, map: only when the shown stop or kind changes (or throttled)
    if (force || shown !== lastShown.stop || kind !== lastShown.kind) {
      if (force || now - lastDomT > 70 || kind === "key" || kind === "postcard" || kind === "train" || kind === "card" || kind === "open" || !playing) {
        lastDomT = now;
        curStop = showOpen ? -1 : (shown >= 0 ? shown : (e.k === "card" ? e.i : -1));
        // while playing, a run of nights at one venue keeps its first night's note up (the engine holds one beat for the
        // whole run); paused, stepping or scrubbing shows the exact night
        setNotebook(st && !showOpen ? (playing && tl.runHead[shown] != null ? tl.runHead[shown] : shown) : -1);
        // started: past the opening scene, so the map shows the tour so far instead of every show
        if (shown !== lastStopEv || !showOpen !== lastStarted) {
          lastStopEv = shown; lastStarted = !showOpen;
          var revealTo = st ? st.date : curStop >= 0 ? stops[curStop].date : "";
          host.dispatchEvent(new CustomEvent("vanstop", { detail: { i: shown, date: revealTo, started: !showOpen } }));
        }
        lastShown.stop = shown; lastShown.kind = kind;
        updateMap(sh, st);
      }
    } else if (e.k === "drive") updateMap(sh, st);
    els.vScrub.value = String(t.toFixed(2));
    els.vTotalTxt.textContent = (st ? st.date.slice(0, 4) + " \u00b7 " : "") + fmtTime(realAt(t) / MULT) + " / " + fmtTime(realAt(tl.total) / MULT);
    placeHead();
    els.vPrev.disabled = t <= 0.001; els.vNext.disabled = t >= tl.total - 0.001;
    var rm = isRed(); els.vPlay.disabled = rm; els.vPlay.title = rm ? "Motion is reduced on this device: step with Previous and Next" : "";
    els.vPlay.hidden = showOpen;   // before the tour starts, Get on the bus is the only start button
    host.classList.toggle("reduced", rm);
  }
  function fmtTime(s) { var m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ":" + (r < 10 ? "0" : "") + r; }

  // ---------- playback
  // SPEED: timeline seconds per real second. 0.7/3 plays the tour at about a quarter of the engine's pacing, so there is time
  // to see where the last show was and read each stop. The tour clock shows real time.
  var SPEED = 0.7 / 3;
  // MULT: the reader's playback speed (the vRate button cycles RATES); camera flights shorten with it
  var RATES = [1, 1.5, 2, 3], MULT = 1;
  // A drive to a new region (over LONG_MI) gets real time of its own, growing with the distance (about 1.6 s for 400
  // miles, 2.8 s coast to coast), so the bus visibly travels instead of jumping. The timeline itself is unchanged:
  // playback just runs slower through those drives. realAt maps timeline time to the seconds a reader experiences.
  // A flight abroad (hopOf) is not a drive: it rides the trip's first card or postcard, which gets a plane's time
  // (about 7.5 s New York to London, 8.5 s from California), long enough to watch it climb out and come down.
  var LONG_MI = 350, realCum = null, hops = null;
  // the event that opens each trip abroad -> the stop at home the band flies from
  function hopFrom(e) {
    if (!hops || hops.tl !== tl) {
      hops = { tl: tl, m: new Map() };
      var seen = {};
      tl.ev.forEach(function (x) {
        if (x.i == null || x.i < 0 || seen[x.i]) return;
        seen[x.i] = 1;
        if ((x.k !== "card" && x.k !== "postcard") || stops[x.i].frame === "van") return;
        var k = listPos(x.i) - 1;
        if (k >= 0 && stops[tl.list[k]].frame === "van") hops.m.set(x, tl.list[k]);
      });
    }
    var f = hops.m.get(e);
    return f == null ? -1 : f;
  }
  function hopReal(e) {
    var from = hopFrom(e);
    return from < 0 ? 0 : Math.max(e.d / SPEED, 4 + 2 * Math.sqrt(miles(stops[from], stops[e.i]) / 1000));
  }
  function driveReal(e) {
    if (e.k !== "drive" || e.from == null || e.from < 0) return 0;
    if (e.hop) return e.hop;
    var mi = miles(stops[e.from], stops[e.i]);
    return mi > LONG_MI ? Math.max(e.d / SPEED, (0.5 + 0.5 * Math.sqrt(mi / 300)) / 0.7) : 0;
  }
  function rateAt(e) { var r = driveReal(e) || hopReal(e); return r ? e.d / r : SPEED; }
  function realAt(tm) {
    if (!realCum || realCum.tl !== tl) {
      var acc = 0; realCum = { tl: tl, at: [] };
      tl.ev.forEach(function (e) { realCum.at.push(acc); acc += e.d / rateAt(e); });
      realCum.total = acc;
    }
    if (tm >= tl.total) return realCum.total;
    var k = VanEngine.eventIndexAt(tl.ev, tm), e = tl.ev[k];
    return realCum.at[k] + Math.max(0, tm - e.t) / rateAt(e);
  }
  function play() {
    if (isRed()) return;
    if (t >= tl.total - 0.01) t = 0;
    playing = true; [els.vPlay].forEach(function (b) { b.textContent = "Pause"; b.setAttribute("aria-label", "Pause"); b.setAttribute("aria-pressed", "true"); });
    // frame the stretch of the tour at the playhead (from the first stop when starting at the opening)
    var sh0 = stateAt(t);
    camKey = ""; camBusy = false; camHold = null; camShot = null;
    frame(sh0.shown >= 0 || sh0.k === "drive" ? sh0 : { k: "arrive", shown: tl.list[0], e: {} });
    lastTs = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  function pause() {
    playing = false; cancelAnimationFrame(raf);
    if (built && odoLast.m % 1) { odoLast.m = Math.floor(odoLast.m); rollDrums("vOd_m", 6, odoLast.m, false, DRUM_H); }
    if (els.vPlay) [els.vPlay].forEach(function (b) { b.textContent = "Play"; b.setAttribute("aria-label", "Play"); b.setAttribute("aria-pressed", "false"); });
  }
  function tick(ts) {
    if (!playing) return;
    var real = lastTs ? Math.min((ts - lastTs) / 1000, 0.1) * MULT : 0; lastTs = ts;
    // advance through events at each one's own rate (long drives run slower), carrying leftover time across boundaries
    while (real > 1e-6 && t < tl.total) {
      var e = tl.ev[VanEngine.eventIndexAt(tl.ev, t + 1e-9)], rate = rateAt(e), end = e.t + e.d;
      var step = Math.min(real * rate, Math.max(end - t, 1e-6));
      t = Math.min(t + step, tl.total); real -= step / rate;
    }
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
    // the drawn route: each leg's road or arc, joined end to start
    routeLL = []; routeOff = [];
    routePts.forEach(function (r, q) {
      if (!q) routeLL.push(L.latLng(r[1], r[2]));
      else { var g = legOf(routePts[q - 1][0], r[0]).ll; for (var k = 1; k < g.length; k++) routeLL.push(g[k]); }
      routeOff.push(routeLL.length - 1);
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
      h += '<li><a data-i="' + i + '" href="#' + (st.seq ? st.date + "_" + st.seq : st.date) + '">Show card</a> ' + lines + "</li>";
    });
    els.vLogList.innerHTML = h;
  }

  // ---------- on, off, persistence
  function setOn(on, opts) {
    opts = opts || {};
    enabled = on;
    if (on) {
      build(); host.hidden = false; ensureMap();
      if (!els.vLanes.firstChild) fillLanes();
      lastShown = { stop: -2, kind: "", sceneKey: "", t: -1 }; sceneKey = ""; lastStopEv = -2;
      render2();
      if (!opts.silent) announce("Van view on. Press Begin or Play to ride the tour.");
    } else {
      var inside = host.contains(document.activeElement);
      pause(); host.hidden = true; dropMap(); tl = R.main;
      lastStopEv = -2; lastStarted = false; curStop = -1; host.dispatchEvent(new CustomEvent("vanstop", { detail: { i: -1, date: "", started: false } }));
      if (inside) $("searchBtn").focus();
      if (!opts.silent) announce("Van view off. The map is unchanged.");
    }
  }

  // a date (YYYY-MM-DD) or a show_id (YYYY-MM-DD_n); only stops in the tour
  function jumpDate(d) {
    var m = /^(\d{4}-\d{2}-\d{2})(?:_(\d+))?$/.exec(d || ""); if (!m) return -1;
    for (var k = 0; k < tl.list.length; k++) {
      var q = tl.list[k];
      if (stops[q].date === m[1] && (m[2] == null || +stops[q].seq === +m[2])) { pause(); seek(tl.arrive[q]); return q; }
    }
    return -1;
  }

  // ---------- start: the van view is always on; ?drive= or ?chapter= picks the starting point
  var mq = /[?&](drive|chapter)=([^&]+)/.exec(location.search);
  {
    setOn(true, { silent: true });
    if (mq) {
      var key = decodeURIComponent(mq[2]), at = -1;
      if (mq[1] === "drive") jumpDate(key);
      else { var ch = byId[key]; if (ch) { var f = tl.list.filter(function (i) { return stops[i].chapters.indexOf(ch.id) >= 0; })[0]; if (f != null) seek(tl.depart[f]); } }
    }
    var hi = showIndex(location.hash.replace(/^#/, ""));
    if (hi >= 0) goStop(hi);
  }
  // Map clicks: land the van on a show (exact) or, for a venue, on its latest stop the tour has reached (else its stop nearest the clock). Stays paused.
  function goStop(show, venue) {
    if (!enabled || !tl.list.length) return -1;
    var pick = -1, k, q, d, best = Infinity;
    if (show != null && show >= 0 && tl.arrive[show] != null) pick = show;
    else if (venue != null) {
      // the venue's latest stop the tour has reached, so the map (which shows the tour so far) keeps its dots;
      // a venue not reached yet goes to its stop nearest the clock
      for (k = 0; k < tl.list.length; k++) {
        q = tl.list[k];
        if (stops[q].vi === venue && tl.arrive[q] <= t + 1e-6) pick = q;
      }
      if (pick < 0) for (k = 0; k < tl.list.length; k++) {
        q = tl.list[k];
        if (stops[q].vi !== venue) continue;
        d = Math.abs(tl.arrive[q] - t);
        if (d < best - 1e-9) { best = d; pick = q; }
      }
    }
    if (pick < 0) return -1;
    pause(); seek(tl.arrive[pick]);
    return pick;
  }
  // Reset button: back to the opening state (Begin card, paused, clock at the start). Leaves the on/off setting alone.
  function reset() {
    pause(); t = 0;
    if (enabled) { lastShown = { stop: -2, kind: "", sceneKey: "", t: -1 }; sceneKey = ""; lastStopEv = -2; render2(); }
  }
  window.__vanView = { engine: R, goStop: goStop, reset: reset, setOn: setOn, play: play, pause: pause, seek: seek, state: function () { return { t: t, total: tl.total, enabled: enabled, playing: playing, stop: curStop }; }, jumpDate: jumpDate };
})();
