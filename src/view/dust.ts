// Dust behind the wheels. No physics engine: a few dozen clouds, each with a place, a speed and a size. What a wheel raises follows from
// what the simulation already knows: the load on it, how fast it rolls and how fast it scrubs over the ground.
//
//   Raised    by rolling (load x speed) and by scrubbing (load x slip, the work of friction), only where the ground is dry
//   Spread    a cloud mixes with the air: its area grows with time, faster in the wake of a fast truck
//   Thinning  the same dust over more area lets more light through (Beer-Lambert), so clouds fade by growing, not by a timer alone
//   Nature    how long a cloud lives, how high it goes and whether it falls comes from the ground, see surfaces.ts
//   Drift     the truck drags air along behind it; further back only a light wind is left
import { clamp } from '../sim/course2d.js';
import { DUST, type Cloud } from './surfaces';

export interface Puff { on: boolean; s: number; y: number; vs: number; vy: number; r: number; dust: number; age: number; life: number; spin: number; turn: number; shape: number; front: boolean; cloud: Cloud }
/** One axle as the dust sees it. `along`: speed over the ground, m/s. `slip`: tread against ground, m/s. `load`: N on one tyre. */
export interface Tread { s: number; foot: number; along: number; slip: number; load: number; dry: number; cloud?: Cloud }

/** How much dust a tyre raises: 1 is a loaded tyre rolling at 22 km/h, or spinning at 11 km/h, on dry dirt. */
export function raised(o: Pick<Tread, 'along' | 'slip' | 'load' | 'dry'>): number { return Math.min(4, o.dry * clamp(o.load / 6000, 0, 2) * ((Math.abs(o.along) / 6) ** 1.3 + (Math.abs(o.slip) / 3) ** 1.2)); }
/** How dry the ground under a tyre is, 0 to 1. `land`: how dusty it is; `damp`: water and mud the tyre still carries. */
export function dryness(land: number, o: { wet: number; rock: number; water: boolean }, damp: number): number { return o.water ? 0 : clamp(land, 0, 1) * clamp(1 - 2.5 * o.wet, 0, 1) * (1 - 0.85 * clamp(o.rock, 0, 1)) * (1 - damp); }
/** How much light a cloud holds back, 0 to 1. */
export const cover = (p: Puff): number => Math.min(0.72, 1 - Math.exp(-p.dust / (p.r * p.r))) * clamp(p.age * 25, 0, 1) * clamp((p.life - p.age) / (0.45 * p.life), 0, 1);
/** How clearly it is drawn, 0 to 1: a flat drawing has to cover more than real dust does. */
export const seen = (p: Puff): number => Math.min(1, cover(p) * 2.6);
/** Half the width and half the height of a cloud as it is drawn, m: one that thins out gets smaller, more than it gets clear. */
export const size = (p: Puff): [number, number] => { const half = p.r * 1.45 * (0.5 + 0.5 * seen(p)); return [half, half * p.cloud.flat]; };

export class Dust {
  /** How often the clouds together cover the screen. The more they do, the fewer new ones come, each holding more. */
  crowd = 0; readonly puffs: Puff[]; private next = 0; private readonly due = [0, 0]; private readonly damp = [0, 0];
  constructor(count = 80, private readonly chance: () => number = Math.random) { this.puffs = Array.from({ length: count }, () => ({ on: false, s: 0, y: 0, vs: 0, vy: 0, r: 0, dust: 0, age: 0, life: 1, spin: 0, turn: 0, shape: 0, front: false, cloud: DUST })); }
  clear(): void { this.crowd = 0; for (const p of this.puffs) p.on = false; this.due.fill(0); this.damp.fill(0); }

  /** Water and mud a tyre carries: soaked at once, clean for five metres after it, dry again after thirteen. */
  carried(i: number, wet: boolean, metres: number): number { this.damp[i] = wet ? 1.6 : Math.max(0, this.damp[i] - metres / 8); return Math.min(1, this.damp[i]); }

  /** One axle on the ground for `dt`. `drop`: how hard it just came down, m/s. */
  tread(i: number, wheel: Tread, truck: number, dt: number, drop = 0): void {
    const { from } = wheel.cloud ?? DUST, o = from ? { ...wheel, dry: wheel.dry * clamp(Math.max(Math.abs(wheel.along) - from.roll, Math.abs(wheel.slip) - from.spin), 0, 1) } : wheel; // in full 1 m/s later
    const much = raised(o), R = this.chance; if (drop > 0.8 && o.dry > 0.05) for (let k = 0; k < 4; k++) this.puff(o, truck, 0.5 * o.dry * Math.min(2, drop), (k % 2 ? 1 : -1) * (0.6 + R()) * Math.min(2, drop));
    if (much < 0.02) { this.due[i] = 0; return; } // few clouds that hold more, rather than many: that is what a phone can draw
    const rate = (4 + 7 * Math.min(1, much)) * clamp((2.7 - this.crowd) / 1.2, 0.2, 1); this.due[i] += rate * dt; for (; this.due[i] >= 1; this.due[i]--) this.puff(o, truck, much * Math.min(2, 11 / rate), 0);
  }
  private puff(o: Tread, truck: number, much: number, side: number): void {
    const R = this.chance, c = o.cloud ?? DUST, back = -Math.sign(o.slip || o.along || 1), p = this.puffs[this.next = (this.next + 1) % this.puffs.length], quick = Math.abs(o.along) * 0.5 + Math.abs(o.slip);
    Object.assign(p, { on: true, s: o.s + back * (0.15 + 0.25 * R()), y: o.foot + 0.10, vs: truck * 0.35 + back * Math.abs(o.slip) * 0.30 + side + (R() - 0.5) * 0.8, cloud: c, vy: c.lift * (0.35 + 0.55 * Math.sqrt(quick) * (0.5 + R())), r: 0.16 + 0.08 * R() + 0.02 * Math.abs(o.along) /* a fast wheel leaves a long streak, not a dot */, dust: 0.36 * much * (0.7 + 0.6 * R()), age: 0, life: c.life * (1.7 + 1.6 * R() + 0.5 * Math.min(1, much)), spin: (R() - 0.5) * 0.9, turn: (R() - 0.5) * 0.8, shape: Math.floor(R() * 3), front: R() < 0.22 });
  }
  /** Every cloud `dt` further. `at`: the end of the truck that comes last, m along the road, and its length; `wind` in m/s. */
  step(dt: number, at: number, long: number, truck: number, wind: number, height: (s: number) => number): void {
    for (const p of this.puffs) {
      if (!p.on) continue; p.age += dt; if (p.age >= p.life) { p.on = false; continue; }
      const behind = (at - p.s) * Math.sign(truck || 1), away = Math.max(0, behind, -behind - long), wake = truck * 0.42 * Math.exp(-away / 4), k = 1 - Math.exp(-3 * dt);
      p.vs += (wind + wake - p.vs) * k; p.vy += (-p.cloud.fall - p.vy) * k; p.s += p.vs * dt; p.y += p.vy * dt; p.turn += p.spin * dt;
      // area grows evenly with time, and faster where the truck stirs the air
      p.r = Math.sqrt(p.r * p.r + p.cloud.grow * (0.22 + 0.11 * Math.abs(wake)) * dt); const low = height(p.s) + 0.35 * p.r * p.cloud.flat; if (p.y < low) { p.y = low; p.vy = Math.max(0, p.vy); }
    }
  }
}
