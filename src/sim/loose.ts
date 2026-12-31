// Loose rocks and branches lying on the obstacles. A tyre climbs over them and shoves them along.
import { clamp, rng } from './course2d.js';
import { TRACK, type Ground } from './ground';
import { G } from './trucks';
import type { LooseThings } from './truck';

export interface Thing {
  kind: 'rock' | 'branch'; r: number; len: number; mass: number;
  s: number; l: number; y: number; vs: number; vy: number; turn: number; shape: number;
  /** Where it lay at the start. */
  home: number;
  fs: number; fy: number;
}
const ROCKS: Record<string, number> = { climb: 10, rocks: 9, boulders: 9, steps: 5, drop: 10, side: 5, ruts: 3, washout: 7, gully: 4, stairs: 4, slab: 4 };
const REACH = 9;

export class Loose implements LooseThings {
  readonly things: Thing[] = [];
  private active: Thing[] = [];

  constructor(private readonly ground: Ground) {
    const R = rng(5), c = ground.course, trail = c.name !== 'race';
    const put = (kind: Thing['kind'], s: number, l: number, r: number, len = 0) => this.things.push({
      kind, r, len, mass: kind === 'rock' ? 4.19 * r ** 3 * 0.7 * 2600 : 3.14 * r * r * len * 650, s, l, home: s, y: 0, vs: 0, vy: 0, turn: R() * 6.28, shape: Math.floor(R() * 1000), fs: 0, fy: 0
    });
    // On the frozen pass the stones lie half buried
    if (trail) for (const o of c.obs) {
      for (let i = 0; i < (ROCKS[o.kind] ?? 0); i++) put('rock', o.s + (R() * 2 - 1) * (o.half - 2), ground.flat ? TRACK : (R() * 2 - 1) * 2.9, ground.flat ? (0.045 + 0.05 * R()) * (c.name === 'snow' ? 0.65 : 1) : 0.09 + 0.11 * R());
      if ((o.kind === 'logs' || o.kind === 'ruts' || o.kind === 'side') && c.name === 'trail') for (let i = 0; i < 3; i++) put('branch', o.s - o.half - 3 + R() * 6, ground.flat ? TRACK : (R() * 2 - 1) * 1.6, 0.035 + 0.03 * R(), 1.1 + R());
    }
    this.reset();
  }

  reset(): void { for (const o of this.things) { o.s = o.home; o.vs = o.vy = o.fs = o.fy = 0; o.y = this.rest(o); } this.active = []; }
  private rest(o: Thing): number { return this.ground.height(o.s, o.l) + o.r * 0.7; }

  /** Pick what lies near the truck. Everything else sleeps. */
  wake(s: number): void { this.active = this.things.filter(o => Math.abs(o.s - s) < REACH); }
  near(s: number): boolean { for (const o of this.active) if (Math.abs(o.s - s) < 0.9) return true; return false; }

  private over(o: Thing, s: number, l: number): number {
    const across = o.len ? Math.max(0, Math.abs(l - o.l) - o.len / 2) : l - o.l, d2 = (s - o.s) ** 2 + across * across, r = o.kind === 'rock' ? o.r * 0.9 : o.r;
    return d2 < r * r ? o.y + Math.sqrt(r * r - d2) : -Infinity;
  }
  top(s: number, l: number): number { if (this.ground.flat) l = TRACK; let h = -Infinity; for (const o of this.active) h = Math.max(h, this.over(o, s, l)); return h; }
  /** The share of a tyre's force that the thing under it gets back. */
  push(s: number, l: number, fs: number, fy: number): void {
    if (this.ground.flat) l = TRACK;
    let best: Thing | null = null, d = 0.45;
    for (const o of this.active) { const q = Math.hypot(o.s - s, Math.max(0, Math.abs(o.l - l) - o.len / 2)); if (q < d) { d = q; best = o; } }
    if (best) { best.fs += fs; best.fy += fy; }
  }

  /** One step of the game; `slices` pushes were added up since the last one. */
  step(dt: number, slices: number): void {
    for (const o of this.active) {
      const rest = this.rest(o), fs = o.fs / slices, press = Math.max(0, -o.fy / slices); o.fs = o.fy = 0;
      if (o.y > rest + 0.01) { o.vy -= G * dt; o.y += o.vy * dt; if (o.y < rest) { o.y = rest; o.vy = 0; } }
      else {
        o.y = rest; o.vy = 0;
        const slope = clamp((this.ground.height(o.s + 0.1, o.l) - this.ground.height(o.s - 0.1, o.l)) / 0.2, -1.5, 1.5);
        const drive = fs - (o.mass * G + press) * slope / (1 + slope * slope), hold = [0.8, 0.35, 0.15][this.ground.cold(o.s)] * (o.mass * G + press);
        if (Math.abs(o.vs) < 0.02 && Math.abs(drive) < hold) { o.vs = 0; continue; }
        const v = o.vs + (drive - Math.sign(o.vs || drive) * hold) / o.mass * dt;
        o.vs = o.vs && v * o.vs < 0 && Math.abs(drive) < hold ? 0 : clamp(v, -3, 3);
      }
      o.s += o.vs * dt; o.turn += o.vs * dt / o.r;
    }
  }
}
