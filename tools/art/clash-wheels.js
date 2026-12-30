// The wheels of Clash Monster, put into the 3D game's web/car3d.js by tools/art/trucks.mjs. Our own all-terrain tread and our own rim:
// five forked spokes, a machined face; the caged one with a ring of bolts round the edge. Sizes come from the tyre in own-trucks.json.
//--tread
{ const n2 = Math.round(Ro * G.TAU / .082), p2 = G.TAU / n2, d2 = Ro * p2, h = Ro - Rb, h2 = h * .94;
  for (let i = 0; i < n2; i++) { const a = i * p2, L = i % 2; for (const e of [-1, 1]) { const b = a + (e > 0 ? p2 * .5 : 0);
    chunk(w * .33, h, d2 * .62, e * w * .18, b, e * .50, 'rubber', Rb, 0, .93); chunk(w * .25, h, d2 * .66, e * w * .50, b + p2 * .45, e * -.38, 'rubber', Rb, 0, .93);
    chunk(w * .37, h2, d2 * .34, e * w * .79, b - p2 * .22, e * .05, 'rubber', Rb - .003, e * -.04, .93); chunk(w * (L ? .40 : .33), h2, d2 * .34, e * w * (L ? .80 : .77), b + p2 * .20, e * .05, 'rubber', Rb - .003, e * -.04, .93);
    chunk(.013, H * (L ? .26 : .15), d2 * .32, e * w * .930, b - p2 * .22, 0, 'rubber', Rb - H * (L ? .265 : .16), e * -.16, .9); chunk(.011, H * (L ? .13 : .21), d2 * .30, e * w * .932, b + p2 * .20, 0, 'rubber', Rb - H * (L ? .14 : .22), e * -.16, .9); } } }
//--rim
const w = Ws / 2 * .80, R = r0, ring = !!T.bead, f = o * w; if (sp.at) {
  add(G.lathe([[R * 1.09, -w], [R * 1.10, -w + .012], [R * .97, -w + .03], [R * .93, -w + .07], [R * .90, 0], [R * .93, w * .45], [R * .955, w - .016], [R * 1.05, w - .004]], 64), 'gloss', 0, 0, 0, 0, 0, o > 0 ? -HP : HP);
  if (ring) { add(G.lathe([[R * .925, w - .016], [R * .945, w + .006], [R * 1.095, w + .009], [R * 1.125, w - .006], [R * 1.12, w - .022]], 64).soft(30), 'satin', 0, 0, 0, 0, 0, o > 0 ? -HP : HP); for (let i = 0; i < 20; i++) { const a = i / 20 * G.TAU; cyl(.0085, .0085, .012, 'chrome', f + o * .012, Math.cos(a) * R * 1.03, Math.sin(a) * R * 1.03, 0, 0, HP, 6); } }
  else add(G.lathe([[R * .930, w - .014], [R * .950, w + .002], [R * 1.055, w + .006], [R * 1.115, w - .004], [R * 1.11, w - .022]], 64).soft(30), 'alloy', 0, 0, 0, 0, 0, o > 0 ? -HP : HP);
  const d = o * (w - .050); for (let i = 0; i < 5; i++) for (const k of [-1, 1]) { const a = i / 5 * G.TAU;
    const arm = (half, out, mat) => { const b = G.sheet((u, v) => { const t = u * G.TAU, c = Math.cos(t), s = Math.sin(t), y = .052 + (R * .950 - .052) * v, mid = k * (.013 + .058 * v ** 1.4); return [d + o * (.030 * v * v + out) + o * Math.sign(c) * Math.abs(c) ** .5 * .014, y, mid + Math.sign(s) * Math.abs(s) ** .5 * half * (1.05 - .25 * v)]; }, 12, 9, o < 0); b.rotateX(a); add(b.soft(40), mat); };
    arm(.0255, 0, 'gloss'); arm(.0150, .0035, 'alloy'); }
  cyl(.078, .084, .050, 'gloss', d, 0, 0, 0, 0, HP, 36); for (let i = 0; i < 5; i++) { const a = (i + .5) / 5 * G.TAU; cyl(.0125, .0125, .026, 'chrome', d + o * .030, Math.cos(a) * .0635, Math.sin(a) * .0635, 0, 0, HP, 6); } cyl(.036, .040, .034, 'trim', d + o * .034, 0, 0, 0, 0, HP, 24); cyl(.027, .027, .006, 'orange', d + o * .053, 0, 0, 0, 0, HP, 24);
} else 
