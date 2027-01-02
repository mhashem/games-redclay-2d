// A crash has a price: what a truck does on its roof, and what that costs.
import { describe, expect, test } from 'vitest';
import { CHECKPOINTS, Game, type GameEvent } from '../src/sim/game';
import { player } from './player';
import { asphalt, pad, run, say, spec, Truck, TRUCKS } from './kit';

/** A truck of the flat game that lies on its roof, at rest. */
const onRoof = (id: string, ground = pad()): Truck => { const t = new Truck(spec(id), ground, 0); t.planar = true; t.pitch = Math.PI; t.y += 1; run(t, {}, 4); expect(Math.cos(t.pitch), id).toBeLessThan(-0.5); return t; };

describe('a truck on its roof', () => {
  test('a player who lands on the roof at 70 km/h stops within 30 m, in every vehicle', () => {
    for (const P of TRUCKS) for (const ground of [pad(), asphalt()]) {
      const t = onRoof(P.id, ground), s = t.s; t.vs = 70 / 3.6; run(t, {}, 6); const there = t.s; say(P.id, 'comes to rest after', (t.s - s).toFixed(1), 'm');
      expect(t.s - s, P.id).toBeLessThan(30); expect(t.s - s, `${P.id} digs in, it does not hit a wall`).toBeGreaterThan(15);
      run(t, {}, 4); expect(Math.abs(t.s - there), `${P.id} lies where it stopped`).toBeLessThan(1);
    }
  });
});

/** Turns the truck over while it drives, at the speed it has, as a bad landing would. */
const flip = (g: Game): void => { const t = g.truck; t.pitch = Math.PI; t.wp = 0; t.y += 1; };
/** A careful player drives on until `stop` says so, which sees what the game told in the last step. */
const on = (g: Game, stop: (told: string[]) => boolean): GameEvent[] => { const m = { gas: 0, still: 0, back: 0 }, heard: GameEvent[] = []; for (let i = 0, last: GameEvent[] = []; !stop(last.map(e => e.type)); i++) { if (i > 120 * 600) throw new Error(`${g.sp.id} never got there: at ${g.truck.s.toFixed(0)} m`); g.step(player(g, m)); heard.push(...last = g.events.splice(0)); } return heard; };
const kinds = (e: GameEvent[], type: string): number => e.filter(e => e.type === type).length;

describe('a rollover in the race', () => {
  test('a player who rolls over is stopped after a second, stands where the truck last stood well, and has 5 s more on the clock', () => {
    const g = new Game('race', spec('ridge')); on(g, () => g.truck.s > 620); const s = g.truck.s; flip(g);
    on(g, told => told.includes('rolled')); const rolled = g.time; expect(Math.cos(g.truck.pitch)).toBeLessThan(0);
    const heard = on(g, told => told.includes('righted')); expect(g.time - rolled).toBeCloseTo(1 + 5, 1); expect(heard.at(-1)).toEqual({ type: 'righted', cost: 5 }); expect(kinds(heard, 'rolled'), 'told once').toBe(0);
    expect(g.truck.s).toBeLessThanOrEqual(s); expect(g.truck.s).toBeGreaterThan(s - 30); expect(Math.cos(g.truck.pitch)).toBeGreaterThan(0.99); expect(g.truck.v).toBeLessThan(0.5); expect(g.rolls).toBe(1); expect(g.tows).toBe(0);
  });
  test('a player sees the truck with its wheels on their axles at the very moment it is put back, in every vehicle', () => {
    for (const P of TRUCKS) {
      const g = new Game('race', P), t = g.truck; on(g, () => t.s > 320); flip(g); on(g, told => told.includes('righted'));
      const at = t.wheels.map(w => [w.s - t.s, w.y - t.y]); g.step({ gas: 0, brake: 0, hand: true }); // the picture may come before this step, and may not differ from the one after it
      t.wheels.forEach((w, i) => { expect(Math.abs(w.s - t.s - at[i][0]), `${P.id}, wheel ${i} along the truck`).toBeLessThan(0.02); expect(Math.abs(w.y - t.y - at[i][1]), `${P.id}, wheel ${i} below it`).toBeLessThan(0.02); });
    }
  });
  test('a race with one rollover takes at least 5 s longer than the same race without', () => {
    const race = (roll: boolean): number => { const g = new Game('race', spec('ridge')); on(g, () => g.truck.s > 620); if (roll) flip(g); on(g, () => g.phase === 'done'); expect(g.rolls).toBe(roll ? 1 : 0); return g.time; }, clean = race(false), rolled = race(true);
    say('the race takes', clean.toFixed(1), 's, with one rollover', rolled.toFixed(1), 's'); expect(rolled - clean).toBeGreaterThan(5);
  });
  test('a player who only holds the gas comes to the finish in every vehicle, and is never put back by more than 300 m', () => {
    let rolls = 0;
    for (const P of TRUCKS) { const g = new Game('race', P); let from = 0; while (g.phase !== 'done') { if (g.time > 420) throw new Error(`${P.id} is still at ${g.truck.s.toFixed(0)} m`); const s = g.truck.s; g.step({ gas: 1, brake: 0, hand: false }); for (const e of g.events.splice(0)) { if (e.type === 'rolled') from = s; if (e.type === 'righted') expect(from - g.truck.s, P.id).toBeLessThan(300); } } rolls += g.rolls; say(P.id, 'at full gas', g.time.toFixed(1), 's, rollovers', g.rolls); }
    expect(rolls).toBeGreaterThan(5);
  });
});

describe('a rollover on a trail', () => {
  test('a player who rolls over and then drives a clean run gets two stars, not three', () => {
    const g = new Game('trail', spec('ridge')); while (g.truck.psi > g.sp.tyre.trail) g.stepTyres(); on(g, () => g.truck.s > 60); flip(g); on(g, () => g.help); expect(g.rolls).toBe(1); expect(g.tows).toBe(1);
    g.rescue(); expect(g.tows, 'the winch that fetches it from its roof is the one already counted').toBe(1); expect(Math.cos(g.truck.pitch)).toBeGreaterThan(0.99);
    on(g, () => g.phase === 'done'); expect(g.health).toBeGreaterThan(0.75); expect(g.tows).toBe(1); expect(g.stars).toBe(2);
  });
  test('a player who comes back onto the wheels by luck pays for the rollover all the same, and the next winch is another one', () => {
    const g = new Game('trail', spec('ridge')); on(g, () => g.truck.s > 60); flip(g); on(g, told => told.includes('rolled')); g.truck.place(g.truck.s); on(g, () => g.truck.s > 75); expect(g.tows).toBe(1); g.help = true; g.rescue(); expect(g.tows).toBe(2);
  });
  test('a player who rolls over, hops on over the bumps with never four wheels down for long, and rolls over again pays twice', () => {
    const g = new Game('trail', spec('ridge')), t = g.truck, gas = (seconds: number) => { for (let i = 0; i < 120 * seconds; i++) g.step({ gas: 0.5, brake: 0, hand: false }); }; on(g, () => t.s > 50); flip(g); on(g, told => told.includes('rolled')); t.place(t.s);
    for (let k = 0; k < 6; k++) { t.y += 0.3; gas(0.4); } flip(g); on(g, told => told.includes('rolled')); expect(g.tows).toBe(2);
  });
  test('a truck that tumbles on without ever standing well has had one accident', () => {
    const g = new Game('trail', spec('ridge')); on(g, () => g.truck.s > 60); let told = 0; const wait = (seconds: number) => { for (let i = 0; i < 120 * seconds; i++) g.step({ gas: 0, brake: 0, hand: true }); told += kinds(g.events.splice(0), 'rolled'); };
    for (let k = 0; k < 2; k++) { flip(g); wait(1.5); g.truck.place(g.truck.s); wait(0.2); } expect(g.tows).toBe(1); expect(g.rolls).toBe(1); expect(told).toBe(1);
  });
});

describe('only wheels count', () => {
  test.each([0, 3])('a player who slides over checkpoint %i on the roof has not passed it, is put back before it, and passes it on the wheels', i => {
    const g = new Game('race', spec('ridge')), t = g.truck, at = CHECKPOINTS[i]; on(g, () => g.phase === 'drive'); g.passed = i; t.place(at - 12); on(g, () => t.s > at - 9); flip(g); t.vs = 20;
    on(g, () => t.s > at + 2); expect(Math.cos(t.pitch)).toBeLessThan(0); expect(g.passed).toBe(i); on(g, told => told.includes('righted')); expect(g.passed).toBe(i); expect(t.s).toBeLessThan(at);
    const told = on(g, () => g.passed > i); expect(t.s).toBeCloseTo(at, 0); expect(kinds(told, 'checkpoint')).toBe(1); expect(Math.cos(t.pitch)).toBeGreaterThan(0.8);
  });
  test.each(['race', 'trail'] as const)('a player who slides over the finish of the %s on the roof has to come back for it on the wheels', course => {
    const g = new Game(course, spec('ridge')), t = g.truck, end = g.ground.course.FINISH; on(g, () => g.phase === 'drive'); g.passed = course === 'race' ? CHECKPOINTS.length : g.ground.course.obs.length; t.place(end - 12); on(g, () => t.s > end - 10); flip(g); t.vs = 20;
    on(g, () => t.s > end + 2); expect(g.phase).toBe('drive'); on(g, () => Math.abs(t.v) < 0.3 || g.rolls > 0 && t.s < end); expect(g.phase).toBe('drive'); if (course === 'trail') { on(g, () => g.help); g.rescue(); }
    expect(t.s).toBeLessThan(end); on(g, () => g.phase === 'done'); expect(Math.cos(t.pitch)).toBeGreaterThan(0.8); expect(g.stars).toBe(course === 'race' ? 0 : 2);
  });
  test('an obstacle that a player slides past on the roof is not cleared', () => {
    const g = new Game('trail', spec('ridge')), t = g.truck, o = g.ground.course.obs[0]; t.place(o.s + o.half - 2); on(g, () => true); flip(g); t.vs = 18; on(g, () => g.help); expect(t.s - g.sp.LrS).toBeGreaterThan(o.s + o.half); expect(g.passed).toBe(0); g.rescue(); expect(t.s).toBeLessThan(o.s - o.half);
  });
});

describe('what is fun stays free', () => {
  /** Throws the truck up and turns it right round before it comes down. Returns how long it was upside down. */
  const somersault = (g: Game, way: 1 | -1): number => { const t = g.truck; t.vy += 7.5; let turned = 0, over = 0; on(g, () => { turned += t.wp / 120; t.wp = turned * way < 6.2 ? way * 6 : 0; if (Math.cos(t.pitch) < 0) over += 1 / 120; return turned * way > 6.1 && t.wheels.every(w => w.on); }); return over; };
  test.each(TRUCKS.map(P => P.id))('a player in %s who turns right over and lands on the wheels pays nothing, forwards or backwards', id => {
    for (const way of [1, -1] as const) {
      const g = new Game('race', spec(id)); on(g, () => g.truck.s > 320); const at = g.time; expect(somersault(g, way)).toBeGreaterThan(0.4); expect(g.time - at).toBeLessThan(4); on(g, () => g.truck.s > 420); expect(g.rolls).toBe(0);
      const h = new Game('trail', spec(id)); on(h, () => h.truck.s > 45); somersault(h, way); on(h, () => h.truck.s > 75); expect(h.rolls).toBe(0); expect(h.tows).toBe(0);
    }
  });
  test.each(['clay', 'gravelfox', 'sandhopper', 'bigrumble'])('a player in %s who ends up standing on the tail and falls back onto the wheels pays nothing', id => {
    const g = new Game('trail', spec(id)); on(g, () => g.truck.s > 50); const t = g.truck; t.place(t.s); t.pitch = 1.9; t.y += 1.6; let touched = 0; for (let i = 0; i < 120 * 8; i++) { g.step({ gas: 0, brake: 0, hand: true }); if (Math.cos(t.pitch) < 0.2 && t.belly > 0) touched++; }
    expect(touched / 120, 'seconds on its tail').toBeGreaterThan(0.1); expect(Math.cos(t.pitch)).toBeGreaterThan(0.9); expect(g.rolls).toBe(0); expect(g.tows).toBe(0);
  });
  test('a roof that only brushes the ground on the way round, for a fifth of a second, costs nothing', () => {
    const g = new Game('trail', spec('ridge')), t = g.truck, rest = { gas: 0, brake: 0, hand: true }; on(g, () => t.s > 50); flip(g); let brushed = 0; for (let i = 0; i < 600 && brushed < 24; i++) { const was = t.vy; g.step(rest); if (t.vy > was - 0.05) brushed++; }
    expect(brushed).toBe(24); t.pitch = 0; t.wp = 0; t.y += 1; for (let i = 0; i < 240; i++) g.step(rest); expect(Math.cos(t.pitch)).toBeGreaterThan(0.9); expect(g.rolls).toBe(0); expect(g.tows).toBe(0);
  });
});
