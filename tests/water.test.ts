// Water acts on what is in it, and on nothing else.
import { describe, expect, test } from 'vitest';
import { Ground, type Surface } from '../src/sim/ground';
import { Game, type CourseName } from '../src/sim/game';
import { strength } from '../src/view/splash';
import { player } from './player';
import { run, say, spec, Truck, TRUCKS } from './kit';

const race = new Ground('race'), stream = race.course.fords[0];
/** The same place without its water. Without a handle of its own the physics asks this side about it. */
const dry = Object.create(race, { handle: { value: 0 }, water: { value: () => -Infinity } }) as Surface;
const low = (t: Truck): number => Math.min(...t.wheels.map((w, i) => w.y - (i > 1 ? t.sp.rearTyre ?? t.sp : t.sp).R));
/** In the air before the stream: the lowest tyre `over` metres above the water, `v` forwards and `up` upwards, m/s. */
function flying(id: string, ground: Surface, over: number, v: number, up: number, at = stream.s - 7): Truck {
  const t = new Truck(spec(id), ground, race.course.START); t.planar = true; t.range = '4H'; t.step({ gas: 0, brake: 0 });
  const lift = stream.level + over - low(t); t.s = at; t.y += lift; t.v = t.vs = v; t.vy = up; t.wp = 0; for (const [i, w] of t.wheels.entries()) { w.y += lift; w.om = v / (i > 1 ? t.sp.rearTyre ?? t.sp : t.sp).R; } t.events.length = 0; return t;
}

describe('a player who jumps a stream', () => {
  test.each(TRUCKS.map(P => P.id))('in %s flies over it: the water takes no speed and nothing splashes', id => {
    const fly = (g: Surface) => { let least = 9; const t = run(flying(id, g, 0.7, 40, 1.5), {}, 0.27, q => { least = Math.min(least, low(q) - stream.level); }); return { v: t.v, least, splashes: t.events.filter(e => e.type === 'splash').length, wet: t.wading > 0 || t.wheels.some(w => w.water) }; };
    const over = fly(race), land = fly(dry); say(id, 'over the stream: from 144 to', (over.v * 3.6).toFixed(1), 'km/h, over dry land', (land.v * 3.6).toFixed(1), 'lowest tyre', over.least.toFixed(2), 'm above the water');
    expect(over.least).toBeGreaterThan(0.1); expect(over.v).toBe(land.v); expect(over.splashes).toBe(0); expect(over.wet).toBe(false);
  });

  test.each(TRUCKS.map(P => P.id))('in %s lands in it: it splashes and brakes from the moment a tyre touches the water, and a harder landing splashes more', id => {
    const land = (up: number) => {
      const wet = flying(id, race, 0.3, 15, up, stream.s - 2), bare = flying(id, dry, 0.3, 15, up, stream.s - 2); const both = () => { for (const t of [wet, bare]) t.step({ gas: 0, brake: 0 }); };
      while (low(wet) > stream.level) { expect(wet.v, 'still in the air').toBe(bare.v); expect(wet.events).toEqual([]); both(); }
      expect(wet.events.map(e => e.type), 'at the first touch').toEqual(['splash']); const [e] = wet.events.splice(0); for (let i = 0; i < 6; i++) both();
      expect(wet.events.filter(e => e.type === 'splash'), 'and only once').toEqual([]); return { big: 'v' in e ? e.v : NaN, lost: bare.v - wet.v };
    }, soft = land(-1.5), hard = land(-4); say(id, 'lands at 54 km/h: splash', soft.big.toFixed(1), 'and', hard.big.toFixed(1), 'm/s, slower after 0.05 s by', (soft.lost * 3.6).toFixed(1), 'and', (hard.lost * 3.6).toFixed(1), 'km/h');
    expect(soft.lost).toBeGreaterThan(0.01); expect(hard.lost).toBeGreaterThan(soft.lost); expect(hard.big).toBeGreaterThan(soft.big + 1.5); expect(hard.big).toBeGreaterThan(4); expect(hard.big).toBeLessThan(6.5);
  });
});

test('a player who lies on the roof in the stream is held back by it, though no tyre is wet', () => {
  const fall = (g: Surface) => { const t = flying('ridge', g, 0.6, 10, 0, stream.s - 2); t.pitch = Math.PI; t.v = -10; t.y = stream.level + 1.2; let wet = false; run(t, {}, 0.25, q => { wet ||= q.wheels.some(w => w.water); }); return { t, wet }; }, a = fall(race), b = fall(dry);
  expect(a.wet).toBe(false); expect(a.t.wading).toBeGreaterThan(0.05); expect(Math.abs(a.t.v)).toBeLessThan(Math.abs(b.t.v) - 0.05); expect(a.t.events.filter(e => e.type === 'splash').length).toBe(1);
});

describe('a careful player', () => {
  /** Seconds from a standstill before the ford of the trail to behind it, and for the whole race, when the water still asked only how deep the ground lies (measured at 9f87fe3). */
  const BEFORE: Record<string, [ford: number, race: number]> = {
    ridge: [18.53, 181.97], atlas: [18.43, 189.05], mesa: [18.40, 187.77], clay: [17.99, 188.62], clash: [18.65, 186.89], clashcage: [18.65, 184.30], rockspider: [18.17, 182.41],
    gravelfox: [17.93, 183.15], sandhopper: [14.30, 192.17], ranchhand: [18.21, 190.21], bigrumble: [17.11, 174.50], dustchaser: [13.87, 179.42], irongoat: [18.84, 210.89] };
  const go = (id: string, course: CourseName, from?: number, to = Infinity) => {
    const g = new Game(course, spec(id)), m = { gas: 0, still: 0, back: 0 }; let splashes = 0; if (g.trail) while (g.truck.psi > g.sp.tyre.trail) g.stepTyres();
    if (from) { g.passed = g.ground.course.obs.findIndex(o => o.s > from); g.truck.place(from); }
    while (g.phase !== 'done' && g.truck.s < to && g.time < 400) { g.step(player(g, m)); splashes += g.events.splice(0).filter(e => e.type === 'splash').length; } return { time: g.time, splashes };
  };
  test.each(TRUCKS.map(P => P.id))('in %s crosses the ford of the trail and runs the race as fast as before, with one splash in each stream', id => {
    const ford = go(id, 'trail', 775, 815), lap = go(id, 'race'); const [f, r] = BEFORE[id]; say(id, 'ford', ford.time.toFixed(2), 's, before', f, '; race', lap.time.toFixed(2), 's, before', r);
    expect(Math.abs(ford.time / f - 1)).toBeLessThan(0.05); expect(Math.abs(lap.time - r)).toBeLessThan(2); expect(lap.splashes).toBe(2); expect(ford.splashes).toBeLessThanOrEqual(1);
  });
});

test('a player hears a splash from the same speed on at which a wheel begins to throw water up', () => {
  const heard: number[] = [], silent: number[] = []; for (let v = 2; v < 5; v += 0.1) {
    const t = flying('ridge', race, 0.02, v, 0, stream.s); while (!t.wheels.some(w => w.water) && t.wading === 0) t.step({ gas: 0, brake: 0 });
    const speed = Math.hypot(t.vs, t.vy), splash = t.events.some(e => e.type === 'splash'); (splash ? heard : silent).push(speed); expect(strength(speed) > 0, `seen at ${speed.toFixed(2)} m/s`).toBe(splash);
  }
  say('splash heard from', Math.min(...heard).toFixed(2), 'm/s, silent up to', Math.max(...silent).toFixed(2)); expect(heard.length).toBeGreaterThan(5); expect(silent.length).toBeGreaterThan(5);
});
