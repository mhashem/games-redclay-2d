// Medals reward good driving: what a hard blow costs in the race, and where the limits of a medal come from.
import { describe, expect, test } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
import { spec, STEP, TRUCKS } from './kit';

const rest = { gas: 0, brake: 0, hand: true };
const wait = (g: Game, seconds: number): GameEvent[] => { for (let i = 0; i < seconds / STEP; i++) g.step(rest); return g.events.splice(0); };
/** A race that has begun, with the truck standing on the first straight. */
const racing = (id: string, course: 'race' | 'trail' = 'race'): Game => { const g = new Game(course, spec(id)); wait(g, 3.1); g.truck.place(60); wait(g, 1); return g; };
/** Lets the truck fall flat onto its wheels from this height, m. Returns what the game said, and how long the clock ran on for it. */
const drop = (g: Game, height: number): { told: GameEvent[]; cost: number } => { const was = g.time; g.truck.y += height; const told = wait(g, 3); return { told, cost: g.time - was - 3 }; };

describe('a hard blow in the race', () => {
  test.each(TRUCKS.map(P => P.id))('a player in %s who comes down from three metres has 10 s more on the clock, and is told so once', id => {
    const { told, cost } = drop(racing(id), 3); expect(cost).toBeCloseTo(10, 1); expect(told.filter(e => e.type === 'blow')).toEqual([{ type: 'blow', cost: 10 }]);
  });
  test('a player who hops off a bump and comes down from thirty centimetres pays nothing, in every vehicle', () => { for (const P of TRUCKS) expect(drop(racing(P.id), 0.3).cost, P.id).toBeCloseTo(0, 6); });
  test.each(TRUCKS.map(P => P.id))('a player in %s who lets air out of the tyres pays for a hard landing as before, and hops off a bump for nothing', id => {
    for (const taps of [1, 2, 3]) {
      const g = racing(id); for (let i = 0; i < taps; i++) g.stepTyres(); const at = `${g.truck.psi} psi`; expect(g.truck.psi, at).toBeLessThan(g.sp.tyre.road);
      expect(drop(g, 0.3).cost, at).toBeCloseTo(0, 6); expect(drop(g, 2.5).cost, at).toBeCloseTo(10, 1);
    }
  });
  test('two hard blows, one after the other, cost twice as much, and the race keeps the sum', () => { const g = racing('ridge'); drop(g, 3); drop(g, 3); expect(g.blows).toBe(2); expect(g.fined).toBe(20); });
  test('on a trail the clock runs on as ever: there a hard blow wears the axles', () => { const g = racing('ridge', 'trail'), { told, cost } = drop(g, 3); expect(cost).toBeCloseTo(0, 6); expect(told.some(e => e.type === 'blow')).toBe(false); expect(g.health).toBeLessThan(1); });
  test('a player who turns right over and lands on the wheels pays nothing, and pays for the next hard landing as before', () => {
    const g = racing('ridge'), t = g.truck; t.pitch = 3; t.wp = 4; t.y += 3.5; wait(g, 3); expect(Math.cos(t.pitch)).toBeGreaterThan(0.9); expect(g.fined).toBe(0); expect(drop(g, 3).cost).toBeCloseTo(10, 1);
  });
});
