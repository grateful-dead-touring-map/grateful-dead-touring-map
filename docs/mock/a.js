/* Option A: one stage, one clock. Map is the hero; the windshield is a picture-in-picture on the map;
   the van's dashboard becomes the page-wide tour clock under the map; the case study reads with a sticky chapter list. */
(function () {
  "use strict";
  var M = window.MOCK, $ = M.$;
  function run() {
    M.badge("A", "One stage, one clock");
    M.swapOpening();
    var sec = $("map-section"), wrap = sec.querySelector(".wrap"), stage = sec.querySelector(".stage");
    var h2 = wrap.querySelector("h2"), lede = wrap.querySelector(".lede"), eyebrow = wrap.querySelector(".eyebrow");
    var van = $("van"), shield = van.querySelector(".van-shield"), dash = van.querySelector(".van-dash");
    sec.classList.add("mkA");

    // crew: one billing row directly beneath the divider
    var people = M.crew(), bill = people.filter(function (c) { return c.honor; }), rest = people.filter(function (c) { return !c.honor; });
    var crewRow = document.createElement("div");
    crewRow.className = "mkA-crew";
    crewRow.innerHTML = '<div class="mkA-crew-hd"><span class="mk-label">Backstage</span><h3>The people behind the shows</h3><p>Tap a face for their card and the shows they appear on.</p></div>' +
      '<div class="mkA-crew-row">' + bill.map(function (c) { return M.crewCard(c, "", 40); }).join("") +
      '<div class="mkA-crew-rest">' + rest.map(function (c) { return M.crewCard(c, "", 34); }).join("") + "</div></div>";
    wrap.insertBefore(crewRow, eyebrow);

    // stage header with the view switch
    var head = document.createElement("div");
    head.className = "mkA-head";
    head.innerHTML = '<div class="mkA-title"></div><div class="mk-seg" role="group" aria-label="Stage view"><button type="button" aria-pressed="true">Map + windshield</button><button type="button" aria-pressed="false">Map</button><button type="button" aria-pressed="false">Windshield</button></div>';
    head.querySelector(".mkA-title").appendChild(h2);
    head.querySelector(".mkA-title").appendChild(lede);
    wrap.insertBefore(head, stage);
    eyebrow.remove();

    // stage: legend rail + map, windshield PIP and reach slot on the map
    var grid = document.createElement("div");
    grid.className = "mkA-grid";
    var box = document.createElement("div");
    box.className = "mkA-mapbox";
    box.appendChild($("map"));
    var pip = document.createElement("div");
    pip.className = "mkA-pip van";
    pip.innerHTML = '<div class="mkA-pip-hd"><b>Windshield</b><span>1965 van &middot; same date as the map</span><button type="button">Expand</button></div>';
    pip.appendChild(shield);
    box.appendChild(pip);
    var reach = M.reachPanel("mkA-reach");
    box.appendChild(reach);
    grid.appendChild($("legend"));
    grid.appendChild(box);
    stage.insertBefore(grid, $("vanBar"));

    // tour clock: the van's dashboard, page-wide, under the map
    var clock = document.createElement("div");
    clock.className = "mkA-clock van";
    clock.innerHTML = '<div class="mk-clock-hd"><b>Tour clock</b><span>One timeline for the map, the windshield and the reach layer. Play it, drag it, or click a band to jump.</span></div>';
    clock.appendChild(dash);
    stage.insertBefore(clock, $("stats"));
    stage.appendChild(van);

    // table folds away behind one summary
    var cap = wrap.querySelector("p.small.muted"), tbl = $("tblwrap"), more = $("more");
    var fold = document.createElement("details");
    fold.className = "fold mkA-table";
    fold.innerHTML = "<summary>Every show as a table (" + D.S.length.toLocaleString("en-US") + " rows)</summary>";
    var fb = document.createElement("div"); fb.className = "fold-body";
    [cap, tbl, more].forEach(function (n) { fb.appendChild(n); });
    fold.appendChild(fb);
    wrap.appendChild(fold);

    // case study: sticky chapter list + reading column
    var ids = ["before-after", "cleanup", "geocode", "ai", "miles", "skills", "notes"];
    var labels = ["Before and after", "The messy data", "Geocoding and checks", "Judgment calls", "Miles", "Transferable skills", "Notes"];
    var cs = document.createElement("div");
    cs.className = "mkA-cs";
    cs.innerHTML = '<div class="wrap mkA-cs-in"><nav class="mkA-toc" aria-label="Case study chapters"><span class="mk-label">The case study</span><ol>' +
      ids.map(function (id, k) { return '<li' + (k === 0 ? ' class="on"' : "") + '><a href="#' + id + '"><i>' + (k + 1) + "</i>" + labels[k] + "</a></li>"; }).join("") + '</ol></nav><div class="mkA-cs-body"></div></div>';
    $("before-after").before(cs);
    var body = cs.querySelector(".mkA-cs-body");
    ids.forEach(function (id) { body.appendChild($(id)); });

    M.invalidate();
    setTimeout(function () { M.invalidate(); M.fitUS(M.narrow() ? 3 : 4); M.mountReach(reach, 14); }, 300);
  }
  if (document.readyState === "complete") run(); else window.addEventListener("load", run);
})();
