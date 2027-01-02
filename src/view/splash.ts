// Water that a wheel throws up. At walking pace it only sends ripples over the surface. Faster, it throws up drops and a sheet with a ragged
// edge, and all of it falls back. Nothing in here touches the page, so tests can run it.
import { lerp } from '../sim/course2d.js';
import { thrown } from './mud';

/** The speed at which a wheel begins to splash, m/s: the same as for the sound, see `wade` in core/src/truck.rs. */
const SPLASHES = 3;
/** The speed from which it throws all it can, m/s. Tuned by eye. */
const IN_FULL = 6;
/** How much a wheel throws that moves at `v` m/s through water, 0 to 1. */
export const strength = (v: number): number => v <= SPLASHES ? 0 : Math.min(1, 0.25 + 0.75 * (v - SPLASHES) / (IN_FULL - SPLASHES));

const FALL = 9.8;
/** Seconds after which the last of it is down again. The issue asks for 1.2 at most. */
const DOWN = 1.1;
/** The speed upwards, m/s, of water that leaves `up` metres above the surface: no more than lets it fall back in time. The fastest differ a little, or they would all stop at one height. */
export const rise = (vy: number, up: number, chance: () => number): number => Math.min(vy, (FALL * DOWN / 2 - up / DOWN) * (0.7 + 0.3 * chance()));

/** One point of the ragged edge: its speed when it left, m/s. */
interface Tip { vs: number; vy: number }
/** The ends of a sheet fly apart by no more than twice this, m/s. */
const WIDE = 2.8;
/** How fast a sheet goes along, as a share of the speed of its drops: the air and the water below hold it back. */
const HEAVY = 0.6;
/** A sheet that one wheel threw up at the place `s` of a surface at height `y`. */
export interface Sheet { on: boolean; s: number; y: number; age: number; tips: Tip[] }
/** A ring that widens on the surface round the place where a wheel stirred it. `reach`: how wide it gets, m to each side. */
export interface Ring { on: boolean; s: number; age: number; life: number; reach: number; foam: boolean }

const height = (o: Tip, t: number): number => Math.max(0, o.vy * t - FALL / 2 * t * t);
/** How far the foot of a sheet moves along with its edge, and how many straight pieces draw the hollow between two points of it. By eye, as all that follows here. */
const FOOT = 0.55, PIECES = 5;
/** The edge of a sheet, from one foot to the other, in metres from the place where it went up. `share`: how far up its inner part goes. */
export function outline(p: Sheet, share = 1): [x: number, y: number][] {
  const t = p.age, whole = 1 - Math.min(1, t / DOWN), tips = p.tips.map((o): [number, number] => [o.vs * t, height(o, t)]), middle = (tips[0][0] + tips[tips.length - 1][0]) / 2;
  const inside = (x: number, y: number): [number, number] => [middle + (x - middle) * lerp(FOOT, 1, share), y * share], foot = (x: number, out: number): [number, number] => [middle + (x - middle) * FOOT + out, 0], edge: [number, number][] = [foot(tips[0][0], -0.08)];
  tips.forEach((tip, i) => {
    if (i) { const from = tips[i - 1], low = Math.min(from[1], tip[1]) * lerp(0, 0.7, whole), x = (from[0] + tip[0]) / 2; for (let k = 1; k < PIECES; k++) { const q = k / PIECES, a = (1 - q) ** 2, b = 2 * q * (1 - q), c = q * q; edge.push(inside(a * from[0] + b * x + c * tip[0], a * from[1] + b * low + c * tip[1])); } }
    edge.push(inside(...tip));
  });
  edge.push(foot(tips[tips.length - 1][0], 0.08)); return edge;
}
/** Half the width of a ring and how thick its line is, m. It does not fade: its line gets thinner until nothing is left. */
export const ring = (r: Ring): [half: number, thick: number] => { const q = r.age / r.life; return [0.15 + r.reach * (1 - (1 - q) ** 2), (r.foam ? 0.08 : 0.03) * (1 - q)]; };

/** A wheel in the water sends out a ripple every so many metres, and no more often than every so many seconds. */
const RIPPLE = 0.7, APART = 0.25;
/** Seconds from one sheet that a rolling wheel pushes up in front of it to the next. */
const BOW = 0.2;

export class Splash {
  readonly sheets: Sheet[] = Array.from({ length: 16 }, () => ({ on: false, s: 0, y: 0, age: 0, tips: [] })); private nextSheet = 0;
  readonly rings: Ring[] = Array.from({ length: 24 }, () => ({ on: false, s: 0, age: 0, life: 1, reach: 0, foam: false })); private nextRing = 0;
  private readonly wheels = [0, 1].map(() => ({ rolled: 0, ripple: 0, bow: 0 }));
  constructor(private readonly chance: () => number = Math.random) {}
  clear(): void { for (const o of [...this.sheets, ...this.rings]) o.on = false; for (const w of this.wheels) w.rolled = w.ripple = w.bow = 0; }

  /** A wheel goes into the water at `s`: `along` and `into` are its speed along the surface and down into it, `much` is its `strength`. */
  enter(s: number, y: number, along: number, into: number, much: number): void { this.sheet(s, y, along, into, much, 9); this.ring(s, 0.8 + 1.2 * much, 1.2, true); }
  /** Wheel `i` rolls through the water for `dt` and stands at `s`. */
  roll(i: number, s: number, y: number, along: number, much: number, dt: number): void {
    const w = this.wheels[i]; w.rolled += Math.abs(along) * dt; w.ripple += dt; if (w.rolled >= RIPPLE && w.ripple >= APART) { w.rolled = w.ripple = 0; this.ring(s, 0.9, 1.4, false); }
    w.bow = much ? w.bow + dt : 0; if (w.bow >= BOW) { w.bow -= BOW; this.sheet(s, y, along * 0.7, 0, much, 5); }
  }
  private sheet(s: number, y: number, along: number, into: number, much: number, n: number): void {
    const R = this.chance, all = Array.from({ length: n }, () => thrown(along, into, 0, R)), mean = (f: (o: Tip) => number): number => all.reduce((a, o) => a + f(o), 0) / n;
    // One sheet holds together: it goes the way the drops go on average, falls behind them, and is highest in the middle
    const far = HEAVY * mean(o => o.vs), up = rise(Math.max(1.6, 0.9 * mean(o => o.vy)) * Math.sqrt(much), 0, R), wide = Math.min(WIDE, 0.6 + 0.12 * Math.abs(along) + 0.3 * into);
    const tips = all.map((_, i) => { const x = 2 * (i + 0.7 * (R() - 0.5)) / (n - 1) - 1; return { vs: far + wide * x, vy: up * (1 - 0.18 * x * x) * (i % 2 ? 1 : 0.85 + 0.1 * R()) }; });
    Object.assign(this.sheets[this.nextSheet = (this.nextSheet + 1) % this.sheets.length], { on: true, s, y, age: 0, tips });
  }
  private ring(s: number, reach: number, life: number, foam: boolean): void { Object.assign(this.rings[this.nextRing = (this.nextRing + 1) % this.rings.length], { on: true, s, age: 0, life, reach, foam }); }

  step(dt: number): void {
    for (const p of this.sheets) if (p.on) { p.age += dt; if (p.tips.every(o => height(o, p.age) === 0)) p.on = false; }
    for (const r of this.rings) if (r.on && (r.age += dt) >= r.life) r.on = false;
  }
}
