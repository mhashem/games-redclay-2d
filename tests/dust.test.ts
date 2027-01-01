// "The dust behind the wheels follows from what they do." Decoration only, yet it has to be believable and cheap.
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { Ground } from '../src/sim/ground';
import { rng } from '../src/sim/course2d.js';
import { cover, Dust, dryness, raised, size, type Tread } from '../src/view/dust';
import { cloudOn, DUST, under } from '../src/view/surfaces';
import { themeOf } from '../src/view/themes';
import { say, spec } from './kit';

const wheel = (o: Partial<Tread> = {}): Tread => ({ s: 0, foot: 0, along: 6, slip: 0, load: 6000, dry: 1, ...o }), flat = () => 0;
/** A truck drives level for some seconds; what hangs in the air afterwards. */
const drive = (v: number, o: Partial<Tread> = {}, time = 4) => { const d = new Dust(96, rng(5)); let s = 0, most = 0; for (let k = 0; k < 60 * time; k++) { s += v / 60; for (const i of [0, 1]) d.tread(i, wheel({ s: s - i * 3, along: v, ...o }), v, 1 / 60); d.step(1 / 60, s - 3, 3, v, 0, flat); most = Math.max(most, d.puffs.filter(p => p.on).length); } return { d, s, most, sum: d.puffs.reduce((a, p) => a + (p.on ? cover(p) * p.r ** 2 : 0), 0) }; };

describe('dust', () => {
  test('a wheel raises more the faster it rolls, the harder it scrubs and the more it carries; standing still it raises none', () => {
    expect(raised(wheel({ along: 0 }))).toBe(0); expect(raised(wheel({ along: 3 }))).toBeGreaterThan(0.2); expect(raised(wheel({ along: 12 }))).toBeGreaterThan(raised(wheel())); expect(raised(wheel({ along: 0, slip: 4 }))).toBeGreaterThan(1); expect(raised(wheel({ load: 3000 }))).toBeCloseTo(raised(wheel()) / 2, 6); expect(raised(wheel({ along: -6 }))).toBe(raised(wheel())); expect(raised(wheel({ along: 60, slip: 30 }))).toBe(4);
  });
  test('dry sand gives dust, mud and water give none, bare rock hardly any', () => {
    const on = (o: object, land = 1, damp = 0) => dryness(land, { wet: 0, rock: 0, water: false, ...o }, damp);
    expect(on({})).toBe(1); expect(on({ wet: 0.6 })).toBe(0); expect(on({ water: true })).toBe(0); expect(on({ rock: 1 })).toBeCloseTo(0.15, 6); expect(on({}, 1, 1)).toBe(0);
  });
  test('ice and wood give nothing at all, fresh snow more than packed, and dirt and sand what they always gave', () => {
    const gives = (course: 'snow' | 'desert' | 'canyon' | 'trail' | 'race', s: number) => cloudOn(under(new Ground(course), { s }));
    expect(gives('snow', 212).much).toBe(0); expect(gives('snow', 312).much).toBe(0); expect(gives('snow', 530).much).toBe(0); expect(gives('snow', 112).much).toBeGreaterThan(2 * gives('snow', 60).much); for (const [c, s] of [['desert', 436], ['desert', 60], ['canyon', 60], ['trail', 306], ['race', 130]] as const) expect(gives(c, s)).toEqual({ much: 1, cloud: DUST });
  });
  test('a tyre that comes out of the ford stays clean for almost five metres and is dry after thirteen', () => { const d = new Dust(4); expect(d.carried(0, true, 1)).toBe(1); expect(d.carried(0, false, 4.7)).toBe(1); expect(d.carried(0, false, 4.1)).toBeCloseTo(0.5, 6); expect(d.carried(0, false, 5)).toBe(0); expect(d.carried(1, false, 1)).toBe(0); d.carried(0, true, 0); d.clear(); expect(d.carried(0, false, 0)).toBe(0); });
  test('the cloud hangs behind the truck, close to the ground, larger and thinner the further back', () => {
    const { d, s } = drive(8), on = d.puffs.filter(p => p.on && p.age > 0.2), near = on.filter(p => s - p.s < 8), far = on.filter(p => s - p.s > 14), mean = (l: typeof on, f: (p: typeof on[0]) => number) => l.reduce((a, p) => a + f(p), 0) / l.length;
    expect(near.length).toBeGreaterThan(3); expect(far.length).toBeGreaterThan(3); expect(on.every(p => p.s < s + 0.5 && p.y >= 0.35 * p.r - 1e-9 && p.y < 5)).toBe(true); expect(mean(far, p => p.r)).toBeGreaterThan(mean(near, p => p.r) * 1.2); expect(mean(far, cover)).toBeLessThan(mean(near, cover));
  });
  test('it shows at walking pace on a trail and is a real plume in the race', () => { const [slow, trail, race] = [1.5, 5, 20].map(v => drive(v).sum); say('dust in the air at 5, 18 and 72 km/h:', slow.toFixed(1), trail.toFixed(1), race.toFixed(1)); expect(slow).toBeGreaterThan(0.5); expect(trail).toBeGreaterThan(3 * slow); expect(race).toBeGreaterThan(2 * trail); });
  test('wheels that spin on the spot throw it out behind, and backwards wheels to the front', () => { for (const way of [1, -1]) { const { d } = drive(0, { s: 0, along: 0, slip: 5 * way }, 1), on = d.puffs.filter(p => p.on); expect(on.reduce((a, p) => a + p.s, 0) / on.length * way).toBeLessThan(-0.3); } });
  test('a truck that lands raises a burst to both sides, on wet ground none', () => { const land = (dry: number) => { const d = new Dust(20, rng(2)); d.tread(0, wheel({ along: 0, dry }), 0, 1 / 60, 3); return d.puffs.filter(p => p.on).map(p => Math.sign(p.vs)); }; expect(new Set(land(1))).toEqual(new Set([1, -1])); expect(land(0)).toEqual([]); });
  test('only the air around the truck goes along with it: a cloud 22 m away stays where it is, also when the truck reverses towards it', () => { const gone = (at: number, v: number) => { const d = new Dust(1, rng(3)); d.tread(0, wheel({ s: at, along: 0, slip: 9 }), 0, 0.1); const p = d.puffs[0]; expect(p.on).toBe(true); p.vs = 0; const from = p.s; for (let k = 0; k < 60; k++) d.step(1 / 60, 0, 3, v, 0, flat); return p.s - from; }; for (const v of [5, -5]) { expect(Math.abs(gone(22, v))).toBeLessThan(0.1); expect(Math.abs(gone(-22, v))).toBeLessThan(0.1); expect(Math.abs(gone(0, v))).toBeGreaterThan(0.5); } });
  test('when clouds already fill the screen fewer new ones come, and each holds more', () => { const come = (crowd: number) => { const d = new Dust(80, rng(4)); d.crowd = crowd; for (let k = 0; k < 120; k++) d.tread(0, wheel(), 6, 1 / 60); const on = d.puffs.filter(p => p.on); return { n: on.length, each: on.reduce((a, p) => a + p.dust, 0) / on.length }; }, free = come(0), full = come(2.7); expect(full.n).toBeLessThan(free.n / 3); expect(full.each).toBeGreaterThan(free.each * 1.5); });
  test('the air is clear again five seconds after the truck has stopped, and never holds more clouds than a phone can draw', () => { const { d, most } = drive(25, { slip: 8 }); expect(most).toBeLessThanOrEqual(96); for (let k = 0; k < 300; k++) d.step(1 / 60, 0, 3, 0, -0.35, flat); expect(d.puffs.some(p => p.on)).toBe(false); });
  test('it only watches: a drive with dust is the same as one without, to the last digit', () => {
    const go = (dusty: boolean) => { const g = new Game('desert', spec('ridge')), t = g.truck, d = new Dust(96, rng(1)); for (let i = 0; i < 120 * 8; i++) { g.step({ gas: 0.7, brake: 0, hand: false }); if (dusty && i % 2) { for (const a of [0, 1]) { const o = t.wheels[a * 2]; d.tread(a, { s: o.s, foot: o.y - t.sp.R, along: t.v, slip: o.slip, load: o.load, dry: 1 }, t.vs, 1 / 60); } d.step(1 / 60, t.s, 3, t.vs, 0, s => g.ground.height(s, 0)); } } return [t.s, t.y, t.vs, t.pitch, ...t.wheels.map(w => w.om)]; };
    expect(go(true)).toEqual(go(false));
  });
  test('a second of dust costs the processor next to nothing', () => { const at = performance.now(); drive(20, {}, 60); const ms = (performance.now() - at) / 60; say('a second of dust:', ms.toFixed(3), 'ms'); expect(ms).toBeLessThan(5); });
});

/** A real truck on the frozen pass: held at `v` m/s from `at`, or with the gas on the floor when `v` is 0. What the scene asks is asked here, 60 times a second. */
const pass = (at: number, v: number, seconds: number, id = 'ridge') => {
  const g = new Game('snow', spec(id)), t = g.truck, d = new Dust(80, rng(7)), seen = d.puffs.map(() => 0); g.phase = 'drive'; t.place(at); t.setRange('4H'); t.v = t.vs = v; for (const w of t.wheels) w.om = v / t.sp.R;
  const out = { born: 0, dust: 0, high: 0, oldest: 0, fast: 0, slip: 0, /** Where the wheel stood that raised each cloud. */ raisers: [] as number[], from: at, to: at, d, hub: t.sp.R };
  for (let i = 0; i < 60 * seconds; i++) {
    for (let q = 0; q < 2; q++) g.step(v ? { gas: t.v < v ? 0.5 : 0, brake: t.v > v + 0.2 ? 0.3 : 0, hand: false } : { gas: 1, brake: 0, hand: false }); out.fast = Math.max(out.fast, t.v); out.slip = Math.max(out.slip, t.slip);
    for (const a of [0, 1]) { const o = t.wheels[a * 2 + 1], { much, cloud } = cloudOn(under(g.ground, o)); const fresh = () => d.puffs.filter(p => p.on && !p.age).length, before = fresh(); if (o.on) d.tread(a, { s: o.s, foot: o.y - t.sp.R, along: t.v, slip: o.slip, load: o.load, dry: dryness(themeOf('snow').dry * much, o, 0), cloud }, t.vs, 1 / 60); for (let n = before; n < fresh(); n++) out.raisers.push(o.s); }
    d.puffs.forEach((p, k) => { if (p.on && (!seen[k] || p.age < seen[k])) { out.born++; out.dust += p.dust; } }); d.step(1 / 60, t.s - 1.6, 3.2, t.vs, -0.35, s => g.ground.height(s)); d.puffs.forEach((p, k) => { seen[k] = p.on ? p.age : 0; if (p.on) { out.oldest = Math.max(out.oldest, p.age); out.high = Math.max(out.high, p.y + size(p)[1] - g.ground.height(p.s)); } });
  }
  out.to = t.s; return out;
};

describe('the air over the frozen pass', () => {
  test('a player who drives over the bridge trails powder right up to the first board and again from the last one, and none in between', () => {
    const { raisers, to } = pass(512, 8, 4.5), between = (a: number, b: number) => raisers.filter(s => s > a && s < b).length; expect(to).toBeGreaterThan(541); // the boards are drawn from 526.4 to 533.6 m
    expect(between(523.5, 526.3), 'snow before the boards').toBeGreaterThan(0); expect(between(526.5, 533.5), 'boards').toBe(0); expect(between(533.7, 536.5), 'snow after the boards').toBeGreaterThan(0);
    const kinds = (...at: number[]) => at.map(s => under(new Ground('snow'), { s })); expect(kinds(523.5, 526.3, 533.7, 536.5)).toEqual(Array(4).fill({ 'packed snow': 1, 'fresh snow': 0 })); expect(kinds(526.5, 530, 533.5)).toEqual(Array(3).fill({ wood: 1 }));
    expect(kinds(300.5, 323.5)).toEqual(Array(2).fill({ 'packed snow': 1, 'fresh snow': 0 })); expect(kinds(301.5, 322.5)).toEqual(Array(2).fill({ wood: 1 })); // the log road ends with its last log too
  });
  test('a player who rolls below 15 km/h over packed snow or through the drifts sees nothing hang in the air', () => {
    for (const id of ['ridge', 'dustchaser', 'irongoat']) for (const [at, v] of [[60, 3.5], [100, 3.3], [100, 3.9]]) { const o = pass(at, v, 4, id); expect(o.fast).toBeLessThan(15 / 3.6); expect(o.to - at).toBeGreaterThan(8); expect(o.born, `${id} at ${at} m`).toBe(0); }
  });
  test('at 40 km/h on packed snow a veil trails behind the wheels, lower than the door handles, and is gone within a second and a half; at 30 it stays under the hubs', () => {
    const quick = pass(40, 11.1, 3), calm = pass(40, 8.3, 3); say('powder reaches', quick.high.toFixed(2), 'm at 40 km/h,', calm.high.toFixed(2), 'm at 30, oldest', quick.oldest.toFixed(2), 's');
    expect(quick.born).toBeGreaterThan(20); expect(quick.d.puffs.filter(p => p.on).every(p => p.s < quick.to + 1.9)).toBe(true); expect(quick.high).toBeLessThan(0.9); expect(calm.high).toBeLessThan(calm.hub); expect(quick.oldest).toBeLessThan(1.5); // the handles of a pickup are about a metre up
    for (let k = 0; k < 90; k++) quick.d.step(1 / 60, quick.to, 3.2, 0, -0.35, flat); expect(quick.d.puffs.some(p => p.on)).toBe(false);
  });
  test('wheels that spin in a drift raise more than twice the powder of wheels that roll through it', () => {
    const roll = pass(104, 4.9, 2), spin = pass(108, 0, 2); say('powder in a drift, rolling at 18 km/h and with the gas on the floor:', roll.dust.toFixed(1), spin.dust.toFixed(1)); expect(roll.fast).toBeGreaterThan(4.8); expect(spin.slip).toBeGreaterThan(3); expect(roll.dust).toBeGreaterThan(0); expect(spin.dust).toBeGreaterThan(2 * roll.dust); // the dust of the desert gives a third more
  });
  test('no cloud rises from the log road, the bridge or the ice, however fast the wheels turn', () => {
    for (const [what, from, to] of [['log road', 304, 322], ['bridge', 528.2, 532], ['ice', 202, 222]] as const) for (const v of [5.5, 0]) { const o = pass(from, v, what === 'bridge' ? 0.6 : v ? 1.4 : 1.2); /* the bridge is short: all wheels stay on its boards */ expect(o.to, what).toBeLessThan(to); if (what === 'ice' || v) expect(Math.max(o.fast, o.slip), what).toBeGreaterThan(v ? 4.2 : 2.5); /* faster than snow needs to fly */ expect(o.born, `${what} at ${v} m/s`).toBe(0); }
  });
});
