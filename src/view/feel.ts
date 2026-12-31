// What the hands feel. Every push of the phone's motor comes from something the truck really does: a wheel that meets a stone, tyres that dig,
// an axle close to its limit. So a player feels an axle go before it snaps.
import { clamp } from '../sim/course2d.js';
import { G, type TruckSpec } from '../sim/trucks';

/** What is read from the truck. */
export interface Felt { sp: Pick<TruckSpec, 'mass'>; wheels: { on: boolean; load: number; slip: number; sunk: number; wet: number }[]; strain: number[]; broken: boolean[]; wear: boolean; scrape: number; gas: number }

export class Feel {
  private time = 0; private until = 0; private force = 0; private readonly calm = [NaN, NaN, NaN, NaN]; private readonly next = { bump: [0, 0, 0, 0], dig: 0, strain: 0, scrape: 0 };
  constructor(private readonly push: (ms: number, strength: number) => void, public on = true) {}

  /** A strong push is never cut short by a weaker one. */
  private give(ms: number, strength: number): void {
    if (!this.on || this.time < this.until && strength <= this.force) return; this.force = strength; this.until = this.time + ms / 1000; this.push(Math.round(ms), Math.round(clamp(strength, 0, 1) * 100) / 100);
  }

  /** Another truck, or the same one put somewhere else: its weight on the wheels is no bump. */
  settle(): void { this.calm.fill(NaN); }

  update(t: Felt, live: boolean, dt: number): void {
    this.time += dt; const rest = t.sp.mass * G / 4, n = this.next;
    t.wheels.forEach((w, i) => {
      // A bump is load that arrives faster than the springs carry it on. The two wheels of an axle roll as one, so one of them speaks
      if (Number.isNaN(this.calm[i])) this.calm[i] = w.load; const more = (w.load - this.calm[i]) / rest; this.calm[i] += (w.load - this.calm[i]) * (1 - Math.exp(-dt / 0.06)); if (i % 2 || !live) return;
      if (more > 0.45 && this.time > n.bump[i]) { n.bump[i] = this.time + 0.07; this.give(14 + 16 * clamp(more, 0, 1.5), 0.15 + 0.4 * clamp(more - 0.45, 0, 1.5)); }
    });
    if (!live) return;
    const dig = Math.max(...t.wheels.map(w => w.on && (w.sunk > 0.03 || w.wet > 0.35) ? Math.abs(w.slip) : 0)), strain = Math.max(...t.strain.map((x, a) => t.broken[a] ? 0 : x));
    if (dig > 0.6 && t.gas > 0.1 && this.time > n.dig) { n.dig = this.time + 0.09; this.give(20, 0.12 + 0.06 * clamp(dig, 0, 4)); }
    if (t.scrape > 0.05 && this.time > n.scrape) { n.scrape = this.time + 0.06; this.give(22, 0.2 + 0.4 * clamp(t.scrape, 0, 1)); }
    // The axle: slow and faint at 80% of what it can take, fast and hard at the limit
    if (t.wear && strain > 0.8 && this.time > n.strain) { const k = clamp((strain - 0.8) / 0.25, 0, 1); n.strain = this.time + 0.26 - 0.16 * k; this.give(28, 0.35 + 0.5 * k); }
  }

  hit(v: number): void { this.give(45, 0.35 + v * 0.1); } land(): void { this.give(50, 0.6); } snap(): void { this.give(260, 1); }
  clunk(): void { this.give(24, 0.5); } gear(): void { this.give(14, 0.35); } refuse(): void { this.give(40, 0.4); } passed(): void { this.give(35, 0.45); }
}
