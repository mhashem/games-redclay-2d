import { describe, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { Ground } from '../src/sim/ground';
import { drive } from './drive';
import { asphalt, DEG, input, pad, run, say, spec, STEP, Truck, TRUCKS } from './kit';

const slope = (deg: number) => Math.tan(deg / DEG);

describe('balance', () => {
  test.each([['ridge', 47], ['atlas', 42], ['mesa', 39], ['clay', 49]])('%s on a tilting table lets go near %i degrees', (id, want) => {
    let k = 0; const t = run(new Truck(spec(id), pad((_, l) => -l * slope(k), () => 1000), 0), { hand: true }, 1);
    while (k < 60) { k += STEP * 2; t.step(input({ hand: true })); if (k > 10 && Math.min(t.wheels[0].load + t.wheels[2].load, t.wheels[1].load + t.wheels[3].load) < 200) break; }
    say(id, 'tips at', k.toFixed(1), 'deg, target', want);
    expect(Math.abs(k - want)).toBeLessThanOrEqual(2);
  });

  test.each([['ridge', 0.34], ['atlas', 0.48], ['mesa', 0.83], ['clay', 0.59]])('%s keeps four tyres down until blocks under two opposite wheels are %f m high', (id, want) => {
    let h = 0; const t = run(new Truck(spec(id), pad((s, l) => Math.abs(s) > 0.7 && Math.abs(l) > 0.5 && (l < 0) === (s > 0) ? h : 0, () => 1), 0), { hand: true }, 1);
    while (h < 1.3) { h += STEP * 0.06; t.step(input({ hand: true })); if (h > 0.03 && Math.min(...t.wheels.map(w => w.load)) < 150) break; }
    say(id, 'lifts a wheel at', h.toFixed(2), 'm, target', want);
    expect(Math.abs(h - want)).toBeLessThan(0.04);
  });

  test('a player who lets air out of Ridge holds a steeper side slope on rock', () => {
    const slides = (psi: number) => { let k = 0; const t = new Truck(spec('ridge'), pad((_, l) => -l * slope(k), undefined, true), 0); t.psi = psi; run(t, { hand: true }, 1); while (k < 60 && Math.abs(t.slide) < 0.35) { k += STEP * 2; t.step(input({ hand: true })); } return k; };
    const a = slides(35), b = slides(12); say('slides at', a.toFixed(1), 'deg at 35 psi (43.6),', b.toFixed(1), 'at 12 psi (46.8)');
    expect(Math.abs(a - 43.6)).toBeLessThan(1); expect(Math.abs(b - 46.8)).toBeLessThan(1);
  });
});

describe('ranges and locks', () => {
  const ice = (locks: number, deg: number) => {
    const t = new Truck(spec('mesa'), pad(s => Math.max(0, s - 3) * slope(deg), (_, l) => l < 0 ? 0.05 : 0.9), 0); t.psi = 20; t.setRange('4L'); run(t, { hand: true }, 1.6);
    let far = 0; run(t, t => ({ gas: t.slip > 1.5 ? 0.12 : 0.4, locks }), 14, t => { far = Math.max(far, t.s); }); return far;
  };
  test('left wheels on ice, gentle slope: open axles only spin, the rear lock climbs', () => {
    const open = ice(0, 9), rear = ice(1, 9); say('9 deg: open', open.toFixed(1), 'm, rear lock', rear.toFixed(1), 'm');
    expect(Math.abs(open - 3)).toBeLessThan(1.5); expect(rear).toBeGreaterThanOrEqual(9);
  });
  test('left wheels on ice, steep slope: the rear lock is not enough, both locks climb', () => {
    const rear = ice(1, 19), both = ice(2, 19); say('19 deg: rear lock', rear.toFixed(1), 'm, both', both.toFixed(1), 'm');
    expect(Math.abs(rear - 5)).toBeLessThan(1.5); expect(both).toBeGreaterThanOrEqual(8);
  });
  test('a player going too fast is refused 4L, and gets it at walking pace', () => {
    const t = run(new Truck(spec('ridge'), asphalt(), 0), { gas: 1 }, 4);
    expect(t.setRange('4L')).toBe('slow'); expect(t.low).toBe(false);
    run(t, { brake: 1 }, 3.2); run(t, { hand: true }, 1); expect(t.setRange('4L')).toBe(''); expect(t.low).toBe(false);
    run(t, { hand: true }, t.sp.lowTime + 0.05); expect(t.low).toBe(true); expect(t.range).toBe('4L');
  });
  test('trucks without 2H refuse it', () => { expect(new Truck(spec('clay'), asphalt(), 0).setRange('2H')).toBe('none'); });
  test('lockers engage in the steps of the truck, and only where the truck allows', () => {
    const steps = (id: string, low: boolean) => { const t = run(new Truck(spec(id), asphalt(), 0), {}, 1); if (low) { t.setRange('4L'); run(t, {}, 1.2); } return [0, 1, 2].map(locks => { run(t, { locks }, 0.1); return t.locks; }); };
    expect(steps('mesa', true)).toEqual([0, 1, 2]); expect(steps('mesa', false)).toEqual([0, 1, 2]);
    expect(steps('ridge', true)).toEqual([0, 1, 1]); expect(steps('ridge', false)).toEqual([0, 0, 0]);
    expect(steps('clay', true)).toEqual([0, 1, 1]);
    const t = run(new Truck(spec('atlas'), asphalt(), 0), {}, 1); expect(t.centreLock).toBe(false); run(t, { locks: 1 }, 0.1); expect(t.centreLock).toBe(true); expect(t.locks).toBe(0);
  });
  test('low range climbs on light gas where high range stalls, and holds the truck back downhill', () => {
    const go = (r: '4H' | '4L', g: number, gas: number) => { const t = run(new Truck(spec('ridge'), pad(s => Math.max(0, s - 4) * g), 0), { hand: true }, 1); t.setRange(r); run(t, { hand: true }, 1.5); if (g < 0) run(t, { gas: 0.4 }, 2); run(t, { gas }, 7); return t; };
    expect(go('4L', 0.36, 0.3).s).toBeGreaterThan(go('4H', 0.36, 0.3).s + 2);
    expect(go('4L', -0.22, 0).v).toBeLessThan(go('4H', -0.22, 0).v * 0.6);
  });
});

describe('slow going', () => {
  test('crawl control holds walking pace up and down 20 degrees without a pedal', () => {
    for (const P of TRUCKS) for (const g of [0.36, -0.36]) {
      const t = run(new Truck(P, pad(s => Math.max(0, s - 4) * g), 0), { hand: true }, 1); t.setRange('4L'); run(t, { hand: true }, 1.6);
      let lo = 9, hi = 0; run(t, { crawl: 2, locks: 1 }, 16, (t, k) => { if (k > 9) { lo = Math.min(lo, t.v); hi = Math.max(hi, t.v); } });
      say(P.id, g > 0 ? 'up' : 'down', lo.toFixed(2), 'to', hi.toFixed(2), 'm/s'); expect(lo).toBeGreaterThan(0.4); expect(hi).toBeLessThan(1.5);
    }
  });
  test('softer tyres sink less: Mesa leaves shallower ruts in the bog at 10 psi than at 30', () => {
    const rut = (psi: number) => { const r = drive('mesa', 'trail', { only: 'bog', psi, skill: 0.7 }); expect(r.ok).toBe(true); let d = 0; for (let s = 488; s < 508; s += 0.5) for (let l = -2; l < 2; l += 0.12) d = Math.max(d, r.ground.print(s, l)); return d; };
    const a = rut(30), b = rut(10); say('ruts', a.toFixed(3), 'm at 30 psi (0.10),', b.toFixed(3), 'at 10 psi (0.07)');
    expect(Math.abs(a - 0.10)).toBeLessThan(0.015); expect(Math.abs(b - 0.07)).toBeLessThan(0.015);
  });
  test('pressure changes only standing still, and never below what the rim holds', () => {
    const t = run(new Truck(spec('ridge'), asphalt(), 0), { gas: 0.6 }, 3); expect(t.setPressure(20)).toBe('slow'); expect(t.psi).toBe(35);
    run(t, { hand: true }, 6); expect(t.setPressure(3)).toBe(''); expect(t.psi).toBe(t.sp.tyre.floor);
  });
  test('the line across the road moves only while the truck rolls, at most half a metre a second and 1.2 m', () => {
    const t = run(new Truck(spec('ridge'), asphalt(), 0), {}, 1); run(t, { steer: 1 }, 2); expect(Math.abs(t.line)).toBeLessThan(0.005);
    run(t, { gas: 0.5 }, 2); const a = t.line; run(t, { gas: 0.4, steer: 1 }, 1); expect(t.line - a).toBeGreaterThan(0.4); expect(t.line - a).toBeLessThanOrEqual(0.501);
    run(t, { gas: 0.2, steer: 1 }, 6); expect(t.line).toBeCloseTo(1.2, 6); run(t, { gas: 0.2, steer: -1 }, 8); expect(t.line).toBeCloseTo(-1.2, 6);
  });
});

describe('damage and the belly', () => {
  test('a truck resting on its belly takes weight off its tyres', () => {
    const t = run(new Truck(spec('ridge'), pad((s, l) => Math.abs(s) < 0.25 && Math.abs(l) < 0.6 ? 0.36 : 0, () => 1), 0), { hand: true }, 4), load = t.wheels.reduce((a, w) => a + w.load, 0);
    say('tyres carry', (load / t.sp.mass / 9.81 * 100).toFixed(0), '% with the belly on a block'); expect(load).toBeLessThan(t.sp.mass * 9.81 * 0.85); expect(t.belly).toBe(1);
  });
  test('an axle that snaps drives nothing, and a repair brings it back', () => {
    const t = run(new Truck(spec('ridge'), asphalt(), 0), {}, 1); t.setRange('2H'); run(t, {}, 0.3); t.broken[1] = true; const s = t.s;
    run(t, { gas: 0.6 }, 3); expect(t.s - s).toBeLessThan(0.1); t.repair(); run(t, { gas: 0.6 }, 3); expect(t.s - s).toBeGreaterThan(3);
  });
  test('driving into a wall is reported as a hit and the truck does not pass through it', () => {
    const t = run(new Truck(spec('clay'), pad(s => s > 25 ? 1.6 : 0, () => 1), 0), {}, 1); let hit = 0;
    run(t, { gas: 0.7 }, 6, t => { for (const e of t.events.splice(0)) if (e.type === 'hit') hit = Math.max(hit, e.v); }); expect(hit).toBeGreaterThan(1.3); expect(t.s).toBeLessThan(26);
  });
  test('a hard hit wears an axle on the trail and never in the race', () => {
    const drop = (course: 'trail' | 'race') => { const g = new Game(course, spec('ridge')); for (let i = 0; i < 400; i++) g.step({ gas: 0, brake: 0, hand: true }); g.truck.y += 2.2; for (let i = 0; i < 240; i++) g.step({ gas: 0, brake: 0, hand: true }); return g.health; };
    expect(drop('trail')).toBeLessThan(1); expect(drop('race')).toBe(1);
  });
  test('in reverse, too, braking a spinning wheel never adds push of its own', () => {
    // Two equal trucks back up with one side on ice; for one single moment the second has no such brakes
    const ice = pad(undefined, (_, l) => l < 0 ? 0.03 : 0.9), after = (brakes: boolean): number => {
      const t = run(new Truck({ ...spec('ridge') }, ice, 0), {}, 1); t.setRange('4L'); run(t, {}, 1.2); run(t, { brake: 0.4 }, 1.1);
      expect(t.dir).toBe(-1); expect(Math.abs(t.wheels[2].om - t.wheels[3].om) * t.sp.R).toBeGreaterThan(1.5); (t.sp as { atrac?: boolean }).atrac = brakes; const inside = t as unknown as { power(dt: number): void; drive: number[] }; inside.power(1 / 240); return -inside.drive.reduce((a, d) => a + d, 0); // backwards counts as plus
    };
    const w = after(true), wo = after(false); expect(wo).toBeGreaterThan(500); expect(w).toBeLessThan(wo - 50);
  });
});

describe('it always holds together', () => {
  test('the same inputs twice give the same result, to the last digit', () => {
    const go = () => { const r = drive('mesa', 'trail', { only: 'rocks', skill: 0.9 }); return [r.time, r.truck.s, r.truck.y, r.truck.roll, r.truck.eng]; };
    expect(go()).toEqual(go());
  });
  test.each(TRUCKS.map((P, i) => [P.id, i] as const))('random hands on every control of %s for three minutes: the maths holds and nobody falls through the ground', (_id, i0) => {
    const P = TRUCKS[i0]; let x = 7 + 1000 * i0; const rnd = () => (x = x * 16807 % 2147483647) / 2147483647;
    const g = new Ground('trail'), t = new Truck(P, g, 60); t.wear = true; let o = input();
    for (let i = 0; i < 120 * 180; i++) {
      if (i % 40 === 0) {
        o = input({ gas: rnd() < 0.6 ? rnd() : 0, brake: rnd() < 0.25 ? rnd() : 0, steer: rnd() * 2 - 1, hand: rnd() < 0.05, locks: Math.floor(rnd() * 3), manual: rnd() < 0.5, crawl: rnd() < 0.1 ? 2 : 0 });
        if (rnd() < 0.15) t.setRange(P.modes[Math.floor(rnd() * P.modes.length)]); if (rnd() < 0.1) t.setPressure(5 + rnd() * 30); if (rnd() < 0.2) t.askGear(rnd() < 0.5 ? 1 : -1); if (rnd() < 0.02) t.repair();
      }
      t.step(o); t.events.length = 0;
      if (!Number.isFinite(t.s + t.y + t.pitch + t.roll + t.eng + t.oil + t.strain[0] + t.wheels[0].om)) throw new Error(`${P.id} lost its numbers at step ${i}`);
      if (Math.hypot(t.vs, t.vy) > 60) throw new Error(`${P.id} was flung away at step ${i}`);
      for (const w of t.wheels) if (Math.abs(t.roll) < 0.9 && w.y < g.height(w.s, w.l) - 0.02) throw new Error(`${P.id} is under the ground at step ${i}`);
      if (Math.abs(t.roll) > 1.3 || t.s > g.course.FINISH || t.s < 30) t.place(Math.max(60, Math.min(g.course.FINISH - 20, t.s)));
    }
  });
});
