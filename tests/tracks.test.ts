// "A truck leaves a track where it has been." The marks on ground that is too hard for a rut. Decoration only.
import { describe, expect, test } from 'vitest';
import { Game, type CourseName } from '../src/sim/game';
import { wheelsOf } from '../src/sim/trucks';
import { under } from '../src/view/surfaces';
import { Tracks } from '../src/view/tracks';
import { say, spec } from './kit';

/** A real truck: held at `v` m/s from `at`, in reverse below zero, or with the gas on the floor when `v` is 0. Its wheels leave their marks 60 times a second. */
const trip = (course: CourseName, at: number, v: number, seconds: number, tracks: Tracks | null = new Tracks(1300), id = 'ridge') => {
  const g = new Game(course, spec(id)), t = g.truck, feet = wheelsOf(t.sp); g.phase = 'drive'; t.place(at); t.setRange('4H'); t.v = t.vs = Math.max(0, v); feet.forEach((f, a) => { for (const k of [0, 1]) t.wheels[a * 2 + k].om = Math.max(0, v) / f.R; }); let slip = 0;
  const from = t.wheels[3].s; for (let i = 0; i < 60 * seconds; i++) { for (let q = 0; q < 2; q++) g.step(v ? { gas: t.v < v ? 0.5 : 0, brake: t.v > v + 0.2 ? 0.3 : 0, hand: false } : { gas: 1, brake: 0, hand: false }); for (const a of [0, 1]) { const o = t.wheels[a * 2 + 1]; tracks?.tread(a, under(g.ground, o), o); slip = Math.max(slip, Math.abs(o.slip)); } }
  return { tracks: tracks!, g, slip, from, rear: t.wheels[3].s, front: t.wheels[1].s, state: [t.s, t.y, t.vs, t.pitch, ...t.wheels.map(w => w.om)] };
};

describe('the track on hard ground', () => {
  test('a truck that drives over packed snow presses a band along its whole way, and none where it has not been', () => {
    const { tracks, from, front } = trip('snow', 40, 5, 4); expect(front).toBeGreaterThan(from + 15); for (let s = from + 0.2; s < front - 0.2; s += 0.1) expect(tracks.at(s).pressed).toBeGreaterThan(0.5); for (const s of [from - 0.5, front + 0.5, front + 20]) expect(tracks.at(s)).toEqual({ pressed: 0, rubber: 0 });
  });
  test('dirt and sand take a fainter one than packed snow; logs, boards, ice and a wet road take none', () => {
    const [snow, sand, dirt] = ([['snow', 40], ['desert', 60], ['trail', 40]] as const).map(([c, s]) => trip(c, s, 4, 2).tracks.at(s + 3).pressed); for (const v of [sand, dirt]) { expect(v).toBeGreaterThan(0.2); expect(v).toBeLessThan(snow); }
    const logs = trip('snow', 308, 3, 2), boards = trip('snow', 527, 3, 1.5), ice = trip('snow', 205, 3, 3); for (const [t, s] of [[logs, 311], [boards, 529], [ice, 212]] as const) { expect(t.front).toBeGreaterThan(s); expect(t.tracks.at(s).pressed).toBe(0); }
    const ford = trip('trail', new Game('trail', spec('ridge')).ground.course.fords[0].s - 2, 2, 3); expect(ford.tracks.at(ford.rear).pressed).toBe(0);
  });
  test('wheels that spin leave a clearer mark, scratches on ice and dark rubber on rock; bare rock shows nothing where a tyre only rolls', () => {
    const roll = trip('desert', 60, 3, 1.5), spin = trip('desert', 60, 0, 1.5), ice = trip('snow', 205, 0, 1.5); expect(spin.slip).toBeGreaterThan(1.5); const best = (t: typeof roll) => { let most = 0; for (let s = t.from; s < t.front; s += 0.1) most = Math.max(most, t.tracks.at(s).pressed); return most; }; expect(best(spin)).toBeGreaterThan(1.3 * best(roll)); expect(spin.tracks.at(60).rubber, 'no rubber on sand').toBe(0); expect(ice.tracks.at(ice.rear).pressed).toBeGreaterThan(0.2);
    const calm = trip('canyon', 314, 2, 2), burn = trip('canyon', 314, 0, 2); say('rubber on the slab after', burn.slip.toFixed(1), 'm/s of wheelspin:', burn.tracks.at(315).rubber); expect(calm.tracks.at(315)).toEqual({ pressed: 0, rubber: 0 }); expect(burn.tracks.at(315).rubber).toBeGreaterThan(0.3); expect(burn.tracks.at(315).pressed).toBe(0);
  });
  test('a wheel in the air marks nothing, nor does a truck that the winch has put back further down the road', () => {
    const tracks = new Tracks(1000), foot = { s: 50, on: true, slip: 0, rock: 0, wet: 0, water: false }, mix = { 'packed snow': 1 }; tracks.tread(0, mix, foot); tracks.tread(0, mix, { ...foot, s: 50.4 }); tracks.tread(0, mix, { ...foot, s: 51, on: false }); tracks.tread(0, mix, { ...foot, s: 53 });
    expect(tracks.at(50.2).pressed).toBeGreaterThan(0.5); expect(tracks.at(51.5).pressed).toBe(0); expect(tracks.at(53).pressed).toBeGreaterThan(0.5); tracks.tread(0, mix, { ...foot, s: 70 }); expect(tracks.at(60).pressed).toBe(0); expect(tracks.at(70).pressed).toBeGreaterThan(0.5);
  });
  test('the track stays when the truck backs up over it, a drive over old marks is nothing new to draw, and a restart wipes it', () => {
    const { tracks, from } = trip('snow', 40, 5, 2), was = tracks.at(from + 4); trip('snow', 48, -2, 4, tracks); expect(tracks.at(from + 4)).toEqual(was); const foot = { s: from + 4, on: true, slip: 0, rock: 0, wet: 0, water: false }; tracks.tread(0, {}, { ...foot, on: false }); tracks.tread(0, { 'packed snow': 1 }, foot); const v = tracks.version; tracks.tread(0, { 'packed snow': 1 }, foot); expect(tracks.version).toBe(v);
    tracks.clear(); expect(tracks.version).toBeGreaterThan(v); expect(tracks.at(from + 4)).toEqual({ pressed: 0, rubber: 0 }); tracks.tread(0, { 'packed snow': 1 }, { ...foot, s: from + 6 }); expect(tracks.at(from + 5).pressed, 'nothing between the old drive and the new one').toBe(0);
  });
  test('before the start and after the end of the course it marks nothing and does not fail', () => {
    const tracks = new Tracks(100), foot = { on: true, slip: 0, rock: 0, wet: 0, water: false }; for (const s of [-20, 300]) { tracks.tread(0, { 'packed snow': 1 }, { ...foot, s }); expect(tracks.at(s).pressed).toBe(0); } expect(tracks.version).toBe(0);
  });
  test('it only watches: a drive with marks is the same as one without, to the last digit', () => {
    expect(trip('snow', 90, 0, 4).state).toEqual(trip('snow', 90, 0, 4, null).state);
  });
});
