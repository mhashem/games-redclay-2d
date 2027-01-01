// "What a wheel throws follows from what lies under it." Lumps from a drift, crumbs from packed snow, chips from ice. Decoration only.
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { rng } from '../src/sim/course2d.js';
import { wheelsOf } from '../src/sim/trucks';
import { Lumps, type Bite, type Lump } from '../src/view/lumps';
import { throwsOn, under } from '../src/view/surfaces';
import { say, spec } from './kit';

/** How far from the wheel a lump comes down on level ground, m: behind it below zero. */
const lands = (o: Lump): number => o.vs * 2 * o.vy / 9.81;
const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
/** A real truck on the frozen pass: held at `v` m/s from `at`, or with the gas on the floor when `v` is 0. Everything its wheels throw, 60 times a second. */
const pass = (at: number, v: number, seconds: number, id = 'ridge') => {
  const g = new Game('snow', spec(id)), t = g.truck, feet = wheelsOf(t.sp), R = rng(7), wheels = [new Lumps(R), new Lumps(R)]; g.phase = 'drive'; t.place(at); t.setRange('4H'); t.v = t.vs = v; feet.forEach((f, a) => { for (const k of [0, 1]) t.wheels[a * 2 + k].om = v / f.R; });
  const out = { all: [] as (Lump & { /** Where the wheel stood, how fast it went, and when. */ from: number; v: number; time: number })[], /** Of each axle. */ of: [0, 0], slip: 0, fast: 0, to: at };
  for (let i = 0; i < 60 * seconds; i++) {
    for (let q = 0; q < 2; q++) g.step(v ? { gas: t.v < v ? 0.5 : 0, brake: t.v > v + 0.2 ? 0.3 : 0, hand: false } : { gas: 1, brake: 0, hand: false });
    for (const a of [0, 1]) { const o = t.wheels[a * 2 + 1], bite: Bite = { on: o.on, along: t.v, into: 0, slope: 0, slip: o.slip, load: o.load, rock: o.rock, chains: !!feet[a].tyre.chains }, l = wheels[a].tread(throwsOn(under(g.ground, o)), bite, 1 / 60); out.all.push(...l.map(x => ({ ...x, from: o.s, v: t.v, time: i / 60 }))); out.of[a] += l.length; out.slip = Math.max(out.slip, Math.abs(o.slip)); }
    out.fast = Math.max(out.fast, t.v);
  }
  out.to = t.s; return out;
};
/** One wheel for a second on one kind of ground. */
const second = (s: number, o: Partial<Bite>) => { const g = new Game('snow', spec('ridge')).ground, w = new Lumps(rng(5)), f = throwsOn(under(g, { s })), bite = { on: true, along: 0, into: 0, slope: 0, slip: 0, load: 6000, rock: 0, chains: false, ...o }, out: Lump[] = []; w.tread(f, { ...bite, along: 0, slip: 0 }, 1 / 60); for (let k = 0; k < 60; k++) out.push(...w.tread(f, bite, 1 / 60)); return out; };
const DRIFT = 112;

describe('what the wheels throw on the frozen pass', () => {
  test('a player who digs in a drift throws lumps of 3 to 12 cm backwards; the faster the wheel spins, the more and the farther', () => {
    const [slow, mid, fast] = [2, 4, 8].map(slip => second(DRIFT, { slip })); say('lumps a second and how far they fly at 2, 4 and 8 m/s of wheelspin:', ...[slow, mid, fast].map(l => `${l.length} ${mean(l.map(lands)).toFixed(1)} m`));
    expect(slow.length).toBeGreaterThan(5); expect(mid.length).toBeGreaterThan(1.5 * slow.length); expect(fast.length).toBeGreaterThan(1.5 * mid.length); for (const l of [slow, mid, fast]) expect(l.every(o => o.vs < 0 && o.vy > 0 && o.across >= 0.03 && o.across <= 0.12)).toBe(true);
    expect(mean(mid.map(lands))).toBeLessThan(1.5 * mean(slow.map(lands))); expect(mean(fast.map(lands))).toBeLessThan(1.5 * mean(mid.map(lands)));
    expect(mean(second(DRIFT, { slip: -4 }).map(lands)), 'in reverse they fly to the front').toBeGreaterThan(0.3);
    const real = pass(108, 0, 1.5); expect(real.slip).toBeGreaterThan(3); expect(real.all.length).toBeGreaterThan(30);
  });
  test('a player who drives into a drift at 20 km/h pushes up a wave in front of the wheels; one who creeps in at 4 km/h does not', () => {
    const quick = pass(92, 5.6, 2.2), first = quick.all.find(l => l.vs > l.v)!, wave = quick.all.filter(l => l.time < first.time + 0.25), ahead = wave.filter(l => l.vs > l.v && l.at < 0), high = Math.max(...wave.map(l => l.vy ** 2 / 2 / 9.81));
    say('a wave at 20 km/h:', wave.length, 'lumps in a quarter of a second,', ahead.length, 'of them faster than the truck, up to', high.toFixed(1), 'm high'); expect(first.from).toBeGreaterThan(97); expect(first.from).toBeLessThan(102); expect(wave.length).toBeGreaterThan(30); expect(ahead.length).toBeGreaterThan(15); expect(high).toBeGreaterThan(0.5); expect(high).toBeLessThan(2.5);
    const inside = quick.all.filter(l => l.time > first.time + 0.5); expect(inside.length / (2.2 - first.time - 0.5), 'the wave goes on inside the drift, lumps a second').toBeGreaterThan(20);
    const race = second(DRIFT, { along: 14, into: 3, slope: 0.3 }); expect(race.length).toBeGreaterThan(100); expect(Math.max(...race.map(l => l.vy ** 2 / 2 / 9.81)), 'at 50 km/h over a hump it stays below the roof').toBeLessThan(1.6);
    const creep = pass(97, 1.1, 4); expect(creep.fast).toBeLessThan(1.5); expect(creep.to).toBeGreaterThan(100); expect(creep.all.length).toBeLessThan(3);
  });
  test('on packed snow crumbs fly off the tread above 20 km/h, and below it only when the wheel spins; bare stone gives fewer', () => {
    const [calm, quick, race] = [4.9, 8.3, 16].map(v => pass(40, v, 2)); say('crumbs in two seconds at 18, 30 and 58 km/h:', calm.all.length, quick.all.length, race.all.length); expect(calm.fast).toBeLessThan(20 / 3.6);
    expect(calm.all.length).toBe(0); expect(quick.all.length).toBeGreaterThan(10); expect(race.all.length).toBeGreaterThan(2 * quick.all.length); for (const l of [...quick.all, ...race.all]) { expect(l.vs).toBeLessThan(l.v); expect(l.vy).toBeGreaterThan(0); expect(l.across).toBeLessThan(0.06); }
    const PACKED = 60, spin = second(PACKED, { slip: 4 }); expect(spin.length).toBeGreaterThan(10); expect(spin.every(l => l.vs < 0)).toBe(true); expect(second(PACKED, { slip: 4, rock: 1 }).length).toBeLessThan(spin.length / 2); expect(second(PACKED, { slip: 4, on: false })).toEqual([]);
  });
  test('wheels that spin on ice throw chips in a flat fan, and so do chains that only roll; a tyre that rolls on ice throws nothing', () => {
    const spin = pass(202, 0, 1.2), chains = pass(202, 3.5, 2, 'dustchaser'), ICE = 212; say('chips, spinning and rolling on chains, front and rear:', spin.all.length, chains.of); expect(spin.slip).toBeGreaterThan(2.5);
    expect(spin.all.length).toBeGreaterThan(20); for (const l of spin.all) { expect(l.look).toBe('chip'); expect(l.across).toBeLessThanOrEqual(0.05); expect(l.vy ** 2 / 2 / 9.81, 'how high it flies').toBeLessThan(0.5); } expect(mean(spin.all.map(lands))).toBeLessThan(-0.3);
    expect(second(ICE, { along: 5, slip: 0.4 })).toEqual([]); expect(second(ICE, { along: 5, slip: 0.4, chains: true }).length).toBeGreaterThan(10); expect(chains.of[0], 'no chains in front').toBe(0); expect(chains.of[1]).toBeGreaterThan(10);
  });
});
