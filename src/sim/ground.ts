// The ground under the tyres: the course as given, less what tyres have pressed into it.
import { course, clamp, noise, smooth, type Course, type Ford } from './course2d.js';
import { core, freeWith, fresh, mem, write } from './core';
import { SOILS, type Bed, type Soil } from './soil';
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

export const CELL_S = 0.15, BUCKET = 2;
/** Distance between two points of the line, and how far before the start it begins. core/src/ground.rs reads it the same way. */
const FINE = 0.04, BEFORE = 40;
/** Wind fills every step on the frozen pass with snow, up to what tyres can climb on it. */
const SNOW_FACE = 0.22;
/** Half the length of the boards on a bridge, m. The obstacle around them is longer: its ends are ordinary road. */
const BOARDS = 3.6;
/** How far from its middle the logs of a log road reach, m. */
const logged = (half: number): number => half - 1;
/** Heights are rounded to a thousandth of a millimetre, so browsers whose sine differs in the last digit still build the same road. */
const GRAIN = 2 ** 20;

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

/** One line of ground for both sides of the truck: a course, less what tyres have pressed into it. */
export class Ground implements Surface {
  readonly course: Course;
  readonly flat = true;
  /** The physics' name for it. */
  readonly handle: number;
  private readonly rocks: [number, number, number, number][][] = [];

  constructor(name: CourseName) {
    this.course = isLand(name) ? land(name) : course(name);
    // The course code looks at every rock on each call. Sorting them by place gives the same answer sooner.
    for (const k of this.course.rocks) for (let b = Math.floor((k[0] - k[2]) / BUCKET); b <= Math.floor((k[0] + k[2]) / BUCKET); b++) (this.rocks[b] ??= []).push(k);
    this.trace(); const g = this.handle = this.bake(); freeWith(this, () => core.ground_free(g));
  }

  stone(s: number): number {
    for (const o of this.course.obs) if (Math.abs(s - o.s) < o.half && ALONG[o.kind]) return 0;
    const near = this.rocks[Math.floor(s / BUCKET)];
    if (!near) return 0;
    let best = 0;
    for (const [a, b, r, h] of near) { const q = ((s - a) ** 2 + (TRACK - b) ** 2) / (r * r); if (q < 1) best = Math.max(best, h * 0.85 * (1 - q) ** 1.15); }
    return best;
  }

  /** The long shape of the road. Both strips of a tyre ask for the same places, so the last answers are kept. */
  private readonly seenAt = new Float64Array(64).fill(NaN); private readonly seen = new Float64Array(64); private next = 0;
  base(s: number): number {
    for (let i = 0; i < 12; i++) { const q = (this.next - 1 - i) & 63; if (this.seenAt[q] === s) return this.seen[q]; }
    const y = this.course.base(s); this.seenAt[this.next] = s; this.seen[this.next] = y; this.next = this.next + 1 & 63; return y;
  }
  /** The course before any truck drove on it. */
  fresh(s: number): number {
    const at = clamp((s + BEFORE) / FINE, 0, this.line.length - 2), i = Math.floor(at), f = at - i; return this.line[i] * (1 - f) + this.line[i + 1] * f;
  }
  /** The flat course as one line, a point every 4 cm. Edges are worn round over some 25 cm: here both wheels of an axle meet them at once. */
  private line = new Float64Array(2);
  private trace(): void {
    const n = Math.ceil((this.course.LEN + 60 + BEFORE) / FINE), raw = Float64Array.from({ length: n }, (_, i) => this.point(i * FINE - BEFORE)), w = [0.028, 0.066, 0.122, 0.180, 0.208, 0.180, 0.122, 0.066, 0.028];
    this.line = raw.map((_, i) => w.reduce((y, k, j) => y + k * raw[clamp(i + (j - 4), 0, n - 1)], 0));
    // No face steeper than tyres can hold on that ground: soil has gathered at the foot of every edge
    const h = this.line, low = this.course.obs.filter(o => o.need === '4L'), steep = (i: number) => { const s = i * FINE - BEFORE; return (this.cold(s) ? SNOW_FACE : (low.some(o => Math.abs(s - o.s) < o.half) ? 0.85 : 0.70) * this.course.grip(s)) * FINE; }; for (let i = n - 2; i >= 0; i--) h[i] = Math.max(h[i], h[i + 1] - steep(i)); for (let i = 1; i < n; i++) h[i] = Math.max(h[i], h[i - 1] - steep(i) * 1.5);
    for (let i = 0; i < n; i++) h[i] = Math.round(h[i] * GRAIN) / GRAIN;
  }
  private point(s: number): number {
    for (const o of this.course.obs) if (Math.abs(s - o.s) < o.half && ALONG[o.kind]) return this.base(s) + ALONG[o.kind](s - o.s, o.half) + this.fine(s);
    return this.base(s) + this.course.detail(s, TRACK) + this.stone(s);
  }
  private fine(s: number): number { return 0.03 * noise(s / 1.7, 0.6) + 0.015 * noise(s / 0.62, 41.3); }
  /** Trunks lying across the flat course, seen from their ends: place along the road and radius. */
  logs(): [number, number][] {
    const out: [number, number][] = []; if (this.course.name !== 'race') for (const o of this.course.obs) {
      if (o.kind === 'logs') for (const [d, r] of [[-6, 0.13], [-1.2, 0.17], [4.2, 0.185]]) out.push([o.s + d, r]);
      if (o.kind === 'corduroy') for (let i = -Math.floor(logged(o.half) / LOG_GAP); i * LOG_GAP <= logged(o.half); i++) out.push([o.s + i * LOG_GAP, LOG * (0.85 + 0.3 * noise(i * LOG_GAP * 3.1, 5))]);
    } return out;
  }
  height(s: number, _l = TRACK): number { return this.fresh(s) - this.print(s); }
  wet(s: number): number { return this.course.wet(s); }
  grip(s: number): number { return this.course.grip(s); }
  /** The boards of a bridge, the holes between them included. */
  deck(s: number): boolean { return this.course.obs.some(o => o.kind === 'bridge' && Math.abs(s - o.s) < BOARDS); }
  /** Timber under the tyre: the boards of a bridge or the logs of a log road. */
  wood(s: number): boolean { return this.deck(s) || this.course.obs.some(o => o.kind === 'corduroy' && Math.abs(s - o.s) < logged(o.half)); }
  /** Snow lies on this course wherever nothing else is said. */
  get snowy(): boolean { return this.course.name === 'snow'; }
  /** 1 on packed snow, 2 on ice, for the tread of the tyres. Around logs and boards the snow is swept thin: there tyres hold as on a dry road, a little beyond the timber itself. */
  cold(s: number): number { return !this.snowy || this.course.obs.some(o => (o.kind === 'corduroy' || o.kind === 'bridge') && Math.abs(s - o.s) < o.half) ? 0 : this.course.grip(s) < 0.4 ? 2 : 1; }
  loose(s: number): number { return this.course.loose?.(s) ?? 1 - this.course.grip(s); }
  soft(s: number): number { return this.course.soft?.(s) ?? 0; }
  hard(s: number): number { return this.course.hard?.(s) ?? 0; }
  /** Mud, deep sand and fresh snow of the flat game. The bog is deep; the puddles of the race and the banks of a ford have firm ground close below. */
  bed(s: number): Bed | null {
    const own = this.course.bed?.(s); if (own) return own;
    const wet = this.wet(s), bog = this.course.mud.some(m => m.deep && Math.abs(s - m.s) < m.len); return wet > 0.05 ? { soil: bog ? SOILS.bog : SOILS.mud, share: smooth(0, 0.8, wet), depth: bog ? 0.28 : 0.10 } : null;
  }

  ford(s: number): Ford | undefined { return this.course.fords.find(f => Math.abs(s - f.s) < 13); }
  water(s: number): number { return this.ford(s)?.level ?? -Infinity; }
  /** Where the water of a ford ends on both sides, on the road as nobody has driven on it yet, to 10 cm. */
  shores(f: Ford): [from: number, to: number] { let a = f.s, b = f.s; while (a > f.s - 13 && this.fresh(a - 0.1) < f.level) a -= 0.1; while (b < f.s + 13 && this.fresh(b + 0.1) < f.level) b += 0.1; return [a, b]; }

  /** Depth pressed in at this place, m. The ruts are kept with the physics, see core/src/ground.rs. */
  print(s: number): number { return core.strip_print(this.handle, s); }
  /** Moves the ground under a tread towards `depth` by `share`. */
  press(s: number, _l: number, _half: number, depth: number, share: number, slump = 0): void { core.strip_press(this.handle, s, depth, share, slump); }
  /** Goes up when a print changes, so the picture knows when to redraw. */
  get version(): number { return core.strip_version(this.handle); }
  /** A restart: every rut is gone. */
  heal(): void { core.strip_heal(this.handle); }

  /** Hands the course over: its line, and what lies on it at every point. Bare rock counts from 25 mm of stone. */
  private bake(): number {
    const n = this.line.length, g = fresh(core.strip_new(n, Math.ceil(this.course.LEN / CELL_S) + 1)), each = core.props(), soils: Soil[] = [], layers: string[] = [];
    mem.set(this.line, core.strip_line(g) / 8); const props = new Float32Array(n * each);
    for (let i = 0; i < n; i++) {
      const s = i * FINE - BEFORE, b = this.bed(s); let which = 0;
      if (b) { if (!soils.includes(b.soil)) soils.push(b.soil); const key = `${soils.indexOf(b.soil)} ${b.depth}`; which = layers.indexOf(key) + 1; if (!which) { const q = b.soil; which = layers.push(key); write([q.n, q.kc, q.kphi, q.c, q.tan, q.K, q.floor, b.depth]); core.strip_layer(g); } }
      props.set([Math.max(clamp(this.stone(s) * 40, 0, 1), this.hard(s)), this.wet(s), this.grip(s), this.loose(s), this.soft(s), this.cold(s), which, b?.share ?? 0], i * each);
    }
    for (const f of this.course.fords) core.strip_ford(g, f.s, f.level); fresh(0);
    new Float32Array(core.memory.buffer, core.strip_props(g), n * each).set(props); return g;
  }
}
