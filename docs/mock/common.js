/* Layout mock helpers. Mock only: rearranges the real page so each layout option can be screenshotted. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var CR = (typeof D !== "undefined" && D.CR) || { P: {}, O: [] };

  function crew() {
    return CR.O.map(function (id) {
      var p = CR.P[id];
      return { id: id, name: p[0], role: p[2], img: p[3], thumb: p[8], tw: p[9], th: p[10], honor: p[15] === 1 };
    });
  }
  function shortRole(r, n) {
    r = r.split(/[;:]/)[0];
    return r.length > n ? r.slice(0, n - 1).replace(/[ ,]+\S*$/, "") + "\u2026" : r;
  }
  // Each mock card opens the page's real crew card through the original (hidden) sticker button.
  function openCrew(id) { var b = document.querySelector('#crewLayer .ck[data-id="' + id + '"]'); if (b) b.click(); }
  function crewCard(c, cls, roleLen) {
    return '<button type="button" class="mk-crew ' + (cls || "") + (c.honor ? " honor" : "") + '" data-crew="' + esc(c.id) + '">' +
      '<img src="' + esc(c.honor ? c.img : c.thumb) + '" alt="" loading="eager" decoding="async">' +
      '<span class="mk-cn">' + esc(c.name) + '</span><span class="mk-cr">' + esc(shortRole(c.role, roleLen || 44)) + "</span></button>";
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest(".mk-crew");
    if (b) openCrew(b.getAttribute("data-crew"));
  });

  function swapOpening() {}

  // Wall of Sound reach slot: two confidence zones at a Wall venue (treatment still to be designed).
  function reachMap(el, opts) {
    opts = opts || {};
    var ll = [34.1122, -118.3391];
    var m = L.map(el, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false }).setView(ll, opts.zoom || 14);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18 }).addTo(m);
    L.circle(ll, { radius: 805, color: "#26170f", weight: 2, dashArray: "2 6", fillColor: "#f3b61f", fillOpacity: 0.16 }).addTo(m);
    L.circle(ll, { radius: 183, color: "#26170f", weight: 2.5, fillColor: "#d10f2f", fillOpacity: 0.55 }).addTo(m);
    L.circleMarker(ll, { radius: 4, color: "#fff", weight: 2, fillColor: "#26170f", fillOpacity: 1 }).addTo(m);
    return m;
  }
  function reachPanel(cls) {
    var d = document.createElement("div");
    d.className = "mk-reach " + (cls || "");
    d.innerHTML = '<div class="mk-reach-hd"><b>Wall of Sound reach</b><span>Hollywood Bowl &middot; Jul 21, 1974</span></div>' +
      '<div class="mk-reach-map"></div>' +
      '<div class="mk-reach-key"><span><i class="z1"></i>Clean sound to about 600 ft (band, 1974)</span><span><i class="z2"></i>Out to about half a mile (Owsley; lower confidence)</span></div>' +
      '<div class="mk-reach-note">Slot only: the reach treatment is still to be designed.</div>';
    return d;
  }
  function mountReach(panel, zoom) {
    var m = reachMap(panel.querySelector(".mk-reach-map"), { zoom: zoom });
    setTimeout(function () { m.invalidateSize(); }, 200);
    return m;
  }

  function badge(letter, name) {
    var b = document.createElement("div");
    b.className = "mk-badge";
    b.innerHTML = "<b>Layout option " + letter + "</b><span>" + esc(name) + " &middot; mock, not live</span>";
    document.querySelector(".banner").appendChild(b);
  }
  function invalidate() {
    if (window.__gdmap) { window.__gdmap.map.invalidateSize(); }
  }
  function fitUS(z) {
    if (window.__gdmap) window.__gdmap.map.setView([38.5, -96], z || 4);
  }

  window.MOCK = { $: $, esc: esc, crew: crew, crewCard: crewCard, shortRole: shortRole, swapOpening: swapOpening, reachPanel: reachPanel, mountReach: mountReach, badge: badge, invalidate: invalidate, fitUS: fitUS, narrow: function () { return document.documentElement.clientWidth <= 760; } };
})();
