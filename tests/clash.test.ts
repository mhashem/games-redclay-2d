// Clash Monster against the real 4x4 it is measured from. The numbers on the right come from the maker's data sheet and from a road test,
// both named in docs/NUMBERS.md; none of them is read from our own data.
import { describe, expect, test } from 'vitest';
import sprites from '../src/data/sprites.json';
import { G, stiffness } from '../src/sim/trucks';
import { asphalt, DEG, input, MPH, pad, run, say, spec, STEP, Truck, TRUCKS } from './kit';

const SHEET = {
  clash: { wheelbase: 3.008, length: 4.785, width: 1.877, height: 1.868, front: 0.7416, rear: 1.0363, track: 1.636, clearance: 0.2743, approach: 43.9, breakover: 22.6, departure: 37, tyre: 833, final: 4.10, crawl: 77.2 },
  clashcage: { wheelbase: 3.008, length: 4.890, width: 2.014, height: 1.918, front: 0.7416, rear: 1.1404, track: 1.699, clearance: 0.3277, approach: 47.4, breakover: 26.7, departure: 40.4, tyre: 874, final: 4.56, crawl: 85.9 }
} as const;
const IDS = ['clash', 'clashcage'] as const, near = (got: number, want: number, share: number, what: string) => expect(Math.abs(got / want - 1), `${what}: ${got.toFixed(3)}, published ${want}`).toBeLessThan(share);

describe('Clash Monster has the size of the real one', () => {
  test.each(IDS)('%s: wheelbase, track, width, length, overhangs and tyres are the published ones, to half a percent', id => {
    const P = spec(id), S = SHEET[id]; near(P.Lf + P.Lr, S.wheelbase, 0.005, 'wheelbase'); near(P.track * 2, S.track, 0.005, 'track'); near(P.half[0] * 2, S.width, 0.005, 'width'); near(P.half[1] + P.half[2], S.length, 0.005, 'length'); near(P.half[1] - P.Lf, S.front, 0.005, 'front overhang'); near(P.half[2] - P.Lr, S.rear, 0.005, 'rear overhang with the spare'); near(P.tyre.od, S.tyre, 0.005, 'tyre'); near(P.R * 2000, S.tyre, 0.005, 'rolling tyre');
  });
  test.each(IDS)('%s standing on its springs: the angles it clears in front, underneath and behind, and its clearance, are the published ones', id => {
    const P = spec(id), S = SHEET[id], t = run(new Truck(P, asphalt(), 0), {}, 4), hub = t.wheels[0].y, y = (up: number) => t.y + up - P.cgS;
    /** The slope that touches a tyre and a point of the body, `far` metres from the wheel. */
    const angle = (far: number, up: number) => (Math.asin(P.R / Math.hypot(far, up - hub)) + Math.atan2(up - hub, far)) * DEG, hull = P.hull!, low = Math.min(...hull.map(p => y(p[1])));
    const approach = Math.min(...hull.filter(p => p[0] > P.Lf + 0.5).map(p => angle(p[0] - P.Lf, y(p[1])))), departure = Math.min(...hull.filter(p => p[0] < -P.Lr - 0.5).map(p => angle(-p[0] - P.Lr, y(p[1])))), breakover = 2 * angle((P.Lf + P.Lr) / 2, low);
    say(id, 'clearance', (low * 1000).toFixed(0), 'mm, approach', approach.toFixed(1), 'breakover', breakover.toFixed(1), 'departure', departure.toFixed(1)); near(low, S.clearance, 0.01, 'clearance'); for (const [got, want] of [[approach, S.approach], [breakover, S.breakover], [departure, S.departure]]) expect(Math.abs(got - want)).toBeLessThan(0.5);
  });
  test.each(IDS)('%s: the picture is as long, as high and as far off the ground as the simulated truck, in every colour', id => {
    const P = spec(id), S = SHEET[id], art = (sprites as unknown as Record<string, Record<string, number[]>>)[id], ground = P.axleY - P.cgS - (P.R - P.mass * G / 4 / stiffness(P.tyre, P.tyre.road));
    expect(P.paints).toHaveLength(8); for (let i = 0; i < 8; i++) expect(art[`body${i}`]).toEqual(art.body0);
    const [left, top, long, high] = art.body0; near(long, S.length, 0.005, 'length'); expect(Math.abs(left + long - P.LfS - S.front), 'nose').toBeLessThan(0.015); expect(Math.abs(-left - P.LrS - S.rear), 'tail').toBeLessThan(0.015); near(top - high - ground, S.clearance, 0.05, 'clearance');
    if (id === 'clash') near(top - ground, S.height, 0.01, 'height'); else { expect(top - ground, 'the published height is that of the hard top').toBeLessThan(S.height); expect(top - ground).toBeGreaterThan(S.height * 0.97); } near(art.wheel[2] * 1000, S.tyre, 0.01, 'tyre'); near(art.wheel[3] * 1000, S.tyre, 0.01, 'tyre');
    const tops = P.hull!.map(p => p[1] - P.cgS); expect(Math.abs(Math.max(...tops) - top), 'the roof you see is the roof that hits').toBeLessThan(0.05); expect(Math.abs(Math.min(...tops) - (top - high)), 'and so is the belly').toBeLessThan(0.015);
  });
  test('the real one with an automatic weighs 2,105 kg, 53% of it in front; ours adds a driver of 75 kg', () => {
    const P = spec('clash'), t = run(new Truck(P, asphalt(), 0), {}, 4); expect(P.mass - 75).toBe(2105); const front = (t.wheels[0].load + t.wheels[1].load) / (P.mass * G), empty = (front * P.mass - 75 * 0.485) / 2105; say('front share with driver', front.toFixed(3), 'empty', empty.toFixed(3)); expect(Math.abs(empty - 0.530)).toBeLessThan(0.005);
  });
});

describe('Clash Monster has the gears and switches of the real one', () => {
  test.each(IDS)('%s: eight gears as published, 4.0 to 1 in low range, and the published crawl ratio', id => {
    const P = spec(id), S = SHEET[id]; expect(P.gears).toEqual([4.71, 3.13, 2.10, 1.67, 1.28, 1, 0.84, 0.67]); expect(P.reverse).toBe(3.30); expect(P.low).toBe(4); expect(P.final).toBe(S.final); expect(P.modes).toEqual(['2H', '4H', '4L']); expect(P.gears[0] * P.low * P.final).toBeCloseTo(S.crawl, 1);
  });
  test('270 hp at 5,250 rpm and 400 Nm at 3,000 rpm', () => { for (const id of IDS) { const at = (rpm: number) => spec(id).torque.find(p => p[0] === rpm)![1]; expect(Math.max(...spec(id).torque.map(p => p[1]))).toBe(400); expect(at(3000)).toBe(400); expect(Math.abs(at(5250) * 5250 / 7120.9 - 270)).toBeLessThan(1); } });
  test.each(IDS)('%s in 4L, first gear: the wheels turn once for every 77 or 86 turns of the shaft, so 1,000 rpm is a slow walk', id => {
    const P = spec(id), t = run(new Truck(P, pad(), 0), { hand: true }, 1); t.setRange('4L'); run(t, { hand: true }, 1.2); run(t, { gas: 0.3, manual: true }, 6); expect(t.low).toBe(true); expect(t.gear).toBe(1); const turns = t.shaft / t.wheels[2].om, pace = 1000 * Math.PI / 30 / turns * P.R * 3.6; say(id, 'shaft turns per wheel turn', turns.toFixed(1), '1000 rpm =', pace.toFixed(1), 'km/h'); near(turns, SHEET[id].crawl, 0.01, 'crawl ratio'); expect(pace).toBeLessThan(2.3);
  });
  test('in 4L a player locks the rear axle, then both; the sway bar lets go below 30 km/h and holds again above', () => {
    for (const id of IDS) { const t = run(new Truck(spec(id), pad(), 0), { hand: true }, 1), after = (locks: number) => { run(t, { hand: true, locks }, 0.2); return t.locks; }; expect([0, 1, 2].map(after)).toEqual([0, 0, 0]); t.setRange('4L'); run(t, { hand: true }, 1.2); expect([0, 1, 2, 3].map(after)).toEqual([0, 1, 2, 2]); expect(t.sp.lockers).toEqual(['R', 'RF']); expect(t.barOpen).toBe(true); t.v = t.vs = 10; for (const w of t.wheels) w.om = 10 / t.sp.R; t.step(input()); expect(t.barOpen).toBe(false); }
  });
  test('down a 20 degree slope in 4L: with both feet off the engine holds it at a walk; crawl control keeps one speed, down and up', () => {
    for (const id of IDS) { const go = (slope: number, crawl: number) => { const t = run(new Truck(spec(id), pad(s => s * slope), 0), { hand: true }, 1); t.setRange('4L'); run(t, { hand: true }, 1.2); let lo = 9, hi = -9, shifts = 0, gear = 0; run(t, { crawl }, 16, (t, k) => { if (k < 6) return; lo = Math.min(lo, t.v * 3.6); hi = Math.max(hi, t.v * 3.6); if (gear && t.gear !== gear) shifts++; gear = t.gear; }); return { lo, hi, shifts }; }, free = go(-0.36, 0), down = go(-0.36, 2), up = go(0.36, 2); say(id, 'km/h down, feet off', free.hi.toFixed(1), 'crawl control down', down.lo.toFixed(1), 'to', down.hi.toFixed(1), 'up', up.lo.toFixed(1), 'to', up.hi.toFixed(1)); expect(free.hi).toBeLessThan(6); for (const c of [down, up]) { expect(c.lo).toBeGreaterThan(1.5); expect(c.hi).toBeLessThan(5); expect(c.shifts).toBe(0); } }
  });
  test('flat out it is as quick as the real one in a road test: 60 mph in 8.0 s, the quarter mile in 16.2 s', () => {
    const t = run(new Truck(spec('clash'), asphalt(), 0), {}, 2); run(t, { gas: 1, brake: 1 }, 1.2); const line = t.s; while (t.s - line < 0.305) t.step(input({ gas: 1 })); const start = t.s; let time = 0, sixty = 0; while (t.s - start < 402.336 && time < 40) { t.step(input({ gas: 1 })); time += STEP; if (!sixty && t.v * MPH >= 60) sixty = time; }
    say('0-60', sixty.toFixed(2), 's (8.00), quarter', time.toFixed(2), 's at', (t.v * MPH).toFixed(1), 'mph (16.20 at 83.2)'); expect(Math.abs(sixty - 8.00)).toBeLessThan(0.5); expect(Math.abs(time - 16.20)).toBeLessThan(0.4); expect(Math.abs(t.v * MPH - 83.2)).toBeLessThan(3.5);
  });
});

test('new trucks stand behind the first four, so the choice and the colours an old player saved still fit', () => { expect(TRUCKS.map(t => t.id)).toEqual(['ridge', 'atlas', 'mesa', 'clay', 'clash', 'clashcage']); });
