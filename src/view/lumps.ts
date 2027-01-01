// Solid bits that a wheel throws: lumps out of a drift, crumbs off packed snow, chips off ice. How many, how fast and how big follows from
// what the simulation already knows about the wheel; what kind comes from the ground, see surfaces.ts. Nothing in here touches the page.
import { clamp, lerp } from '../sim/course2d.js';
import type { Throw } from './surfaces';

/** One wheel as its lumps see it. `along`: speed over the ground, m/s. `slip`: tread against ground, m/s. `load`: N on the tyre. */
export interface Bite { on: boolean; along: number; slip: number; load: number }
/** One lump on its way: where it leaves, as an angle around the wheel from its foot towards the back (rad), its speed in m/s and its size in m across. */
export interface Lump { at: number; vs: number; vy: number; across: number }

/** What one wheel throws. */
export class Lumps {
  private due = 0;
  constructor(private readonly chance: () => number = Math.random) {}

  /** The lumps of the next `dt` seconds on ground that throws `f`, or none of its own. */
  tread(f: Throw | undefined, o: Bite, dt: number): Lump[] {
    const out: Lump[] = []; if (!f || !o.on) return out;
    this.due += dt * f.spin.each * Math.max(0, Math.abs(o.slip) - f.spin.from) * clamp(o.load / 6000, 0, 1.5); for (; this.due >= 1; this.due--) out.push(this.fling(f, o)); return out;
  }
  /** The tread takes a lump along a little way round the wheel and lets go: it leaves the way the tread moves there, at part of its speed. */
  private fling(f: Throw, o: Bite): Lump {
    const R = this.chance, tread = o.along + o.slip, way = Math.sign(tread || o.along || 1), at = lerp(...f.up, R()), fast = Math.abs(tread) * (0.45 + 0.5 * R());
    return { at: way * at, vs: o.along - way * Math.cos(at) * fast, vy: 0.4 + Math.sin(at) * fast, across: this.size(f) };
  }
  /** Many small ones, few big ones. */
  private size(f: Throw): number { return lerp(...f.across, this.chance() ** 1.5); }
}
