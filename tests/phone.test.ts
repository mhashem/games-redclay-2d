// "It feels right in the hands and runs smoothly on my phone."
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { Truck } from '../src/sim/truck';
import { Feel } from '../src/view/feel';
import { Pace, SHARP } from '../src/view/pace';
import { asphalt, pad, run, spec } from './kit';

/** Drives and notes every push of the motor: when, how long, how strong. */
const drive = (t: Truck, secs: number, gas: (t: Truck) => number, feel?: Feel, hz = 60) => {
  const felt: { at: number; ms: number; strength: number }[] = []; let at = 0; const f = feel ?? new Feel((ms, strength) => felt.push({ at, ms, strength }));
  for (let i = 0; i < secs * hz; i++) { for (let k = 0; k < 120 / hz; k++) t.step({ gas: gas(t), brake: 0, hand: false }); at = i / hz; f.update(t, true, 1 / hz); } return felt;
};
const on = (ground: ReturnType<typeof asphalt>, id = 'ridge'): Truck => { const t = new Truck(spec(id), ground, 0); t.planar = true; run(t, {}, 1); return t; };
const slowly = (v: number) => (t: Truck) => t.v < v ? 0.35 : 0;

describe('what the hands feel', () => {
  test('a smooth road is silent; a step in it is felt once by the front wheels and once by the rear', () => {
    expect(drive(on(asphalt()), 6, slowly(3))).toEqual([]);
    const felt = drive(on(pad(s => s > 6 ? 0.12 : 0)), 7, slowly(2)); expect(felt.length).toBeGreaterThanOrEqual(2); expect(felt.length).toBeLessThan(14); expect(felt.at(-1)!.at - felt[0].at, 'front and rear, a wheelbase apart').toBeGreaterThan(0.8);
  });
  test('the same stone hits harder at speed', () => {
    const most = (v: number) => Math.max(0, ...drive(on(pad(s => 0.08 * Math.exp(-(((s - 25) / 0.15) ** 2)))), 25, slowly(v)).map(p => p.strength)); expect(most(5)).toBeGreaterThan(most(1.2)); expect(most(5)).toBeGreaterThan(0.2);
  });
  test('it feels the same on a phone that draws 60 pictures a second and on one that draws 120', () => {
    const at = (hz: number) => drive(on(pad(s => s > 6 ? 0.12 : 0)), 7, slowly(2), undefined, hz), a = at(60), b = at(120); expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(3); expect(Math.abs(Math.max(...a.map(p => p.strength)) - Math.max(...b.map(p => p.strength)))).toBeLessThan(0.15);
  });
  const still = { sp: { mass: 2000 }, wheels: [0, 1, 2, 3].map(() => ({ on: true, load: 4905, slip: 0, sunk: 0, wet: 0 })), strain: [0, 0], broken: [false, false], wear: true, scrape: 0, gas: 0 };
  const count = (o: Partial<typeof still>, live = true) => { const felt: number[] = [], f = new Feel((_, s) => felt.push(s)); f.update(still, live, 1); for (let i = 0; i < 120; i++) f.update({ ...still, ...o }, live, 1 / 60); return felt; };
  test('an axle warns before it snaps: nothing at 70%, a slow beat at 85%, a fast hard one at the limit, silence once it is broken', () => {
    expect(count({ strain: [0.7, 0.2] })).toEqual([]); const near = count({ strain: [0.85, 0.2] }), limit = count({ strain: [0.2, 1.05] }); expect(near.length).toBeGreaterThan(5); expect(limit.length).toBeGreaterThan(near.length * 1.8); expect(limit[0]).toBeGreaterThan(near[0] + 0.3);
    expect(count({ strain: [1, 0], broken: [true, false] })).toEqual([]); expect(count({ strain: [1, 0], wear: false }), 'the race wears no axles').toEqual([]);
  });
  test('tyres that dig in mud tremble faintly, a belly on rock scrapes, and neither is felt while the game stands', () => {
    const mud = still.wheels.map(w => ({ ...w, slip: 3, wet: 1 })), dig = count({ wheels: mud, gas: 0.6 }); expect(dig.length).toBeGreaterThan(12); expect(Math.max(...dig)).toBeLessThan(0.4); expect(count({ wheels: mud, gas: 0 })).toEqual([]);
    expect(count({ scrape: 0.5 }).length).toBeGreaterThan(20); expect(count({ scrape: 0.5, wheels: mud, gas: 1, strain: [1, 1] }, false)).toEqual([]);
  });
  test('the snap of an axle is never cut short by a pebble, and a player who turns it off feels nothing', () => {
    const felt: number[] = [], f = new Feel((_, s) => felt.push(s)); f.snap(); f.gear(); f.refuse(); f.clunk(); f.land(); f.passed(); expect(felt).toEqual([1]); f.update(still, true, 0.3); f.hit(3); expect(felt).toEqual([1, 0.65]);
    f.on = false; f.update(still, true, 1); f.snap(); expect(felt).toHaveLength(2);
  });
  test('a heavier truck, or one that was winched back, does not start with a bump', () => { const felt: number[] = [], f = new Feel((_, s) => felt.push(s)); f.update(still, true, 1 / 60); f.settle(); f.update({ ...still, wheels: still.wheels.map(w => ({ ...w, load: 12000 })) }, true, 1 / 60); expect(felt).toEqual([]); });
  test('a truck that was really winched back rocks on its springs without shaking the phone', () => {
    for (const id of ['ridge', 'clay', 'clash'] as const) for (const course of ['trail', 'canyon'] as const) {
      const g = new Game(course, spec(id), null), felt: number[] = [], f = new Feel((_, s) => felt.push(s)); g.phase = 'drive'; g.truck.place(g.ground.course.obs[2].s); g.time = 60; for (let i = 0; i < 240; i++) g.step({ gas: 0, brake: 0, hand: false }); g.events.length = 0; g.help = true; g.rescue(); expect(g.tows).toBe(1); felt.length = 0; f.settle();
      for (let i = 0; i < 90; i++) { for (let k = 0; k < 2; k++) g.step({ gas: 0, brake: 0, hand: true }); f.update(g.truck, true, 1 / 60); } expect(felt, `${id} on ${course}`).toEqual([]);
    }
  });
  test('however rough the road, the motor rests most of the time, and what matters still gets through', () => {
    for (const [course, id] of [['race', 'ridge'], ['race', 'clay'], ['trail', 'ridge']] as const) { const g = new Game(course, spec(id), null); g.phase = 'drive'; let ms = 0; const f = new Feel(m => { ms += m; }); for (let i = 0; i < 60 * 90; i++) { for (let k = 0; k < 2; k++) g.step({ gas: 1, brake: 0, hand: false }); g.events.length = 0; f.update(g.truck, true, 1 / 60); } expect(ms / 90_000, `${id} flat out on ${course}`).toBeLessThan(0.18); }
    const felt: number[] = [], f = new Feel((_, s) => felt.push(s)); for (let i = 0; i < 600; i++) f.update({ ...still, scrape: 1 }, true, 1 / 60); felt.length = 0; f.update(still, true, 0.1); f.snap(); expect(felt).toEqual([1]);
  });
  test('a real drive over the jungle trail speaks often enough to be felt and rests often enough to matter', () => {
    const g = new Game('trail', spec('ridge'), null); g.phase = 'drive'; let ms = 0, n = 0; const f = new Feel(m => { ms += m; n++; });
    for (let i = 0; i < 60 * 60; i++) { for (let k = 0; k < 2; k++) g.step({ gas: g.truck.v < 2.5 ? 0.45 : 0, brake: 0, hand: false }); g.events.length = 0; f.update(g.truck, true, 1 / 60); }
    expect(n).toBeGreaterThan(5); expect(ms / 60_000, 'share of the time the motor runs').toBeLessThan(0.25);
  });
});

describe('a smooth picture', () => {
  const run = (p: Pace, ms: (i: number) => number, n: number) => { let changes = 0; for (let i = 0; i < n; i++) if (p.frame(ms(i))) changes++; return changes; };
  test('a phone that keeps up stays at full sharpness, at 60 pictures a second and at 120, even with a rare hiccup', () => {
    for (const ms of [16.7, 8.3]) { const p = new Pace(); expect(run(p, i => i % 40 ? ms : 50, 3000)).toBe(0); expect(p.sharp).toBe(1); }
  });
  /** A phone whose pictures take as long as it has dots to paint: `full` ms at full sharpness, shown at the next turn of a 60 a second screen. */
  const painter = (p: Pace, full: number, turn = 16.7) => (i: number) => turn * Math.ceil((full * p.sharp ** 2 * (0.9 + 0.2 * (i * 0.618 % 1))) / turn);
  test('a phone that falls behind paints fewer dots within seconds, only as few as it needs, and is smooth from then on', () => {
    const p = new Pace(), slow = painter(p, 25); expect(run(p, slow, 185)).toBe(1); expect(p.sharp).toBe(SHARP[1]); run(p, slow, 3000); const at = p.level; expect(at).toBeGreaterThan(1); run(p, slow, 3000); expect(p.level).toBe(at); expect(painter(p, 25)(5)).toBeCloseTo(16.7, 6);
  });
  test('a screen of 90 pictures a second that misses a turn now and then stays sharp', () => { const p = new Pace(); expect(run(p, i => i % 2 ? 11.1 : 22.2, 3000)).toBe(0); expect(run(p, i => i % 5 ? 11.1 : 22.2, 3000)).toBe(0); expect(p.sharp).toBe(1); });
  test('where fewer dots do not help, on a screen held at 30 a second or with a busy processor, the sharp picture comes back and stays for the drive', () => {
    const p = new Pace(); expect(run(p, () => 33.3, 4000), 'three steps down, one back').toBe(4); expect(p.sharp).toBe(1); expect(p.report()).toMatch(/^30 pictures a second, 100\.0% late, sharpness 100%$/); p.start(); expect(run(p, () => 33.3, 1000), 'the next drive may try again').toBe(4);
  });
  test('loading and pauses are not held against the phone', () => { const p = new Pace(); expect(run(p, i => i < 60 ? 90 : i % 100 ? 16 : 4000, 1500)).toBe(0); expect(p.frame(0)).toBe(false); });
  test('after a smooth drive the next one tries to be sharper; after a rough or short one it does not', () => {
    const p = new Pace(2); run(p, () => 16, 1400); p.start(); expect(p.level).toBe(1); expect(p.report()).toBe(''); run(p, () => 16, 300); p.start(); expect(p.level).toBe(1); run(p, i => i % 20 ? 16 : 40, 1400); p.start(); expect(p.level).toBe(1);
  });
  test('a hot phone gets a softer picture at once and the sharp one back when it has cooled down', () => { const p = new Pace(); p.heat(true); expect(p.sharp).toBe(SHARP[2]); run(p, () => 16, 200); expect(p.report()).toContain('phone hot'); p.heat(false); expect(p.sharp).toBe(1); const q = new Pace(); q.heat(true); run(q, () => 33, 2000); q.heat(false); expect(q.sharp, 'jerks while it was hot are not held against it').toBe(1); });
  test('a damaged save starts at full sharpness', () => { for (const bad of [9, -1, 0.5, NaN, 'x' as unknown as number]) expect(new Pace(bad).level).toBe(0); });
});
