import { describe, expect, test } from 'vitest';
import { Game, NAMES } from '../src/sim/game';
import { land, LAND_NAMES } from '../src/sim/lands';
import { drive } from './drive';
import { driver } from './driver2d.js';
import { say, spec } from './kit';

describe('the desert, the frozen pass and the canyon', () => {
  test('every land has ten obstacles in order, each with a name, a hint and room before the next', () => {
    for (const n of LAND_NAMES) { const c = land(n); expect(c.obs).toHaveLength(10); let end = c.START; for (const o of c.obs) { expect(NAMES[o.kind], o.kind).toHaveLength(2); expect(o.s - o.half).toBeGreaterThan(end + 20); end = o.s + o.half; } expect(end).toBeLessThan(c.FINISH + 12); }
  });
  test('the lands bring at least twelve obstacles the jungle does not have', () => { const jungle = new Game('trail', spec('ridge')).ground.course.obs.map(o => o.kind), all = new Set(LAND_NAMES.flatMap(n => land(n).obs.map(o => o.kind)).filter(k => !jungle.includes(k))); say('new obstacles:', [...all].join(', ')); expect(all.size).toBeGreaterThanOrEqual(12); });
  test('the ground is the same every time and has no cracks: no step higher than half a metre between two places 5 cm apart', () => {
    for (const n of LAND_NAMES) { const a = land(n), b = land(n); for (let s = 5; s < a.LEN; s += 0.37) for (const l of [-0.85, 0, 0.85]) { const y = a.ground(s, l); expect(b.ground(s, l)).toBe(y); if (!(Math.abs(a.ground(s + 0.05, l) - y) < 0.5)) throw new Error(`${n} jumps at ${s}, ${l}`); } }
  });
  test('a new land plays by the rules of the trail: no countdown, axles wear, the winch is a tow', () => { const g = new Game('desert', spec('mesa')); expect(g.trail).toBe(true); expect(g.phase).toBe('drive'); expect(g.truck.wear).toBe(true); g.help = true; g.rescue(); expect(g.tows).toBe(1); });
  test('ice gives a quarter of the grip of the snow round it, and bare rock does not sink', () => { const s = new Game('snow', spec('ridge')).ground, ice = s.course.obs.find(o => o.kind === 'ice')!; expect(s.grip(ice.s)).toBeLessThan(0.3); expect(s.loose(ice.s)).toBe(0); expect(s.grip(ice.s + 40)).toBeGreaterThan(0.65); const c = new Game('canyon', spec('ridge')).ground; expect(c.hard(c.course.obs[0].s)).toBe(1); });
  test.each([['desert', 'dune'], ['desert', 'ledge'], ['snow', 'corduroy'], ['snow', 'climb'], ['canyon', 'stairs'], ['canyon', 'ledge']] as const)('%s: Ridge in 2H cannot pass the %s', (n, only) => { const r = drive('ridge', n, { only, range: '2H', limit: 60 }); say(n, only, '2H', r.why); expect(r.ok).toBe(false); });
  test.each([['desert', 'twist', 0.05], ['snow', 'drift', 0.05], ['snow', 'ruts', 0.05], ['canyon', 'slab', 0.05]] as const)('%s: rushing the %s flat out costs axle health', (n, only, cost) => { const r = drive('ridge', n, { only, range: '4H', limit: 60, drive: () => ({ gas: 1 }) }); say(n, only, 'flat out costs', ((1 - r.health) * 100).toFixed(0), '%'); expect(1 - r.health).toBeGreaterThan(cost); });
});

describe('gas and brake are enough', () => {
  test.each([['ridge', 'trail'], ['atlas', 'trail'], ['mesa', 'trail'], ['clay', 'trail'], ['ridge', 'desert'], ['ridge', 'snow'], ['ridge', 'canyon']] as const)('a careful player in %s finishes the %s without any steering control, no winch, three stars', (id, course) => {
    const g = new Game(course, spec(id)), t = g.truck, seen = { ...g.ground.course, name: 'trail' }, m = {}; t.psi = g.sp.tyre.trail;
    while (g.phase === 'drive' && g.time < 900) { const d = driver({ s: t.s, v: t.v, low: t.low, strain: Math.max(...t.strain), slip: t.slip }, g.sp, seen, m, 1); if (d.range !== (t.nextRange ?? t.range)) t.setRange(d.range as '4H'); g.locks = Math.min(d.locks, g.lockSteps()); g.step({ gas: d.reverse ? 0 : d.gas, brake: d.reverse || d.brake, hand: false }); g.events.length = 0; }
    say(id, course, 'pedals only', g.time.toFixed(0), 's, axles', (g.health * 100).toFixed(0), '%'); expect(g.phase).toBe('done'); expect(g.stars).toBe(3);
  });
});
