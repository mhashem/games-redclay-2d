// "A careful player finishes every course in Clash Monster, with the roof or with the cage."
import { describe, expect, test } from 'vitest';
import { drive } from './drive';
import { plays } from './finish';
import { say } from './kit';

describe.each(['clash', 'clashcage'])('a careful player in %s', id => {
  test.each(['trail', 'desert', 'snow', 'canyon'] as const)('finishes the %s course with three stars and healthy axles, using gas, brake and range only', course => { const g = plays(id, course); expect(g.stars).toBe(3); expect(g.health).toBeGreaterThan(0.95); });
  test('wins a medal in the race', () => { expect(plays(id, 'race').medal).toBeGreaterThan(0); });
  test('also crosses the four-wheel version of the trail and the race with the driver of the specification', () => { for (const course of ['trail', 'race'] as const) { const r = drive(id, course); say(id, course, r.time.toFixed(0), 's, axles', r.truck.health.map(h => (h * 100).toFixed(1)).join(' and '), '%'); expect(r.why).toBe(''); expect(r.health).toBeGreaterThan(0.95); } });
});
