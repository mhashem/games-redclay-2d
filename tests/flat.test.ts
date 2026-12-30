// The game is flat: one line of ground, seen from the side. These are its own promises, apart from the physics targets of the four-wheel truck.
import { describe, expect, test } from 'vitest';
import { Game, type CourseName } from '../src/sim/game';
import { Ground } from '../src/sim/ground';
import type { Range } from '../src/sim/trucks';
import { say, spec } from './kit';

const COURSES: CourseName[] = ['trail', 'desert', 'snow', 'canyon', 'race'];
/** Drive Ridge over one obstacle. `gas` gets the speed and the obstacle's own speed. */
function over(course: CourseName, kind: string, range: Range, gas: (v: number, calm: number) => number): { passed: boolean; lost: number } {
  const g = new Game(course, spec('ridge')), t = g.truck, o = g.ground.course.obs.find(o => o.kind === kind)!; g.passed = g.ground.course.obs.indexOf(o); t.place(o.s - o.half - 16); t.setRange(range); for (let i = 0; i < 150; i++) g.step({ gas: 0, brake: 0, hand: true });
  for (let i = 0; i < 120 * 60 && t.s < o.s + o.half + 4 && !t.broken.includes(true); i++) g.step({ gas: gas(t.v, o.v), brake: 0, hand: false }); return { passed: t.s >= o.s + o.half, lost: 1 - Math.min(...t.health) };
}

describe('a real 2D game', () => {
  test('left and right wheels stand on the same line of ground everywhere', () => { for (const c of COURSES) { const g = new Ground(c, true); for (let s = 0; s < g.course.LEN; s += 0.7) for (const l of [-2, -0.85, 0, 1.4]) if (g.height(s, l) !== g.height(s, 0.85)) throw new Error(`${c} at ${s}`); } });
  test('no truck ever leans or rolls sideways, not even flat out over every obstacle for a minute', () => {
    for (const c of COURSES) for (const id of ['ridge', 'atlas', 'mesa', 'clay']) { const g = new Game(c, spec(id)); for (let i = 0; i < 120 * 60 && g.phase !== 'done'; i++) { g.step({ gas: 1, brake: 0, hand: false }); if (g.help) g.rescue(); const [a, b, d, e] = g.truck.wheels; if (g.truck.roll !== 0 || a.y !== b.y || d.y !== e.y) throw new Error(`${id} leans in ${c} at ${g.truck.s.toFixed(1)}`); } }
  });
  test('no face of the ground is a wall: a tyre can always climb it', () => { for (const c of COURSES) { const g = new Ground(c, true); let most = 0; for (let s = 1; s < g.course.LEN; s += 0.04) most = Math.max(most, Math.abs(g.height(s + 0.04, 0) - g.height(s, 0)) / 0.04); say(c, 'steepest face', most.toFixed(2)); expect(most).toBeLessThan(1.25); } });
  test.each([['trail', 'ruts', 0.15], ['trail', 'side', 0.40], ['trail', 'rocks', 0.15], ['trail', 'steps', 0.10], ['desert', 'whoops', 0.30], ['desert', 'twist', 0.30], ['snow', 'ruts', 0.20], ['snow', 'drift', 0.10], ['canyon', 'side', 0.40], ['canyon', 'gully', 0.10]] as const)('%s: a player who rushes the %s damages an axle', (c, kind, cost) => { const r = over(c, kind, '4H', () => 1); say(c, kind, 'flat out costs', (r.lost * 100).toFixed(0), '%'); expect(r.lost).toBeGreaterThan(cost); });
  test.each([['trail', 'climb'], ['trail', 'boulders'], ['desert', 'dune'], ['desert', 'ledge'], ['snow', 'climb'], ['canyon', 'stairs'], ['canyon', 'slab']] as const)('%s: rear wheels alone do not get a player past the %s', (c, kind) => { expect(over(c, kind, '2H', (v, calm) => v < calm ? Math.min(1, 0.3 + calm - v) : 0).passed).toBe(false); });
});
