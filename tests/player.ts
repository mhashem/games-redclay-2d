// A careful human on the flat game: picks the range on the sign, feeds in gas until the truck moves at a calm speed, eases off when an axle
// suffers, takes a new run when stuck. It uses nothing but what a player has: gas, brake and the range lever.
import type { Game, Pedals } from '../src/sim/game';
import type { Range } from '../src/sim/trucks';

export interface PlayerMemory { gas: number; still: number; back: number; most?: number; spun?: boolean }
export const player = (g: Game, m: PlayerMemory): Pedals => {
  const t = g.truck, dt = 1 / 120, o = g.trail ? g.ground.course.obs.find(o => t.s > o.s - o.half - 22 && t.s < o.s + o.half + 4) : undefined;
  let want = g.trail ? 6 : 17, range: Range = g.fit('4H');
  if (o) { want = o.v * 1.05; range = g.fit(o.need as Range); if (range !== o.need) want = Math.max(want, range === '2H' && o.kind === 'climb' ? 9 : range === '2H' ? 3 : 2.3); /* no low range, or no driven front wheels: roll through, with a run-up */ } else if (g.trail) for (const q of g.ground.course.obs) if (q.s > t.s) { const room = q.s - q.half - 10 - t.s; want = Math.min(want, Math.sqrt(q.v * q.v + 2 * 1.4 * Math.max(0, room))); break; }
  if (!g.trail) for (const q of g.ground.course.obs) { const room = q.s - q.half - 6 - t.s; if (t.s < q.s + q.half) { want = Math.min(want, Math.sqrt(q.v * q.v + 2 * 3 * Math.max(0, room))); break; } }
  if ((t.nextRange ?? t.range) !== range && Math.abs(t.v) < g.sp.lowBelow * 0.9) g.setRange(range); else if ((t.nextRange ?? t.range) !== range) want = Math.min(want, g.sp.lowBelow * 0.8);
  if (m.back > 0) { m.back -= dt; m.gas = 0.1; return { gas: 0, brake: m.back > 0.3 ? 0.35 : 0, hand: false }; }
  const v = t.dir < 0 ? Math.min(0, t.v) : t.v, strain = Math.max(...t.strain); if (t.dir < 0) return { gas: t.v < -1 ? 0.7 : 0.15, brake: 0, hand: false }; // in reverse the gas pedal brakes
  m.still = v < 0.12 && m.gas > 0.9 ? m.still + dt : 0; if (m.still > 1.5) { m.still = 0; m.back = 1.9; }
  const lack = want - v; m.gas += (lack > 0 ? 0.30 + 0.25 * Math.min(1, lack) : lack * 1.5) * dt; if (strain > 0.80 && v > 0.1) m.gas -= 1.2 * dt; const cold = g.ground.cold(t.s) > 0 && !g.ground.bed(t.s)?.share; // deep fresh snow wants gas, packed snow a light foot
  // On snow the first spin already costs grip: remember how much gas was too much and stay a little below it for a while
  if (cold && t.slip > 0.7) { if (!m.spun) m.most = m.gas * 0.94; m.spun = true; m.gas -= 0.8 * dt; } else if (t.slip > 2.5) m.gas -= 0.8 * dt;
  m.most = cold ? Math.min(1, (m.most ?? 1) + 0.06 * dt) : 1; if (t.slip < 0.2) m.spun = false; m.gas = Math.min(m.gas, Math.max(0.5, m.most));
  m.gas = Math.min(1, Math.max(0, m.gas));
  return { gas: lack < -0.25 ? 0 : m.gas, brake: lack < -0.35 ? Math.min(0.8, 0.12 - lack * 0.35) : 0, hand: false };
};
