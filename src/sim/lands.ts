// Three more trails, built the same way as the given courses but on other ground: dunes, a frozen pass and a red canyon.
// ground(s, l): s = metres along the road, l = metres across it (left track l < 0, right track l > 0).
import { SOILS, type Bed } from './soil';
import { lerp, noise, rng, smooth, type Course, type Ford } from './course2d.js';

export type LandName = 'desert' | 'snow' | 'canyon';
type Row = [kind: string, s: number, half: number, calm: number, gear: string];
interface Land { len: number; seed: number; hills: [number, number, number, number]; rough: number; grip: number; loose: number; tracks: number; obs: Row[] }

// kind, middle, half length, calm speed m/s, gear on the sign
const LANDS: Record<LandName, Land> = {
  desert: { len: 1150, seed: 41, hills: [6.5, 170, 1.6, 64], rough: 0.55, grip: 0.90, loose: 0.10, tracks: 0.8, obs: [
    ['whoops', 112, 21, 2.6, '4H'], ['dune', 226, 34, 5.5, '4H'], ['ledge', 336, 9, 0.8, '4L'], ['sand', 436, 22, 4.5, '4H'], ['crest', 536, 9, 0.9, '4L'],
    ['side', 636, 24, 2.4, '4H'], ['rocks', 736, 13, 1.2, '4L'], ['twist', 836, 14, 1.3, '4L'], ['dune', 936, 34, 5.5, '4H'], ['drop', 1036, 36, 1.8, '4L']] },
  snow: { len: 1150, seed: 57, hills: [7, 160, 1.8, 70], rough: 0.5, grip: 0.74, loose: 0.08, tracks: 0.9, obs: [
    ['drift', 112, 15, 3.2, '4H'], ['ice', 212, 17, 2.4, '4H'], ['corduroy', 312, 12, 1.5, '4L'], ['climb', 420, 32, 4.0, '4H'], ['bridge', 530, 7, 1.0, '4L'],
    ['ford', 630, 12, 2.0, '4L'], ['boulders', 736, 17, 0.9, '4L'], ['ruts', 836, 14, 1.6, '4L'], ['ice', 930, 14, 2.4, '4H'], ['drop', 1036, 38, 1.6, '4L']] },
  canyon: { len: 1150, seed: 73, hills: [5.5, 150, 1.4, 55], rough: 0.85, grip: 0.96, loose: 0.03, tracks: 0.5, obs: [
    ['stairs', 112, 8, 0.9, '4L'], ['gully', 212, 15, 1.3, '4L'], ['slab', 320, 17, 1.3, '4L'], ['washout', 424, 14, 1.6, '4L'], ['rocks', 524, 14, 1.2, '4L'],
    ['crest', 624, 9, 0.9, '4L'], ['potholes', 724, 15, 1.4, '4L'], ['side', 830, 24, 2.4, '4H'], ['ledge', 932, 9, 0.8, '4L'], ['drop', 1036, 38, 1.7, '4L']] }
};
export const LAND_NAMES = Object.keys(LANDS) as LandName[];
export const isLand = (name: string): name is LandName => name in LANDS;

// What each obstacle adds to the long shape of the road, metres
const RISE: Record<string, number> = { ledge: 2.4, stairs: 1.4, boulders: 3.0, crest: 1.2, corduroy: 0.8 };
const LEDGES = [[-3.6, 0.40], [2.4, 0.46]], STAIR = 0.17, STAIRS = [-5.6, -4.0, -2.4, -0.8, 0.8, 2.4, 4.0];
export const LOG = 0.17, LOG_GAP = 0.66;
const PLANK = 0.85, PLANK_WIDE = 0.36, GAP = 2.6; // middle and half width of the two planks, half length of the gap under them

export function land(name: LandName): Course {
  const D = LANDS[name], LEN = D.len, R = rng(D.seed), snow = name === 'snow', canyon = name === 'canyon';
  const obs = D.obs.map(([kind, s, half, v, need]) => ({ kind, s, half, v, need })), of = (k: string) => obs.filter(o => o.kind === k);
  const near = (s: number, reach: number) => obs.find(o => Math.abs(s - o.s) < o.half + reach);
  const [A, B, C, E] = D.hills, hill = (s: number) => A * noise(s / B + D.seed, 0.5) + C * noise(s / E, D.seed + 0.5);
  function road(s: number): number {
    let y = hill(s);
    for (const o of obs) {
      const d = s - o.s; if (d < -70 || d > 110) continue;
      if (o.kind === 'climb') y += (snow ? 2.6 : 7.2) * smooth(-32, 2, d) * (1 - smooth(14, 72, d));
      else if (o.kind === 'dune') y += 7.4 * smooth(-34, 6, d) * (1 - smooth(9, 40, d)); // a long back to the wind, a steep face behind
      else if (o.kind === 'drop') y += (canyon ? 8.8 : snow ? 3.8 : 7.8) * smooth(-44, -6, d) * (1 - smooth(0, 33, d));
      else if (o.kind === 'slab') y += 4.4 * smooth(-13, 9, d) * (1 - smooth(16, 60, d));
      const rise = RISE[o.kind]; if (rise) y += rise * smooth(-o.half - 6, o.half + 3, d) * (1 - smooth(o.half + 8, o.half + 42, d));
    }
    return y;
  }
  const fords: Ford[] = of('ford').map(o => ({ s: o.s, level: road(o.s) - 0.35, depth: 0.55 }));
  // The road lies level across ice and bridges, as it does over water
  const flats = [...of('ice').map(o => ({ s: o.s, y: road(o.s), a: o.half - 3, b: o.half + 8 })), ...of('bridge').map(o => ({ s: o.s, y: road(o.s), a: 5, b: 14 }))];
  const base = (s: number): number => { let y = road(s); for (const f of flats) y = lerp(y, f.y, 1 - smooth(f.a, f.b, Math.abs(s - f.s))); for (const f of fords) y = lerp(y, f.level - f.depth, 1 - smooth(4, 13, Math.abs(s - f.s))); return y; };

  // Rocks bedded in the road: [s, l, radius, height]
  const rocks: Course['rocks'] = [], rock = (s: number, l: number, r: number, h: number) => rocks.push([s, l, r, h]);
  for (const o of of('rocks')) for (let q = -o.half; q < o.half; q += 1.2) for (let a = -3.4; a <= 3.4; a += 1.5) { if (R() < (canyon ? 0.34 : 0.25)) continue; const r = 0.60 + 0.5 * R() ** 1.5; rock(o.s + q + (R() - 0.5) * 0.7, a + (R() - 0.5) * 0.8, r, Math.min(canyon ? 0.26 : 0.30, r * (0.25 + 0.12 * R()))); }
  for (const o of of('boulders')) for (let row = 0; row < 6; row++) { const s = o.s - o.half + 3 + row * 5.6, gap = row % 2 ? 0.5 : -0.5; for (const a of [-0.95, 0.95]) rock(s + (a > 0 ? 1.5 : -0.4), gap + a, 0.72 + 0.14 * R(), 0.27 + 0.06 * R()); rock(s + 2.9, gap * 0.2 + (R() - 0.5), 0.8, 0.11); }
  for (const f of fords) for (let i = 0; i < 18; i++) rock(f.s + (R() * 2 - 1) * 9, (R() * 2 - 1) * 4.4, 0.6 + 0.4 * R(), 0.14 + 0.10 * R());
  for (let s = 40; s < LEN - 40; s += 9 + 14 * R()) if (!near(s, 6)) rock(s, (R() < 0.5 ? -1 : 1) * (2.5 + 1.6 * R()), 0.35 + 0.5 * R(), 0.12 + 0.22 * R()); // beside the wheel tracks
  const stone = (s: number, l: number): number => { let best = 0; for (const [a, b, r, h] of rocks) { const q = ((s - a) ** 2 + (l - b) ** 2) / (r * r); if (q < 1) best = Math.max(best, h * (1 - q) ** 0.75); } return best; };

  const inside = (s: number, kind: string, edge: number): number => { let w = 0; for (const o of obs) if (o.kind === kind) w = Math.max(w, 1 - smooth(o.half - edge, o.half, Math.abs(s - o.s))); return w; };
  const wet = (s: number): number => { let m = 0; for (const f of fords) m = Math.max(m, 0.7 * (1 - smooth(4, 13, Math.abs(s - f.s)))); return m; };
  const loose = (s: number): number => { const o = near(s, 0); if (!o) return D.loose; const k = 1 - smooth(o.half - 5, o.half, Math.abs(s - o.s)); return lerp(D.loose, { sand: 0.62, dune: 0.32, drift: 0.42, ice: 0, drop: 0.16, climb: 0.14 }[o.kind] ?? D.loose, k); };
  const grip = (s: number): number => { const o = near(s, 0); if (!o) return D.grip; const k = 1 - smooth(o.half - 4, o.half, Math.abs(s - o.s)); return lerp(D.grip, { sand: 0.58, dune: 0.70, ice: 0.24, drift: 0.70, corduroy: 0.86, bridge: 0.9 }[o.kind] ?? (canyon && (o.kind === 'climb' || o.kind === 'drop') ? 0.92 : D.grip), k); };
  /** Deep sand and fresh snow give way under the tyres; soft tyres stay higher. */
  const soft = (s: number): number => { const o = near(s, 0), plain = { desert: 0.05, snow: 0.05, canyon: 0 }[name]; if (!o) return plain; return lerp(plain, { sand: 0.85, dune: 0.24, drift: 0.55, drop: snow ? 0.12 : plain, climb: 0.10 }[o.kind] ?? plain, 1 - smooth(o.half - 5, o.half, Math.abs(s - o.s))); };
  /** Deep sand, a dune the wind has packed, a drift of fresh snow: soil, thickness, and how much of the tread meets it. */
  const bed = (s: number): Bed | null => { const o = near(s, 0), b = o && ({ sand: [SOILS.sand, 0.35, 1], dune: [SOILS.sand, 0.16, 0.5], drift: [SOILS.snow, 0.22, 1] } as Record<string, [Bed['soil'], number, number]>)[o.kind]; return b ? { soil: b[0], depth: b[1], share: b[2] * (1 - smooth(o.half - 5, o.half, Math.abs(s - o.s))) } : null; };
  /** Bare rock, on which nothing sinks: 0 to 1. */
  const hard = (s: number): number => { const o = near(s, 2); if (!o) return 0; const full = { ledge: 1, stairs: 1, slab: 1, washout: 0.0, gully: 1, crest: canyon ? 1 : 0, potholes: 1, side: canyon ? 1 : 0, twist: 0 }[o.kind] ?? 0; return full * (1 - smooth(o.half - 1, o.half + 2, Math.abs(s - o.s))); };

  // Shapes you feel within one truck length
  function detail(s: number, l: number): number {
    const bell = (c: number, w: number) => Math.exp(-(((l - c) / w) ** 2)), k = D.rough, o = near(s, 12), d = o ? s - o.s : 0, a = Math.abs(d), inn = o ? 1 - smooth(o.half - 4, o.half, a) : 0, kind = o?.kind ?? '';
    const calm = kind === 'ice' ? 1 - 0.9 * inn : kind === 'bridge' ? 1 - 0.8 * (1 - smooth(6, 9, a)) : 1;
    let h = -(0.05 + 0.03 * noise(s / 9, 3)) * D.tracks * (bell(-0.82, 0.27) + bell(0.82, 0.27)) + 0.02 * (bell(-1.45, 0.25) + bell(1.45, 0.25));
    h += k * (0.045 * noise(s / 1.7, l / 1.5) + 0.022 * noise(s / 0.62, l / 0.62 + 40) + 0.11 * noise(s / 6.5, l / 5 + 9)); h *= calm;
    if (name === 'desert') h += 0.012 * Math.sin(s * 17 + 2.2 * noise(s / 2, l / 2)) * (1 - bell(-0.82, 0.4)) * (1 - bell(0.82, 0.4)); // ripples of the wind
    if (o) switch (kind) {
      case 'whoops': h += inn * 0.23 * Math.sin(d * 1.16) * (1 + 0.15 * noise(s / 5, l / 3)); break;
      case 'ledge': { let up = 0; for (const [q, r] of LEDGES) up += r * smooth(q - 0.14, q + 0.14, d + 0.22 * noise(l / 1.3, q + 60)); h += up * (1 - smooth(7, 26, d)); break; }
      case 'stairs': { let up = 0; for (const q of STAIRS) up += STAIR * smooth(q - 0.12, q + 0.12, d + 0.16 * noise(l / 1.1, q + 20)); h += up * (1 - smooth(8, 34, d)); break; }
      case 'crest': h += 0.70 * Math.exp(-((d / 2.0) ** 2)); break; // a short sharp hump that reaches for the belly
      case 'twist': h += inn * 0.34 * Math.sin(d * 0.9) * (bell(-0.9, 0.75) - bell(0.9, 0.75)); break;
      case 'ruts': h += inn * (0.40 * Math.sin(d * 0.98) * (bell(-0.9, 0.72) - bell(0.9, 0.72)) - 0.14); break;
      case 'side': h += (snow ? 0.26 : 0.34) * smooth(o.half, o.half - 9, a) * l; break;
      case 'drift': for (const [q, r] of [[-8, 0.34], [0, 0.44], [8, 0.38]]) h += r * Math.exp(-(((d - q + 0.35 * l) / 1.9) ** 2)); break;
      case 'corduroy': { const q = Math.round(d / LOG_GAP) * LOG_GAP, e = d - q; if (Math.abs(q) <= o.half - 1) { const r = LOG * (0.85 + 0.3 * noise(q * 3.1, 5)); if (Math.abs(e) < r * 0.92) h = Math.max(h, r * 0.35 + Math.sqrt(r * r - e * e)); } break; }
      case 'bridge': if (a < GAP + 1.2) { const off = Math.min(Math.abs(l - PLANK), Math.abs(l + PLANK)); h = off < PLANK_WIDE ? Math.max(h, 0.03) + 0.05 * (1 - smooth(GAP + 0.5, GAP + 1.2, a)) : h - 0.62 * (1 - smooth(GAP - 0.5, GAP + 0.3, a)); } break;
      case 'gully': { const m = 0.35 * Math.sin(d * 0.42), q = Math.abs(l - m); h += inn * (0.62 * Math.min(q, 1.7) - 0.5); break; }
      case 'washout': h -= 0.46 * inn * smooth(-0.35, 0.55, l + 0.25 * noise(s / 3, 2)); break; // the right half of the road has gone
      case 'potholes': { const q = d / 2.6, i = Math.round(q), side = i % 2 ? 0.85 : -0.85, r2 = ((q - i) * 2.6) ** 2 + (l - side) ** 2; h -= inn * 0.34 * Math.exp(-r2 / 0.62); break; }
      case 'slab': case 'climb': case 'drop': case 'dune': h += inn * (canyon ? 1 : 0.6) * (0.04 * noise(s / 0.9, l / 0.9 + 12) + 0.08 * noise(s / 2.6, l / 1.9 + 5)); break;
    }
    return h * smooth(4, 30, s);
  }
  return { name, LEN, START: 24, FINISH: LEN - 70, obs, mud: [], fords, rocks, base, stone, wet, grip, loose, hard, soft, bed, ice: s => inside(s, 'ice', 3), detail, ground: (s, l) => base(s) + detail(s, l) + stone(s, l) };
}
