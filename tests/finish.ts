// "A careful player finishes both courses", one test file per truck so they run side by side.
import { describe, expect, test } from 'vitest';
import type { LandName } from '../src/sim/lands';
import { drive } from './drive';
import { say } from './kit';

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
  });
}

/** "A careful player crosses the new lands", one file per land. */
export function crosses(name: LandName): void {
  describe(`a careful player in the ${name}`, () => {
    test.each(['ridge', 'atlas', 'mesa', 'clay'])('finishes in %s with no tow and healthy axles', id => {
      const r = drive(id, name); say(name, id, r.time.toFixed(0), 's, axles', r.truck.health.map(h => (h * 100).toFixed(1)).join(' and '), '%, hardest strain', r.peak.toFixed(2)); expect(r.why).toBe(''); expect(r.health).toBeGreaterThan(0.95);
    });
  });
}
