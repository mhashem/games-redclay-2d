// Clash Monster against the real machines it is measured from. The numbers on the right come from the maker's data sheet, from parts makers
// and from a road test, all named in docs/NUMBERS.md; none of them is read from our own data.
import { describe, expect, test } from 'vitest';
import sprites from '../src/data/sprites.json';
import { derive, G, stiffness, type TruckSpec } from '../src/sim/trucks';
import { Game } from '../src/sim/game';
import { rods } from '../src/view/rods';
import { asphalt, DEG, input, MPH, pad, run, say, spec, STEP, Truck, TRUCKS } from './kit';

/** The hard top is the factory's own 35-inch version. */
const SHEET = { wheelbase: 3.008, length: 4.890, width: 2.014, height: 1.918, front: 0.7416, track: 1.699, clearance: 0.3277, approach: 47.4, breakover: 26.7, departure: 40.4, tyre: 874 };
const IDS = ['clash', 'clashcage'] as const, near = (got: number, want: number, share: number, what: string) => expect(Math.abs(got / want - 1), `${what}: ${got.toFixed(3)}, published ${want}`).toBeLessThan(share);
const art = (id: string) => (sprites as unknown as Record<string, Record<string, number[]>>)[id], low = (t: Truck, r: '4H' | '4L' = '4L') => { t.setRange(r); return run(t, { hand: true }, 1.3); }, front = (t: Truck) => (t.wheels[0].load + t.wheels[1].load) / (t.sp.mass * G);

describe('Clash Monster has the size of the real one', () => {
  test('hard top: wheelbase, track, width, length, front overhang and tyres are the published ones, to half a percent', () => {
    const P = spec('clash'), S = SHEET; near(P.Lf + P.Lr, S.wheelbase, 0.005, 'wheelbase'); near(P.track * 2, S.track, 0.005, 'track'); near(P.half[0] * 2, S.width, 0.005, 'width'); near(P.half[1] + P.half[2], S.length, 0.005, 'length'); near(P.half[1] - P.Lf, S.front, 0.005, 'front overhang'); near(P.tyre.od, S.tyre, 0.005, 'tyre'); near(P.R * 2000, S.tyre, 0.005, 'rolling tyre');
  });
  test('hard top standing on its springs: clearance and the angles in front, underneath and behind are the published ones', () => {
    const P = spec('clash'), S = SHEET, t = run(new Truck(P, asphalt(), 0), {}, 4), hub = t.wheels[0].y, y = (up: number) => t.y + up - P.cgS;
    /** The slope that touches a tyre and a point of the body, `far` metres from the wheel. */
    const angle = (far: number, up: number) => (Math.asin(P.R / Math.hypot(far, up - hub)) + Math.atan2(up - hub, far)) * DEG, hull = P.hull!, lowest = Math.min(...hull.map(p => y(p[1])));
    const approach = Math.min(...hull.filter(p => p[0] > P.Lf + 0.5).map(p => angle(p[0] - P.Lf, y(p[1])))), departure = Math.min(...hull.filter(p => p[0] < -P.Lr - 0.5).map(p => angle(-p[0] - P.Lr, y(p[1])))), breakover = 2 * angle((P.Lf + P.Lr) / 2, lowest);
    say('clearance', (lowest * 1000).toFixed(0), 'mm, approach', approach.toFixed(1), 'breakover', breakover.toFixed(1), 'departure', departure.toFixed(1)); near(lowest, S.clearance, 0.01, 'clearance'); for (const [got, want] of [[approach, S.approach], [breakover, S.breakover], [departure, S.departure]]) expect(Math.abs(got - want)).toBeLessThan(0.5);
  });
  test('caged: the same body on real 40-inch tyres, 1,003 mm high, and 10 cm of lift over the standard springs', () => {
    const P = spec('clashcage'), H = spec('clash'); expect(P.Lf + P.Lr).toBeCloseTo(3.008, 6); near(P.tyre.od, 39.5 * 25.4, 0.005, 'tyre'); expect(P.R * 2000).toBeCloseTo(P.tyre.od, 6); const standard = -0.2; expect(standard - P.axleY).toBeCloseTo(0.100, 6); expect(standard - H.axleY).toBeLessThan(0.0381); near(P.half[1] + P.half[2], P.Lf + P.Lr + 0.66 + 0.80, 0.001, 'length without a spare');
  });
  test.each(IDS)('%s: the picture is as long, as high and as far off the ground as the simulated truck, in every colour, on wheels of the right size', id => {
    const P = spec(id), A = art(id), ground = P.axleY - P.cgS - (P.R - P.mass * G / 4 / stiffness(P.tyre, P.tyre.road)); expect(P.paints).toHaveLength(8); for (let i = 0; i < 8; i++) expect(A[`body${i}`]).toEqual(A.body0);
    const [left, top, long] = A.body0, under = A.well[1] - A.well[3], tops = P.hull!.map(p => p[1] - P.cgS); expect(Math.abs(long - P.half[1] - P.half[2]), 'length').toBeLessThan(0.03); expect(Math.abs(-left - (P.half[2] - P.back)), 'tail').toBeLessThan(0.03); expect(Math.abs(Math.max(...tops) - top), 'the roof you see is the roof that hits').toBeLessThan(0.05); expect(Math.abs(Math.min(...tops) - under), 'and so is the belly').toBeLessThan(0.02);
    near(A.wheel[2] * 1000, P.tyre.od, 0.01, 'tyre'); near(A.wheel[3] * 1000, P.tyre.od, 0.01, 'tyre'); if (id === 'clash') near(top - ground, SHEET.height, 0.01, 'height'); say(id, 'stands', (top - ground).toFixed(2), 'm high');
  });
  test('weight: the hard top is the published 2,105 kg of the standard truck, its heavier tyres and a driver; the caged one weighs more, but less than the 2,710 kg the maker allows', () => {
    const H = spec('clash'), C = spec('clashcage'), tyres = 5 * (62 - 50.3) * 0.4536; expect(Math.abs(H.mass - 2105 - 75 - tyres), 'lift, wheels').toBeLessThan(30); expect(C.mass).toBeGreaterThan(H.mass); expect(C.mass).toBeLessThan(5975 * 0.4536);
    for (const [P, tyre] of [[H, 62], [C, 90]] as const) { expect(P.mass - P.sprung - P.front.m - P.rear.m).toBe(0); for (const S of [P.front, P.rear]) expect(S.m, 'an axle weighs more than its two tyres and rims').toBeGreaterThan(2 * (tyre + 28) * 0.4536); }
  });
  test('balance: the standard truck carries 53% on its front axle; both of ours, with a driver on board, 52 to 53%', () => { for (const id of IDS) { const f = front(run(new Truck(spec(id), asphalt(), 0), {}, 4)); say(id, 'front', (f * 100).toFixed(1), '%'); expect(f).toBeGreaterThan(0.515); expect(f).toBeLessThan(0.535); } });
});

describe('Clash Monster has the gears and switches of the real one', () => {
  test.each([['clash', 4.56, 85.9], ['clashcage', 5.13, 96.65]] as const)('%s: eight gears as published, 4.0 to 1 in low range, axles %f, crawl ratio %f', (id, final, crawl) => {
    const P = spec(id); expect(P.gears).toEqual([4.71, 3.13, 2.10, 1.67, 1.28, 1, 0.84, 0.67]); expect(P.reverse).toBe(3.30); expect(P.low).toBe(4); expect(P.final).toBe(final); expect(P.modes).toEqual(['2H', '4H', '4L']); expect(P.gears[0] * P.low * P.final).toBeCloseTo(crawl, 1);
    const t = low(run(new Truck(P, pad(), 0), { hand: true }, 1)); run(t, { gas: 0.3, manual: true }, 6); expect(t.gear).toBe(1); near(t.shaft / t.wheels[2].om, crawl, 0.01, 'turns of the shaft for one of the wheel'); say(id, '1000 rpm =', (1000 * Math.PI / 30 / crawl * P.R * 3.6).toFixed(1), 'km/h');
  });
  test('270 hp at 5,250 rpm and 400 Nm at 3,000 rpm', () => { for (const id of IDS) { const at = (rpm: number) => spec(id).torque.find(p => p[0] === rpm)![1]; expect(Math.max(...spec(id).torque.map(p => p[1]))).toBe(400); expect(at(3000)).toBe(400); expect(Math.abs(at(5250) * 5250 / 7120.9 - 270)).toBeLessThan(1); } });
  test('in 4L a player locks the rear axle, then both; the sway bar lets go below 30 km/h and holds again above', () => {
    for (const id of IDS) { const t = run(new Truck(spec(id), pad(), 0), { hand: true }, 1), after = (locks: number) => { run(t, { hand: true, locks }, 0.2); return t.locks; }; expect([0, 1, 2].map(after)).toEqual([0, 0, 0]); low(t); expect([0, 1, 2, 3].map(after)).toEqual([0, 1, 2, 2]); expect(t.sp.lockers).toEqual(['R', 'RF']); expect(t.barOpen).toBe(true); t.v = t.vs = 10; for (const w of t.wheels) w.om = 10 / t.sp.R; t.step(input()); expect(t.barOpen).toBe(false); }
  });
  test('down a 20 degree slope in 4L: with both feet off the engine holds it at a walk; crawl control keeps one speed, down and up', () => {
    for (const id of IDS) { const go = (slope: number, crawl: number) => { const t = low(run(new Truck(spec(id), pad(s => s * slope), 0), { hand: true }, 1)); let lo = 9, hi = -9, shifts = 0, gear = 0; run(t, { crawl }, 16, (t, k) => { if (k < 6) return; lo = Math.min(lo, t.v * 3.6); hi = Math.max(hi, t.v * 3.6); if (gear && t.gear !== gear) shifts++; gear = t.gear; }); return { lo, hi, shifts }; }, free = go(-0.36, 0), down = go(-0.36, 2), up = go(0.36, 2); say(id, 'km/h down, feet off', free.hi.toFixed(1), 'crawl control down', down.lo.toFixed(1), 'to', down.hi.toFixed(1), 'up', up.lo.toFixed(1), 'to', up.hi.toFixed(1)); expect(free.hi).toBeLessThan(6); for (const c of [down, up]) { expect(c.lo).toBeGreaterThan(1.5); expect(c.hi).toBeLessThan(5); expect(c.shifts).toBe(0); } }
  });
  const quarter = (P: TruckSpec) => { const t = run(new Truck(P, asphalt(), 0), {}, 2); run(t, { gas: 1, brake: 1 }, 1.2); const line = t.s; while (t.s - line < 0.305) t.step(input({ gas: 1 })); const start = t.s; let time = 0, sixty = 0; while (t.s - start < 402.336 && time < 40) { t.step(input({ gas: 1 })); time += STEP; if (!sixty && t.v * MPH >= 60) sixty = time; } return { sixty, time, trap: t.v * MPH }; };
  test('put back on its standard 33-inch wheels and axles it is as quick as the real one in a road test; every size of tyre more makes it slower', () => {
    const P = spec('clash'), standard = derive({ ...P, mass: 2180, sprung: 1815, front: { ...P.front, m: 180, I: 71.5 }, rear: { ...P.rear, m: 185, I: 73.5 }, R: 0.4165, tyre: { ...P.tyre, od: 833, foot: 220 }, wheelI: 3.3, final: 4.10, axleY: -0.2, cda: 1.65 }), a = quarter(standard), b = quarter(P), c = quarter(spec('clashcage'));
    for (const [n, q] of [['33 in, published 8.00, 16.20 at 83.2', a], ['35 in', b], ['40 in', c]] as const) say(n, q.sixty.toFixed(2), 's to 60 mph, quarter', q.time.toFixed(2), 's at', q.trap.toFixed(1), 'mph'); expect(Math.abs(a.sixty - 8.00)).toBeLessThan(0.5); expect(Math.abs(a.time - 16.20)).toBeLessThan(0.4); expect(Math.abs(a.trap - 83.2)).toBeLessThan(3.5); expect(b.time).toBeGreaterThan(a.time); expect(c.time).toBeGreaterThan(b.time + 0.3);
  });
});

describe('what the parts do on the trail', () => {
  test('a ridge on which the hard top scrapes its belly passes under the caged one on 40s', () => {
    const hump = pad(s => 0.40 * Math.exp(-(((s - 8) / 0.55) ** 2)), () => 0.9), over = (id: string) => { const t = low(run(new Truck(spec(id), hump, 0), { hand: true }, 1)); t.planar = true; let most = 0; run(t, { crawl: 2, locks: 2 }, 22, t => { most = Math.max(most, t.belly); }); return { most, s: t.s }; }, a = over('clash'), b = over('clashcage'); say('belly on the ridge: hard top', a.most.toFixed(2), 'at', a.s.toFixed(1), 'm; caged', b.most.toFixed(2), 'at', b.s.toFixed(1), 'm'); expect(a.most).toBeGreaterThan(0); expect(b.most).toBe(0); expect(b.s).toBeGreaterThan(11);
  });
  test('the higher truck tips earlier: on a tilting table the caged one lets go before the hard top', () => {
    const tips = (id: string) => { let k = 0; const t = run(new Truck(spec(id), pad((_, l) => -l * Math.tan(k / DEG), () => 1000), 0), { hand: true }, 1); while (k < 60) { k += STEP * 2; t.step(input({ hand: true })); if (k > 10 && Math.min(t.wheels[0].load + t.wheels[2].load, t.wheels[1].load + t.wheels[3].load) < 200) break; } return k; }, a = tips('clash'), b = tips('clashcage'); say('tips at', a.toFixed(1), 'and', b.toFixed(1), 'degrees'); expect(b).toBeLessThan(a - 1); expect(b).toBeGreaterThan(35);
  });
  test('droop keeps a tyre on the ground: with blocks growing under two opposite wheels all four press longer the more the axles may move', () => {
    const lifts = (P: TruckSpec) => { let h = 0; const t = run(new Truck(P, pad((s, l) => Math.abs(s) > 0.7 && Math.abs(l) > 0.5 && (l < 0) === (s > 0) ? h : 0, () => 1), 0), { hand: true }, 1); while (h < 1.3) { h += STEP * 0.06; t.step(input({ hand: true })); if (h > 0.03 && Math.min(...t.wheels.map(w => w.load)) < 150) break; } return h; };
    const P = spec('clashcage'), free = lifts(P), hard = lifts(spec('clash')), short = lifts({ ...P, front: { ...P.front, down: 0.04, up: 0.04 }, rear: { ...P.rear, down: 0.04, up: 0.04 } }); say('a wheel lifts at', free.toFixed(2), 'm, hard top', hard.toFixed(2), 'm, with 8 cm of travel', short.toFixed(2), 'm'); expect(free).toBeGreaterThan(hard); expect(free).toBeGreaterThan(short + 0.15);
  });
  test('coil and damper in the picture are as long as the travel of the simulation says, and the arms stay as long as they are, to 4%, and no spring falls loose', () => {
    for (const id of IDS) { const P = spec(id), long = ([a, b]: readonly [readonly number[], readonly number[]]) => Math.hypot(b[0] - a[0], b[1] - a[1]); for (const a of [0, 1]) { const S = a ? P.rear : P.front, rest = rods(P, a, 0); for (const d of [-S.down, -0.05, 0.05, S.up]) { const r = rods(P, a, d); for (const k of ['coil', 'shock'] as const) expect(Math.abs(long(rest[k]) - long(r[k]) - d), `${id} ${k}`).toBeLessThan(0.012); for (const k of ['lower', 'upper'] as const) expect(Math.abs(long(r[k]) / long(rest[k]) - 1), `${id} ${k} arm`).toBeLessThan(0.045); } expect(a ? P.restR : P.restF, 'the spring still carries at full droop').toBeGreaterThan(S.down); expect(long(rods(P, a, S.up).coil), 'room for the coil at full bump').toBeGreaterThan(0.15); } }
  });
  test('the mud tread pulls harder in mud and on rock, the all-terrain tread on snow, ice and asphalt', () => {
    const grip = (id: string, course: 'trail' | 'snow' | 'canyon', kind: string) => { const g = new Game(course, spec(id)), o = g.ground.course.obs.find(o => o.kind === kind)!, skin = (g.truck as unknown as { skin(s: number, l: number): { mu: number } }).skin; g.truck.psi = 35; return skin.call(g.truck, o.s, 0.8).mu; }, better = (course: 'trail' | 'snow' | 'canyon', kind: string) => grip('clashcage', course, kind) / grip('clash', course, kind);
    const q = { bog: better('trail', 'bog'), slab: better('canyon', 'slab'), ice: better('snow', 'ice'), drift: better('snow', 'drift') }; say(JSON.stringify(q)); expect(q.bog).toBeGreaterThan(1.05); expect(q.slab).toBeGreaterThan(1.02); expect(q.ice).toBeLessThan(0.9); expect(q.drift).toBeLessThan(0.95); expect(better('snow', 'corduroy'), 'logs are no snow').toBeGreaterThan(0.95); expect(better('snow', 'bridge'), 'nor are planks').toBeGreaterThan(0.95); expect(spec('clashcage').tyre.asphalt).toBeLessThan(spec('clash').tyre.asphalt);
  });
});

test('new trucks stand behind the first four, so the choice and the colours an old player saved still fit', () => { expect(TRUCKS.map(t => t.id)).toEqual(['ridge', 'atlas', 'mesa', 'clay', 'clash', 'clashcage']); });
