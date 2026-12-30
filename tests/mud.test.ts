import { describe, expect, test } from 'vitest';
import { rng } from '../src/sim/course2d.js';
import { Mud, thrown, SECTORS } from '../src/view/mud';

const box = [-2.3, 1.5, 4.6, 2] as const, dirty = () => { const m = new Mud(box); for (let x = -2.2; x < 2.3; x += 0.1) for (let y = -0.45; y < 1.5; y += 0.1) m.splat(x, y, 0.15, 0.9); return m; };
const jets = (along: number, into: number, slope = 0) => { const R = rng(5); return Array.from({ length: 800 }, () => thrown(along, into, slope, R)); }, mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

describe('mud', () => {
  test('a player who drops steeply into the mud throws it higher than one who rolls in flat', () => { const steep = mean(jets(3, 3).map(j => j.vy)), flat = mean(jets(4.2, 0.2).map(j => j.vy)); expect(steep).toBeGreaterThan(flat * 1.5); });
  test('rolling in flat pushes the mud ahead; a steep drop throws it to both sides of the wheel', () => { const back = (l: { vs: number }[]) => l.filter(j => j.vs < 0).length / l.length; expect(back(jets(5, 0.1))).toBeLessThan(0.30); expect(back(jets(0.6, 4))).toBeGreaterThan(0.30); });
  test('downhill the jets lean with the slope, and in reverse they fly the other way', () => { expect(mean(jets(4, 1, -0.6).map(j => j.vy))).toBeLessThan(mean(jets(4, 1).map(j => j.vy))); expect(mean(jets(-4, 1).map(j => j.vs))).toBeLessThan(0); });
  test('a clod sticks where it lands and nowhere else', () => { const m = new Mud(box); m.splat(1.2, 0, 0.2, 0.9); expect(m.amount(1.1, 1.3, -0.1, 0.1)).toBeGreaterThan(0.4); expect(m.amount(-2, 0.8)).toBe(0); });
  test('nothing sticks beside the bodywork', () => { const m = new Mud(box, c => c < 64); expect(m.hits(1, 0)).toBe(false); expect(m.hits(-1, 0)).toBe(true); expect(m.hits(9, 0)).toBe(false); });
  test('a ford washes only what the water reached: clean below its level, dirty above', () => { const m = dirty(), above = m.amount(-2, 2, 0.4, 1.3); for (let i = 0; i < 120; i++) m.wash((_, y) => 0.1 - y, 2, 1 / 60); expect(m.amount(-2, 2, -0.4, 0)).toBe(0); expect(m.amount(-2, 2, 0.4, 1.3)).toBe(above); });
  test('a truck with its nose down in the water comes out with a clean nose and a dirty tail', () => { const m = dirty(); for (let i = 0; i < 120; i++) m.wash((x, y) => 0.5 * x - 0.5 - y, 2, 1 / 60); expect(m.amount(1.6, 2.2, -0.4, 0.2)).toBe(0); expect(m.amount(-2.2, -1, -0.4, 0.2)).toBeGreaterThan(0.7); });
  test('dry land washes nothing off, however long the drive; the mud only dries', () => { const m = dirty(), was = m.amount(-2, 2), R = rng(3); for (let i = 0; i < 60 * 60; i++) m.settle(1 / 60, R); expect(m.amount(-2, 2)).toBeGreaterThan(was * 0.8); expect(Math.max(...m.data.filter((_, i) => i % 4 === 1))).toBe(0); });
  test('wet mud runs down, it never climbs', () => { const m = new Mud(box), R = rng(4); m.splat(0, 1, 0.2, 1); const low = m.amount(-0.3, 0.3, 0, 0.9), high = m.amount(-0.3, 0.3, 1.1, 1.5); for (let i = 0; i < 600; i++) m.settle(1 / 60, R); expect(m.amount(-0.3, 0.3, 0, 0.9)).toBeGreaterThan(low * 1.1); expect(m.amount(-0.3, 0.3, 1.1, 1.5)).toBeLessThanOrEqual(high); });
  test('a tyre picks up mud all round when it turns in a bog, and loses it all round when it turns in a ford', () => { const m = new Mud(box); for (let i = 0; i < 300; i++) m.roll(0, -i * 0.05, 0.4, 0.9, -1, 2, 1 / 60); expect(Math.min(...m.tread[0].mud)).toBeGreaterThan(0.1); for (let i = 0; i < 600; i++) m.roll(0, -i * 0.05, 0.4, 0, 0.45, 2, 1 / 60); expect(Math.max(...m.tread[0].mud)).toBe(0); expect(m.tread[1].mud).toEqual(new Float32Array(SECTORS)); });
});
