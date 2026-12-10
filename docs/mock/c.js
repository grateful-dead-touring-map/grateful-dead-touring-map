/* Option C: cockpit. A full-bleed dark band with the windshield and the map side by side on one clock;
   crew as backstage passes under it; the case study in tabs. */
(function () {
  "use strict";
  var M = window.MOCK, $ = M.$;
  function run() {
    M.badge("C", "Cockpit");
    var sec = $("map-section"), wrap = sec.querySelector(".wrap"), stage = sec.querySelector(".stage");
    var h2 = wrap.querySelector("h2"), lede = wrap.querySelector(".lede"), eyebrow = wrap.querySelector(".eyebrow");
    var van = $("van"), shield = van.querySelector(".van-shield"), dash = van.querySelector(".van-dash");
    sec.classList.add("mkC");

    var cp = document.createElement("div");
    cp.className = "mkC-cockpit";
    cp.innerHTML = '<div class="mkC-in"><div class="mkC-top"><div class="mkC-title"></div></div>' +
      '<div class="mkC-grid"><div class="mkC-left van"><div class="mkC-cap"><b>Windshield</b><span>1965 van</span></div></div>' +
      '<div class="mkC-right"><div class="mkC-cap"><b>Map</b><span>same date, every show so far</span><button type="button" class="mkC-key">Map key</button></div><div class="mkC-mapbox"></div></div></div></div>';
    sec.before(cp);
    // the cockpit sits inside #map-section so the divider stays directly above the stage
    sec.insertBefore(cp, sec.firstChild);
    var title = cp.querySelector(".mkC-title");
    title.appendChild(h2); title.appendChild(lede);
    cp.querySelector(".mkC-top").appendChild($("controls"));
    var left = cp.querySelector(".mkC-left"), box = cp.querySelector(".mkC-mapbox");
    left.appendChild(shield);
    var clock = document.createElement("div");
    clock.className = "mkC-clock";
    clock.innerHTML = '<div class="mk-clock-hd"><b>Tour clock</b><span>Drives the windshield and the map together.</span></div>';
    clock.appendChild(dash);
    left.appendChild(clock);
    box.appendChild($("map"));
    var reach = M.reachPanel("mkC-reach");
    box.appendChild(reach);
    cp.querySelector(".mkC-right").appendChild($("stats"));
    eyebrow.remove();

    // legend folds under the cockpit
    var lf = document.createElement("details");
    lf.className = "fold mkC-legend";
    lf.innerHTML = "<summary>Map key: keyboardist eras, Wall of Sound era, landmarks and dot sizes</summary>";
    lf.appendChild($("legend"));
    wrap.insertBefore(lf, wrap.firstChild);
    wrap.insertBefore($("songBar"), lf);
    wrap.insertBefore(van, lf.nextSibling);
    stage.remove();

    // crew: backstage passes
    var passes = document.createElement("div");
    passes.className = "mkC-passes";
    passes.innerHTML = '<div class="mkC-passes-hd"><span class="mk-label">Backstage passes</span><h3>The people behind the shows</h3><p>Each pass opens a card with their story and the shows they appear on.</p></div><div class="mkC-pass-grid">' +
      M.crew().map(function (c) {
        return '<div class="mkC-pass' + (c.honor ? " honor" : "") + '"><i class="mkC-hole"></i><span class="mkC-band">' + (c.honor ? "Promoter" : "Crew") + "</span>" + M.crewCard(c, "", 52) + "</div>";
      }).join("") + "</div>";
    wrap.insertBefore(passes, van.nextSibling);

    // table folds away
    var cap = wrap.querySelector("p.small.muted"), tbl = $("tblwrap"), more = $("more");
    var fold = document.createElement("details");
    fold.className = "fold mkC-table";
    fold.innerHTML = "<summary>Every show as a table (" + D.S.length.toLocaleString("en-US") + " rows)</summary>";
    var fb = document.createElement("div"); fb.className = "fold-body";
    [cap, tbl, more].forEach(function (n) { fb.appendChild(n); });
    fold.appendChild(fb);
    wrap.appendChild(fold);

    // case study in tabs
    var ids = ["before-after", "cleanup", "geocode", "ai", "miles", "skills", "notes"];
    var labels = ["Before and after", "The messy data", "Geocoding and checks", "Judgment calls", "Miles", "Skills", "Notes"];
    var cs = document.createElement("section");
    cs.className = "mkC-cs";
    cs.innerHTML = '<div class="wrap"><span class="mk-label">The case study</span><h2>How the map was built, and checked</h2><div class="mkC-tabs" role="tablist">' +
      ids.map(function (id, k) { return '<button type="button" role="tab" aria-selected="' + (k === 0) + '" data-t="' + id + '"><i>' + (k + 1) + "</i>" + labels[k] + "</button>"; }).join("") + '</div><div class="mkC-panels"></div></div>';
    $("before-after").before(cs);
    var panels = cs.querySelector(".mkC-panels");
    ids.forEach(function (id, k) { var s = $(id); panels.appendChild(s); s.hidden = k !== 0; });
    cs.querySelector(".mkC-tabs").addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      cs.querySelectorAll(".mkC-tabs button").forEach(function (x) { x.setAttribute("aria-selected", x === b); });
      ids.forEach(function (id) { $(id).hidden = id !== b.getAttribute("data-t"); });
    });

    setTimeout(function () { M.invalidate(); M.fitUS(M.narrow() ? 3 : 4); M.mountReach(reach, 14); }, 300);
  }
  if (document.readyState === "complete") run(); else window.addEventListener("load", run);
})();
