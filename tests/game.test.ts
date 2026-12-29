import { describe, expect, test } from 'vitest';
import { better, CHECKPOINTS, Game, type GameEvent, type Pedals } from '../src/sim/game';
import { spec, STEP } from './kit';

const rest: Pedals = { gas: 0, brake: 0, hand: false };
const run = (g: Game, p: Partial<Pedals>, seconds: number): GameEvent[] => { for (let i = 0; i < seconds / STEP; i++) g.step({ ...rest, ...p }); return g.events.splice(0); };
const jump = (g: Game, s: number) => { g.truck.place(s); g.step(rest); };
const says = (e: GameEvent[]) => e.flatMap(e => e.type === 'say' ? [e.text] : []);

describe('the trail', () => {
  test('there is no countdown: a player who touches the gas drives off', () => { const g = new Game('trail', spec('ridge')); expect(g.phase).toBe('drive'); run(g, { gas: 0.6 }, 3); expect(g.truck.s).toBeGreaterThan(27); });
  test('an obstacle counts once the rear wheels are clear of it, not before', () => {
    const g = new Game('trail', spec('ridge')), o = g.ground.course.obs[0]; g.truck.place(o.s + o.half + 0.5); run(g, {}, 0.1); expect(g.passed).toBe(0);
    g.truck.place(o.s + o.half + g.sp.LrS + 0.1); expect(run(g, {}, 0.1).some(e => e.type === 'cleared')).toBe(true); expect(g.passed).toBe(1);
  });
  test('a truck that rolled right over and landed on its wheels counts as upright, and drives on without a winch button', () => {
    const g = new Game('trail', spec('atlas')); g.truck.roll = 3.1; g.truck.wr = 8; g.truck.y += 6; run(g, {}, 0.1); expect(Math.abs(g.truck.roll)).toBeLessThanOrEqual(Math.PI); g.truck.roll = 0; g.truck.wr = 0; g.truck.place(60); run(g, { gas: 0.4 }, 3); expect(g.help).toBe(false);
  });
  test('the winch is never offered to a truck that is still moving fast', () => {
    for (const id of ['ridge', 'atlas', 'mesa', 'clay']) { const g = new Game('trail', spec(id)); g.setRange('4H'); for (let i = 0; i < 120 * 40 && g.phase !== 'done'; i++) { g.step({ ...rest, gas: 1 }); if (g.help && !g.truck.broken.includes(true) && Math.abs(g.truck.v) > 3) throw new Error(`${id} at ${g.truck.v.toFixed(1)} m/s`); if (g.truck.broken.includes(true)) g.rescue(); } }
  });
  test('a truck that only shakes against a log for five seconds is offered the winch', () => { const g = new Game('trail', spec('ridge')); run(g, {}, 0.5); const s = g.truck.s; let k = 0; while (!g.help && k++ < 120 * 8) { g.step({ ...rest, gas: 0.3 }); g.truck.s = s + 0.1 * Math.sin(k / 9); g.truck.vs = g.truck.v = 0.6 * Math.cos(k / 9); } expect(g.help).toBe(true); expect(k / 120).toBeGreaterThan(3); });
  test('a truck lying on its side is offered the winch, which puts it back on its wheels', () => { const g = new Game('trail', spec('mesa')); g.truck.place(60); g.truck.roll = 1.6; g.truck.y += 0.3; run(g, {}, 6); expect(Math.abs(g.truck.roll)).toBeGreaterThan(1.2); expect(g.help).toBe(true); g.rescue(); run(g, {}, 1); expect(Math.abs(g.truck.roll)).toBeLessThan(0.2); });
  test('the sign names the next obstacle and turns red when the range is not enough', () => {
    const g = new Game('trail', spec('ridge')); expect(g.sign).toMatchObject({ kind: 'climb', need: '4H', enough: true });
    g.setRange('2H'); run(g, {}, 0.3); expect(g.sign!.enough).toBe(false); g.setRange('4L'); expect(g.sign!.enough).toBe(true);
  });
  test('a player stuck for 2.2 seconds is offered the winch; it repairs both axles, goes back 9 m before the obstacle and counts as a tow', () => {
    const g = new Game('trail', spec('ridge')), o = g.ground.course.obs[1]; g.passed = 1; g.truck.place(o.s); g.truck.health = [0.3, 0.6]; g.setRange('2H'); run(g, {}, 0.5);
    run(g, { gas: 0.2, brake: 1 }, 1.5); expect(g.help).toBe(false); run(g, { gas: 0.2, brake: 1 }, 1.7); expect(g.help).toBe(true);
    g.rescue(); expect(g.truck.s).toBeCloseTo(o.s - o.half - 9, 6); expect(g.truck.health).toEqual([1, 1]); expect(g.tows).toBe(1); expect(g.help).toBe(false);
  });
  test('standing still without a pedal is not being stuck', () => { const g = new Game('trail', spec('mesa')); run(g, {}, 5); expect(g.help).toBe(false); g.rescue(); expect(g.tows).toBe(0); });
  test('short stops with rests between them do not add up to being stuck', () => { const g = new Game('trail', spec('ridge')); g.setRange('2H'); run(g, {}, 0.5); for (let i = 0; i < 12; i++) { run(g, { gas: 0.2, brake: 1 }, 0.25); run(g, {}, 0.5); } expect(g.help).toBe(false); });
  test('the winch button goes away once the truck moves again, even at a crawl', () => { const g = new Game('trail', spec('mesa')); g.setRange('4L'); run(g, {}, 1.2); g.help = true; g.stepCrawl(); g.stepCrawl(); run(g, {}, 4); expect(g.truck.v).toBeLessThan(1); expect(g.help).toBe(false); });
  test('an obstacle that snapped an axle is remembered as costly, also after the winch; so is wear on the stronger axle', () => {
    const g = new Game('trail', spec('ridge')), clear = () => { const o = g.ground.course.obs[g.passed]; g.truck.place(o.s + o.half + g.sp.LrS + 0.2); run(g, {}, 0.02); };
    g.passed = 1; g.truck.place(214); g.truck.health = [0, 0.9]; g.truck.broken = [true, false]; run(g, {}, 0.05); g.rescue(); clear(); expect(g.costs[1]).toBeCloseTo(1, 2);
    g.truck.health = [0.6, 1]; clear(); g.truck.health = [0.6, 0.7]; clear(); expect(g.costs[3]).toBeCloseTo(0.3, 2);
  });
  test('a snapped axle offers the winch at once', () => { const g = new Game('trail', spec('ridge')); g.truck.broken[0] = true; run(g, {}, 0.05); expect(g.help).toBe(true); });
  test.each([[0, 0.8, 3], [0, 0.6, 2], [2, 0.5, 2], [1, 0.9, 2], [3, 1, 1], [0, 0.3, 1]])('%i tows and a weaker axle at %f earn %i stars', (tows, health, stars) => {
    const g = new Game('trail', spec('ridge')); g.passed = 11; g.tows = tows; g.truck.health = [1, health]; g.truck.place(g.ground.course.FINISH + 0.1); run(g, {}, 0.05); expect(g.phase).toBe('done'); expect(g.stars).toBe(stars);
  });
});

describe('the race', () => {
  test('three seconds are counted down, and nobody moves before the start', () => {
    const g = new Game('race', spec('ridge')), s = g.truck.s, e = run(g, { gas: 1 }, 2.9); expect(e.filter(e => e.type === 'count').map(e => (e as { left: number }).left)).toEqual([2, 1]); expect(Math.abs(g.truck.s - s)).toBeLessThan(0.05); expect(g.time).toBe(0);
    expect(run(g, { gas: 1 }, 0.3).some(e => e.type === 'go')).toBe(true); run(g, { gas: 1 }, 2); expect(g.truck.s).toBeGreaterThan(s + 3);
  });
  test('a player sees the gap to the best run at a checkpoint, and gets a medal by time', () => {
    const g = new Game('race', spec('ridge'), { time: 200, stars: 0, tows: 0, medal: 1, splits: [40, 80, 120, 160, 200] }); run(g, {}, 3.1); g.time = 42; jump(g, CHECKPOINTS[0] + 0.1);
    const c = g.events.find(e => e.type === 'checkpoint') as { gap: number }; expect(c.gap).toBeCloseTo(2, 1);
    g.time = 190; g.truck.place(g.ground.course.FINISH + 0.1); run(g, {}, 0.05); expect(g.medal).toBe(2);
  });
  test('being put back on the road costs no tow and heals nothing', () => { const g = new Game('race', spec('clay')); run(g, {}, 3.1); g.truck.health = [0.6, 0.9]; const s = g.truck.s; g.truck.place(s + 50); g.help = true; g.rescue(); expect(g.tows).toBe(0); expect(g.truck.health).toEqual([0.6, 0.9]); expect(g.truck.s).toBeCloseTo(s + 46, 6); });
});

describe('the switches', () => {
  test('locks step through open, rear and all; the pickup only in 4L; Atlas in high range only its centre', () => {
    const steps = (g: Game, n: number) => Array.from({ length: n }, () => { g.stepLocks(); return g.lockName; }), m = new Game('trail', spec('mesa')); expect(steps(m, 3)).toEqual(['Rear', 'Both', 'Open']);
    const r = new Game('trail', spec('ridge')); r.stepLocks(); expect(r.locks).toBe(0); expect(says(r.events)).toEqual(['The locks work in 4L']); r.setRange('4L'); run(r, {}, 1.2); expect(steps(r, 2)).toEqual(['Rear', 'Open']);
    expect(steps(new Game('trail', spec('atlas')), 2)).toEqual(['Centre', 'Open']); const c = new Game('trail', spec('clay')); c.setRange('4L'); run(c, {}, 0.6); expect(steps(c, 2)).toEqual(['Both', 'Open']);
  });
  test('tyres step through road, middle, trail and floor pressure, and only standing still', () => {
    const g = new Game('trail', spec('ridge')); expect([0, 1, 2, 3].map(() => { g.stepTyres(); return g.truck.psi; })).toEqual([28, 20, 15, 35]); run(g, { gas: 0.7 }, 3); expect(g.stepTyres()).toBe(false); expect(g.truck.psi).toBe(35);
  });
  test('crawl control is for 4L; the brake switches it off and gas overrides it', () => {
    const g = new Game('trail', spec('mesa')); g.stepCrawl(); expect(g.crawl).toBe(0); g.setRange('4L'); run(g, {}, 1.2); g.stepCrawl(); g.stepCrawl(); expect(g.crawl).toBe(2); run(g, {}, 5); expect(g.truck.v).toBeGreaterThan(0.5); expect(g.truck.v).toBeLessThan(1.1);
    run(g, { gas: 0.5 }, 1.5); expect(g.truck.v).toBeGreaterThan(1.1); expect(g.crawl).toBe(2); run(g, { brake: 0.4 }, 0.2); expect(g.crawl).toBe(0);
  });
  test('leaving 4L switches off what only works there', () => { const g = new Game('trail', spec('ridge')); g.setRange('4L'); run(g, {}, 1.2); g.stepLocks(); g.stepCrawl(); g.setRange('4H'); expect(g.locks).toBe(0); expect(g.crawl).toBe(0); });
  test('a player who changes their mind while 4L engages stays in 4H', () => { const g = new Game('trail', spec('ridge')); g.setRange('4L'); run(g, {}, 0.3); g.setRange('4H'); run(g, {}, 2); expect(g.truck.range).toBe('4H'); expect(g.truck.low).toBe(false); });
  test('the centre lock of Atlas does not turn into a locked rear axle in 4L', () => { const g = new Game('trail', spec('atlas')); g.stepLocks(); expect(g.lockName).toBe('Centre'); g.setRange('4L'); run(g, {}, 1.2); expect(g.lockName).toBe('Open'); expect(g.truck.locks).toBe(0); });
  test('the truck says why it refuses 4L at speed', () => { const g = new Game('trail', spec('ridge')); run(g, { gas: 1 }, 4); expect(g.setRange('4L')).toBe(false); expect(says(g.events).at(-1)).toMatch(/Slow down below 8 km\/h/); });
});

test('the better result wins: stars, then tows, then time on the trail; only time in the race', () => {
  const r = (stars: number, tows: number, time: number) => ({ stars, tows, time, medal: 0, splits: [] });
  expect(better('trail', r(3, 0, 500), r(2, 0, 300))).toBe(true); expect(better('trail', r(2, 1, 500), r(2, 2, 300))).toBe(true); expect(better('trail', r(2, 1, 500), r(2, 1, 300))).toBe(false); expect(better('race', r(0, 0, 190), r(0, 0, 200))).toBe(true); expect(better('race', r(0, 0, 190), null)).toBe(true);
});
