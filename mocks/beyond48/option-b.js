/* Option B: postcard insets above the map, one small static map per region. A card flies the main map there. */
(function(){
  var box = document.getElementById("b48");
  if (!box) return;
  var row = box.querySelector(".b48-cards");
  row.innerHTML = B48.regions.map(function(r){
    var sub = r.id === "europe" ? r.nCountries + " countries, " + r.years : r.years;
    return '<li><button type="button" class="b48-card" data-r="' + r.id + '"><span class="b48-mini" aria-hidden="true"></span>' +
      '<span class="b48-cap"><b>' + r.name + '</b><span>' + r.shows + ' &sdot; ' + sub + '</span></span></button></li>';
  }).join("");
  var VIEW = {europe: [[36, -9], [60, 19]], canada: [[42.5, -124], [52, -72]], egypt: [[23, 25], [33, 36]], jamaica: [[16.5, -80.5], [20.5, -75.5]], hawaii: [[18.5, -160.5], [22.5, -154.5]], alaska: [[56, -162], [68, -138]]};
  B48.regions.forEach(function(r){
    var el = row.querySelector('[data-r="' + r.id + '"] .b48-mini');
    var m = L.map(el, {zoomControl:false, attributionControl:false, dragging:false, scrollWheelZoom:false, doubleClickZoom:false, boxZoom:false, keyboard:false, touchZoom:false, zoomSnap:0});
    m.fitBounds(VIEW[r.id], {animate:false});
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 18}).addTo(m);
    Object.keys(r.venues).forEach(function(k){
      var v = D.V[k];
      L.circleMarker([v[3], v[4]], {radius: Math.min(2.5 + 1.6 * Math.sqrt(r.venues[k]), 9), color:"#26170f", weight:1, fillColor:"#e2502a", fillOpacity:.95, interactive:false}).addTo(m);
    });
  });
  row.addEventListener("click", function(e){
    var b = e.target.closest(".b48-card"); if (!b) return;
    row.querySelectorAll(".b48-card").forEach(function(c){ c.setAttribute("aria-pressed", c === b ? "true" : "false"); });
    B48.fly(b.dataset.r); B48.toMap();
  });
  box.querySelector(".b48-home").addEventListener("click", function(){
    row.querySelectorAll(".b48-card").forEach(function(c){ c.setAttribute("aria-pressed", "false"); });
    B48.fly("home");
  });
})();
