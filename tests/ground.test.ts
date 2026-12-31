import { describe, expect, test } from 'vitest';
import { Ground } from '../src/sim/ground';
import { Truck } from '../src/sim/truck';
import { spec } from '../src/sim/trucks';
import { Wide } from './wide';

const HEIGHTS = [[24, -1.4365, -1.4487], [112, 8.5271, 8.4916], [214, 3.3176, 3.3186], [396, -0.1648, -0.2999], [902, 4.2162, 4.2611], [1106, 9.1447, 9.2095]];

describe('the ground', () => {
  test('a player meets exactly the course that was test-driven', () => {
    const g = new Wide('trail');
    for (const [s, left, right] of HEIGHTS) {
      expect(g.height(s, -0.9).toFixed(4)).toBe(left.toFixed(4));
      expect(g.height(s, 0.9).toFixed(4)).toBe(right.toFixed(4));
    }
    expect(g.course.rocks.length).toBe(169);
    expect(new Wide('race').course.rocks.length).toBe(187);
  });

  test('looking rocks up by place gives the same height as the course code, everywhere', () => {
    for (const name of ['trail', 'race'] as const) {
      const g = new Wide(name);
      for (let s = 1; s < g.course.LEN; s += 0.73) for (const l of [-3.1, -0.9, 0.1, 0.8, 2.4]) expect(g.height(s, l)).toBe(g.course.ground(s, l));
    }
  });

  test('a player meets the eleven obstacles in order, and the race has its jumps, mud and streams', () => {
    const g = new Wide('trail'), r = new Wide('race');
    expect(g.course.obs.map(o => o.kind)).toEqual(['climb', 'ruts', 'logs', 'rocks', 'bog', 'steps', 'side', 'ford', 'boulders', 'ditch', 'drop']);
    expect(g.course.START).toBeLessThan(g.course.obs[0].s);
    expect(r.course.mud.length).toBe(4);
    expect(r.course.fords.length).toBe(2);
  });

  test('a tyre that presses the ground leaves a rut with a lip beside it, and it stays', () => {
    const g = new Wide('trail'), before = g.height(498, 0.8);
    for (let i = 0; i < 400; i++) g.press(498, 0.8, 0.12, 0.10, 0.05);
    expect(before - g.height(498, 0.8)).toBeGreaterThan(0.08);
    let lip = 0;
    for (let l = 0.9; l < 1.2; l += 0.02) lip = Math.min(lip, g.print(498, l));
    expect(lip).toBeLessThan(-0.01);
    expect(lip).toBeGreaterThan(-0.23 * 0.10);
    expect(g.print(499, 0.8)).toBe(0);
  });

  test('a shallower second pass does not fill the rut in', () => {
    const g = new Wide('trail');
    g.press(498, 0.8, 0.12, 0.10, 1);
    const deep = g.print(498, 0.8);
    g.press(498, 0.8, 0.12, 0.04, 1);
    expect(g.print(498, 0.8)).toBe(deep);
  });

  test('a restart gives the player fresh ground', () => {
    const g = new Wide('trail');
    g.press(498, 0.8, 0.12, 0.10, 1);
    g.heal();
    for (const [s, left] of HEIGHTS) expect(g.height(s, -0.9).toFixed(4)).toBe(left.toFixed(4));
    expect(g.print(498, 0.8)).toBe(0);
  });

  test('pressing at the very edge of the course is harmless', () => {
    const g = new Wide('trail');
    for (const [s, l] of [[0, 0], [1278, 0], [1300, 0], [500, 5.7], [500, -9]]) g.press(s, l, 0.13, 0.1, 1);
    for (const [s, l] of [[-5, 0], [1290, 0], [500, 20]]) expect(g.print(s, l)).toBe(0);
  });
});

test('every trunk the player sees lies where the tyres feel a bump: three on the trail, a whole road of them in the snow, none in the race', () => {
  const trail = new Ground('trail'), snow = new Ground('snow'); expect(trail.logs()).toHaveLength(3); expect(snow.logs().length).toBeGreaterThan(20); expect(new Ground('race').logs()).toEqual([]);
  for (const g of [trail, snow]) for (const [s, r] of g.logs()) expect(g.height(s, 0), `trunk at ${s}`).toBeGreaterThan((g.height(s - 0.33, 0) + g.height(s + 0.33, 0)) / 2 + r * 0.1);
});


test('what is drawn is what the tyres stand on: height, mud, rock and water are the same on both sides, on every course', () => {
  for (const name of ['trail', 'desert', 'snow', 'canyon', 'race'] as const) {
    const g = new Ground(name), t = new Truck(spec('ridge'), g, g.course.START); t.planar = true; let wet = 0;
    for (let s = 20; s < g.course.LEN - 20; s += 7.3) {
      g.heal(); t.place(s); t.step({ gas: 0, brake: 0, hand: true });
      for (const w of t.wheels) {
        const level = g.water(w.s), near = (f: (s: number) => number, v: number, what: string): void => { const all = [-0.4, -0.2, 0, 0.2, 0.4].map(d => f(w.s + d)); expect(v, `${what} at ${w.s} on ${name}`).toBeGreaterThanOrEqual(Math.min(...all) - 0.05); expect(v, `${what} at ${w.s} on ${name}`).toBeLessThanOrEqual(Math.max(...all) + 0.05); };
        if (w.on) { near(x => Math.max(Math.min(1, g.stone(x) * 40), g.hard(x)), w.rock, 'rock'); expect(w.y - t.sp.R, `height at ${w.s} on ${name}`).toBeLessThan(g.fresh(w.s) + 0.25); }
        if (w.water) { wet++; expect(level).toBeGreaterThan(g.fresh(w.s) - 0.3); } else if (w.on) { near(x => g.wet(x), w.wet, 'mud'); expect(level).toBeLessThan(g.fresh(w.s) + 0.3); }
      }
    }
    if (g.course.fords.length) expect(wet, `the ford on ${name}`).toBeGreaterThan(0);
  }
});
