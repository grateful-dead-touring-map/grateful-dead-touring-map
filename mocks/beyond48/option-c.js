/* Option C: a highway sign tucked in the map's top-right corner, opened from the map or from "12 countries" in the stat line. */
(function(){
  var box = document.getElementById("b48");
  if (!box) return;
  var open = box.querySelector(".b48-open"), panel = box.querySelector(".b48-panel"), list = box.querySelector(".b48-list");
  var phone = window.matchMedia("(max-width:760px)");
  list.innerHTML = B48.regions.map(function(r){
    var sub = r.id === "europe" ? r.nCountries + " countries, " + r.years : r.years;
    return '<li><button type="button" class="b48-go" data-r="' + r.id + '"><b>' + r.place + '</b><span>' + sub + '</span><em>' + r.shows + '</em></button></li>';
  }).join("");
  function place(){
    var rp = document.getElementById("reach"), body = document.getElementById("reachBody");
    var clear = rp && !rp.hidden && body && !body.hidden && !phone.matches, right = clear ? rp.getBoundingClientRect().width + 20 : 10;
    box.style.right = right + "px";
    panel.style.width = Math.min(300, document.getElementById("map").clientWidth - 54 - right - 10) + "px";
  }
  function setOpen(on){
    if (on) place(); else { box.style.right = ""; panel.style.width = ""; }
    panel.hidden = !on; open.hidden = on;
    open.setAttribute("aria-expanded", on ? "true" : "false");
    if (on) list.querySelector("button").focus({preventScroll: true});
  }
  open.addEventListener("click", function(){ setOpen(true); });
  box.querySelector(".b48-x").addEventListener("click", function(){ setOpen(false); open.focus(); });
  box.addEventListener("keydown", function(e){ if (e.key === "Escape" && !panel.hidden) { setOpen(false); open.focus(); } });
  list.addEventListener("click", function(e){
    var b = e.target.closest(".b48-go"); if (!b) return;
    list.querySelectorAll(".b48-go").forEach(function(c){ c.setAttribute("aria-pressed", c === b ? "true" : "false"); });
    B48.fly(b.dataset.r);
    setOpen(false); open.focus({preventScroll: true});
  });
  box.querySelector(".b48-home").addEventListener("click", function(){
    list.querySelectorAll(".b48-go").forEach(function(c){ c.setAttribute("aria-pressed", "false"); });
    B48.fly("home");
  });
  // "12 countries" in the stat line opens the same sign
  var stats = document.getElementById("stats");
  function mark(){
    stats.querySelectorAll("span").forEach(function(s){
      if (/countr/.test(s.textContent) && !s.querySelector(".b48-countries")) {
        s.innerHTML = '<button type="button" class="b48-countries">' + s.innerHTML + '</button>';
      }
    });
  }
  new MutationObserver(mark).observe(stats, {childList: true});
  mark();
  stats.addEventListener("click", function(e){ if (e.target.closest(".b48-countries")) { setOpen(true); B48.toMap(); } });
})();
