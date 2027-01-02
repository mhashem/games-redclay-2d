// Water that a wheel throws up. At walking pace it only sends ripples over the surface. Faster, it throws up drops and a sheet with a ragged
// edge, and all of it falls back. Nothing in here touches the page, so tests can run it.
import { clamp, lerp } from '../sim/course2d.js';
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
/** A sheet that one wheel threw up at the place `s` of a surface at height `y`. */
export interface Sheet { on: boolean; s: number; y: number; age: number; tips: Tip[] }
/** A ring that widens on the surface round the place where a wheel stirred it. `reach`: how wide it gets, m to each side. */
export interface Ring { on: boolean; s: number; age: number; life: number; reach: number; foam: boolean }

const height = (o: Tip, t: number): number => Math.max(0, o.vy * t - FALL / 2 * t * t);
/** The edge of a sheet, from one foot to the other, in metres from the place where it went up. `share`: how far up its inner, lighter part goes. */
export function outline(p: Sheet, share = 1): [x: number, y: number][] {
  const t = p.age, torn = clamp(t / DOWN, 0, 1), at = p.tips.map(o => [o.vs * t, height(o, t) * share]), first = at[0], last = at[at.length - 1], foot = 0.16, out: [number, number][] = [[first[0] - foot, 0]];
  at.forEach(([x, y], i) => { if (i) { const [wx, wy] = at[i - 1]; out.push([(x + wx) / 2, Math.min(y, wy) * lerp(0.75, 0.1, torn)]); } out.push([x, y]); }); // it tears from the edge down until only drops are left
  out.push([last[0] + foot, 0]); return out;
}
/** Half the width of a ring and how thick its line is, m. It does not fade: its line gets thinner until nothing is left. */
export const ring = (r: Ring): [half: number, thick: number] => { const q = r.age / r.life; return [0.15 + r.reach * (1 - (1 - q) ** 2), (r.foam ? 0.09 : 0.035) * (1 - q)]; };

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
    const R = this.chance, all = Array.from({ length: n }, () => thrown(along, into, 0, R)), mean = all.reduce((a, o) => a + o.vs, 0) / n; // it holds together better than the drops do
    const tips = all.map(o => ({ vs: lerp(mean, o.vs, 0.5), vy: rise(Math.max(1.6, o.vy) * Math.sqrt(much), 0, R) })).sort((a, b) => a.vs - b.vs);
    Object.assign(this.sheets[this.nextSheet = (this.nextSheet + 1) % this.sheets.length], { on: true, s, y, age: 0, tips });
  }
  private ring(s: number, reach: number, life: number, foam: boolean): void { Object.assign(this.rings[this.nextRing = (this.nextRing + 1) % this.rings.length], { on: true, s, age: 0, life, reach, foam }); }

  step(dt: number): void {
    for (const p of this.sheets) if (p.on) { p.age += dt; if (p.tips.every(o => height(o, p.age) === 0)) p.on = false; }
    for (const r of this.rings) if (r.on && (r.age += dt) >= r.life) r.on = false;
  }
}
