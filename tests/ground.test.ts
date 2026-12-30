import { describe, expect, test } from 'vitest';
import { Ground } from '../src/sim/ground';

const HEIGHTS = [[24, -1.4365, -1.4487], [112, 8.5271, 8.4916], [214, 3.3176, 3.3186], [396, -0.1648, -0.2999], [902, 4.2162, 4.2611], [1106, 9.1447, 9.2095]];

describe('the ground', () => {
  test('a player meets exactly the course that was test-driven', () => {
    const g = new Ground('trail');
    for (const [s, left, right] of HEIGHTS) {
      expect(g.height(s, -0.9).toFixed(4)).toBe(left.toFixed(4));
      expect(g.height(s, 0.9).toFixed(4)).toBe(right.toFixed(4));
    }
    expect(g.course.rocks.length).toBe(169);
    expect(new Ground('race').course.rocks.length).toBe(187);
  });

  test('looking rocks up by place gives the same height as the course code, everywhere', () => {
    for (const name of ['trail', 'race'] as const) {
      const g = new Ground(name);
      for (let s = 1; s < g.course.LEN; s += 0.73) for (const l of [-3.1, -0.9, 0.1, 0.8, 2.4]) expect(g.height(s, l)).toBe(g.course.ground(s, l));
    }
  });

  test('a player meets the eleven obstacles in order, and the race has its jumps, mud and streams', () => {
    const g = new Ground('trail'), r = new Ground('race');
    expect(g.course.obs.map(o => o.kind)).toEqual(['climb', 'ruts', 'logs', 'rocks', 'bog', 'steps', 'side', 'ford', 'boulders', 'ditch', 'drop']);
    expect(g.course.START).toBeLessThan(g.course.obs[0].s);
    expect(r.course.mud.length).toBe(4);
    expect(r.course.fords.length).toBe(2);
  });

  test('a tyre that presses the ground leaves a rut with a lip beside it, and it stays', () => {
    const g = new Ground('trail'), before = g.height(498, 0.8);
    for (let i = 0; i < 400; i++) g.press(498, 0.8, 0.12, 0.10, 0.05);
    expect(before - g.height(498, 0.8)).toBeGreaterThan(0.08);
    let lip = 0;
    for (let l = 0.9; l < 1.2; l += 0.02) lip = Math.min(lip, g.print(498, l));
    expect(lip).toBeLessThan(-0.01);
    expect(lip).toBeGreaterThan(-0.23 * 0.10);
    expect(g.print(499, 0.8)).toBe(0);
  });

  test('a shallower second pass does not fill the rut in', () => {
    const g = new Ground('trail');
    g.press(498, 0.8, 0.12, 0.10, 1);
    const deep = g.print(498, 0.8);
    g.press(498, 0.8, 0.12, 0.04, 1);
    expect(g.print(498, 0.8)).toBe(deep);
  });

  test('a restart gives the player fresh ground', () => {
    const g = new Ground('trail');
    g.press(498, 0.8, 0.12, 0.10, 1);
    g.heal();
    for (const [s, left] of HEIGHTS) expect(g.height(s, -0.9).toFixed(4)).toBe(left.toFixed(4));
    expect(g.print(498, 0.8)).toBe(0);
  });

  test('pressing at the very edge of the course is harmless', () => {
    const g = new Ground('trail');
    for (const [s, l] of [[0, 0], [1278, 0], [1300, 0], [500, 5.7], [500, -9]]) g.press(s, l, 0.13, 0.1, 1);
    for (const [s, l] of [[-5, 0], [1290, 0], [500, 20]]) expect(g.print(s, l)).toBe(0);
  });
});

test('every trunk the player sees lies where the tyres feel a bump: three on the trail, a whole road of them in the snow, none in the race', () => {
  const trail = new Ground('trail', true), snow = new Ground('snow', true); expect(trail.logs()).toHaveLength(3); expect(snow.logs().length).toBeGreaterThan(20); expect(new Ground('race', true).logs()).toEqual([]);
  for (const g of [trail, snow]) for (const [s, r] of g.logs()) expect(g.height(s, 0), `trunk at ${s}`).toBeGreaterThan((g.height(s - 0.33, 0) + g.height(s + 0.33, 0)) / 2 + r * 0.1);
});

