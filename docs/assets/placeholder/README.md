# Placeholder show poster

Original artwork, released under CC0 1.0 (see `LICENSE.txt`). Drawn for this project as a letterpress gig-poster layout in the page's black, red and blue. It is not traced from, or based on, any band art, logo or poster, and avoids Steal Your Face, split red and blue circles, bolts, skulls, roses and bears.

- **Generator:** `src/placeholder-poster.js` (inlined into `docs/index.html` by `src/build_page.py`). `placeholderPoster({id, date, venue, place})` returns one SVG. No image files are stored for the shows; each poster is drawn in the browser when a show card opens.
- **Sample:** `placeholder-poster-1977-05-08_0.svg` is the output for `show_id` `1977-05-08_0`, made with `node src/placeholder-poster.js 1977-05-08_0 1977-05-08 "Barton Hall" "Ithaca, NY"`.
- **Seeding:** the `show_id` is hashed with FNV-1a (32 bit) and seeds a mulberry32 random generator, drawn in a fixed order: color roles, arc anchor, ring settings, dot pitch and fade point, bars, misregistration, bar sizes. The same id always gives the same poster.
- **Text:** live SVG text in the page's font stack (no font files are embedded). Long venue names are shrunk or squeezed to fit.
- **Accessibility:** the SVG has `role="img"` and an `aria-label` that says it is a placeholder and gives the date, venue and place.
- **Author:** drawn for this project; the layout was reviewed and approved by the project owner. The CC0 dedication applies to the generator and everything it draws.

## Reserved use

The placeholder appears only on show cards. Do not reuse it as the favicon, social preview image, section divider, loading state, landmark icon, or anywhere else on the site.
