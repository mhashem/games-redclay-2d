// The 2D courses. ground(s, l): s = metres along the road, l = metres across it (left track l < 0, right track l > 0).
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1; };
const TRAIL = [ // kind, middle, half length, calm speed m/s, gear on the sign
  ['climb', 112, 34, 4.5, '4H'], ['ruts', 214, 15, 1.7, '4L'], ['logs', 306, 9, 1.0, '4L'], ['rocks', 396, 15, 1.3, '4L'],
  ['bog', 498, 19, 6, '4H'], ['steps', 598, 14, 0.9, '4L'], ['side', 700, 26, 2.6, '4H'], ['ford', 800, 12, 2.2, '4L'],
  ['boulders', 902, 17, 0.9, '4L'], ['ditch', 1004, 9, 1.0, '4L'], ['drop', 1106, 40, 1.8, '4L']];
const RACE = [['ruts', 681, 15, 6.5], ['rocks', 894, 13, 3.6], ['climb', 1259, 34, 13], ['ruts', 1657, 15, 6.5], ['rocks', 1917, 15, 3.6]];
const JUMPS = [558, 1396, 2050], MUDS = [340, 1010, 1540, 2220], STREAMS = [800, 1708];
const RISE = { ruts: 5.4, steps: 2.6, boulders: 4.2, ditch: 3.2 }, STEPS = [[-8, 0.32], [-1.5, 0.40], [5, 0.46]], LOGS = [[-6, 0.13], [-1.2, 0.17], [4.2, 0.185]];

function course(name) {
  const trail = name === 'trail', LEN = trail ? 1278 : 2478, R = rng(trail ? 23 : 11);
  const obs = (trail ? TRAIL : RACE).map(([kind, s, half, v, need]) => ({ kind, s, half, v, need })), of = k => obs.filter(o => o.kind === k);
  const mud = trail ? of('bog').map(o => ({ s: o.s, len: 21, deep: 1 })) : MUDS.map(s => ({ s, len: 15 }));
  const hill = s => 5.5 * noise(s / 150 + 7, 0.5) + 2.2 * noise(s / 58, 31.5);
  // The long shape of the road: hills plus what each obstacle adds
  function road(s) {
    let y = hill(s);
    if (!trail) for (const j of JUMPS) { const d = s - j; y += d < 0 ? smooth(-16, 0, d) : 1 - smooth(0, 10, d); }
    for (const o of obs) { const d = s - o.s;
      if (o.kind === 'climb') y += trail ? 8.4 * smooth(-32, 2, d) * (1 - smooth(14, 72, d)) : 7.5 * smooth(-38, -4, d) * (1 - smooth(4, 38, d));
      if (o.kind === 'drop') y += 8.6 * smooth(-44, -6, d) * (1 - smooth(0, 34, d));
      if (trail && RISE[o.kind]) y += RISE[o.kind] * smooth(-o.half - 6, o.half + 3, d) * (1 - smooth(o.half + 8, o.half + 42, d)); }
    return y;
  }
  const fords = (trail ? [800] : STREAMS).map(s => ({ s, level: road(s) - (trail ? 0.35 : 0.55), depth: trail ? 0.62 : 0.42 }));
  const base = s => { let y = road(s); for (const f of fords) y = lerp(y, f.level - f.depth, 1 - smooth(4, 13, Math.abs(s - f.s))); return y; };
  // Rocks bedded in the road: [s, l, radius, height]
  const rocks = [], rock = (s, l, r, h) => rocks.push([s, l, r, h]);
  for (const o of of('rocks')) { for (let q = -o.half; q < o.half; q += 1.15) for (let a = -3.4; a <= 3.4; a += 1.5) { if (R() < 0.2) continue; const r = 0.62 + 0.55 * R() ** 1.5; rock(o.s + q + (R() - 0.5) * 0.7, a + (R() - 0.5) * 0.8, r, Math.min(0.36, r * (0.3 + 0.12 * R()))); } if (trail) for (let i = 0; i < 26; i++) rock(o.s + (R() * 2 - 1) * o.half, (R() * 2 - 1) * 3.6, 0.8 + 0.45 * R(), 0.28 + 0.13 * R()); }
  for (const o of of('boulders')) for (let row = 0; row < 6; row++) { const s = o.s - o.half + 3 + row * 5.6, gap = row % 2 ? 0.5 : -0.5; for (const a of [-0.95, 0.95]) rock(s + (a > 0 ? 1.5 : -0.4), gap + a, 0.72 + 0.14 * R(), 0.28 + 0.07 * R()); rock(s + 2.9, gap * 0.2 + (R() - 0.5), 0.8, 0.11); }
  if (trail) for (const f of fords) for (let i = 0; i < 22; i++) rock(f.s + (R() * 2 - 1) * 9, (R() * 2 - 1) * 4.4, 0.6 + 0.4 * R(), 0.16 + 0.12 * R());
  const stone = (s, l) => { let best = 0; for (const [a, b, r, h] of rocks) { const q = ((s - a) ** 2 + (l - b) ** 2) / (r * r); if (q < 1) best = Math.max(best, h * (1 - q) ** 0.75); } return best; };
  const wet = s => { let m = 0; for (const o of mud) m = Math.max(m, 1 - smooth(o.len * 0.6, o.len, Math.abs(s - o.s))); for (const f of fords) m = Math.max(m, 0.8 * (1 - smooth(4, 13, Math.abs(s - f.s)))); return m; };
  const grip = s => { let g = 1; for (const o of obs) if (trail && (o.kind === 'climb' || o.kind === 'drop')) g = Math.min(g, lerp(1, 0.76, 1 - smooth(o.half - 6, o.half, Math.abs(s - o.s)))); return g; };
  // Shapes you feel within one truck length
  function detail(s, l) {
    const bell = (c, w) => Math.exp(-(((l - c) / w) ** 2)); let w = 0, deep = 0; for (const m of mud) { w = Math.max(w, 1 - smooth(m.len * 0.6, m.len, Math.abs(s - m.s))); if (m.deep) deep = w; }
    let h = -(0.055 + 0.03 * noise(s / 9, 3) + 0.17 * w + 0.05 * deep) * (bell(-0.82, 0.27) + bell(0.82, 0.27)) + (0.02 + 0.09 * w) * (bell(-1.45, 0.25) + bell(1.45, 0.25) + 0.7 * bell(0, 0.35));
    h += 0.045 * noise(s / 1.7, l / 1.5) + 0.022 * noise(s / 0.62, l / 0.62 + 40) + 0.11 * noise(s / 6.5, l / 5 + 9);
    h += 0.022 * Math.sin(s * 8.4 + 0.7 * noise(s / 3, 1)) * smooth(0.35, 0.7, noise(s / 40, 17)); // washboard
    for (const o of obs) { const d = s - o.s, a = Math.abs(d); if (a > o.half + 12) continue; const inn = 1 - smooth(o.half - 4, o.half, a);
      if (o.kind === 'ruts') { const k = Math.sin(d * (trail ? 0.94 : 1.95)), L = bell(-0.9, 0.72), Q = bell(0.9, 0.72); h += inn * ((trail ? 0.45 : 0.34) * k * (L - Q) - (trail ? 0.16 : 0.08)); }
      if (!trail) continue;
      if (o.kind === 'steps') { let up = 0; for (const [q, k] of STEPS) up += k * smooth(q - 0.16, q + 0.16, d + 0.25 * noise(l / 1.3, q + 60)); h += up * (1 - smooth(8, 24, d)); }
      if (o.kind === 'ditch') { const c = d + 0.62 * l; h += inn * (-0.55 * Math.exp(-((c / 1.05) ** 2)) + 0.05 * (Math.exp(-(((c - 2) / 0.9) ** 2)) + Math.exp(-(((c + 2) / 0.9) ** 2)))); }
      if (o.kind === 'climb' || o.kind === 'drop') h += inn * (0.05 * noise(s / 0.9, l / 0.9 + 12) + 0.09 * noise(s / 2.6, l / 1.9 + 5));
      if (o.kind === 'bog') h -= 0.10 * inn;
      if (o.kind === 'side') h += 0.40 * smooth(o.half, o.half - 9, a) * l;
      if (o.kind === 'logs') for (const [q, r] of LOGS) { const e = Math.abs(d - q); if (e < r * 0.92) h = Math.max(h, r * 0.75 + Math.sqrt(r * r - e * e)); } }
    return h * smooth(4, 30, s);
  }
  return { name, LEN, START: 24, FINISH: LEN - 70, obs, mud, fords, rocks, base, stone, wet, grip, detail, ground: (s, l) => base(s) + detail(s, l) + stone(s, l) };
}
if (typeof module === 'object') module.exports = { course, noise, smooth, lerp, clamp, rng };
