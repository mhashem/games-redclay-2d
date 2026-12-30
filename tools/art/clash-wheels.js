// The wheels of Clash Monster, put into the 3D game's web/car3d.js by tools/art/trucks.mjs. Two treads and two rims of our own. Sizes come
// from the tyre in own-trucks.json. Hard top: an all-terrain tread, stepped lugs over the shoulder, five forked spokes with a machined face
// inside a black ring with bolts. Caged: a mud tread, long and short bars with wide gaps, six broad spokes inside a bright beadlock ring.
//--tread
{ const mud = !!sp.open, n2 = mud ? 26 : 40, p2 = G.TAU / n2, d2 = Ro * p2, h = Ro - Rb, side0 = w * .925;
  // Both shoulders in step and the middle of the tread a little lower, so the gaps between the lugs stay open in the outline, as they do to the eye
  /** A lug on the side wall: a block with slanted flanks that catch the light, from the tread edge down. */
  const lug = (e, a, deep, d, out, top) => chunk(H * deep, out, d, e * side0, a, 0, top ? 'lugtop' : 'lug', Rb + .004 - H * deep / 2, -e * HP, .74);
  for (const e of [-1, 1]) add(G.lathe([[Rb - H * (mud ? .50 : .36), e * (w * .985 + .0008)], [Rb - H * .20, e * (w * .945 + .0025)], [Rb - .006, e * (w * .890 + .0030)]].map(q => [q[0], -q[1]]), 96), 'dust', 0, 0, 0, 0, 0, HP); // dry earth that stays between the lugs
  for (let i = 0; i < n2; i++) { const a = i * p2, L = i % 2; for (const e of [-1, 1]) {
    if (mud) {
      chunk(w * .46, h * .62, d2 * .44, e * w * .24, a + p2 * .1, e * .34, 'rubber', Rb, 0, .90); chunk(w * .30, h * .62, d2 * .36, e * w * .52, a + p2 * .5, e * -.30, 'rubber', Rb, 0, .90);
      chunk(w * (L ? .46 : .38), h, d2 * .62, e * w * (L ? .80 : .76), a, e * .04, 'lug', Rb - .003, e * -.03, .88); lug(e, a, L ? .37 : .27, d2 * .62, .021); lug(e, a, L ? .21 : .16, d2 * .54, .029, true);
      chunk(H * .10, .010, d2 * .16, e * side0, a + p2 * .5, 0, 'lug', Rb - H * .12, -e * HP, .6); // stone ejector between the bars
    } else {
      chunk(w * .33, h * .72, d2 * .74, e * w * .18, a, e * .50, 'rubber', Rb, 0, .94); chunk(w * .25, h * .72, d2 * .72, e * w * .50, a + p2 * .45, e * -.38, 'rubber', Rb, 0, .94);
      chunk(w * (L ? .40 : .34), h, d2 * .64, e * w * (L ? .81 : .78), a, e * .05, 'lug', Rb - .003, e * -.03, .90); lug(e, a, L ? .34 : .23, d2 * .62, .016); lug(e, a + (L ? .10 : -.10) * p2, L ? .17 : .13, d2 * .40, .023, true);
    } } }
  for (const k of mud ? [.36, .48] : [.52]) add(G.torus(r0 + H * k, .0032, 6, 96), 'rubber', side * w * .985, 0, 0, 0, HP); // fine rings that frame the lettering
}
//--rim
const w = Ws / 2 * .80, R = r0, f = o * w; if (sp.at) { const mud = !!sp.open, face = o > 0 ? -HP : HP;
  add(G.lathe([[R * 1.09, -w], [R * 1.10, -w + .012], [R * .97, -w + .03], [R * .93, -w + .07], [R * .90, 0], [R * .93, w * .45], [R * .955, w - .016], [R * 1.05, w - .004]], 64), 'gloss', 0, 0, 0, 0, 0, face);
  if (mud) { // beadlock: a thick bright ring, scalloped between its bolts
    add(G.lathe([[R * .905, w - .020], [R * .925, w + .010], [R * .965, w + .018], [R * 1.085, w + .018], [R * 1.13, w + .004], [R * 1.125, w - .020]], 72).soft(24), 'raw', 0, 0, 0, 0, 0, face);
    for (let i = 0; i < 24; i++) { const a = i / 24 * G.TAU, y = Math.cos(a), z = Math.sin(a); cyl(.0072, .0072, .012, 'frame', f + o * .022, y * R * 1.030, z * R * 1.030, 0, 0, HP, 6); }
    const d = o * (w - .040); for (let i = 0; i < 6; i++) { const a = i / 6 * G.TAU; const arm = (half, out, y0, y1, mat, deep) => { const b = G.sheet((u, v) => { const t = u * G.TAU, c = Math.cos(t), s = Math.sin(t), y = y0 + (y1 - y0) * v; return [d + o * (.026 * v * v + out) + o * Math.sign(c) * Math.abs(c) ** .4 * deep, y, Math.sign(s) * Math.abs(s) ** .4 * half * (1.30 - 1.05 * v * (1 - v) * 2.4)]; }, 14, 10, o < 0); b.rotateX(a); add(b.soft(40), mat); }; arm(.036, 0, .060, R * .935, 'rim', .017); arm(.0135, .0165, .098, R * .84, 'raw', .0035); }
    cyl(.094, .102, .050, 'rim', d, 0, 0, 0, 0, HP, 40); for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * G.TAU; cyl(.0120, .0120, .028, 'chrome', d + o * .032, Math.cos(a) * .0765, Math.sin(a) * .0765, 0, 0, HP, 6); } cyl(.050, .054, .060, 'satin', d + o * .040, 0, 0, 0, 0, HP, 30); cyl(.036, .044, .018, 'bead', d + o * .076, 0, 0, 0, 0, HP, 30); cyl(.012, .020, .012, 'orange', d + o * .088, 0, 0, 0, 0, HP, 16); // hub with its locking dial
  } else {
    add(G.lathe([[R * .915, w - .018], [R * .935, w + .008], [R * 1.085, w + .012], [R * 1.13, w - .004], [R * 1.125, w - .022]], 72).soft(26), 'gloss', 0, 0, 0, 0, 0, face); add(G.torus(R * .930, .0042, 8, 72), 'alloy', f + o * .007, 0, 0, 0, HP);
    for (let i = 0; i < 18; i++) { const a = i / 18 * G.TAU; cyl(.0125, .0125, .004, 'frame', f + o * .0125, Math.cos(a) * R * 1.022, Math.sin(a) * R * 1.022, 0, 0, HP, 16); cyl(.0092, .0092, .010, 'chrome', f + o * .015, Math.cos(a) * R * 1.022, Math.sin(a) * R * 1.022, 0, 0, HP, 6); }
    const d = o * (w - .046); for (let i = 0; i < 5; i++) for (const k of [-1, 1]) { const a = i / 5 * G.TAU, arm = (half, out, y0, y1, mat, deep) => { const b = G.sheet((u, v) => { const t = u * G.TAU, c = Math.cos(t), s = Math.sin(t), y = y0 + (y1 - y0) * v, q = (y - .05) / (R * .945 - .05), mid = k * (.014 + .062 * q); return [d + o * (.034 * q * q + out) + o * Math.sign(c) * Math.abs(c) ** .4 * deep, y, mid + Math.sign(s) * Math.abs(s) ** .4 * half * (1.0 + .15 * Math.abs(q - .4))]; }, 14, 10, o < 0); b.rotateX(a); add(b.soft(40), mat); }; arm(.0225, 0, .050, R * .945, 'gloss', .016); arm(.0145, .0155, .088, R * .925, 'alloy', .003); }
    cyl(.084, .090, .046, 'gloss', d, 0, 0, 0, 0, HP, 40); for (let i = 0; i < 5; i++) { const a = (i + .5) / 5 * G.TAU; cyl(.0135, .0135, .026, 'chrome', d + o * .028, Math.cos(a) * .0635, Math.sin(a) * .0635, 0, 0, HP, 6); } cyl(.037, .040, .030, 'gloss', d + o * .030, 0, 0, 0, 0, HP, 30); add(G.torus(.030, .0022, 6, 30), 'alloy', d + o * .046, 0, 0, 0, HP); cyl(.012, .012, .004, 'orange', d + o * .046, 0, 0, 0, 0, HP, 16);
  }
} else 
