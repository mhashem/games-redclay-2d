import { describe, expect, test } from 'vitest';
import { Ground } from '../src/sim/ground';
import { core } from '../src/sim/core';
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

test('what is drawn is what the tyres stand on: height, mud, rock, grip and water are the same on both sides, everywhere on every course', () => {
  for (const name of ['trail', 'desert', 'snow', 'canyon', 'race'] as const) {
    const g = new Ground(name), felt = (what: number, s: number) => core.ground_ask(g.handle, what, s), worst: Record<string, number> = {}, off = (what: string, d: number) => { worst[what] = Math.max(worst[what] ?? 0, Math.abs(d)); }; let edges = 0, n = 0;
    // Rock, grip, cold and the kind of soil begin and end at once: there the two may differ by one sample of 4 cm, nowhere else
    for (let s = -30; s < g.course.LEN + 40; s += 0.0973) {
      n++; off('height', felt(0, s) - g.height(s)); off('wet', felt(2, s) - g.wet(s)); off('loose', felt(5, s) - g.loose(s)); off('soft', felt(6, s) - g.soft(s)); off('natural', felt(7, s) - (g.fresh(s + 0.2) - g.fresh(s - 0.2)) / 0.4); expect(felt(9, s)).toBe(g.water(s)); expect(felt(8, s)).toBe(0);
      const rock = (x: number) => Math.max(Math.min(1, Math.max(0, g.stone(x) * 40)), g.hard(x)), kinds: [number, (x: number) => number][] = [[1, rock], [3, x => g.grip(x)], [4, x => g.cold(x)], [10, x => g.bed(x)?.depth ?? 0], [11, x => g.bed(x)?.share ?? 0]];
      for (const [what, f] of kinds) { const d = Math.abs(felt(what, s) - f(s)); if (d > 0.05) { edges++; const all = [-0.04, 0, 0.04].map(q => f(s + q)), v = felt(what, s); expect(v, `${what} at ${s} on ${name}`).toBeGreaterThanOrEqual(Math.min(...all) - 0.05); expect(v, `${what} at ${s} on ${name}`).toBeLessThanOrEqual(Math.max(...all) + 0.05); } }
    }
    expect(worst.height).toBeLessThan(1e-6); expect(worst.natural).toBeLessThan(1e-5); for (const what of ['wet', 'loose', 'soft']) expect(worst[what], `${what} on ${name}`).toBeLessThan(1e-3); expect(edges / n / 5).toBeLessThan(0.03);
  }
});

describe('the ruts of the game itself', () => {
  test('a tyre presses its rut where it stands and a second, shallower pass leaves it alone', () => {
    const g = new Ground('trail'), before = g.height(498); g.press(498, 0, 0, 0.10, 1); expect(g.print(498)).toBeCloseTo(0.10, 6); expect(g.height(498)).toBeCloseTo(before - 0.10, 6); expect(g.print(499)).toBe(0); expect(core.ground_ask(g.handle, 0, 498)).toBe(g.height(498));
    const v = g.version; g.press(498, 0, 0, 0.04, 1); expect(g.print(498)).toBeCloseTo(0.10, 6); expect(g.version, 'nothing to draw again').toBe(v);
  });
  test('half a share presses half way, and the walls of a hole in sand stand no steeper than asked', () => {
    const g = new Ground('desert'); g.press(300, 0, 0, 0.10, 0.5); expect(g.print(300)).toBeCloseTo(0.05, 6); g.press(400, 0, 0, 0.3, 1, 0.6);
    for (let s = 399; s < 401; s += 0.15) expect(Math.abs(g.print(s + 0.15) - g.print(s)) / 0.15).toBeLessThan(0.65); expect(g.print(400)).toBeCloseTo(0.3, 6);
  });
  test('after a restart no old rut comes back, not even when a new one is pressed', () => {
    const g = new Ground('trail'); g.press(498, 0, 0, 0.10, 1); const v = g.version; g.heal(); expect(g.version).toBeGreaterThan(v); expect(g.print(498)).toBe(0); g.press(700, 0, 0, 0.05, 1); expect(g.print(498)).toBe(0);
  });
  test('a truck behind the start or beyond the end of the course presses nothing and breaks nothing', () => {
    const g = new Ground('trail'); for (const s of [-30, -5, -0.4, g.course.LEN + 30]) g.press(s, 0, 0, 0.1, 1); expect(g.version).toBe(0); for (const s of [-5, 0, 0.1, g.course.LEN + 5]) expect(g.print(s)).toBe(0);
    g.press(0, 0, 0, 0.1, 1); expect(g.print(0)).toBeCloseTo(0.1, 6);
  });
});
