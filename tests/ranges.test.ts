import { describe, expect, test } from 'vitest';
import { drive } from './drive';
import { say } from './kit';

describe('the wrong range gets a player stuck', () => {
  test.each(['climb', 'ruts', 'logs', 'bog', 'steps', 'boulders', 'ditch', 'drop'])('Ridge in 2H cannot pass the %s', only => {
    const r = drive('ridge', 'trail', { only, range: '2H' }); say('2H', only, r.why, 'at', r.truck.s.toFixed(0), 'm'); expect(r.ok).toBe(false);
  });
  test('Ridge in 4H cannot pass the ruts', () => { const r = drive('ridge', 'trail', { only: 'ruts', range: '4H' }); say('4H ruts', r.why, 'at', r.truck.s.toFixed(0), 'm'); expect(r.ok).toBe(false); });
  // The 3D game itself passes the ditch in 4H half a metre to either side; in the middle both games stick at the same place. See docs/DECISIONS.md
  test('Ridge in 4H cannot pass the ditch in the middle of the road; picking another line is what gets it through', () => {
    const a = drive('ridge', 'trail', { only: 'ditch', range: '4H', line: 0 }), b = drive('ridge', 'trail', { only: 'ditch', range: '4H', line: 0.5 });
    say('4H ditch, middle:', a.why, 'at', a.truck.s.toFixed(1), 'm; 0.5 m to the right:', b.ok ? `through in ${b.time.toFixed(0)} s` : b.why); expect(a.ok).toBe(false); expect(b.ok).toBe(true);
  });
});

describe('care pays, haste breaks axles', () => {
  test.each(['logs', 'rocks', 'steps'])('Ridge crawling over the %s in 4L costs its axles nothing', only => {
    const r = drive('ridge', 'trail', { only, range: '4L' }); say('crawl', only, 'health', r.health.toFixed(3), 'peak strain', r.peak.toFixed(2)); expect(r.ok).toBe(true); expect(r.health).toBe(1);
  });
  test.each([['steps', 0.10], ['logs', 0.05]])('a player who rushes the %s flat out in 4H damages an axle', (only, cost) => {
    const r = drive('ridge', 'trail', { only, range: '4H', drive: () => ({ gas: 1 }) }); say('flat out', only, 'costs', ((1 - r.health) * 100).toFixed(1), '%'); expect(1 - r.health).toBeGreaterThanOrEqual(cost);
  });
});
