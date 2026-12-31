// "The ground gives way under a tyre as soil does." The formulas are checked against sums done step by step, the truck against the formulas.
import { describe, expect, test } from 'vitest';
import type { Surface } from '../src/sim/ground';
import { Game } from '../src/sim/game';
import { drag, push, rigid, sink, SOILS, type Bed, type Print, type Soil } from '../src/sim/soil';
import { G, type TruckSpec } from '../src/sim/trucks';
import { player } from './player';
import { DEG, pad, run, say, spec, STEP, Truck } from './kit';

const all = Object.entries(SOILS) as [string, Soil][], tyre = (psi: number, b = 0.25, R = 0.45): Print => ({ b, R, p: (psi + 4) * 6895 });
const sum = (a: number, b: number, f: (x: number) => number, n = 4000) => { let s = 0; for (let i = 0; i < n; i++) s += f(a + (i + 0.5) / n * (b - a)); return s * (b - a) / n; };
const press = (S: Soil, b: number, z: number) => (S.kc / b + S.kphi) * z ** S.n;

/** A level field, or one that climbs, with one soil on it. It remembers the ruts, in cells of 10 cm. */
function field(bed: Bed | null, slope = 0): Surface & { ruts: Float64Array } {
  const ruts = new Float64Array(4000), at = (s: number) => Math.max(0, Math.min(3999, Math.round((s + 50) * 10))), fresh = (s: number) => slope * s;
  return { ...pad(), ruts, bed: () => bed, fresh, height: s => fresh(s) - ruts[at(s)], print: s => ruts[at(s)], press: (s, _l, _h, depth, share, slump = 1) => { for (let i = at(s - 0.16 - depth / slump); i <= at(s + 0.16 + depth / slump); i++) { const d = depth - slump * Math.max(0, Math.abs(i / 10 - 50 - s) - 0.2); if (d > ruts[i]) ruts[i] += (d - ruts[i]) * share; } } };
}
const on = (id: string, ground: Surface, s = 10, other: Partial<TruckSpec> = {}): Truck => { const t = new Truck({ ...spec(id), ...other }, ground, s); t.planar = true; return t; };
const rolling = (t: Truck, v: number): Truck => { t.v = t.vs = v; for (const w of t.wheels) w.om = v / t.sp.R; return t; };

describe('the formulas', () => {
  test('the soils are the published ones', () => { // n, kc, kphi (kN), cohesion (kPa), friction angle, shear way (m); sources in docs/NUMBERS.md
    const want = { sand: [1.1, 0.9, 1523.4, 1.0, 30, 0.025], mud: [0.15, 1.5, 120, 13.8, 11, 0.01], bog: [0.11, 1.84, 103, 20.7, 6, 0.01], snow: [1.6, 4.4, 196.7, 1.0, 19.7, 0.04] } as Record<string, number[]>;
    for (const [name, S] of all) [S.n, S.kc / 1000, S.kphi / 1000, S.c / 1000, Math.atan(S.tan) * DEG, S.K].forEach((v, i) => expect(v, `${name} ${i}`).toBeCloseTo(want[name][i], 6));
  });
  test.each(all)('%s: a tyre blown up hard sinks like a rigid wheel, and a soft one never presses harder than its air and side walls', (_n, S) => {
    expect(sink(S, tyre(4000), 5000, 0, 9).rest / rigid(S, 0.25, 0.9, 5000)).toBeCloseTo(1, 1); for (const psi of [8, 20, 35]) expect(press(S, 0.25, sink(S, tyre(psi), 5000, 0, 9).rest)).toBeLessThanOrEqual((psi + 4) * 6895 * 1.0001);
  });
  test.each(all)('%s: at the depth it sinks to, the soil under a round wheel carries the load', (name, S) => {
    // Bekker's short formula is good to an eighth up to n = 1.3; for snow, n = 1.6, it sinks the wheel a little too deep, which hardly counts: there tyres reach the firm base anyway
    const off = name === 'snow' ? 0.25 : 0.125;
    const b = 0.25, D = 0.9, N = 3000, z = rigid(S, b, D, N), l = Math.sqrt(D * z); expect(Math.abs(sum(0, l, x => b * press(S, b, z - x * x / D)) / N - 1)).toBeLessThan(off);
  });
  test.each(all)('%s: the drag is the work of pressing a metre of rut', (_n, S) => {
    expect(drag(S, 0.25, 0, 0.12) / sum(0, 0.12, z => 0.25 * press(S, 0.25, z))).toBeCloseTo(1, 2); expect(drag(S, 0.25, 0.05, 0.12)).toBeCloseTo(drag(S, 0.25, 0, 0.12) - drag(S, 0.25, 0, 0.05), 6); expect(drag(S, 0.25, 0.12, 0.10)).toBe(0);
  });
  test.each(all)('%s: the push grows along the patch as the soil is sheared, and never passes cohesion and friction', (_n, S) => {
    const T = tyre(20), N = 5000, at = sink(S, T, N, 0, 9), most = S.c * T.b * at.length + N * S.tan;
    for (const j of [0.005, 0.02, 0.1]) expect(push(S, T, N, at, j) / (most * sum(0, j, x => 1 - Math.exp(-x / S.K)) / j)).toBeCloseTo(1, 3);
    expect(push(S, T, N, at, 0)).toBe(0); expect(push(S, T, N, at, -0.02)).toBe(push(S, T, N, at, 0.02)); expect(push(S, T, N, at, 5)).toBeLessThan(most);
  });
  test.each(all)('%s: letting air out makes the patch longer, the rut shallower and the drag smaller', (_n, S) => {
    const [hard, soft] = [35, 12].map(psi => sink(S, tyre(psi), 5000, 0, 9)); expect(soft.length).toBeGreaterThan(hard.length * (soft.rest > 0.2 ? 0.98 : 1.02)); expect(soft.rest).toBeLessThan(hard.rest); expect(drag(S, 0.25, 0, soft.rest)).toBeLessThan(drag(S, 0.25, 0, hard.rest));
  });
  test('a spinning tyre digs, but no deeper than the soft layer, and then stands on the firm ground below', () => {
    const S = SOILS.sand, T = tyre(35), roll = sink(S, T, 5000, 0, 0.3), dig = sink(S, T, 5000, 0.5, 0.3), deep = sink(S, T, 5000, 0.95, 0.12);
    expect(roll.depth).toBe(roll.rest); expect(dig.depth / roll.depth).toBeCloseTo(2, 5); expect(deep.depth).toBe(0.12); expect(deep.carried).toBeLessThan(0.5); expect(push(S, T, 5000, deep, 0.2)).toBeGreaterThan(push(S, T, 5000, dig, 0.2));
  });
});

describe('the truck on soft ground', () => {
  test.each([['sand', 0.35], ['mud', 0.28], ['bog', 0.28]] as const)('%s: pulled along at a walk the truck leaves a rut as deep as the formula says, and the second axle presses little more', (name, depth) => {
    for (const id of ['ridge', 'mesa', 'clash']) {
      const S = SOILS[name], f = field({ soil: S, depth, share: 1 }), t = on(id, f); let load = 0, n = 0; run(rolling(t, 1.5), {}, 8, q => { q.vs = 1.5; if (q.s > 14) { load += Math.max(q.wheels[0].load, q.wheels[2].load); n++; } });
      const want = sink(S, { b: t.sp.tyre.foot / 1000, R: t.sp.R, p: (t.psi + 4) * 6895 }, load / n, 0, depth).rest, got = [...f.ruts].slice(640, 680).reduce((a, v) => a + v) / 40; say(name, id, 'rut', (got * 100).toFixed(1), 'cm, formula', (want * 100).toFixed(1)); expect(got / want).toBeGreaterThan(0.85); expect(got / want).toBeLessThan(1.25);
    }
  });
  test.each([['sand', 0.02], ['sand', 0.2], ['mud', 0.1], ['bog', 0.1], ['snow', 0.1]] as const)('%s: a truck whose wheels turn faster than it drives by a share of %s is pushed as hard as the soil allows, less what the ruts take', (name, i) => {
    const S = SOILS[name], f = field({ soil: S, depth: 0.5, share: 1 }), t = on('ridge', f, 10, { wheelI: 1e6 /* so heavy that the road cannot slow them within a step */ }), v = 1.5; rolling(t, v); let got = 0, want = 0, n = 0;
    for (let k = 0; k < 120 * 6; k++) {
      t.v = t.vs = v; for (const w of t.wheels) w.om = v / (1 - i) / t.sp.R; t.step({ gas: 0, brake: 0, manual: true }); if (k < 360) continue; n++; got += (t.vs - v) * 120 * t.sp.mass;
      t.wheels.forEach((w, j) => { const T = { b: t.sp.tyre.foot / 1000, R: t.sp.R, p: (t.psi + 4) * 6895 }, at = sink(S, T, w.load, i, 0.5), shear = Math.min(0.4, i * at.length); want += push(S, T, w.load, at, shear) - 0.03 * w.load - (j < 2 ? drag(S, T.b, 0, at.rest) : 0); });
    }
    say(name, 'slip', i, 'net push', (got / n).toFixed(0), 'N, soil', (want / n).toFixed(0)); expect(Math.abs(got - want) / n).toBeLessThan(0.05 * t.sp.mass * G);
  });
  test('sand: the front wheels press the rut, the rear wheels run in it and press little more', () => {
    const f = field({ soil: SOILS.sand, depth: 0.35, share: 1 }), t = on('ridge', f); run(rolling(t, 1.5), {}, 6, q => { q.vs = 1.5; }); const mean = (a: number, b: number) => { let s = 0, n = 0; for (let x = a; x < b; x += 0.1) { s += f.print!(x, 0); n++; } return s / n; }, front = t.wheels[0].s, rear = t.wheels[2].s;
    const first = mean(rear + 0.9, front - 0.6), both = mean(rear - 2.5, rear - 0.6); say('sand rut after the first axle', (first * 100).toFixed(1), 'cm, after both', (both * 100).toFixed(1)); expect(first).toBeGreaterThan(0.06); expect(both).toBeGreaterThanOrEqual(first - 0.005); expect(both).toBeLessThan(first * 1.25);
  });
  test('a player who starts in 20 cm of fresh snow is not walled in by his own ruts', () => { const t = on('ridge', field({ soil: SOILS.snow, depth: 0.22, share: 1 })); t.range = '4H'; run(t, { hand: true }, 2); const s = t.s; run(t, { gas: 0.4 }, 8); expect(t.s - s).toBeGreaterThan(8); });
  test('fresh snow is soft: a truck that comes into the drift at 43 km/h hops, but takes no blow harder than on firm ground', () => {
    for (const id of ['ridge', 'clash']) { const g = new Game('snow', spec(id)), t = g.truck, o = g.ground.course.obs.find(o => o.kind === 'drift')!; t.loose = null; t.place(o.s - o.half - 4); run(t, { hand: true }, 0.5); const still = Math.max(...t.wheels.map(w => w.load)); let most = 0; rolling(t, 12); run(t, { gas: 0 }, 4, q => { most = Math.max(most, ...q.wheels.map(w => w.load)); }); say(id, 'into the drift: hardest blow', (most / still).toFixed(1), 'times its weight'); expect(most / still).toBeLessThan(4); }
  });
  test('the hole a spinning tyre digs in a real course has walls of loose sand, no steeper than 0.6 and a little', () => {
    const g = new Game('desert', spec('ridge')), t = g.truck, o = g.ground.course.obs.find(o => o.kind === 'sand')!; t.place(o.s); t.range = '2H'; run(t, { hand: true }, 1); for (let k = 0; k < 120 * 5; k++) { t.vs = t.v = 0; t.step({ gas: 1, brake: 0 }); }
    let deep = 0, steep = 0; const at = (x: number) => g.ground.print(x); for (let x = t.wheels[2].s - 2; x < t.wheels[2].s + 2; x += 0.05) { deep = Math.max(deep, at(x)); steep = Math.max(steep, Math.abs(at(x + 0.1) - at(x)) / 0.1); } say('hole', (deep * 100).toFixed(0), 'cm, wall', steep.toFixed(2)); expect(deep).toBeGreaterThan(0.2); expect(steep).toBeLessThan(0.85);
  });
  test('wheels know what they stand on: mud, bare rock and water, which the sound, the splashes and the dirt on the truck follow', () => {
    const g = new Game('trail', spec('ridge')), c = g.ground.course, bog = c.obs.find(o => o.kind === 'bog')!, red = new Game('canyon', spec('ridge')), ledge = red.ground.course.obs.find(o => o.kind === 'ledge')!, look = (s: number, d: number, t = g.truck) => { let wet = 0, rock = 0, water = false; for (let x = s - d; x < s + d; x += 0.5) { t.place(x); run(t, { hand: true }, 0.1); for (const w of t.wheels) { wet = Math.max(wet, w.wet); rock = Math.max(rock, w.rock); water ||= w.water; } } return { wet, rock, water }; };
    expect(look(bog.s, 2).wet).toBeGreaterThan(0.8); expect(look(ledge.s, 1, red.truck).rock).toBeGreaterThan(0.5); expect(look(c.fords[0].s, 3).water).toBe(true);
  });
  test('sand slows a coasting truck by what pressing the rut takes', () => {
    const stop = (bed: Bed | null) => { const f = field(bed), t = rolling(on('ridge', f), 4); t.setRange('2H'); t.changing = 0; t.range = '2H'; t.manual = true; let a = 0; run(t, { gas: 0, manual: true }, 0.5); const v = t.v; run(t, { gas: 0, manual: true }, 0.4); a = (v - t.v) / 0.4; return { a, load: (t.wheels[0].load + t.wheels[1].load) / 2 }; };
    const S = SOILS.sand, P = spec('ridge'), soft = stop({ soil: S, depth: 0.35, share: 1 }), firm = stop(null), T = { b: P.tyre.foot / 1000, R: P.R, p: (P.tyre.road + 4) * 6895 }, N = P.mass * G * P.Lr / (P.Lf + P.Lr) / 2, want = 2 * drag(S, T.b, 0, sink(S, T, N, 0, 0.35).rest) / P.mass;
    say('sand holds back', (soft.a - firm.a).toFixed(2), 'm/s2 more than clay, formula for the front axle', want.toFixed(2)); expect((soft.a - firm.a) / want).toBeGreaterThan(0.7); expect((soft.a - firm.a) / want).toBeLessThan(1.5);
  });
  test('a player who parks on a sandy slope stays there', () => { const t = on('ridge', field({ soil: SOILS.sand, depth: 0.35, share: 1 }, Math.tan(10 / DEG))); run(t, { hand: true }, 2); const s = t.s; run(t, { hand: true }, 10); expect(Math.abs(t.s - s)).toBeLessThan(0.1); });
  test('a player who floors it from a standstill in deep sand in 2H digs the rear wheels in', () => {
    const f = field({ soil: SOILS.sand, depth: 0.35, share: 1 }, 0.18), t = on('ridge', f); t.range = '2H'; run(t, { hand: true }, 2); const before = t.wheels[2].sunk; run(t, { gas: 1 }, 4); say('sand, 2H uphill: rear wheels from', (before * 100).toFixed(0), 'to', (t.wheels[2].sunk * 100).toFixed(0), 'cm'); expect(t.wheels[2].sunk).toBeGreaterThan(before + 0.05); expect(t.wheels[2].sunk).toBeLessThanOrEqual(0.36);
  });
  test('the frozen pass: braking on packed snow is about three times as hard as on ice, both within what was measured', () => {
    const g = new Game('snow', spec('ridge')), brake = (at: number) => { const t = g.truck; t.place(at); t.setRange('4H'); run(rolling(t, 9), {}, 0.2); const v = t.v; run(t, { brake: 1 }, 0.7); return (v - t.v) / 0.7 / G; }, o = g.ground.course.obs.find(o => o.kind === 'ice')!, ice = brake(o.s - 8), snow = brake(165);
    say('braking: snow', snow.toFixed(2), 'g, ice', ice.toFixed(2), 'g'); expect(snow).toBeGreaterThan(0.18); expect(snow).toBeLessThan(0.45); expect(ice).toBeGreaterThan(0.03); expect(ice).toBeLessThan(0.14); expect(snow / ice).toBeGreaterThan(2);
  });
  test('the frozen climb: a light foot in 4H gets up, a player who floors it hangs on the slope, and the winch tells him why', () => {
    const climb = (floor: boolean) => { const g = new Game('snow', spec('ridge')), o = g.ground.course.obs.find(o => o.kind === 'climb')!, m = { gas: 0, still: 0, back: 0 }; g.passed = g.ground.course.obs.indexOf(o); g.truck.psi = g.sp.tyre.trail; g.truck.place(o.s - o.half - 10); g.setRange('4H'); for (let i = 0; i < 120 * 60 && g.truck.s < o.s + 6 && !g.help; i++) g.step(floor ? { gas: 1, brake: 0, hand: false } : player(g, m)); return { g, up: g.truck.s >= o.s + 6 }; };
    expect(climb(false).up).toBe(true); const { g, up } = climb(true); expect(up).toBe(false); g.events.length = 0; g.rescue(); expect(g.events.find(e => e.type === 'towed')).toMatchObject({ tip: 'Less gas, spinning wheels lose the snow' });
  });
  test('stuck in deep fresh snow, or without a spinning wheel, nobody is told to use less gas', () => {
    const tip = (kind: string, gas: number, hold: boolean) => { const g = new Game('snow', spec('ridge')), o = g.ground.course.obs.find(o => o.kind === kind)!; g.passed = g.ground.course.obs.indexOf(o); g.truck.psi = g.sp.tyre.trail; g.truck.place(o.s); g.setRange('4H'); for (let i = 0; i < 120 * 20 && !g.help; i++) { g.step({ gas, brake: 0, hand: hold }); if (hold) { g.truck.vs = g.truck.v = 0; } } expect(g.help).toBe(true); g.events.length = 0; g.rescue(); return (g.events.find(e => e.type === 'towed') as { tip: string }).tip; };
    expect(tip('drift', 1, true)).toBe('Take a run-up and stay on the gas'); expect(tip('climb', 0.06, true)).toBe('Take a run-up and stay on the gas');
  });
  test('the bog: in 4H on road pressure the heavy wagon stays in it, with air let out it creeps through', () => {
    const cross = (soft: boolean) => { const g = new Game('trail', spec('atlas')), t = g.truck, o = g.ground.course.obs.find(o => o.kind === 'bog')!; if (soft) t.psi = g.sp.tyre.trail; t.place(o.s - o.half - 8); let gas = 0.3, time = 0; for (; time < 45 && t.s < o.s + o.half + 2; time += STEP) { gas = Math.min(0.75, Math.max(0.2, gas + (t.v < 2.5 ? 0.3 : -0.6) * STEP - (t.slip > 1 ? 1.2 * STEP : 0))); g.step({ gas, brake: 0, hand: false }); } return t.s >= o.s + o.half + 2; };
    expect(cross(false)).toBe(false); expect(cross(true)).toBe(true);
  });
});
