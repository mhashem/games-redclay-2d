// "A careful player finishes both courses", one test file per truck so they run side by side.
import { describe, expect, test } from 'vitest';
import type { LandName } from '../src/sim/lands';
import { drive } from './drive';
import { Game, type CourseName } from '../src/sim/game';
import { player } from './player';
import { say, spec } from './kit';

/** The game as it is played: flat ground, gas, brake and the range lever, nothing else. */
export function plays(id: string, course: CourseName): Game {
  const g = new Game(course, spec(id)), m = { gas: 0, still: 0, back: 0 }; if (g.trail) while (g.truck.psi > g.sp.tyre.trail) g.stepTyres();
  while (g.phase !== 'done' && g.time < 900) { g.step(player(g, m)); g.events.length = 0; if (g.truck.roll !== 0) throw new Error(`leans sideways at ${g.truck.s}`); if (g.help) throw new Error(`needs the winch at ${g.truck.s.toFixed(0)} m`); }
  say('in the game:', id, course, g.time.toFixed(0), 's, axles', g.truck.health.map(h => (h * 100).toFixed(1)).join(' and '), '%, stars', g.stars, 'medal', g.medal); return g;
}

export function finishes(id: string, trail: number, race: number): void {
  describe(`a careful player in ${id}`, () => {
    test.each([1, 0.95])('finishes the trail at skill %f with no tow and healthy axles', skill => {
      const r = drive(id, 'trail', { skill });
      say(id, 'trail, skill', skill, r.time.toFixed(0), 's', skill === 1 ? `(${trail})` : '', 'axles', r.truck.health.map(h => (h * 100).toFixed(1)).join(' and '), '%');
      expect(r.why).toBe(''); expect(r.health).toBeGreaterThan(0.95);
      if (skill === 1) expect(Math.abs(r.time / trail - 1)).toBeLessThan(0.15);
    });
    test('finishes the race in about the measured time', () => {
      const r = drive(id, 'race'); say(id, 'race', r.time.toFixed(0), `s (${race})`); expect(r.why).toBe(''); expect(Math.abs(r.time / race - 1)).toBeLessThan(0.08);
    });
    test('in the flat game: finishes the trail with three stars and the race with a medal, using gas, brake and range only', () => {
      expect(plays(id, 'trail').stars).toBe(3); expect(plays(id, 'race').medal).toBeGreaterThan(0);
    });
  });
}

/** "A careful player crosses the new lands", one file per land. */
export function crosses(name: LandName): void {
  describe(`a careful player in the ${name}`, () => {
    test.each(['ridge', 'atlas', 'mesa', 'clay'])('finishes in %s with no tow and healthy axles', id => {
      const r = drive(id, name); say(name, id, r.time.toFixed(0), 's, axles', r.truck.health.map(h => (h * 100).toFixed(1)).join(' and '), '%, hardest strain', r.peak.toFixed(2)); expect(r.why).toBe(''); expect(r.health).toBeGreaterThan(0.95);
    });
    test.each(['ridge', 'atlas', 'mesa', 'clay'])('in the flat game: finishes in %s with three stars, using gas, brake and range only', id => { expect(plays(id, name).stars).toBe(3); });
  });
}

/** "A careful player finishes every course", for vehicles that only the flat game has. */
export function all(...ids: string[]): void {
  describe.each(ids)('a careful player in %s', id => {
    test.each(['trail', 'desert', 'snow', 'canyon'] as const)('finishes the %s course with three stars and healthy axles, with no tow', course => { const g = plays(id, course); expect(g.stars).toBe(3); expect(g.health).toBeGreaterThan(0.95); });
    test('wins a medal in the race', () => { expect(plays(id, 'race').medal).toBeGreaterThan(0); });
  });
}
