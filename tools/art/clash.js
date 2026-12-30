// Clash Monster: our own open-air 4x4, drawn from measurements with the tools of the 3D game (its web/car3d.js and web/bodies.js).
// tools/art/trucks.mjs puts this text into the 3D game's page before it takes the photographs. Metres; x right, y up from the zero of
// src/data/own-trucks.json, z towards the back, middle between the axles. Published lengths are kept to the centimetre; every shape is ours:
// slab-sided wings, a closed nose with one band of light, square wheel arches with round shoulders, hidden hinges.
// `sp.open`: roof off, half doors, a roll cage of tubes, 35-inch tyres.
function clash() {
  const open = sp.open, FW = -sp.wheelbase / 2, RW = -FW, FRONT = FW - .7416, BACK = RW + sp.over, NOSE = -1.955, TAIL = 2.185, SILL = -.205, BELT = .555, HOOD = .605, ROOF = 1.267, WB = -.735, WT = -.335, RB = 2.135, WY = -.20;
  const HW = .80, OUT = sp.half[0], WS = .772, HD = .700, RT = ROOF - .05, A0 = -.575, B0 = .375, C0 = 1.165;
  // ---- Side: one flat sheet from nose to tail, cut out for the wheels by square arches with round shoulders ----
  const AR = .592, cut = d => { d = Math.abs(d) / AR; return d < 1 ? .548 * (1 - d ** 4.2) ** (1 / 3.4) : -9; };
  const arch = z => { let y = SILL + .055 * smooth(RW + .5, TAIL, z); for (const c of [FW, RW]) y = Math.max(y, WY + cut(z - c)); return y; };
  // Half doors dip in the middle; whole doors go up to the belt
  const door = z => { if (!open) return BELT; const f = (a, b) => smooth(a + .03, a + .20, z) * (1 - smooth(b - .15, b - .03, z)); return BELT - .215 * Math.max(f(A0, B0), f(B0, C0)); };
  const top = z => z < WB ? HOOD - .035 * smooth(WB - .4, NOSE, z) - .05 * smooth(NOSE + .07, NOSE, z) : z < WB + .09 ? HOOD + (BELT - HOOD) * smooth(WB, WB + .09, z) : door(z);
  const wide = (z, y) => HW - .028 * smooth(NOSE + .55, NOSE, z) - .012 * smooth(TAIL - .4, TAIL, z) - .040 * smooth(.04, SILL, y) - .030 * smooth(top(z) - .055, top(z) + .002, y) ** 2
    + .010 * smooth(.300, .315, y) * (1 - smooth(.455, .475, y)) * smooth(-1.80, -1.76, z) * (1 - smooth(2.06, 2.10, z)); // a raised band along the whole side
  const lines = [[A0, SILL], [B0, SILL], [C0, .30]], groove = (z, y) => { let g = 0; for (const [s, low] of lines) if (y > low) g = Math.max(g, 1 - smooth(.0025, .0062, Math.abs(z - s))); return g; };
  const zs = []; for (let z = NOSE; z < TAIL;) { zs.push(z); let n = 9; for (const c of [FW, RW]) n = Math.min(n, Math.abs(Math.abs(z - c) - AR)); z += n < .02 ? .003 : n < .12 ? .010 : open && z > A0 && z < C0 ? .009 : .03; } zs.push(FW + AR - 1e-5, RW - AR + 1e-5, RW + AR - 1e-5); for (const [s] of lines) zs.push(s - .0066, s - .0027, s, s + .0027, s + .0066); zs.push(TAIL); zs.sort((a, b) => a - b);
  for (const e of [-1, 1]) {
    const ROWS = 84, row = (z, v) => Math.min(top(z), Math.max(arch(z), SILL + (HOOD - SILL) * v)); // rows at fixed heights, so the pressed band stays straight
    sheet((u, v) => { const z = zs[Math.round(u * (zs.length - 1))], y = row(z, v); return [e * (wide(z, y) - .012 * groove(z, y)), y, z]; }, zs.length - 1, ROWS, 'paint', e > 0, (u, v) => { const z = zs[Math.round(u * (zs.length - 1))]; return 1 - .9 * groove(z, row(z, v)); });
    // Black mouldings bolted over the arches, as wide as the tyres stand out
    for (const c of [FW, RW]) {
      const front = c === FW, N = 60, P = [], lim = front ? (NOSE + .012 - c) / AR : -1, turn = q => { const a = Math.PI * q, k = Math.cos(a), d = -Math.sign(k) * Math.abs(k) ** .52; return [d * AR, .548 * (1 - Math.abs(d) ** 4.2) ** (1 / 3.4)]; };
      for (let i = 0; i <= N; i++) { const p = turn(i / N); if (p[0] / AR >= lim) P.push(p); } if (!front) P.unshift([-AR, -.02]); P.push([AR, -.02]);
      const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const n = i => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [-dy / l, dx / l]; };
      const F = OUT - HW, prof = [[.092, -.004], [.088, F * .30], [.072, F * .82], [.058, F * .97], [.020, F], [.002, F - .008], [-.004, F - .04], [.004, -.10]];
      sheet((u, v) => { const i = Math.round(u * (P.length - 1)), [dr, o] = prof[Math.round(v * (prof.length - 1))], [nz, ny] = n(i); return [e * (HW + o), WY + P[i][1] + ny * dr, c + P[i][0] + nz * dr]; }, P.length - 1, prof.length - 1, 'trim', e > 0);
      for (const q of [.10, .24, .38, .50, .62, .76, .90]) { const l = q * L[L.length - 1]; let i = L.findIndex(x => x >= l); if (i < 1) i = 1; const k = (l - L[i - 1]) / (L[i] - L[i - 1] || 1), [nz, ny] = n(i); cyl(.0095, .0095, .012, 'steel', e * (HW + F * .90), WY + P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k + ny * .064, c + P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k + nz * .064, 0, 0, HP, 6); }
      box(.02, .52, 1.1, 'seam', e * .42, .13, c, 0, 0, 0, 0); // the dark inside of the arch
    }
    // Lamps on the wing, vent behind the front wheel, our name, handles, fuel door
    box(.012, .028, .15, 'amber', e * (HW - .010), .505, -1.80, 0, 0, 0, .006); box(.012, .028, .11, 'red', e * (HW - .006), .505, 2.10, 0, 0, 0, .006);
    for (let k = 0; k < 4; k++) box(.016, .085, .016, 'gloss', e * (HW + .010), .385, -.875 + k * .040, .30, 0, 0, .004); label('clash', e * (HW + .003), .165, -.12, .50, .094, e * HP);
    for (const z of [B0 - .16, open ? .56 : C0 - .16]) { const y = open ? .275 : .455; box(.010, .058, .20, 'seam', e * (wide(z, y) + .001), y, z, 0, 0, 0, .010); box(.030, .030, .175, 'gloss', e * (wide(z, y) + .020), y + .004, z, 0, 0, 0, .010); }
    if (e > 0) { box(.008, .17, .17, 'seam', e * (wide(1.98, .40) + .001), .175, 2.03, 0, 0, 0, .026); box(.012, .160, .160, 'gloss', e * (wide(1.98, .40) + .002), .175, 2.03, 0, 0, 0, .026); cyl(.012, .012, .014, 'steel', e * (HW + .008), .175, 1.975, 0, 0, HP, 8); }
    // Rock rail: a square tube under the sill and a round one outside it
    { const a = FW + .66, b = RW - .64, y = SILL - .030; box(.075, .085, b - a, 'frame', e * (HW - .045), y, (a + b) / 2, 0, 0, 0, .014); tube([[e * (HW - .03), y, a + .03], [e * (HW + .070), y + .014, a + .13], [e * (HW + .078), y + .016, (a + b) / 2], [e * (HW + .070), y + .014, b - .13], [e * (HW - .03), y, b - .03]], .025, 'frame', 40); for (let k = 0; k < 5; k++) { const z = a + .25 + (b - a - .5) * k / 4; rod([e * (HW - .02), y, z], [e * (HW + .072), y + .014, z], .014, 'frame'); } }
    // Mirror
    { const x = HW + .13, z = WB + .22, y = BELT + .155; loft([[-.105, .06, .042], [-.085, .092, .060], [.06, .096, .064], [.085, .085, .054], [.100, .05, .03]].map(r => [y + r[0], r[1], r[2], e * x, z, 5]), 22, 'gloss'); box(.15, .15, .008, 'mirror', e * x, y - .01, z + .064, 0, e * -.12, 0, .003); rod([e * (HW - .06), BELT + .03, z - .01], [e * (x - .02), y - .08, z], .020, 'trim'); }
  }
  // ---- Bonnet, a pressed centre with two air slots, and pins ----
  sheet((u, v) => { const x = u * 2 - 1, a = Math.abs(x), z = NOSE + .012 + (WB + .02 - NOSE) * v, w = wide(z, HOOD - .1) - .03; return [x * w, top(z) + .004 + .016 * (1 - a ** 4) + .026 * smooth(.62, .54, a) * smooth(.12, .24, v) * (1 - smooth(.90, .98, v)) - .03 * (1 - smooth(0, .05, v)), z]; }, 40, 40, 'paint', true);
  for (const e of [-1, 1]) { box(.13, .010, .30, 'gloss', e * .26, HOOD + .040, -1.15, -.02, 0, 0, .004); rod([e * (HW - .045), HOOD - .015, -1.62], [e * (HW - .045), HOOD + .020, -1.62], .016, 'steel', 10); box(.03, .012, .07, 'trim', e * (HW - .045), HOOD + .012, -1.62, 0, 0, 0, .004); }
  box(1.50, .035, .15, 'trim', 0, HOOD + .004, WB + .015, .08, 0, 0, .01);
  // ---- Nose: closed, upright, one band of light across it, air taken in below ----
  sheet((u, v) => { const x = u * 2 - 1, y = .10 + (top(NOSE) - .10) * v; return [x * wide(NOSE, y), y, NOSE + .004 + .010 * Math.abs(x) ** 6]; }, 30, 14, 'paint', false); box(1.44, .150, .040, 'gloss', 0, .425, NOSE - .010, 0, 0, 0, .030); box(1.30, .020, .02, 'drl', 0, .425, NOSE - .032, 0, 0, 0, .008);
  for (const e of [-1, 1]) for (const k of [0, 1]) box(.095, .075, .03, 'lamp', e * (.62 - k * .115), .425, NOSE - .028, 0, 0, 0, .018); box(1.10, .115, .03, 'seam', 0, .235, NOSE - .006, 0, 0, 0, .012); for (let k = -2; k <= 2; k++) box(1.08, .008, .02, 'trim', 0, .235 + k * .022, NOSE - .020, 0, 0, 0, .003);
  // ---- Front bumper: folded steel, winch in the middle, two red-orange loops. Its lower edge gives the published approach angle ----
  { const y = .055, z = FRONT + .125; box(1.02, .215, .245, 'frame', 0, y + .003, z, 0, 0, 0, .016); for (const e of [-1, 1]) { box(.36, .170, .215, 'frame', e * .66, y + .030, z + .060, 0, e * -.30, 0, .016); box(.12, .05, .016, 'lamp', e * .68, y + .04, z - .062, 0, e * -.30, 0, .012); box(.052, .145, .17, 'frame', e * .43, y + .150, z + .045, 0, 0, 0, .010); tube([[e * .43, y + .08, z - .02], [e * .43, y + .21, z - .025], [e * .43, y + .225, z + .06], [e * .43, y + .12, z + .12]], .017, 'orange', 26); shackleLike(e * .30, y - .045, FRONT + .030); }
    cyl(.052, .052, .34, 'rope', 0, y + .150, z + .02, 0, 0, HP, 20); for (const e of [-1, 1]) cyl(.070, .070, .10, 'trim', e * .235, y + .150, z + .02, 0, 0, HP, 20); box(.26, .07, .018, 'satin', 0, y + .02, FRONT + .010, 0, 0, 0, .010);
    box(1.0, .012, .42, 'steel', 0, -.055, FW - .26, .20, 0, 0, .004); }
  function shackleLike(x, y, z) { box(.03, .075, .05, 'frame', x, y, z + .012, 0, 0, 0, .006); }
  // ---- Windscreen: a frame that stands almost upright ----
  const gx = y => WS - (WS - HD) * Math.max(0, (y - BELT) / (RT - BELT)), at = (y, z0, z1) => z0 + (z1 - z0) * (y - BELT) / (RT - BELT);
  const post = (z0, z1, d, w, mat, y0 = BELT - .02, y1 = RT) => { for (const e of [-1, 1]) sheet((u, v) => { const y = y0 + (y1 - y0) * v, z = at(y, z0, z1), q = [[-.5, -.75], [-.5, .45], [.5, .45], [.5, -.75], [-.5, -.75]][Math.round(u * 4)]; return [e * (gx(y) + q[1] * w), y, z + q[0] * d]; }, 4, 8, mat, e > 0); };
  post(WB + .055, WT, .075, .060, 'paint'); box(HD * 2 + .02, .070, .075, 'paint', 0, RT - .008, WT + .004, 0, 0, 0, .014); box(WS * 2, .05, .07, 'paint', 0, BELT + .03, WB + .06, 0, 0, 0, .012);
  sheet((u, v) => { const x = u * 2 - 1, y = BELT + .03 + (RT - .03 - BELT) * v; return [x * (gx(y) - .02), y, at(y, WB + .06, WT) - .025 * (1 - x * x)]; }, 16, 6, 'screen', false); for (const x of [-.52, .08]) rod([x, BELT + .055, WB + .045], [x + .46, BELT + .10, WB + .060], .007, 'seam', 6);
  if (!open) {
    // ---- Hard top: three black posts, deep windows, a roof with four ribs, drip rail ----
    post(B0 - .015, B0 + .005, .085, .035, 'gloss'); post(C0 + .005, C0 + .005, .085, .035, 'gloss');
    for (const e of [-1, 1]) { // the rear quarter is one shell with a window cut in it
      const q0 = C0 + .045, w = [1.300, 2.000, BELT + .125, RT - .085], Z = [q0, 1.26, 1.285, 1.300, 1.325, 1.60, 1.975, 2.000, 2.015, 2.06, TAIL - .012], Y = [BELT - .01, BELT + .09, w[2] - .015, w[2], w[2] + .02, .9, w[3] - .02, w[3], w[3] + .015, RT - .01, RT + .012];
      sheet((u, v) => { const z = Z[Math.round(u * 10)], y = Y[Math.round(v * 10)], hole = z >= w[0] && z <= w[1] && y >= w[2] && y <= w[3], zz = z > 2.05 ? z - (TAIL - RB) * (y - BELT) / (RT - BELT) * (z - 2.05) / (TAIL - 2.062) : z; return [e * (gx(y) + .018 - (hole ? .070 : 0)), y, zz]; }, 10, 10, 'paint', e > 0);
      sheet((u, v) => { const z = w[0] + .010 + (w[1] - w[0] - .020) * u, y = w[2] + .010 + (w[3] - w[2] - .020) * v; return [e * (gx(y) + .0035), y, z]; }, 2, 2, 'glass', e > 0); sheet((u, v) => { const z = w[0] + .004 + (w[1] - w[0] - .008) * u, y = w[2] + .004 + (w[3] - w[2] - .008) * v; return [e * (gx(y) - .006), y, z]; }, 2, 2, 'glassback', e > 0);
      const pane = (a, b, c, d) => sheet((u, v) => { const y = BELT + .012 + (RT - .035 - BELT) * v, p = at(y, a, c), q = at(y, b, d); return [e * (gx(y) + .002), y, p + (q - p) * u]; }, 1, 6, 'glass', e > 0); pane(WB + .10, B0 - .06, WT + .045, B0 - .04); pane(B0 + .03, C0 - .04, B0 + .05, C0 - .04);
      box(.030, .026, 1.72, 'gloss', e * (WS + .006), BELT + .006, .22, 0, 0, 0, .008); box(.032, .024, RB - WT - .10, 'gloss', e * (HD + .030), RT + .004, (WT + RB) / 2 + .02, 0, 0, 0, .008);
    }
    sheet((u, v) => { const x = u * 2 - 1, a = Math.abs(x), z = WT - .05 + (RB + .015 - WT + .05) * v, rib = smooth(.0, .3, Math.sin(a * 13.5)) * smooth(.24, .27, v) * (1 - smooth(.95, .97, v)) * (a < .86 ? 1 : 0); return [x * (HD + .034), RT + .010 + (.032 * (1 - a ** 6) + .008 * rib) * Math.min(1, .35 + smooth(0, .05, v)) * (1 - .45 * smooth(.97, 1, v)), z]; }, 60, 50, 'paint', true); for (const z of [.36, 1.17]) box(HD * 2 + .03, .010, .012, 'seam', 0, RT + .040, z, 0, 0, 0, 0); box(1.3, .02, 2.3, 'seat', 0, RT - .02, .92, 0, 0, 0, 0);
    sheet((u, v) => { const x = u * 2 - 1, y = BELT + .02 + (RT - .03 - BELT) * v; return [x * (gx(y) - .05), y, at(y, TAIL, RB) + .004]; }, 6, 6, 'glass', false); box(HD * 2, .075, .05, 'paint', 0, RT - .01, RB + .002, 0, 0, 0, .012);
  } else {
    // ---- Roll cage: two hoops, rails over the doors, legs to the back, diagonals; tubes of 50 mm with plates where they meet ----
    const T = .025, x0 = .665, H = ROOF - .078, foot = .30, Q = [[WT + .06, H - .022], [B0 + .02, H], [C0 + .03, H - .006], [2.02, BELT + .01]];
    for (const e of [-1, 1]) {
      tube([[e * (x0 + .045), BELT - .04, WB + .15], [e * (x0 + .030), .88, WB + .315], [e * (x0 - .005), H - .07, WT + .015], [e * (x0 - .015), H - .018, WT + .085], [e * (x0 - .018), H, B0 + .02], [e * (x0 - .018), H - .004, C0 - .04], [e * (x0 - .016), H - .050, C0 + .11], [e * (x0 + .01), .86, 1.62], [e * (x0 + .035), BELT - .02, 2.045]], T, 'trim', 90);
      for (const z of [B0 + .02, C0 + .03]) { rod([e * (x0 + .045), foot - .18, z], [e * (x0 - .018), H, z], T, 'trim', 14); box(.012, .10, .12, 'frame', e * (x0 - .004), H - .055, z, 0, 0, 0, .006); cyl(.030, .030, .004, 'satin', e * (x0 + .036), .62, z, 0, 0, HP, 14); }
      rod([e * (x0 + .02), .60, C0 + .05], [e * (x0 - .002), .93, 1.53], T * .82, 'trim', 12); rod([e * (x0 + .03), .575, B0 + .04], [e * (x0 + .03), .575, C0 + .02], T * .82, 'trim', 12); // side rail behind the front seats
      cyl(.034, .034, .20, 'orange', e * (x0 - .008), H - .010, .80, HP, 0, 0, 16); // padding on the rail
      box(.03, .024, TAIL - C0 - .06, 'trim', e * (HW - .040), BELT + .004, (C0 + TAIL) / 2, 0, 0, 0, .008);
      // Tube across each half door, so the elbow stays in
      for (const [a, b] of [[A0, B0], [B0, C0]]) tube([[e * (HW - .02), BELT - .05, a + .07], [e * (HW - .005), BELT - .110, a + .20], [e * (HW - .005), BELT - .110, b - .18], [e * (HW - .02), BELT - .05, b - .06]], .016, 'trim', 30);
      { const z0 = C0 + .06, z1 = 1.93; sheet((u, v) => { const z = z0 + (z1 - z0) * u; return [e * (HW - .05 - .10 * v), BELT - .005 + .012 * Math.sin(v * 3.1), z]; }, 2, 4, 'trim', e < 0); }
    }
    for (const [z, y] of [[WT + .085, H - .018], [B0 + .02, H], [C0 + .03, H - .006]]) rod([-(x0 - .016), y, z], [x0 - .016, y, z], T, 'trim', 14); rod([-(x0 - .03), H - .02, B0 + .05], [x0 - .03, H - .02, C0], T * .8, 'trim', 12); rod([-.64, .36, B0 + .03], [.62, H - .03, B0 + .03], T * .8, 'trim', 12); rod([-.69, BELT + .22, 1.79], [.69, BELT + .22, 1.79], T * .8, 'trim', 12);
    box(1.18, .058, .058, 'trim', 0, H + .036, WT + .055, 0, 0, 0, .016); box(1.12, .034, .014, 'lamp', 0, H + .036, WT + .022, 0, 0, 0, .004); for (const e of [-1, 1]) box(.03, .05, .04, 'frame', e * .5, H + .010, WT + .07, 0, 0, 0, .006);
    // Load bed: a box strapped down, two cans
    box(.70, .27, .42, 'trim', -.18, BELT + .010, 1.68, 0, 0, 0, .030); box(.72, .05, .44, 'trim', -.18, BELT + .155, 1.68, 0, 0, 0, .018); for (const x of [-.40, .04]) box(.036, .305, .45, 'orange', x, BELT + .022, 1.68, 0, 0, 0, .004); box(.17, .40, .32, 'green', .36, BELT + .035, 1.70, 0, 0, 0, .030); cyl(.028, .028, .05, 'trim', .36, BELT + .255, 1.79);
  }
  // ---- Tailgate, lamps, spare wheel, rear bumper ----
  sheet((u, v) => { const x = u * 2 - 1, y = .02 + (BELT - .02) * v, a = Math.abs(x), c = 1 - smooth(.004, .010, Math.abs(a - .80)); return [x * wide(TAIL, y), y, TAIL + .004 - .012 * c]; }, 60, 20, 'paint', false); box(1.5, .4, .03, 'seat', 0, .32, TAIL - .05, 0, 0, 0, 0);
  for (const e of [-1, 1]) { box(.115, .30, .085, 'gloss', e * (HW - .072), .345, TAIL + .010, 0, 0, 0, .018); box(.092, .115, .03, 'red', e * (HW - .072), .420, TAIL + .042, 0, 0, 0, .014); box(.092, .050, .03, 'reverse', e * (HW - .072), .325, TAIL + .042, 0, 0, 0, .010); box(.092, .050, .03, 'amber', e * (HW - .072), .262, TAIL + .042, 0, 0, 0, .010); }
  { const w = (sp.tyre.foot / 1000 + .055) / 2, z = BACK - sp.proud, y = sp.spare; wheel(1, .06, y, z, 0, -HP, 0, 1); box(.30, .30, z - TAIL - .02, 'frame', .06, y - .01, (z + TAIL) / 2 - .03, 0, 0, 0, .02); box(.55, .09, .05, 'frame', .20, y - .12, TAIL + .03, 0, 0, 0, .012); void w; }
  { const z = 2.350 - .095, y = .012; box(1.46, .180, .190, 'frame', 0, y, z, 0, 0, 0, .016); for (const e of [-1, 1]) { box(.24, .15, .26, 'frame', e * .70, y + .015, z - .055, 0, e * .35, 0, .016); box(.10, .034, .012, 'red', e * .52, y + .035, z + .097, 0, 0, 0, .006); tube([[e * .40, y - .03, z + .06], [e * .40, y - .02, z + .094], [e * .40, y + .055, z + .094], [e * .40, y + .065, z + .06]], .014, 'orange', 18); flap(e * (OUT - .13), -.075, RW + .56, .25, .20); } label('plate2', -.30, y, z + .0965, .26, .13); }
  // ---- Cabin ----
  { const f = -.06, d = WB + .14; box(1.50, .05, 2.65, 'seam', 0, f, .75); box(1.50, .30, .22, 'dash', 0, BELT - .10, d, 0, 0, 0, .05); box(.24, .13, .02, 'screenOn', 0, BELT - .02, d + .118, -.12, 0, 0, .004); box(.05, .05, .30, 'satin', .52, BELT + .02, d + .05, 0, HP, 0, .02); // grab handle
    const chair = (x, z) => { box(.50, .16, .50, 'seat', x, f + .28, z - .05, -.08, 0, 0, .06); for (const e of [-1, 1]) box(.09, .13, .46, 'seat', x + e * .22, f + .33, z - .05, -.08, 0, 0, .04); loft([[0, .21, .055], [.12, .25, .075], [.42, .25, .07], [.58, .20, .055], [.62, .15, .03]].map(r => [f + .33 + r[0], r[1], r[2], x, z + .20 + r[0] * .22, 3.4]), 24, 'seat'); loft([[0, .11, .04], [.05, .135, .055], [.13, .125, .05], [.17, .08, .03]].map(r => [f + .97 + r[0], r[1], r[2], x, z + .345, 3]), 20, 'seat'); };
    chair(-.38, .02); chair(.38, .02); box(1.18, .16, .46, 'seat', 0, f + .30, .90, -.06, 0, 0, .05); for (const x of [-.36, .36]) { box(.52, .52, .13, 'seat', x, f + .60, 1.10, .16, 0, 0, .05); box(.24, .14, .08, 'seat', x, f + .97, 1.16, .1, 0, 0, .035); }
    for (const e of [-1, 1]) box(.02, .44, 1.70, 'dash', e * (HW - .075), open ? .08 : .27, .30, 0, 0, 0, .008); box(1.5, .62, .03, 'dash', 0, .24, WB + .06, 0, 0, 0, .006); box(1.46, .02, .92, 'seat', 0, .39, 1.68, 0, 0, 0, .006);
    const s = [-.38, f + .37, .07], w = [-.38, f + .62, d + .24]; driver(...s, ...w);
    if (open) for (const e of [-1, 1]) { const a = [s[0] + e * .185, s[1] + .425, s[2] + .105], h = [w[0] + e * .165, w[1] + .07, w[2] + .03], b = [(a[0] + h[0]) / 2 + e * .07, (a[1] + h[1]) / 2 - .115, (a[2] + h[2]) / 2 + .04]; tube([a, [(a[0] + b[0]) / 2 + e * .02, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + .012], b], t => .056 - .010 * t, 'shirt', 12); tube([b, [(b[0] + h[0]) / 2, (b[1] + h[1]) / 2 - .01, (b[2] + h[2]) / 2], h], t => .042 - .014 * t, 'skin', 12); box(.05, .085, .06, 'skin', h[0], h[1] + .01, h[2] - .02, -.3, 0, 0, .022); } } // no roof, no tinted glass: the arms are seen
  // ---- Frame and what hangs from it. The skid plate in the middle is the lowest point: the published ground clearance ----
  for (const e of [-1, 1]) tube([[e * .42, .02, FRONT + .25], [e * .42, .02, FW - .25], [e * .42, .05, FW + .2], [e * .44, -.10, -.55], [e * .44, -.10, .55], [e * .44, .05, RW - .2], [e * .44, .06, RW + .3], [e * .44, -.01, TAIL]], .055, 'frame', 44); for (const z of [FW - .3, FW + .5, RW - .5, RW + .45]) box(.84, .07, .09, 'frame', 0, .0, z); box(.50, .30, .70, 'castiron', 0, .12, FW + .12, 0, 0, 0, .07); box(.36, .26, .70, 'castiron', 0, .0, FW + .82, 0, 0, 0, .07); box(.44, .20, .40, 'castiron', .06, -.14, .10, 0, 0, 0, .06); { const y = sp.belly; slab(s => { s.moveTo(-.74, -.10); s.lineTo(-.66, y + .075); s.lineTo(-.40, y); s.lineTo(.40, y); s.lineTo(.66, y + .075); s.lineTo(.74, -.10); }, .78, 'frame', .012); } box(.60, .22, .70, 'frame', -.05, .0, RW - .72, 0, 0, 0, .05);
  tube([[.30, .02, FW + .5], [.34, -.12, -.1], [.34, -.08, RW - .9], [.36, .13, RW - .3], [.38, .15, RW + .25], [.58, .00, RW + .60], [.66, .0, 2.24]], .032, 'steel', 50); cyl(.095, .095, .46, 'steel', .34, -.03, RW - .92, HP);
}
