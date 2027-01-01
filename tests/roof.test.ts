// A crash has a price: what a truck does on its roof, and what that costs.
import { describe, expect, test } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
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
  test('a race with one rollover takes at least 5 s longer than the same race without', () => {
    const race = (roll: boolean): number => { const g = new Game('race', spec('ridge')); on(g, () => g.truck.s > 620); if (roll) flip(g); on(g, () => g.phase === 'done'); expect(g.rolls).toBe(roll ? 1 : 0); return g.time; }, clean = race(false), rolled = race(true);
    say('the race takes', clean.toFixed(1), 's, with one rollover', rolled.toFixed(1), 's'); expect(rolled - clean).toBeGreaterThan(5);
  });
});
