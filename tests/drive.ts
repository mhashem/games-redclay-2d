// Puts the test driver behind the wheel, on a whole course or on one obstacle.
import type { CourseName } from '../src/sim/ground';
import { Wide } from './wide';
import { Loose } from '../src/sim/loose';
import type { Range } from '../src/sim/trucks';
import { driver } from './driver2d.js';
import { input, spec, STEP, Truck } from './kit';
import type { Input } from '../src/sim/truck';

export interface Result { ok: boolean; why: string; time: number; health: number; peak: number; truck: Truck; ground: Wide }
export interface How { skill?: number; range?: Range; locks?: number; psi?: number; only?: string; line?: number; limit?: number; drive?: (t: Truck) => Partial<Input> }
const grounds = new Map<string, Wide>();

export function drive(id: string, course: CourseName, how: How = {}): Result {
  const P = spec(id), g = grounds.get(course) ?? new Wide(course), c = g.course, trail = course !== 'race', o = how.only ? c.obs.find(o => o.kind === how.only) : undefined;
  grounds.set(course, g); g.heal();
  const t = new Truck(P, g, o ? o.s - o.half - 16 : c.START), loose = new Loose(g), memory = {}, end = o ? o.s + o.half + P.Lr + 1 : c.FINISH, limit = how.limit ?? (o ? 90 : 900);
  t.loose = loose; t.wear = trail; t.psi = how.psi ?? (trail ? P.tyre.trail : P.tyre.road);
  let time = 0, still = 0;
  const seen = trail ? { ...c, name: 'trail' } : c; // the given driver knows two kinds of course: trails and races
  const done = (why: string): Result => ({ ok: !why, why, time, health: Math.min(...t.health), peak: Math.max(...t.peak), truck: t, ground: g });
  while (t.s < end) {
    const d = driver({ s: t.s, v: t.v, low: t.low, strain: Math.max(...t.strain), slip: t.slip }, P, seen, memory, how.skill ?? 1);
    t.setRange(how.range ?? d.range as Range); loose.wake(t.s);
    const pedals = how.drive ? how.drive(t) : d.reverse > 0 ? { brake: d.reverse } : { gas: d.gas, brake: d.brake };
    t.step(input({ line: how.line ?? d.line, locks: how.locks ?? d.locks, ...pedals })); loose.step(); time += STEP; t.events.length = 0;
    if (!Number.isFinite(t.s + t.y + t.roll + t.eng)) return done('not a number');
    if (t.broken[0] || t.broken[1]) return done('axle broke');
    if (Math.abs(t.roll) > 1.2) return done('tipped over');
    still = Math.abs(t.v) < 0.12 ? still + STEP : 0;
    if (still > 8) return done('stuck'); if (time > limit) return done('out of time');
  }
  return done('');
}
