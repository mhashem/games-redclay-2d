// Solid bits that a wheel throws: lumps out of a drift, crumbs off packed snow, chips off ice. How many, how fast and how big follows from
// what the simulation already knows about the wheel; what kind comes from the ground, see surfaces.ts. Nothing in here touches the page.
import { clamp, lerp } from '../sim/course2d.js';
import { thrown } from './mud';
import type { Throw } from './surfaces';

/** One wheel as its lumps see it. `along` and `into`: speed along the ground and down into it, m/s. `slope`: rise of the ground ahead. `slip`: tread against ground, m/s. `load`: N on the tyre. `rock`: how much of the ground is bare stone, 0 to 1. `chains`: snow chains on it. */
export interface Bite { on: boolean; along: number; into: number; slope: number; slip: number; load: number; rock: number; chains: boolean }
/** One lump on its way: where it leaves, as an angle around the wheel from its foot towards the back (rad; below zero in front of it), its speed in m/s and its size in m across. */
export interface Lump { look: Throw['look']; at: number; vs: number; vy: number; across: number }

/** The most that one wheel throws of each kind in a second: the picture has 520 bits for everything, and a lump flies for about half a second. */
const MOST = 160;

/** What one wheel throws. */
export class Lumps {
  private due = 0; private ploughed = 0; private deep = false;
  constructor(private readonly chance: () => number = Math.random) {}
  /** A new drive. */ clear(): void { this.due = this.ploughed = 0; this.deep = false; }

  /** The lumps of the next `dt` seconds on ground that throws `f`, or none of its own. */
  tread(f: Throw | undefined, o: Bite, dt: number): Lump[] {
    const out: Lump[] = [], was = this.deep; this.deep = o.on && !!f?.bow; if (!f || !o.on) return out;
    const much = (v: number, over?: { from: number; each: number }): number => over ? over.each * Math.max(0, Math.abs(v) - over.from) : 0;
    this.due += dt * Math.min(MOST, (much(o.slip, f.spin) + much(o.along, o.chains && f.chains || f.roll)) * clamp(o.load / 6000, 0, 1.5) * (1 - 0.7 * clamp(o.rock, 0, 1))); for (; this.due >= 1; this.due--) out.push(this.fling(f, o));
    if (f.bow) { const inside = much(o.along, f.bow); this.ploughed += (was ? 0 : Math.min(80, inside * f.bow.entry)) + dt * Math.min(MOST, inside); for (; this.ploughed >= 1; this.ploughed--) out.push(this.plough(f, o, f.bow.push)); }
    return out;
  }
  /** The wheel drives into it and shoves it up in front, by the same rule as mud, but never over the roof. */
  private plough(f: Throw, o: Bite, push: number): Lump {
    const { vs, vy } = thrown(o.along * push, o.into, o.slope, this.chance);
    return { look: f.look, at: -Math.sign(o.along) * (0.35 + 0.5 * this.chance()), vs, vy: Math.min(vy, 4 + this.chance()), across: this.size(f) };
  }
  /** The tread takes a lump along a little way round the wheel and lets go: it leaves the way the tread moves there, at part of its speed. */
  private fling(f: Throw, o: Bite): Lump {
    const R = this.chance, tread = o.along + o.slip, way = Math.sign(tread || o.along || 1), at = lerp(...f.up, R()), fast = Math.abs(tread) * (0.45 + 0.5 * R());
    return { look: f.look, at: way * at, vs: o.along - way * Math.cos(at) * fast, vy: 0.4 + Math.sin(at) * fast, across: this.size(f) };
  }
  private size(f: Throw): number { return lerp(...f.across, this.chance()); }
}
