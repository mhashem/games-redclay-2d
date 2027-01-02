// A quick driver who knows the course: full gas, but off it in time before every jump, dip and foot of a hill, so the truck comes down softly.
// It sets the scale for the medals. It sees the line of the ground ahead and has gas and brake, as a player does.
import { G } from '../src/sim/trucks';
import type { Game, Pedals } from '../src/sim/game';

/** How long a jump it allows itself, s, and how late it brakes, m/s2. */
export interface Nerve { air: number; brake: number }
/** Twenty drivers, from calm to bold. */
export const NERVES: Nerve[] = [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.8, 0.9, 1].flatMap(air => [4, 7].map(brake => ({ air, brake })));

// How it drives. These, and the twenty above, are guesses, found by trying what makes it quick; none is measured on a real driver. The limits for gold and silver
// hang on them: a better guess makes its best race quicker, and the limits tighter.
/** Metres between two looks at the ground, and the slowest and the fastest it ever wants to go, m/s. */
const STEP = 0.5, SLOWEST = 3, FASTEST = 60;
/** The last metres of a ramp, which throw the truck; how far a dip reaches either way, m; and how hard it lets a dip press the truck down, in weights. */
const RAMP = 5, REACH = 3, DIP = 9;
/** How far ahead of the front wheels it looks, s. */
const AHEAD = 0.15;
/** How much too fast it may be before it brakes, m/s, and how much of the brake it takes for each m/s too fast. The gas is down from 1 m/s too slow. */
const SLACK = 0.5, BRAKE = 0.4;
// How finely its pace is worked out, and no part of how it drives: seconds between two moments of a jump, how often the search for a speed halves what is left,
// and the metres of ground beyond the finish that it has a pace for and that a jump may still land on.
const MOMENT = 0.05, HALVINGS = 12, RUNOUT = 20, LANDING = 300;
/** The fastest it may pass each half metre of the course. */
function pace(g: Game, { air, brake }: Nerve): number[] {
  const n = Math.ceil((g.ground.course.FINISH + RUNOUT) / STEP), h = Array.from({ length: n + LANDING / STEP }, (_, i) => g.ground.height(i * STEP, 0)), ramp = RAMP / STEP, reach = REACH / STEP;
  /** Seconds in the air for a truck that leaves the ground here at this speed, in the direction of the last metres. */
  const flight = (i: number, v: number): number => {
    const slope = (h[i] - h[i - ramp]) / RAMP, along = v / Math.sqrt(1 + slope * slope);
    for (let t = MOMENT; ; t += MOMENT) { const x = i + along * t / STEP, j = Math.floor(x); if (h[i] + along * slope * t - G / 2 * t * t <= h[j] + (h[j + 1] - h[j]) * (x - j)) return t; }
  };
  const v = h.slice(0, n).map((_, i) => {
    if (i < ramp) return FASTEST; let low = SLOWEST, high = FASTEST; for (let k = 0; k < HALVINGS; k++) { const mid = (low + high) / 2; if (flight(i, mid) > air) high = mid; else low = mid; }
    const bend = (h[i - reach] - 2 * h[i] + h[i + reach]) / REACH ** 2; return bend > 0 ? Math.min(low, Math.sqrt(DIP * G / bend)) : low;
  });
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * STEP)); return v;
}
export function racer(g: Game, nerve: Nerve): () => Pedals {
  const v = pace(g, nerve), t = g.truck;
  return () => { const lack = v[Math.min(v.length - 1, Math.max(0, Math.floor((t.s + g.sp.Lf + t.v * AHEAD) / STEP)))] - t.v; return { gas: Math.min(1, Math.max(0, lack)), brake: lack < -SLACK ? Math.min(1, -lack * BRAKE) : 0, hand: false }; };
}
