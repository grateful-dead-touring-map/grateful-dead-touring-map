/* Beyond the lower 48: regions built from the page data (D.V venues, D.S shows) and a map fly-to.
   Mock only: the generator exposes the page's Leaflet map as window.__gdMap. */
var B48 = (function(){
  var EU = {"United Kingdom":1, "France":1, "Denmark":1, "Germany":1, "Netherlands":1, "Luxembourg":1, "Spain":1, "Sweden":1};
  var DEF = [
    {id:"egypt", name:"Egypt", place:"Giza, Egypt", test:function(v){ return v[5] === "Egypt"; }},
    {id:"europe", name:"Europe", place:"Europe", test:function(v){ return !!EU[v[5]]; }},
    {id:"canada", name:"Canada", place:"Canada", test:function(v){ return v[5] === "Canada"; }},
    {id:"jamaica", name:"Jamaica", place:"Montego Bay, Jamaica", test:function(v){ return v[5] === "Jamaica"; }},
    {id:"hawaii", name:"Hawaii", place:"Honolulu, Hawaii", test:function(v){ return v[5] === "United States" && v[2] === "HI"; }},
    {id:"alaska", name:"Alaska", place:"Anchorage, Alaska", test:function(v){ return v[5] === "United States" && v[2] === "AK"; }}
  ];
  var regions = DEF.map(function(d){
    var r = {id:d.id, name:d.name, place:d.place, n:0, y0:9999, y1:0, pts:{}, countries:{}, venues:{}};
    D.S.forEach(function(s){
      var v = D.V[s[1]];
      if (!d.test(v)) return;
      var y = +s[0].slice(0, 4);
      r.n++; r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y);
      r.pts[s[1]] = [v[3], v[4]]; r.countries[v[5]] = 1; r.venues[s[1]] = (r.venues[s[1]] || 0) + 1;
    });
    r.pts = Object.keys(r.pts).map(function(k){ return r.pts[k]; });
    r.nCountries = Object.keys(r.countries).length;
    r.years = r.y0 === r.y1 ? String(r.y0) : r.y0 + "\u2013" + String(r.y1).slice(2);
    r.shows = r.n + " show" + (r.n === 1 ? "" : "s");
    return r;
  });
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function pads(map){
    var o = {paddingTopLeft: [54, 20], paddingBottomRight: [20, 20], maxZoom: 6};
    var rp = document.getElementById("reach"), rr = rp && !rp.hidden && rp.getBoundingClientRect();
    if (rr && rr.width && map.getSize().x > 600) o.paddingBottomRight = [Math.round(map.getContainer().getBoundingClientRect().right - rr.left) + 20, 20];
    return o;
  }
  function fly(id){
    var map = window.__gdMap; if (!map) return;
    if (id === "home") {
      var z = map.getSize().x < 600 ? 3 : 4;
      return reduce ? map.setView([39.5, -98], z) : map.flyTo([39.5, -98], z, {duration: .9});
    }
    var r = regions.filter(function(x){ return x.id === id; })[0];
    if (!r || !r.pts.length) return;
    var b = L.latLngBounds(r.pts), o = pads(map);
    if (r.pts.length > 1) b = b.pad(.1);
    if (reduce) return map.fitBounds(b, o);
    o.duration = .9;
    return map.flyToBounds(b, o);
  }
  function toMap(){
    var el = document.getElementById("map"), r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({block: "center", behavior: reduce ? "auto" : "smooth"});
  }
  function total(){ return regions.reduce(function(a, r){ return a + r.n; }, 0); }
  return {regions: regions, fly: fly, toMap: toMap, total: total};
})();
