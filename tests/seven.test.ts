// The seven vehicles of the owner's drawings, each with the mechanics of its kind, and the pictures of all of them against the simulation.
import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import pictures from '../src/data/painted.json';
import { Game } from '../src/sim/game';
import { asphalt, input, pad, run, say, spec, STEP, Truck, TRUCKS } from './kit';

const SEVEN = ['rockspider', 'gravelfox', 'sandhopper', 'ranchhand', 'bigrumble', 'dustchaser', 'irongoat'];
const art = pictures as unknown as Record<string, { body: number[]; wheel: number[]; hub: number[][]; axle: number[][]; spring: number[][]; mount: number[][] }>;
const sprint = (id: string, kmh: number, on = asphalt()): number => { const t = run(new Truck(spec(id), on, 0), {}, 2); let n = 0; while (t.v * 3.6 < kmh && n < 120 * 40) { t.step(input({ gas: 1 })); n++; } return n * STEP; };

test('they stand behind the first six, so the choice and the colours an old player saved still fit', () => { expect(TRUCKS.map(t => t.id)).toEqual(['ridge', 'atlas', 'mesa', 'clay', 'clash', 'clashcage', ...SEVEN]); });

describe('the picture fits the machine', () => {
  test.each(TRUCKS.map(t => t.id))('%s: wheels as far apart and as big as in the simulation, every paint has its picture, springs end above their wheels', id => {
    const P = spec(id), A = art[id]; expect(A.hub[0][0] - A.hub[1][0], 'wheelbase').toBeCloseTo(P.Lf + P.Lr, 2);
    expect(Math.abs(A.wheel[0] / (P.R * 2) - 1), 'front tyre').toBeLessThan(0.015); expect(Math.abs(A.wheel[1] / ((P.rearTyre ?? P).R * 2) - 1), 'rear tyre').toBeLessThan(0.015);
    const names = [...P.paints!.map((_, i) => `body${i}`), 'axle0', 'axle1', 'spring0', 'spring1', 'wheel0', ...A.wheel[0] === A.wheel[1] ? [] : ['wheel1']]; for (const n of names) expect(existsSync(`public/art/${id}-${n}.webp`), n).toBe(true);
    for (const a of [0, 1]) { expect(A.mount[a][1], 'the spring stands up').toBeGreaterThan(A.hub[a][1]); expect(Math.abs(A.mount[a][0] - A.hub[a][0]), 'and stands by its wheel').toBeLessThan(0.7); }
    const [left, , long] = A.body, middle = (P.Lf - P.Lr) / 2; const nose = Math.max(left + long, A.hub[0][0] + P.R), tail = Math.max(-left, -A.hub[1][0] + (P.rearTyre ?? P).R); expect(Math.abs(nose + middle - P.half[1]), 'nose').toBeLessThan(0.15); expect(Math.abs(tail - middle - P.half[2]), 'tail').toBeLessThan(0.15);
  });
});

describe('every kind drives as its kind does', () => {
  test('a buggy and a Baja truck push with the rear wheels only; the lever has nothing else', () => {
    for (const id of ['sandhopper', 'dustchaser']) { const t = run(new Truck(spec(id), pad(), 0), {}, 1); expect(t.sp.modes).toEqual(['2H']); t.setRange('4H'); expect(t.nextRange ?? t.range).toBe('2H'); let most = 0; run(t, { gas: 1 }, 2, t => { most = Math.max(most, Math.abs(t.wheels[0].slip)); }); expect(Math.abs(t.wheels[2].slip)).toBeGreaterThan(most); }
  });
  test('the rally car is the quickest off a gravel start of all that weigh over a tonne and have no 900 Nm', () => {
    const gravel = () => pad(undefined, () => 0.7), fox = sprint('gravelfox', 80, gravel()); say('0 to 80 km/h on gravel: rally car', fox.toFixed(2)); for (const id of ['ridge', 'atlas', 'mesa', 'clash', 'rockspider', 'irongoat']) { const other = sprint(id, 80, gravel()); say(id, other.toFixed(2)); expect(fox).toBeLessThan(other); }
  });
  test('a belt keeps the engine of the farm buggy where it is strong: on full gas it stays there while the speed doubles, and nothing shifts', () => {
    const t = run(new Truck(spec('ranchhand'), asphalt(), 0), {}, 1), rpm: number[] = []; let n = 0; while (t.v * 3.6 < 60 && n++ < 120 * 30) { t.step(input({ gas: 1 })); if (t.v * 3.6 > 28) rpm.push(t.rpm); }
    say('engine from 28 to 60 km/h', Math.min(...rpm).toFixed(0), 'to', Math.max(...rpm).toFixed(0), 'rpm'); expect(Math.min(...rpm)).toBeGreaterThan(5800); expect(Math.max(...rpm)).toBeLessThan(7400); expect(t.gear).toBe(1);
  });
  test('a player who lets go of the gas at a standstill does not stall: the clutch opens, and the engine idles', () => {
    for (const id of ['gravelfox', 'sandhopper', 'ranchhand', 'irongoat']) { const P = spec(id), t = run(new Truck(P, pad(), 0), { hand: true }, 1); run(t, { gas: 0.4 }, 2); run(t, t => t.v > 0.3 ? { brake: 0.6 } : { hand: true }, 6); expect(Math.abs(t.v), id).toBeLessThan(0.05); expect(t.rpm, id).toBeGreaterThan(P.idle * 0.8); }
  });
  test('paddles dig where a plain tread slips: through the soft sand the buggy is quicker with them than without', () => {
    const through = (paddles: boolean) => { const P = spec('sandhopper'), R = P.rearTyre!, g = new Game('desert', paddles ? P : { ...P, rearTyre: { ...R, tyre: { ...R.tyre, tread: { ...R.tyre.tread!, sand: 0.9 } } } }), t = g.truck, o = g.ground.course.obs.find(o => o.kind === 'sand')!; while (t.psi > P.tyre.trail) g.stepTyres(); t.place(o.s - o.half); let n = 0; while (t.s < o.s + o.half && n < 120 * 60) { t.step(input({ gas: 1 })); n++; } return n * STEP; };
    const a = through(true), b = through(false); say('through the sand with paddles', a.toFixed(1), 's, without', b.toFixed(1), 's'); expect(a).toBeLessThan(b * 0.97);
  });
  test('a player on a keyboard, who has 70% gas without Shift, gets the heavy forward-cab truck up the loose climb and over the dune from a rolling start', () => {
    for (const [course, kind] of [['trail', 'climb'], ['desert', 'dune']] as const) { const g = new Game(course, spec('irongoat')), t = g.truck, o = g.ground.course.obs.find(o => o.kind === kind)!; while (t.psi > g.sp.tyre.trail) g.stepTyres(); let most = 0; while (t.s < o.s + 5 && g.time < 120) { g.step({ gas: t.v < 6.9 ? 0.7 : 0, brake: 0, hand: false }); g.events.length = 0; most = Math.max(most, t.s); expect(t.s, `${kind}: rolls back`).toBeGreaterThan(most - 1); } expect(t.s, kind).toBeGreaterThan(o.s + 4); }
  });
  test('from rest on a 20 degree hill in 4L it climbs without rolling back and without shifting for ever', () => {
    const t = run(new Truck(spec('irongoat'), pad(s => s * 0.36), 0), { hand: true }, 1); t.setRange('4L'); run(t, { hand: true }, 1.6); let gear = t.gear, shifts = 0, most = t.s, back = 0; run(t, { gas: 1 }, 20, t => { if (t.gear !== gear) { shifts++; gear = t.gear; } most = Math.max(most, t.s); back = Math.max(back, most - t.s); }); say('20 s on the hill:', t.s.toFixed(1), 'm,', shifts, 'shifts, back', back.toFixed(2), 'm'); expect(t.s).toBeGreaterThan(10); expect(back).toBeLessThan(0.3); expect(shifts).toBeLessThan(8);
  });
  test('an axle never leaves the truck: a player who never lifts the foot sees no wheel hang more than half a metre below its stop', () => {
    for (const [id, course] of [['rockspider', 'canyon'], ['bigrumble', 'desert'], ['dustchaser', 'trail'], ['mesa', 'desert'], ['ridge', 'race']] as const) { const g = new Game(course, spec(id)), t = g.truck; let off = 0, wait = 0; while (g.phase !== 'done' && g.time < 240) { g.step({ gas: 1, brake: 0, hand: false }); g.events.length = 0; off = Math.max(off, -t.axles[0].d - t.sp.front.down, -t.axles[1].d - t.sp.rear.down); if (g.help && ++wait > 60) { g.rescue(); wait = 0; } } say(id, course, 'below the stop at most', off.toFixed(2), 'm'); expect(off, id).toBeLessThan(0.55); }
  });
  test('the monster truck and the Baja truck land from a jump on their springs; the pickup hits its stops from the same height', () => {
    const left = (id: string, metres: number) => { const P = spec(id), t = run(new Truck(P, pad(), 0), { hand: true }, 2); t.y += metres; let least = 9; run(t, {}, 3, t => { least = Math.min(least, P.front.up - t.axles[0].d, P.rear.up - t.axles[1].d); }); expect(Math.min(...t.health), id).toBeGreaterThan(0.97); return least; };
    const big = left('bigrumble', 0.8), baja = left('dustchaser', 0.8), ridge = left('ridge', 0.8); say('travel left after a fall of 80 cm: monster', big.toFixed(3), 'Baja', baja.toFixed(3), 'pickup', ridge.toFixed(3)); expect(big).toBeGreaterThan(0); expect(baja).toBeGreaterThan(0); expect(ridge).toBeLessThan(0);
  });
  test('nitrogen gets stiffer the more it is squeezed, steel does not: the second half of the travel of the monster truck carries far more than the first', () => {
    const load = (id: string, extra: number) => { const P = spec(id), t = run(new Truck({ ...P, mass: P.mass + extra, sprung: P.sprung + extra }, asphalt(), 0), {}, 6); return t.axles[1].d; }, sag = (id: string, step: number) => { const a = load(id, 0), b = load(id, step), c = load(id, 2 * step); return (c - b) / (b - a); };
    const gas = sag('bigrumble', 1500), steel = sag('ridge', 300); say('second load against the first: nitrogen', gas.toFixed(2), 'steel', steel.toFixed(2)); expect(gas).toBeLessThan(0.85); expect(Math.abs(steel - 1)).toBeLessThan(0.1);
  });
  test('the crawler has both axles locked for good, the forward-cab truck locks one after the other in 4L', () => {
    const spider = spec('rockspider'); expect(spider.spool).toBe('RF'); expect(spider.lockers).toEqual([]); const t = run(new Truck(spec('irongoat'), pad(), 0), { hand: true }, 1); t.setRange('4L'); run(t, { hand: true }, 1.6); const after = (locks: number) => { run(t, { hand: true, locks }, 0.2); return t.locks; }; expect([0, 1, 2].map(after)).toEqual([0, 1, 2]);
  });
  test('low range down a 20 degree slope with both feet off: the crawler gears of the forward-cab truck hold it, the V8 of the crawler keeps it from running away', () => {
    for (const [id, limit] of [['irongoat', 3], ['rockspider', 16]] as const) { const t = run(new Truck(spec(id), pad(s => s * -0.36), 0), { hand: true }, 1); t.setRange('4L'); run(t, { hand: true }, 1.6); let most = 0; run(t, {}, 12, t => { most = Math.max(most, t.v * 3.6); }); say(id, 'downhill at most', most.toFixed(1), 'km/h'); expect(most).toBeLessThan(limit); }
  });
  test('each weighs what it should: the scale under the wheels shows it', () => { for (const id of SEVEN) { const P = spec(id), t = run(new Truck(P, asphalt(), 0), {}, 6); expect(t.wheels.reduce((a, w) => a + w.load, 0) / (P.mass * 9.81), id).toBeCloseTo(1, 1); } });
});
