// A quick driver who knows the course: full gas, but off it in time before every jump, dip and foot of a hill, so the truck comes down softly.
// It sets the scale for the medals. It sees the line of the ground ahead and has gas and brake, as a player does.
import { G } from '../src/sim/trucks';
import type { Game, Pedals } from '../src/sim/game';

/** How long a jump it allows itself, s, and how late it brakes, m/s2. */
export interface Nerve { air: number; brake: number }
/** Twenty drivers, from calm to bold. */
export const NERVES: Nerve[] = [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.8, 0.9, 1].flatMap(air => [4, 7].map(brake => ({ air, brake })));

/** Metres between two looks at the ground; the fastest it ever goes, m/s; the last metres of a ramp, which throw the truck; how far a dip reaches either way; and
 *  how hard it lets a dip press the truck down, in weights. Found by trying what makes it quick. */
const STEP = 0.5, FASTEST = 60, RAMP = 5, REACH = 3, DIP = 9;
/** The fastest it may pass each half metre of the course. */
function pace(g: Game, { air, brake }: Nerve): number[] {
  const n = Math.ceil((g.ground.course.FINISH + 20) / STEP), h = Array.from({ length: n + 600 }, (_, i) => g.ground.height(i * STEP, 0)), ramp = RAMP / STEP, reach = REACH / STEP;
  /** Seconds in the air for a truck that leaves the ground here at this speed, in the direction of the last metres. */
  const flight = (i: number, v: number): number => {
    const slope = (h[i] - h[i - ramp]) / RAMP, along = v / Math.sqrt(1 + slope * slope);
    for (let t = 0.05; ; t += 0.05) { const x = i + along * t / STEP, j = Math.floor(x); if (h[i] + along * slope * t - G / 2 * t * t <= h[j] + (h[j + 1] - h[j]) * (x - j)) return t; }
  };
  const v = h.slice(0, n).map((_, i) => {
    if (i < ramp) return FASTEST; let low = 3, high = FASTEST; for (let k = 0; k < 12; k++) { const mid = (low + high) / 2; if (flight(i, mid) > air) high = mid; else low = mid; }
    const bend = (h[i - reach] - 2 * h[i] + h[i + reach]) / REACH ** 2; return bend > 0 ? Math.min(low, Math.sqrt(DIP * G / bend)) : low;
  });
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * STEP)); return v;
}
export function racer(g: Game, nerve: Nerve): () => Pedals {
  const v = pace(g, nerve), t = g.truck;
  return () => { const lack = v[Math.min(v.length - 1, Math.max(0, Math.floor((t.s + g.sp.Lf + t.v * 0.15) / STEP)))] - t.v; return { gas: Math.min(1, Math.max(0, lack)), brake: lack < -0.5 ? Math.min(1, -lack * 0.4) : 0, hand: false }; };
}
