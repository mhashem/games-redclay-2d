// "A vehicle shows where it has been: snow in the tread and in the arches." Decoration only. The numbers of the mud are in mud.test.ts.
import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { rng } from '../src/sim/course2d.js';
import { TRUCKS, wheelsOf } from '../src/sim/trucks';
import { bodyOf, Mud } from '../src/view/mud';
import { clingsOn, under } from '../src/view/surfaces';
import { say, spec } from './kit';

/** A real truck on the frozen pass, held at `v` m/s from `at` to `to`, and what its two tyres carry. `watch` sees it 60 times a second. */
const drive = (m: Mud, at: number, to: number, v: number, watch: (seconds: number) => void = () => { }, id = 'ridge') => {
  const g = new Game('snow', spec(id)), t = g.truck, feet = wheelsOf(t.sp); g.phase = 'drive'; t.place(at); t.setRange('4H'); t.v = t.vs = v; feet.forEach((f, a) => { for (const k of [0, 1]) t.wheels[a * 2 + k].om = v / f.R; });
  for (let i = 0; i < 60 * 30 && t.s < to; i++) {
    for (let q = 0; q < 2; q++) g.step({ gas: t.v < v ? 0.7 : 0, brake: t.v > v + 0.5 ? 0.3 : 0, hand: false });
    for (const a of [0, 1]) { const o = t.wheels[a * 2 + 1]; m.roll(a, o.spin, feet[a].R, 0, -1, o.om * feet[a].R, 1 / 60, o.on ? clingsOn(under(g.ground, o)) : undefined); } watch(i / 60);
  }
  return t;
};
const box = [-2.3, 1.5, 4.6, 2] as const, least = (a: Float32Array) => Math.min(...a), most = (a: Float32Array) => Math.max(...a);

describe('snow on the vehicle', () => {
  test('a player who has driven through the first drift has white tread all round on both tyres', () => {
    const m = new Mud(box); drive(m, 88, 132, 7); say('snow in the tread after the drift, least of each tyre:', ...m.tread.map(t => least(t.snow).toFixed(2))); for (const t of m.tread) expect(least(t.snow)).toBeGreaterThan(0.8);
  });
  test('at 60 km/h on packed snow a full tread clears itself within about five seconds; at 30 km/h it stays white', () => {
    const full = () => { const m = new Mud(box); for (const t of m.tread) { t.mud.fill(1); t.snow.fill(1); } return m; }, fast = full(), slow = full(); let clear = Infinity, held = Infinity;
    drive(fast, 8, 95, 60 / 3.6, s => { if (Math.max(...fast.tread.map(t => most(t.mud))) < 0.05) clear = Math.min(clear, s); }); say('a full tread is clear after', clear.toFixed(1), 's at 60 km/h'); expect(clear).toBeLessThan(5); expect(clear, 'not all at once').toBeGreaterThan(1.5);
    drive(slow, 8, 95, 30 / 3.6, () => { held = Math.min(held, ...slow.tread.map(t => least(t.snow))); }); expect(held).toBeGreaterThan(0.95);
  });
  test('packed snow alone leaves a thin white film on a tyre that rolls slowly, never a full tread; ice and the log road leave nothing', () => {
    const packed = new Mud(box), ice = new Mud(box), logs = new Mud(box); drive(packed, 40, 90, 5); drive(ice, 203, 222, 5); drive(logs, 304, 318, 4); for (const t of packed.tread) { expect(least(t.snow)).toBeGreaterThan(0.2); expect(most(t.snow)).toBeLessThan(0.6); } for (const m of [ice, logs]) expect(most(m.tread[1].snow)).toBe(0);
  });
  test('the ford takes snow off at once as high as the water stands and not higher, and its splashes leave the snow above alone', () => {
    const m = new Mud(box); for (let x = -2.2; x < 2.3; x += 0.1) for (let y = -0.45; y < 1.5; y += 0.1) m.splat(x, y, 0.15, 0.9, true); for (const t of m.tread) { t.mud.fill(1); t.snow.fill(1); }
    const above = m.amount(-2, 2, 0.15, 1.3, 'snow'); expect(above).toBeGreaterThan(0.8); for (let i = 0; i < 20; i++) { m.wash((_, y) => 0.1 - y, 1, 1 / 60); m.splat(0, 1, 0.05, -0.1); } expect(m.amount(-2, 2, -0.4, 0.05), 'a third of a second in the water').toBe(0); expect(m.amount(-2, 2, 0.15, 1.3, 'snow')).toBe(above);
    for (let i = 0; i < 240; i++) m.roll(0, -i * 0.05, 0.4, 0, 0.45, 2, 1 / 60); expect(most(m.tread[0].mud)).toBe(0); expect(least(m.tread[1].snow), 'the tyre that is still outside').toBe(1);
    m.tread[1].mud.fill(1); m.tread[1].snow.fill(1); for (let i = 0; i < 20; i++) m.roll(1, 0, 0.4, 0, 0.2, 2, 1 / 60); expect(m.tread[1].snow[18], 'the foot of a tyre that stands in it').toBe(0); expect(m.tread[1].snow[6], 'its top').toBe(1);
  });
  test('a vehicle carries mud and snow side by side, and what comes last covers what was there', () => {
    const m = new Mud(box), at = (x: number, of?: 'snow') => m.amount(x - 0.1, x + 0.1, -0.1, 0.1, of); m.splat(-1, 0, 0.3, 0.9); m.splat(1, 0, 0.3, 0.9, true); expect(at(-1)).toBeGreaterThan(0.7); expect(at(-1, 'snow')).toBe(0); expect(at(1, 'snow')).toBe(at(1)); expect(at(1)).toBeGreaterThan(0.7);
    m.splat(-1, 0, 0.3, 1, true); m.splat(1, 0, 0.3, 1); expect(at(-1, 'snow')).toBeGreaterThan(0.7); expect(at(1, 'snow')).toBeLessThan(0.2); expect(at(1)).toBeGreaterThan(0.7);
    m.tread[0].mud.fill(1); m.tread[0].snow.fill(1); for (let i = 0; i < 300; i++) m.roll(0, -i * 0.05, 0.4, 0.9, -1, 2, 1 / 60); expect(most(m.tread[0].snow), 'a bog covers the snow in the tread').toBeLessThan(0.3); expect(least(m.tread[0].mud)).toBe(1);
  });
  test('snow falls off in pieces and never runs down; a rough road shakes it off sooner', () => {
    const left = (jolt: number) => { const m = new Mud(box), R = rng(6); m.splat(0, 0.6, 0.6, 1, true); const was = m.amount(-2, 2), sides = m.amount(-2, 2, -0.45, -0.05); let drops = 0, last = was, fell = 0; for (let i = 0; i < 60 * 40; i++) { m.settle(1 / 60, R, jolt); const now = m.amount(-2, 2); if (now < last) { drops++; fell = Math.max(fell, last - now); } last = now; } expect(m.amount(-2, 2, -0.45, -0.05), 'nothing runs down').toBe(sides); return { rest: last / was, drops, biggest: fell / was }; };
    const calm = left(0), rough = left(1); say('snow left after 40 s on a smooth and on a rough road:', calm.rest.toFixed(2), rough.rest.toFixed(2)); expect(calm.drops, 'pieces').toBeGreaterThan(0); expect(calm.drops).toBeLessThan(40); expect(calm.biggest, 'a piece one can see').toBeGreaterThan(0.01); expect(calm.rest).toBeGreaterThan(0.6); expect(rough.rest).toBeLessThan(calm.rest * 0.7);
  });
  test('on every vehicle snow lies thick round the wheels and thin on the cab, and the warm bonnet loses it first', () => {
    for (const sp of TRUCKS) {
      const m = new Mud([-sp.LrS - 1, 1.6, sp.LfS + sp.LrS + 2, 3.2], undefined, bodyOf(sp)), R = rng(8), hub = sp.axleY - sp.cgS, roof = Math.max(...sp.hull!.map(p => p[1])) - sp.cgS, top = sp.hull!.filter(p => p[1] - sp.cgS > roof - 0.15).map(p => p[0] + sp.back), cab = top.reduce((a, v) => a + v, 0) / top.length, half = hub + 0.8 * (roof - hub);
      for (let k = 0; k < 20; k++) for (let x = -3; x < 3; x += 0.15) for (let y = -1.5; y < 1.6; y += 0.15) m.splat(x, y, 0.2, 0.3, true);
      const arch = m.amount(-sp.LrS - 0.1, -sp.LrS + 0.1, hub + sp.R * 1.1, hub + sp.R * 1.3, 'snow'), pane = m.amount(cab - 0.15, cab + 0.15, half - 0.1, half + 0.1, 'snow'); expect(arch, sp.id).toBeGreaterThan(0.9); expect(pane, `${sp.id}: the driver stays to be seen`).toBeLessThan(0.15); expect(m.keeps(-sp.LrS, hub + sp.R * 1.2), 'every lump that hits the arch stays there').toBe(1); expect(m.keeps(cab, half), 'nearly every one bounces off the cab').toBeLessThan(0.2);
      const bonnet = () => m.amount(sp.LfS, sp.LfS + 0.2, hub + sp.R * 1.7, hub + sp.R * 1.9, 'snow'), tail = () => m.amount(-sp.LrS - 0.3, -sp.LrS - 0.1, hub + sp.R * 1.2, hub + sp.R * 1.4, 'snow'), b = bonnet(), t = tail(); expect(b, sp.id).toBeGreaterThan(0.3); for (let i = 0; i < 60 * 30; i++) m.settle(1 / 60, R); expect(bonnet() / b, `${sp.id}: bonnet`).toBeLessThan(0.7 * tail() / t); expect(tail() / t).toBeGreaterThan(0.6);
    }
  });
  test('what a wheel throws up packs into the arch round it, above the tyre and behind it, and nowhere else', () => {
    const sp = spec('ridge'), hub = sp.axleY - sp.cgS, m = new Mud([-sp.LrS - 1, 1.6, sp.LfS + sp.LrS + 2, 3.2], undefined, bodyOf(sp)), R = rng(9); for (let i = 0; i < 150; i++) m.pack(sp.LfS, hub, sp.R, 0.08, 1, R); // a good second in a drift
    const over = m.amount(sp.LfS - 0.1, sp.LfS + 0.1, hub + sp.R * 1.1, hub + sp.R * 1.5, 'snow'), back = m.amount(sp.LfS - sp.R * 1.5, sp.LfS - sp.R * 1.1, hub, hub + 0.2, 'snow'), ahead = m.amount(sp.LfS + sp.R * 1.1, sp.LfS + sp.R * 1.5, hub, hub + 0.2, 'snow'); expect(over).toBeGreaterThan(0.3); expect(back).toBeGreaterThan(0.3); expect(ahead).toBeLessThan(back); expect(m.amount(-9, sp.LfS - sp.R * 2)).toBe(0); expect(m.amount(-9, 9, hub + sp.R * 2.1, 9)).toBe(0);
  });
});
