/*
 * Placeholder show poster generator.
 * Original artwork drawn for this project, dedicated to the public domain under CC0 1.0
 * (https://creativecommons.org/publicdomain/zero/1.0/). Reserved use: show cards only.
 *
 * placeholderPoster({id, date, venue, place}) returns one SVG string. The same id always gives the
 * same poster: FNV-1a 32-bit over the id seeds a mulberry32 PRNG that is drawn in a fixed order.
 * build_page.py inlines this file into docs/index.html. From a shell:
 *   node src/placeholder-poster.js 1977-05-08_0 1977-05-08 "Barton Hall" "Ithaca, NY" > poster.svg
 */
function placeholderPoster(show) {
  var RED = "#d10f2f", BLUE = "#1740d6", FONT = "'Helvetica Neue',Arial,Helvetica,sans-serif";
  var X0 = 36, Y0 = 112, W = 528, H = 330;

  function fnv1a(s) {
    var h = 0x811c9dc5, i, b, bytes = unescape(encodeURIComponent(s));
    for (i = 0; i < bytes.length; i++) { b = bytes.charCodeAt(i); h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function n1(x) { return Math.round(x * 10) / 10; }

  var rnd = mulberry32(fnv1a(show.id));
  function between(a, b) { return a + (b - a) * rnd(); }
  function int(a, b) { return Math.floor(between(a, b + 1)); }

  // 1. which color takes the arcs and which the dots
  var swap = rnd() < 0.5, arcColor = swap ? RED : BLUE, dotColor = swap ? BLUE : RED;
  // 2. arc anchor: one of eight spots in the window, with a little jitter
  var anchors = [[0.25, 0.3], [0.5, 0.28], [0.75, 0.3], [0.22, 0.7], [0.5, 0.72], [0.78, 0.7], [0.14, 0.5], [0.86, 0.5]];
  var an = anchors[int(0, 7)];
  var ax = X0 + W * (an[0] + between(-0.04, 0.04)), ay = Y0 + H * (an[1] + between(-0.04, 0.04));
  // 3. rings: count, gap, inner radius, stroke, start angle, sweep
  var rings = int(8, 12), gap = between(21, 27), r0 = between(24, 36), sw = between(6, 9);
  var a0 = between(0, Math.PI * 2), sweep = between(5.2, 5.7), turn = between(0.45, 0.75);
  // 4. dot pitch and the fade point, opposite the arc anchor
  var pitch = int(13, 19), fx = X0 + W - (ax - X0) + between(-30, 30), fy = Y0 + H - (ay - Y0) + between(-20, 20);
  // 5. bars: count and direction
  var nb = int(12, 16), dir = rnd() < 0.5 ? 1 : -1;
  // 6. misregistration of the dot layer
  var mx = between(1.5, 4.5) * (rnd() < 0.5 ? -1 : 1), my = between(1.5, 4.5) * (rnd() < 0.5 ? -1 : 1);
  // 7. bar heights and widths
  var bars = [], k;
  for (k = 0; k < nb; k++) bars.push([between(18, 48), between(16, 25)]);

  var dots = "", row = 0, y, x, d, r, rmax = pitch * 0.45, dmax = 430, rowH = pitch * 0.866;
  for (y = Y0 + pitch / 2; y < Y0 + H + pitch; y += rowH, row++) {
    for (x = X0 + pitch / 2 + (row % 2 ? pitch / 2 : 0); x < X0 + W + pitch; x += pitch) {
      d = Math.sqrt((x - fx) * (x - fx) + (y - fy) * (y - fy));
      r = rmax * (1 - 0.88 * Math.min(d / dmax, 1));
      if (r >= 0.9) dots += '<circle cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(r) + '"/>';
    }
  }

  var arcs = "";
  for (k = 0; k < rings; k++) {
    var rr = r0 + k * gap, s = a0 + k * turn, e = s + sweep;
    arcs += '<path d="M' + n1(ax + rr * Math.cos(s)) + " " + n1(ay + rr * Math.sin(s)) + "A" + n1(rr) + " " + n1(rr) + " 0 1 1 " +
      n1(ax + rr * Math.cos(e)) + " " + n1(ay + rr * Math.sin(e)) + '"/>';
  }

  var barSvg = "", step = (W - 16) / nb, bx;
  for (k = 0; k < nb; k++) {
    var b = bars[dir > 0 ? k : nb - 1 - k], bw = Math.min(b[1], step - 6);
    bx = X0 + 8 + k * step + (step - bw) / 2;
    barSvg += '<rect x="' + n1(bx) + '" y="' + n1(Y0 + H - b[0]) + '" width="' + n1(bw) + '" height="' + n1(b[0]) + '"/>';
  }

  function fit(text, size, weight, spacing, maxW) {
    var len = text.length, per = (weight >= 700 ? 0.68 : 0.62) * size + spacing, natural = len * per, fs = size, tl = "";
    if (natural > maxW) {
      fs = Math.max(size * maxW / natural, size * 0.62);
      if (len * ((weight >= 700 ? 0.68 : 0.62) * fs + spacing) > maxW) tl = ' textLength="' + maxW + '" lengthAdjust="spacingAndGlyphs"';
    }
    return {fs: n1(fs), tl: tl, sp: spacing};
  }
  var venue = String(show.venue).toUpperCase(), place = String(show.place).toUpperCase();
  var fv = fit(venue, 36, 700, 0, 520), fp = fit(place, 28, 500, 4, 520);
  var label = "Placeholder poster, not the original: " + show.date + ", " + show.venue + ", " + show.place + ". No openly licensed poster on file.";
  var F = " font-family=\"" + FONT + "\"";

  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" role="img" aria-label="' + esc(label) + '">' +
    '<rect width="600" height="800" fill="#fff"/>' +
    '<rect x="14" y="14" width="572" height="772" fill="none" stroke="#000" stroke-width="8"/>' +
    '<rect x="26" y="26" width="548" height="748" fill="none" stroke="#000" stroke-width="2"/>' +
    '<rect x="36" y="38" width="528" height="58" fill="#000"/>' +
    '<text x="300" y="78"' + F + ' font-size="30" font-weight="700" letter-spacing="9" text-anchor="middle" fill="#fff">LIVE IN CONCERT</text>' +
    '<clipPath id="ppWin"><rect x="' + X0 + '" y="' + Y0 + '" width="' + W + '" height="' + H + '"/></clipPath>' +
    '<g clip-path="url(#ppWin)">' +
    '<g fill="' + dotColor + '" transform="translate(' + n1(mx) + " " + n1(my) + ')">' + dots + '</g>' +
    '<g fill="none" stroke="' + arcColor + '" stroke-width="' + n1(sw) + '">' + arcs + '</g>' +
    '<g fill="#000">' + barSvg + '</g></g>' +
    '<rect x="' + X0 + '" y="' + Y0 + '" width="' + W + '" height="' + H + '" fill="none" stroke="#000" stroke-width="4"/>' +
    '<text x="300" y="534"' + F + ' font-size="76" font-weight="800" text-anchor="middle" fill="#000">' + esc(show.date) + '</text>' +
    '<rect x="36" y="556" width="528" height="7" fill="' + RED + '" transform="translate(1.5 1.6)"/>' +
    '<rect x="36" y="556" width="528" height="7" fill="' + BLUE + '" transform="translate(-1.5 -1.6)"/>' +
    '<rect x="36" y="556" width="528" height="2" fill="#000"/>' +
    '<text x="300" y="618"' + F + ' font-size="' + fv.fs + '" font-weight="700" text-anchor="middle" fill="#000"' + fv.tl + '>' + esc(venue) + '</text>' +
    '<text x="300" y="664"' + F + ' font-size="' + fp.fs + '" font-weight="500" letter-spacing="4" text-anchor="middle" fill="#000"' + fp.tl + '>' + esc(place) + '</text>' +
    '<rect x="36" y="702" width="528" height="2" fill="#000"/>' +
    '<text x="300" y="736"' + F + ' font-size="17" text-anchor="middle" fill="#000">No openly licensed poster on file.</text>' +
    '<text x="300" y="758"' + F + ' font-size="12" letter-spacing="2" text-anchor="middle" fill="#000">' + esc(show.id) + '</text>' +
    '</svg>';
}
if (typeof module !== "undefined" && module.exports && typeof require !== "undefined" && require.main === module) {
  var a = process.argv;
  process.stdout.write('<?xml version="1.0" encoding="UTF-8"?>\n<!-- Placeholder show poster. Original artwork, CC0 1.0. Reserved use: show cards only. -->\n' +
    placeholderPoster({id: a[2], date: a[3], venue: a[4], place: a[5]}) + "\n");
}
