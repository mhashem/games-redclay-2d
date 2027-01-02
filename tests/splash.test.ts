// "Water goes up as a white sheet with a ragged edge, breaks into drops and falls back."
import { describe, expect, test } from 'vitest';
import { rng } from '../src/sim/course2d.js';
import { Ground } from '../src/sim/ground';
import { outline, ring, rise, Splash, strength } from '../src/view/splash';
import { say } from './kit';

/** What a wheel does to still water, seen 60 times a second: `along` and `into` are its speed, m/s. */
const enter = (along: number, into: number, seed = 1) => { const w = new Splash(rng(seed)); w.enter(5, 0, along, into, 1); let high = 0, wide = 0, down = 0; for (let k = 1; k <= 120; k++) { w.step(1 / 60); for (const p of w.sheets) if (p.on) { down = k / 60; const o = outline(p); high = Math.max(high, ...o.map(q => q[1])); wide = Math.max(wide, Math.max(...o.map(q => q[0])) - Math.min(...o.map(q => q[0]))); } } return { high, wide, down }; };

describe('a sheet of water', () => {
  test('goes up where a wheel drops in, and is down again within 1.2 s, however fast the truck comes', () => {
    for (const [along, into] of [[3, 0.3], [18, 1], [18, 6], [45, 8], [-8, 1]]) for (let seed = 1; seed < 20; seed++) { const o = enter(along, into, seed); if (seed === 1) say('sheet at', along, 'm/s along and', into, 'down:', o.high.toFixed(2), 'm high,', o.wide.toFixed(1), 'm wide, down after', o.down.toFixed(2), 's'); expect(o.high).toBeGreaterThan(0.1); expect(o.down).toBeGreaterThan(0.2); expect(o.down).toBeLessThanOrEqual(1.2); }
  });
  test('goes higher from a wheel that comes down hard than from one that rolls in flat at the same speed', () => { const mean = (into: number) => Array.from({ length: 40 }, (_, k) => enter(8, into, k).high).reduce((a, b) => a + b, 0) / 40; expect(mean(5)).toBeGreaterThan(1.2 * mean(0.5)); });
  test('goes higher at the full speed of the race than at 65 km/h', () => { const mean = (along: number) => Array.from({ length: 40 }, (_, k) => enter(along, 1, k).high).reduce((a, b) => a + b, 0) / 40, slow = mean(18), fast = mean(43); say('sheet at 65 km/h', slow.toFixed(2), 'm high, at 155', fast.toFixed(2)); expect(fast).toBeGreaterThan(1.2 * slow); });
  test('stays over the stream that it came from: no part of it stands on the bank, wherever the wheel was', () => {
    const g = new Ground('race'); for (const f of g.course.fords) {
      const shore = g.shores(f), [a, b] = shore; expect(b - a).toBeGreaterThan(5); expect(g.fresh(a)).toBeLessThan(f.level); expect(g.fresh(b)).toBeLessThan(f.level); expect(g.fresh(a - 0.1)).toBeGreaterThanOrEqual(f.level); expect(g.fresh(b + 0.1)).toBeGreaterThanOrEqual(f.level);
      for (const at of [a - 0.2, a + 0.1, f.s, b - 1, b - 0.1, b + 0.2]) for (const along of [6, 18, 43, -18]) for (let seed = 1; seed < 9; seed++) {
        const w = new Splash(rng(seed)); w.enter(at, f.level, along, 1, 1, shore); w.roll(0, at, f.level, along, 1, 0.3, shore); let high = 0, first = f.s, last = f.s; expect(w.sheets.filter(p => p.on)).toHaveLength(2);
        for (let k = 0; k < 70; k++) { for (const p of w.sheets) if (p.on) for (const [x, y] of outline(p)) { high = Math.max(high, y); first = Math.min(first, p.s + x); last = Math.max(last, p.s + x); } w.step(1 / 60); }
        const where = `at ${along} m/s, ${(b - at).toFixed(1)} m before the far bank`; expect(first, where).toBeGreaterThanOrEqual(a - 1e-9); expect(last, where).toBeLessThanOrEqual(b + 1e-9); expect(high).toBeGreaterThan(0.1);
      }
    }
  });
  test('has a ragged edge, stands on the water and never covers more than six metres of the road', () => {
    const w = new Splash(rng(4)); w.enter(5, 0, 30, 2, 1); let widest = 0, points = 0; for (let k = 0; k < 60; k++) { w.step(1 / 60); for (const p of w.sheets) if (p.on) { const o = outline(p), ys = o.map(q => q[1]); expect(ys[0]).toBe(0); expect(ys[ys.length - 1]).toBe(0); expect(Math.min(...ys)).toBeGreaterThanOrEqual(0); widest = Math.max(widest, o[o.length - 1][0] - o[0][0], Math.max(...o.map(q => q[0])) - Math.min(...o.map(q => q[0]))); if (k === 15) points = ys.filter((y, i) => i && i < ys.length - 1 && y > ys[i - 1] && y > ys[i + 1]).length; } }
    expect(points).toBeGreaterThan(5); expect(widest).toBeLessThan(6);
  });
});

describe('a wheel in the water', () => {
  const ford = (v: number, seconds = 4) => { const w = new Splash(rng(2)); let sheets = 0, rings = 0, s = 0; for (let k = 0; k < 60 * seconds; k++) { s += v / 60; for (const i of [0, 1]) w.roll(i, s - 3 * i, 0, v, strength(Math.abs(v)), 1 / 60); w.step(1 / 60); sheets = Math.max(sheets, w.sheets.filter(p => p.on).length); rings = Math.max(rings, w.rings.filter(r => r.on).length); } return { w, sheets, rings }; };
  test('sends out ripples and no sheet up to 3 m/s, which is where the splash is first heard; standing still it does nothing', () => { expect(ford(0)).toMatchObject({ sheets: 0, rings: 0 }); for (const v of [1.4, 2.3, 3, -2]) { const o = ford(v); expect(o.sheets, `at ${v} m/s`).toBe(0); expect(o.rings).toBeGreaterThan(1); } expect(ford(3.2).sheets).toBeGreaterThan(0); expect(ford(-8).sheets).toBeGreaterThan(0); });
  test('throws more the faster it goes, and all it can from 6 m/s', () => { expect([0, 2.3, 3].map(strength)).toEqual([0, 0, 0]); expect(strength(3.1)).toBeGreaterThan(0.2); expect(strength(4.5)).toBeGreaterThan(strength(3.5)); expect(strength(6)).toBe(1); expect(strength(40)).toBe(1); });
  test('leaves rings that widen until their line has run out, and foam where it went in', () => { const w = new Splash(rng(1)); w.enter(5, 0, 8, 1, 1); const r = w.rings.find(o => o.on)!; expect(r).toMatchObject({ s: 5, foam: true }); w.step(0.1); const young = ring(r); w.step(0.9); const old = ring(r); expect(old[0]).toBeGreaterThan(young[0]); expect(old[1]).toBeLessThan(young[1]); w.step(0.3); expect(r.on).toBe(false); });
  test('throws no drop that is in the air for longer than 1.2 s, and leaves the slow ones alone', () => { const R = rng(6); for (const up of [0, 0.5, 1.2]) for (let i = 0; i < 200; i++) { const vy = rise(20, up, R); expect((vy + Math.sqrt(vy * vy + 2 * 9.8 * up)) / 9.8).toBeLessThanOrEqual(1.2); } expect(rise(2, 0.1, R)).toBe(2); });
  test('starts every drive with still water', () => { const { w } = ford(9); w.enter(0, 0, 9, 0, 1); w.clear(); expect([...w.sheets, ...w.rings].some(o => o.on)).toBe(false); });
});
