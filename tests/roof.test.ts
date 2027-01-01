// A crash has a price: what a truck does on its roof, and what that costs.
import { describe, expect, test } from 'vitest';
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
