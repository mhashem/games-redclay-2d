// "Water goes up as a white sheet with a ragged edge, breaks into drops and falls back."
import { describe, expect, test } from 'vitest';
import { rng } from '../src/sim/course2d.js';
import { outline, Splash } from '../src/view/splash';
import { say } from './kit';

/** What a wheel does to still water, seen 60 times a second: `along` and `into` are its speed, m/s. */
const enter = (along: number, into: number, seed = 1) => { const w = new Splash(rng(seed)); w.enter(5, 0, along, into, 1); let high = 0, wide = 0, down = 0; for (let k = 1; k <= 120; k++) { w.step(1 / 60); for (const p of w.sheets) if (p.on) { down = k / 60; const o = outline(p); high = Math.max(high, ...o.map(q => q[1])); wide = Math.max(wide, Math.max(...o.map(q => q[0])) - Math.min(...o.map(q => q[0]))); } } return { high, wide, down }; };

describe('a sheet of water', () => {
  test('goes up where a wheel drops in, and is down again within 1.2 s, however fast the truck comes', () => {
    for (const [along, into] of [[3, 0.3], [18, 1], [18, 6], [45, 8], [-8, 1]]) for (let seed = 1; seed < 20; seed++) { const o = enter(along, into, seed); if (seed === 1) say('sheet at', along, 'm/s along and', into, 'down:', o.high.toFixed(2), 'm high,', o.wide.toFixed(1), 'm wide, down after', o.down.toFixed(2), 's'); expect(o.high).toBeGreaterThan(0.1); expect(o.down).toBeGreaterThan(0.2); expect(o.down).toBeLessThanOrEqual(1.2); }
  });
});
