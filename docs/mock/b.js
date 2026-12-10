/* Option B: chapters. A scrolling story column on the left, the map pinned on the right.
   Each chapter sets the map to its years; crew appear in the chapter of their era; the last chapter hands over the filters. */
(function () {
  "use strict";
  var M = window.MOCK, $ = M.$, esc = M.esc;
  var CH = [
    { k: "Chapter 1", y: [1965, 1970], t: "The Bay Area and the Fillmores", crew: ["bill-graham", "ram-rod", "dan-healy", "rex-jackson", "steve-parish", "betty-cantor-jackson"] },
    { k: "Chapter 2", y: [1971, 1974], t: "Europe '72 and the Wall of Sound", crew: ["candace-brightman", "eileen-law"], reach: true, view: [46, -54, 3] },
    { k: "Chapter 3", y: [1975, 1985], t: "Hiatus, return and the ticket office", crew: ["john-cutler", "calico", "steve-marcus", "frankie-accardi-peri"] },
    { k: "Chapter 4", y: [1986, 1995], t: "The stadium years", crew: [] }
  ];
  var fmt = function (n) { return Math.round(n).toLocaleString("en-US"); };
  function facts(a, b) {
    var n = 0, vc = {}, yc = {};
    D.S.forEach(function (s) { var y = +s[0].slice(0, 4); if (y < a || y > b) return; n++; vc[s[1]] = (vc[s[1]] || 0) + 1; yc[y] = (yc[y] || 0) + 1; });
    var top = Object.keys(vc).sort(function (p, q) { return vc[q] - vc[p]; })[0], busy = Object.keys(yc).sort(function (p, q) { return yc[q] - yc[p]; })[0];
    var miles = 0; D.Y.forEach(function (r) { if (r[0] >= a && r[0] <= b) miles += r[1]; });
    return { n: n, v: Object.keys(vc).length, top: D.V[top][0], topN: vc[top], busy: busy, busyN: yc[busy], miles: miles };
  }
  function setYears(a, b) {
    var f = $("yFrom"), t = $("yTo");
    if (+f.value === a && +t.value === b) return;
    f.value = a; t.value = b;
    f.dispatchEvent(new Event("change"));
  }
  function run() {
    M.badge("B", "Chapters");
    var sec = $("map-section"), wrap = sec.querySelector(".wrap"), stage = sec.querySelector(".stage");
    var h2 = wrap.querySelector("h2"), lede = wrap.querySelector(".lede"), eyebrow = wrap.querySelector(".eyebrow");
    sec.classList.add("mkB");
    var people = {}; M.crew().forEach(function (c) { people[c.id] = c; });

    var grid = document.createElement("div");
    grid.className = "mkB-grid";
    grid.innerHTML = '<div class="mkB-story"></div><div class="mkB-pin"><div class="mkB-pinbox"><div class="mkB-maptag"></div></div></div>';
    stage.before(grid);
    var story = grid.querySelector(".mkB-story"), pinbox = grid.querySelector(".mkB-pinbox");

    // prologue: the van ride, opening on Calico at the mail desk
    var pro = document.createElement("article");
    pro.className = "mkB-ch mkB-pro";
    pro.setAttribute("data-a", D.y0); pro.setAttribute("data-b", D.y1);
    pro.innerHTML = '<span class="mk-label">Prologue</span><h2>Get on the bus</h2><p class="mkB-p">Thirty years of touring, told in four chapters. The map follows along. Ride it from the van, or skip straight to the chapters.</p>';
    pro.appendChild($("van"));
    story.appendChild(pro);

    CH.forEach(function (c, k) {
      var f = facts(c.y[0], c.y[1]);
      var a = document.createElement("article");
      a.className = "mkB-ch";
      a.setAttribute("data-a", c.y[0]); a.setAttribute("data-b", c.y[1]);
      if (c.reach) a.setAttribute("data-reach", "1");
      if (c.view) a.setAttribute("data-view", c.view.join(","));
      a.innerHTML = '<span class="mk-label">' + c.k + " &middot; " + c.y[0] + "&ndash;" + c.y[1] + "</span><h2>" + esc(c.t) + "</h2>" +
        '<ul class="mkB-facts"><li><b>' + fmt(f.n) + "</b> shows</li><li><b>" + fmt(f.v) + "</b> venues</li><li><b>~" + fmt(Math.round(f.miles / 1000)) + ",000</b> est. miles</li></ul>" +
        '<p class="mkB-p">Most-played venue: <b>' + esc(f.top) + "</b> (" + f.topN + " shows). Busiest year: <b>" + f.busy + "</b> (" + f.busyN + " shows).</p>" +
        (c.reach ? '<p class="mkB-p">The Wall of Sound era runs from 1974-03-23 (Cow Palace) to 1974-10-20 (Winterland). The map shows how far its sound carried at one of its venues.</p>' : "") +
        (c.crew.length ? '<div class="mkB-crew"><span class="mk-label">Backstage in this chapter</span><div class="mkB-crew-row">' + c.crew.map(function (id) { return M.crewCard(people[id], "", 46); }).join("") + "</div></div>" : "") +
        '<button type="button" class="mkB-ride">' + (M.narrow() ? "Show this chapter on the map &uarr;" : "Ride this chapter in the van &rarr;") + '</button>';
      story.appendChild(a);
    });

    // final chapter: the full explorer controls
    var ex = document.createElement("article");
    ex.className = "mkB-ch mkB-ex";
    ex.setAttribute("data-a", D.y0); ex.setAttribute("data-b", D.y1);
    ex.innerHTML = '<span class="mk-label">Your turn</span>';
    ex.appendChild(h2); ex.appendChild(lede);
    ex.appendChild($("controls")); ex.appendChild($("songBar")); ex.appendChild($("legend"));
    story.appendChild(ex);
    eyebrow.remove();

    pinbox.appendChild($("map"));
    pinbox.appendChild($("stats"));
    var reach = M.reachPanel("mkB-reach");
    pinbox.appendChild(reach);
    stage.remove();

    var cap = wrap.querySelector("p.small.muted");
    if (cap) cap.style.marginTop = "28px";

    var tag = grid.querySelector(".mkB-maptag"), cur = null, rm = null;
    function sync() {
      var chs = story.querySelectorAll(".mkB-ch"), line = 140, pick = chs[0];
      for (var i = 0; i < chs.length; i++) if (chs[i].getBoundingClientRect().top <= line) pick = chs[i];
      if (pick === cur) return;
      cur = pick;
      for (var j = 0; j < chs.length; j++) chs[j].classList.toggle("on", chs[j] === pick);
      var a = +pick.getAttribute("data-a"), b = +pick.getAttribute("data-b");
      setYears(a, b);
      tag.textContent = (a === D.y0 && b === D.y1 ? "All years" : a + "\u2013" + b) + " \u00b7 the map follows the chapter";
      grid.classList.toggle("reach-on", pick.hasAttribute("data-reach"));
      var v = (pick.getAttribute("data-view") || "").split(",").map(Number);
      setTimeout(function () {
        if (v.length === 3) window.__gdmap.map.setView([v[0], v[1]], v[2], { animate: false });
        else window.__gdmap.map.setView([38.5, -96], M.narrow() ? 3 : 4, { animate: false });
        if (rm && pick.hasAttribute("data-reach")) { rm.invalidateSize(); rm.setView([34.1122, -118.3391], 14, { animate: false }); }
      }, 60);
    }
    window.addEventListener("scroll", sync, { passive: true });
    window.__mkSync = function () { cur = null; sync(); };
    setTimeout(function () { M.invalidate(); M.fitUS(M.narrow() ? 3 : 4); rm = M.mountReach(reach, 14); sync(); }, 300);
  }
  if (document.readyState === "complete") run(); else window.addEventListener("load", run);
})();
