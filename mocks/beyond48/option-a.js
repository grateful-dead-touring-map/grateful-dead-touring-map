/* Option A: a strip of road-sign chips above the map. A chip flies the map; it never touches the filters. */
(function(){
  var box = document.getElementById("b48");
  if (!box) return;
  var row = box.querySelector(".b48-row");
  var html = B48.regions.map(function(r){
    var sub = r.id === "europe" ? r.nCountries + " countries" : r.years;
    return '<button type="button" class="b48-chip" data-r="' + r.id + '"><b>' + r.name + '</b><span>' + sub + ' &sdot; ' + r.shows + '</span></button>';
  }).join("");
  row.innerHTML = html + '<button type="button" class="b48-chip b48-home" data-r="home"><b>Back to the lower 48</b></button>';
  row.addEventListener("click", function(e){
    var b = e.target.closest(".b48-chip"); if (!b) return;
    row.querySelectorAll(".b48-chip").forEach(function(c){ c.setAttribute("aria-pressed", c === b && b.dataset.r !== "home" ? "true" : "false"); });
    B48.fly(b.dataset.r); B48.toMap();
  });
})();
