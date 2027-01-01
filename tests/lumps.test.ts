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
  const out = { all: [] as Lump[], /** Of each axle. */ of: [0, 0], slip: 0, fast: 0, from: at, to: at };
  for (let i = 0; i < 60 * seconds; i++) {
    for (let q = 0; q < 2; q++) g.step(v ? { gas: t.v < v ? 0.5 : 0, brake: t.v > v + 0.2 ? 0.3 : 0, hand: false } : { gas: 1, brake: 0, hand: false });
    for (const a of [0, 1]) { const o = t.wheels[a * 2 + 1], bite: Bite = { on: o.on, along: t.v, slip: o.slip, load: o.load }, l = wheels[a].tread(throwsOn(under(g.ground, o)), bite, 1 / 60); out.all.push(...l); out.of[a] += l.length; out.slip = Math.max(out.slip, Math.abs(o.slip)); }
    out.fast = Math.max(out.fast, t.v);
  }
  out.to = t.s; return out;
};
/** One wheel for a second on one kind of ground. */
const second = (s: number, o: Partial<Bite>) => { const g = new Game('snow', spec('ridge')).ground, w = new Lumps(rng(5)), f = throwsOn(under(g, { s })), bite = { on: true, along: 0, slip: 0, load: 6000, ...o }, out: Lump[] = []; w.tread(f, { ...bite, along: 0, slip: 0 }, 1 / 60); for (let k = 0; k < 60; k++) out.push(...w.tread(f, bite, 1 / 60)); return out; };
const DRIFT = 112;

describe('what the wheels throw on the frozen pass', () => {
  test('a player who digs in a drift throws lumps of 3 to 12 cm backwards; the faster the wheel spins, the more and the farther', () => {
    const [slow, mid, fast] = [2, 4, 8].map(slip => second(DRIFT, { slip })); say('lumps a second and how far they fly at 2, 4 and 8 m/s of wheelspin:', ...[slow, mid, fast].map(l => `${l.length} ${mean(l.map(lands)).toFixed(1)} m`));
    expect(slow.length).toBeGreaterThan(5); expect(mid.length).toBeGreaterThan(1.5 * slow.length); expect(fast.length).toBeGreaterThan(1.5 * mid.length); for (const l of [slow, mid, fast]) expect(l.every(o => o.vs < 0 && o.vy > 0 && o.across >= 0.03 && o.across <= 0.12)).toBe(true);
    expect(mean(mid.map(lands))).toBeLessThan(1.5 * mean(slow.map(lands))); expect(mean(fast.map(lands))).toBeLessThan(1.5 * mean(mid.map(lands)));
    expect(mean(second(DRIFT, { slip: -4 }).map(lands)), 'in reverse they fly to the front').toBeGreaterThan(0.3);
    const real = pass(108, 0, 1.5); expect(real.slip).toBeGreaterThan(3); expect(real.all.length).toBeGreaterThan(30);
  });
});
