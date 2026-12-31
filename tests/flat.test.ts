// The game is flat: one line of ground, seen from the side. These are its own promises, apart from the physics targets of the four-wheel truck.
import { describe, expect, test } from 'vitest';
import { Game, type CourseName } from '../src/sim/game';
import { Ground } from '../src/sim/ground';
import type { Range } from '../src/sim/trucks';
import { player } from './player';
import { say, spec } from './kit';

const COURSES: CourseName[] = ['trail', 'desert', 'snow', 'canyon', 'race'];
/** Drive Ridge over one obstacle. `gas` gets the speed and the obstacle's own speed. */
function over(course: CourseName, kind: string, range: Range, gas: (v: number, calm: number) => number, runUp = 16, rolling = 0): { passed: boolean; lost: number } {
  const g = new Game(course, spec('ridge')), t = g.truck, o = g.ground.course.obs.find(o => o.kind === kind)!; g.passed = g.ground.course.obs.indexOf(o); t.place(o.s - o.half - runUp); t.setRange(range); for (let i = 0; i < 150; i++) g.step({ gas: 0, brake: 0, hand: true });
  if (rolling) { t.v = t.vs = rolling; for (const w of t.wheels) w.om = rolling / t.sp.R; }
  for (let i = 0; i < 120 * 60 && t.s < o.s + o.half + 4 && !t.broken.includes(true); i++) g.step({ gas: gas(t.v, o.v), brake: 0, hand: false }); return { passed: t.s >= o.s + o.half, lost: 1 - Math.min(...t.health) };
}

describe('a real 2D game', () => {
  test('left and right wheels stand on the same line of ground everywhere', () => { for (const c of COURSES) { const g = new Ground(c, true); for (let s = 0; s < g.course.LEN; s += 0.7) for (const l of [-2, -0.85, 0, 1.4]) if (g.height(s, l) !== g.height(s, 0.85)) throw new Error(`${c} at ${s}`); } });
  test('no truck ever leans or rolls sideways, not even flat out over every obstacle for a minute', () => {
    for (const c of COURSES) for (const id of ['ridge', 'atlas', 'mesa', 'clay']) { const g = new Game(c, spec(id)); for (let i = 0; i < 120 * 60 && g.phase !== 'done'; i++) { g.step({ gas: 1, brake: 0, hand: false }); if (g.help) g.rescue(); const [a, b, d, e] = g.truck.wheels; if (g.truck.roll !== 0 || a.y !== b.y || d.y !== e.y) throw new Error(`${id} leans in ${c} at ${g.truck.s.toFixed(1)}`); } }
  });
  test('no face going up is a wall: at most 0.85 of the grip where the sign asks for 4L, 0.70 elsewhere', () => { for (const c of COURSES) { const g = new Ground(c, true); let most = 0; for (let s = 1; s < g.course.LEN; s += 0.04) { const low = g.course.obs.some(o => o.need === '4L' && Math.abs(s - o.s) < o.half + 0.1), rise = (g.height(s + 0.04, 0) - g.height(s, 0)) / 0.04, grip = Math.max(g.grip(s), g.grip(s + 0.08), g.grip(s - 0.08)) * (g.cold(s) ? 0.35 / 0.74 : 1); /* packed snow holds 0.35 */ most = Math.max(most, rise / grip); if (rise > (low ? 0.85 : 0.70) * grip + 0.01) throw new Error(`${c}: ${rise.toFixed(2)} at ${s.toFixed(2)}`); } say(c, 'steepest rise', most.toFixed(2), 'of the grip'); } });
  test.each([['trail', 'ruts', 0.15], ['trail', 'side', 0.40], ['trail', 'rocks', 0.15], ['trail', 'steps', 0.10], ['desert', 'whoops', 0.30], ['desert', 'twist', 0.30], ['canyon', 'side', 0.40], ['canyon', 'gully', 0.10]] as const)('%s: a player who rushes the %s damages an axle', (c, kind, cost) => { const lost = [12, 14, 16, 18, 20].map(m => over(c, kind, '4H', () => 1, m).lost), mean = lost.reduce((a, v) => a + v) / 5; /* how hard it lands depends on the run-up */ say(c, kind, 'flat out costs', lost.map(v => (v * 100).toFixed(0)).join(', '), '%'); expect(mean).toBeGreaterThan(cost); });
  // From a standstill nobody gets fast on snow any more, so here the player comes rolling in at 29 km/h
  test('snow: a player who comes to the ruts too fast damages an axle', () => { const lost = [12, 14, 16, 18, 20].map(m => over('snow', 'ruts', '4H', () => 1, m, 8).lost); say('snow ruts at speed cost', lost.map(v => (v * 100).toFixed(0)).join(', '), '%'); expect(lost.reduce((a, v) => a + v) / 5).toBeGreaterThan(0.20); });
  test('snow: whoever floors it in 2H digs in before the drifts are behind, and 4H rolls through them', () => { expect(over('snow', 'drift', '2H', () => 1).passed).toBe(false); expect(over('snow', 'drift', '4H', () => 1).passed).toBe(true); });
  test.each([['trail', 'climb'], ['trail', 'ruts'], ['trail', 'logs'], ['trail', 'bog'], ['trail', 'steps'], ['trail', 'ditch'], ['desert', 'dune'], ['desert', 'ledge'], ['snow', 'corduroy'], ['snow', 'climb'], ['canyon', 'stairs'], ['canyon', 'slab'], ['canyon', 'ledge']] as const)('%s: a careful player who stays in 2H does not get past the %s, on hard or soft tyres', (c, kind) => {
    for (const soft of [false, true]) { const g = new Game(c, spec('ridge')), t = g.truck, o = g.ground.course.obs.find(o => o.kind === kind)!, m = { gas: 0, still: 0, back: 0 }; g.passed = g.ground.course.obs.indexOf(o); if (soft) t.psi = g.sp.tyre.trail; t.place(o.s - o.half - 16); g.setRange('2H'); for (let i = 0; i < 150; i++) g.step({ gas: 0, brake: 0, hand: true }); expect(t.range).toBe('2H'); g.setRange = () => false;
      for (let i = 0; i < 120 * 60 && t.s < o.s + o.half && !t.broken.includes(true); i++) g.step(player(g, m)); expect(t.s).toBeLessThan(o.s + o.half); }
  });
});
