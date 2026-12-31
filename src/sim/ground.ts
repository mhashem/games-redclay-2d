// The ground under the tyres: the course as given, less what tyres have pressed into it.
import { course, clamp, noise, smooth, type Course, type Ford } from './course2d.js';
import { SOILS, type Bed } from './soil';
import { isLand, land, LOG, LOG_GAP, type LandName } from './lands';

/** Where the tyres run on the given courses. The flat game takes this one line of them as its whole ground. */
export const TRACK = 0.85;
/** Obstacles of the given courses that only differ from left to right get a shape along the road instead: height added at d metres from their middle. */
const ALONG: Record<string, (d: number, half: number) => number> = {
  // a slope to one side becomes three long rollers
  side: (d, half) => (1 - smooth(half - 8, half - 2, Math.abs(d))) * 0.34 * (1 - Math.cos(d * 0.62)),
  // ruts that crossed from side to side become plain holes, which both wheels of an axle meet at once
  ruts: (d, half) => (1 - smooth(half - 5, half - 1, Math.abs(d))) * (0.30 * Math.sin(d * 1.2) - 0.10),
  // planks beside a hole become a deck with two boards missing
  bridge: d => -0.42 * [-1.15, 1.15].reduce((h, q) => Math.max(h, 1 - smooth(0.24, 0.36, Math.abs(d - q))), 0),
  // a gully along the road becomes one across it
  gully: (d, half) => -(1 - smooth(half - 6, half - 2, Math.abs(d))) * 0.62 * [-6, 0, 6].reduce((h, q) => Math.max(h, 1 - smooth(0.2, 2.1, Math.abs(d - q))), 0)
};

export type CourseName = 'trail' | 'race' | LandName;

export const CELL_S = 0.15, CELL_L = 0.12, HALF_WIDTH = 5.7, BUCKET = 2;
const FINE = 0.04, BEFORE = 40;
/** Wind fills every step on the frozen pass with snow, up to what tyres can climb on it. */
const SNOW_FACE = 0.22;
const COLS = Math.ceil(2 * HALF_WIDTH / CELL_L) + 1;

/** What the truck needs to know about any surface, so tests can use simple ones. */
export interface Surface {
  /** Height of the ground, prints included. */
  height(s: number, l: number): number;
  stone(s: number, l: number): number;
  wet(s: number): number;
  grip(s: number): number; cold?(s: number): number;
  /** How loose the soil is, and how much of it is bare rock, where that does not follow from the grip. */
  loose?(s: number): number;
  hard?(s: number): number;
  /** How far dry sand or fresh snow gives way under a tyre, 0 to 1 (1 as much as a bog). */
  soft?(s: number): number;
  /** The soft layer on the road, if there is one, and the height of the road before anyone drove on it. */
  bed?(s: number): Bed | null; fresh?(s: number, l: number): number;
  /** Depth already pressed in at this place, metres. */
  print(s: number, l: number): number;
  /** `slump`: how steep the walls of a hole stand before they slide in, as a slope. Without it they stand upright. */
  press(s: number, l: number, half: number, depth: number, share: number, slump?: number): void;
  /** Height of the water, or -Infinity on dry land. */
  water(s: number): number;
  /** Set on test pads: grip of dry asphalt (1), ice and so on. No sinking there. */
  pad?: (s: number, l: number) => number;
}

export class Ground implements Surface {
  readonly course: Course;
  private readonly rows: number;
  private readonly prints: Float32Array;
  private readonly rocks: [number, number, number, number][][] = [];
  private used = false;
  /** Goes up when a print changes, so the picture knows when to redraw. */
  version = 0;

  /** `flat`: one line of ground for both sides of the truck, as the game uses it. */
  constructor(name: CourseName, readonly flat = false) {
    this.course = isLand(name) ? land(name) : course(name);
    this.rows = Math.ceil(this.course.LEN / CELL_S) + 1;
    this.prints = new Float32Array(COLS * this.rows);
    // The course code looks at every rock on each call. Sorting them by place gives the same answer sooner.
    for (const k of this.course.rocks) for (let b = Math.floor((k[0] - k[2]) / BUCKET); b <= Math.floor((k[0] + k[2]) / BUCKET); b++) (this.rocks[b] ??= []).push(k);
    if (this.flat) this.trace();
  }

  stone(s: number, l: number): number {
    if (this.flat) { l = TRACK; for (const o of this.course.obs) if (Math.abs(s - o.s) < o.half && ALONG[o.kind]) return 0; }
    const near = this.rocks[Math.floor(s / BUCKET)];
    if (!near) return 0;
    let best = 0;
    for (const [a, b, r, h] of near) { const q = ((s - a) ** 2 + (l - b) ** 2) / (r * r); if (q < 1) best = Math.max(best, this.flat ? h * 0.85 * (1 - q) ** 1.15 : h * (1 - q) ** 0.75); }
    return best;
  }

  /** The long shape of the road. Both strips of a tyre ask for the same places, so the last answers are kept. */
  private readonly seenAt = new Float64Array(64).fill(NaN); private readonly seen = new Float64Array(64); private next = 0;
  base(s: number): number {
    for (let i = 0; i < 12; i++) { const q = (this.next - 1 - i) & 63; if (this.seenAt[q] === s) return this.seen[q]; }
    const y = this.course.base(s); this.seenAt[this.next] = s; this.seen[this.next] = y; this.next = this.next + 1 & 63; return y;
  }
  /** The course before any truck drove on it. */
  fresh(s: number, l: number): number {
    if (!this.flat) return this.base(s) + this.course.detail(s, l) + this.stone(s, l);
    const at = clamp((s + BEFORE) / FINE, 0, this.line.length - 2), i = Math.floor(at), f = at - i; return this.line[i] * (1 - f) + this.line[i + 1] * f;
  }
  /** The flat course as one line, a point every 4 cm. Edges are worn round over some 25 cm: here both wheels of an axle meet them at once. */
  private line = new Float64Array(2);
  private trace(): void {
    const n = Math.ceil((this.course.LEN + 60 + BEFORE) / FINE), raw = Float64Array.from({ length: n }, (_, i) => this.point(i * FINE - BEFORE)), w = [0.028, 0.066, 0.122, 0.180, 0.208, 0.180, 0.122, 0.066, 0.028];
    this.line = raw.map((_, i) => w.reduce((y, k, j) => y + k * raw[clamp(i + (j - 4), 0, n - 1)], 0));
    // No face steeper than tyres can hold on that ground: soil has gathered at the foot of every edge
    const h = this.line, low = this.course.obs.filter(o => o.need === '4L'), steep = (i: number) => { const s = i * FINE - BEFORE; return (this.cold(s) ? SNOW_FACE : (low.some(o => Math.abs(s - o.s) < o.half) ? 0.85 : 0.70) * this.course.grip(s)) * FINE; }; for (let i = n - 2; i >= 0; i--) h[i] = Math.max(h[i], h[i + 1] - steep(i)); for (let i = 1; i < n; i++) h[i] = Math.max(h[i], h[i - 1] - steep(i) * 1.5);
  }
  private point(s: number): number {
    for (const o of this.course.obs) if (Math.abs(s - o.s) < o.half && ALONG[o.kind]) return this.base(s) + ALONG[o.kind](s - o.s, o.half) + this.fine(s);
    return this.base(s) + this.course.detail(s, TRACK) + this.stone(s, TRACK);
  }
  private fine(s: number): number { return 0.03 * noise(s / 1.7, 0.6) + 0.015 * noise(s / 0.62, 41.3); }
  /** Trunks lying across the flat course, seen from their ends: place along the road and radius. */
  logs(): [number, number][] {
    const out: [number, number][] = []; if (this.course.name !== 'race') for (const o of this.course.obs) {
      if (o.kind === 'logs') for (const [d, r] of [[-6, 0.13], [-1.2, 0.17], [4.2, 0.185]]) out.push([o.s + d, r]);
      if (o.kind === 'corduroy') for (let i = -Math.floor((o.half - 1) / LOG_GAP); i * LOG_GAP <= o.half - 1; i++) out.push([o.s + i * LOG_GAP, LOG * (0.85 + 0.3 * noise(i * LOG_GAP * 3.1, 5))]);
    } return out;
  }
  height(s: number, l: number): number { return this.used ? this.fresh(s, l) - this.print(s, l) : this.fresh(s, l); }
  wet(s: number): number { return this.course.wet(s); }
  grip(s: number): number { return this.course.grip(s); }
  /** 1 on packed snow, 2 on ice, for the tread of the tyres. The logs and planks of the snow course are swept clean. */
  cold(s: number): number { return this.course.name !== 'snow' || this.course.obs.some(o => (o.kind === 'corduroy' || o.kind === 'bridge') && Math.abs(s - o.s) < o.half) ? 0 : this.course.grip(s) < 0.4 ? 2 : 1; }
  loose(s: number): number { return this.course.loose?.(s) ?? 1 - this.course.grip(s); }
  soft(s: number): number { return this.course.soft?.(s) ?? 0; }
  hard(s: number): number { return this.course.hard?.(s) ?? 0; }
  /** Mud, deep sand and fresh snow of the flat game. The bog is deep; the puddles of the race and the banks of a ford have firm ground close below. */
  bed(s: number): Bed | null {
    if (!this.flat) return null; const own = this.course.bed?.(s); if (own) return own;
    const wet = this.wet(s), bog = this.course.mud.some(m => m.deep && Math.abs(s - m.s) < m.len); return wet > 0.05 ? { soil: bog ? SOILS.bog : SOILS.mud, share: smooth(0, 0.8, wet), depth: bog ? 0.28 : 0.10 } : null;
  }

  ford(s: number): Ford | undefined { return this.course.fords.find(f => Math.abs(s - f.s) < 13); }
  water(s: number): number { return this.ford(s)?.level ?? -Infinity; }

  print(s: number, l: number): number {
    if (!this.used) return 0; if (this.flat) l = TRACK;
    const u = (l + HALF_WIDTH) / CELL_L, v = s / CELL_S, a = Math.floor(u), b = Math.floor(v);
    if (a < 0 || b < 0 || a >= COLS - 1 || b >= this.rows - 1) return 0;
    const f = u - a, g = v - b, q = b * COLS + a, P = this.prints;
    return (P[q] * (1 - f) + P[q + 1] * f) * (1 - g) + (P[q + COLS] * (1 - f) + P[q + COLS + 1] * f) * g;
  }

  /** Move every cell under the tread towards `depth` by `share`, and squeeze up a lip of 22% beside it. */
  press(s: number, l: number, half: number, depth: number, share: number, slump = 0): void {
    if (this.flat) { if (l < 0) return; l = TRACK; } // both tyres of an axle press the same rut, once
    const P = this.prints, run = slump ? depth / slump : 0;
    const b0 = Math.max(0, Math.round((s - 0.16 - run) / CELL_S)), b1 = Math.min(this.rows - 1, Math.round((s + 0.16 + run) / CELL_S));
    const a0 = Math.max(0, Math.ceil((l - half - 0.2 + HALF_WIDTH) / CELL_L)), a1 = Math.min(COLS - 1, Math.floor((l + half + 0.2 + HALF_WIDTH) / CELL_L));
    let any = false;
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const q = b * COLS + a, old = P[q], deep = run ? depth - slump * Math.max(0, Math.abs(b * CELL_S - s) - 0.24) : depth;
      if (Math.abs(a * CELL_L - HALF_WIDTH - l) < half + 0.03) {
        if (deep > old) { P[q] += (deep - old) * clamp(share, 0, 1); any = true; }
      } else if (deep > 0.03) {
        const lip = -0.22 * deep;
        if (lip < old && old <= 0) { P[q] += (lip - old) * clamp(share, 0, 1) * 0.6; any = true; }
      }
    }
    if (any) { this.used = true; this.version++; }
  }

  /** A restart: every rut is gone. */
  heal(): void { if (this.used) { this.prints.fill(0); this.used = false; this.version++; } }
}
