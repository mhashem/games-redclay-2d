// When the physics says that the driver backs up: what the page tells the player about it hangs on this one answer.
import { describe, expect, test } from 'vitest';
import { Ground, type CourseName } from '../src/sim/ground';
import { asphalt, run, STEP, Truck, TRUCKS, say } from './kit';

const COURSES: CourseName[] = ['trail', 'desert', 'snow', 'canyon', 'race'];

describe('backing up', () => {
  test('a player who brakes to a stop and lets go within 0.4 s never counts as backing up: any vehicle, any course, soft or hard on the brake, rolling on after it or not', () => {
    const wrong: string[] = []; let stops = 0;
    for (const name of COURSES) { const g = new Ground(name); for (const P of TRUCKS) for (const brake of [0.15, 0.3, 0.45, 0.6, 1]) for (const from of [0, 40, 90]) {
      g.heal(); const t = new Truck(P, g, g.course.START + from); t.planar = true; let fast = false, still = false, left = 47, said = false; // 47 steps are 0.392 s
      for (let i = 0; i < 20 / STEP && left > -240; i++) { fast ||= t.v > 5; still ||= fast && t.v < 0.02; if (still) left--; t.step({ gas: fast ? 0 : 0.6, brake: fast && left >= 0 ? brake : 0 }); said ||= t.backing; }
      if (left <= -240) stops++; if (said) wrong.push(`${name} ${P.id} ${brake} from ${from} m`);
    } }
    say(`backing up: ${wrong.length} of ${stops} short stops`); expect(stops).toBeGreaterThan(700); expect(wrong).toEqual([]);
  });

  test('a player who brakes to a stop and holds on does back up, and from that moment gas brakes, in every vehicle', () => {
    for (const P of TRUCKS) for (const brake of [0.3, 1]) {
      const t = run(new Truck(P, asphalt(), 0), t => ({ gas: t.v > 5 ? 0 : 0.6 }), 2); let held = 0; while (t.v > 0.02) t.step({ gas: 0, brake }); while (!t.backing && held < 3) { t.step({ gas: 0, brake }); held += STEP; }
      expect(held, P.id).toBeGreaterThan(0.4); expect(held, P.id).toBeLessThan(2); const back = t.v; t.step({ gas: 1, brake: 0 }); expect(t.dir, P.id).toBe(-1); run(t, { gas: 1 }, 0.6); expect(t.v, P.id).toBeGreaterThan(back);
    }
  });
});
