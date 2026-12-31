// "The dust behind the wheels follows from what they do." Decoration only, yet it has to be believable and cheap.
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { rng } from '../src/sim/course2d.js';
import { cover, Dust, dryness, raised, type Tread } from '../src/view/dust';
import { say, spec } from './kit';

const wheel = (o: Partial<Tread> = {}): Tread => ({ s: 0, foot: 0, along: 6, slip: 0, load: 6000, dry: 1, ...o }), flat = () => 0;
/** A truck drives level for some seconds; what hangs in the air afterwards. */
const drive = (v: number, o: Partial<Tread> = {}, time = 4) => { const d = new Dust(96, rng(5)); let s = 0, most = 0; for (let k = 0; k < 60 * time; k++) { s += v / 60; for (const i of [0, 1]) d.tread(i, wheel({ s: s - i * 3, along: v, ...o }), v, 1 / 60); d.step(1 / 60, s - 3, 3, v, 0, flat); most = Math.max(most, d.puffs.filter(p => p.on).length); } return { d, s, most, sum: d.puffs.reduce((a, p) => a + (p.on ? cover(p) * p.r ** 2 : 0), 0) }; };

describe('dust', () => {
  test('a wheel raises more the faster it rolls, the harder it scrubs and the more it carries; standing still it raises none', () => {
    expect(raised(wheel({ along: 0 }))).toBe(0); expect(raised(wheel({ along: 3 }))).toBeGreaterThan(0.2); expect(raised(wheel({ along: 12 }))).toBeGreaterThan(raised(wheel())); expect(raised(wheel({ along: 0, slip: 4 }))).toBeGreaterThan(1); expect(raised(wheel({ load: 3000 }))).toBeCloseTo(raised(wheel()) / 2, 6); expect(raised(wheel({ along: -6 }))).toBe(raised(wheel())); expect(raised(wheel({ along: 60, slip: 30 }))).toBe(4);
  });
  test('dry sand gives dust, mud, water and ice give none, bare rock hardly any, and fresh snow more than packed', () => {
    const on = (o: object, land = 1, damp = 0, ice = false, fresh = 0) => dryness(land, { wet: 0, rock: 0, water: false, ...o }, damp, ice, fresh);
    expect(on({})).toBe(1); expect(on({ wet: 0.6 })).toBe(0); expect(on({ water: true })).toBe(0); expect(on({}, 0.35, 0, true)).toBe(0); expect(on({ rock: 1 })).toBeCloseTo(0.15, 6); expect(on({}, 0.35, 0, false, 1)).toBeGreaterThan(2 * on({}, 0.35)); expect(on({}, 1, 1)).toBe(0);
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
