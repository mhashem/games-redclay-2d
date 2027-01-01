import { describe, expect, test } from 'vitest';
import { asphalt, input, MPH, run, say, spec, STEP, Truck, TRUCKS } from './kit';

/** Hold gas and brake for 1.2 s, let go of the brake, start the clock after the first foot. Then stop from 70 mph. */
function roadTest(id: string) {
  const P = spec(id), t = run(new Truck(P, asphalt(), 0), {}, 2); t.setRange(P.modes[0]);
  run(t, { gas: 1, brake: 1 }, 1.2);
  const line = t.s; while (t.s - line < 0.305) t.step(input({ gas: 1 }));
  const start = t.s; let time = 0, sixty = 0, quarter = 0, trap = 0;
  while (!quarter && time < 40) { t.step(input({ gas: 1 })); time += STEP; if (!sixty && t.v * MPH >= 60) sixty = time; if (t.s - start >= 402.336) { quarter = time; trap = t.v * MPH; } }
  while (t.v * MPH > 70) t.step(input());
  const from = t.s; while (t.v > 0.2) t.step(input({ brake: 1 }));
  return { sixty, quarter, trap, stop: (t.s - from) / 0.3048 };
}

describe('against road tests', () => {
  test.each([
    ['ridge', 6.93, 15.28, 93, 172], ['mesaStock', 7.92, 16.08, 88, 183], ['atlasStock', 6.09, 14.64, 97, 178],
    ['atlas', 6.79, 15.27, 92, 195], ['mesa', 9.77, 17.39, 80, 201], ['clay', 9.73, 17.26, 78, 208]
  ])('%s accelerates and stops like the real thing', (id, sixty, quarter, trap, stop) => {
    const r = roadTest(id);
    say(id, `0-60 ${r.sixty.toFixed(2)} s (${sixty}), quarter ${r.quarter.toFixed(2)} s at ${r.trap.toFixed(0)} mph (${quarter} at ${trap}), 70-0 ${r.stop.toFixed(0)} ft (${stop})`);
    expect(Math.abs(r.sixty - sixty)).toBeLessThan(0.5);
    expect(Math.abs(r.quarter - quarter)).toBeLessThan(0.4);
    expect(Math.abs(r.stop / stop - 1)).toBeLessThan(0.08);
    expect(Math.abs(r.trap - trap)).toBeLessThan(3);
  });
});

describe('driving on the road', () => {
  test('in every gear the truck goes as fast as its published ratios say', () => {
    for (const P of TRUCKS.filter(P => !P.belt)) { // a belt has no gears, see tests/seven.test.ts
      const t = run(new Truck(P, asphalt(), 0), {}, 1), R = (P.rearTyre ?? P).R; t.setRange('4H'); let worst = 0;
      // Gas that pushes with some 6% of the weight, or the tyres scrub and hide the gears; a clutch needs some to close
      const cruise = (g: number) => Math.min(0.35, Math.max(!P.clutch ? 0.12 : P.redline < 3000 ? 0.3 : 0.2, 0.06 * P.mass * 9.81 * R / (Math.max(...P.torque.map(q => q[1])) * P.gears[g - 1] * P.final)));
      for (let g = 1; g <= P.gears.length; g++) {
        let n = 0; while (t.gear < g && n++ < 120 * 60) { if (t.shift <= 0 && t.rpm > Math.min(g > 5 ? 2200 : 3000, P.redline * 0.8)) t.askGear(1); t.step(input({ manual: true, gas: 1 })); }
        expect(t.gear, `${P.id} reaches gear ${g}`).toBe(g); run(t, { manual: true, gas: cruise(g) }, 1.2); expect(t.gear).toBe(g);
        const road = t.v / R * P.gears[g - 1] * P.final; worst = Math.max(worst, Math.abs(t.shaft / road - 1));
      }
      say(P.id, P.gears.length, 'gears, largest gap between gearbox and road', (worst * 100).toFixed(2), '%'); expect(worst).toBeLessThan(0.02);
    }
  });

  test('the gearbox refuses a gear that would over-rev the engine', () => {
    const t = run(new Truck(spec('ridge'), asphalt(), 0), { gas: 1 }, 9); let refused = 0;
    for (let i = 0; i < 6; i++) { t.askGear(-1); run(t, { manual: true, gas: 0.6 }, 0.4); refused += t.events.splice(0).filter(e => e.type === 'refuse').length; }
    expect(t.gear).toBeGreaterThan(1);
    expect(refused).toBeGreaterThan(0);
    expect(t.rpm).toBeLessThan(t.sp.redline + 200);
  });

  test('manual holds first gear at the redline, and takes second when asked', () => {
    const t = run(new Truck(spec('ridge'), asphalt(), 0), { manual: true, gas: 1 }, 4);
    expect(t.gear).toBe(1); expect(t.rpm).toBeGreaterThan(5000);
    t.askGear(1); run(t, { manual: true, gas: 0.5 }, 0.5);
    expect(t.gear).toBe(2);
  });

  test('on a steep drop a player who keeps the brake down stays put; the truck does not climb back in reverse', () => {
    for (const P of TRUCKS) { const t = run(new Truck(P, { ...asphalt(), height: s => -s * 0.3 }, 0), {}, 3); expect(t.v).toBeGreaterThan(1); run(t, { brake: 1 }, 6); expect(t.dir).toBe(1); expect(Math.abs(t.v)).toBeLessThan(0.2); run(t, {}, 0.05); run(t, { brake: 1 }, 1); expect(t.dir, 'a new press at a standstill does reverse').toBe(-1); }
  });
  test('holding the brake at a standstill reverses, and gas goes forward again', () => {
    const t = run(new Truck(spec('mesa'), asphalt(), 0), { gas: 0.5 }, 2);
    run(t, { brake: 1 }, 5); expect(t.v).toBeLessThan(-1.5);
    run(t, { gas: 0.6 }, 5); expect(t.v).toBeGreaterThan(1.5);
  });

  test('a player who rolls back down a hill can stop with the brake', () => {
    for (const P of TRUCKS) { const t = run(new Truck(P, { ...asphalt(), height: s => s * 0.3 }, 0), {}, 6); expect(t.v).toBeLessThan(-3); const from = t.v; let fast = 0, slow = -99, time = 0; run(t, { brake: 1 }, 4, (t, now) => { if (slow < -0.3) { fast = Math.min(fast, t.v); slow = Math.max(slow, t.v); time = now; } }); say(P.id, 'rolling back at', fast.toFixed(1), 'm/s, stopped by the brake in', time.toFixed(1), 's'); expect(fast).toBeGreaterThan(from - 0.3); expect(slow).toBeGreaterThan(-0.3); }
  });

  test('the nose lifts under gas and dives under braking', () => {
    const t = run(new Truck(spec('clay'), asphalt(), 0), {}, 2), flat = t.pitch; let up = 0, down = 0;
    run(t, { gas: 1 }, 3, t => { up = Math.max(up, t.pitch - flat); }); run(t, { brake: 1 }, 1, t => { down = Math.min(down, t.pitch - flat); });
    expect(up).toBeGreaterThan(0.015); expect(down).toBeLessThan(-0.02);
  });

  test('a truck left alone on a gentle hill with no pedal stays where it is', () => {
    const t = run(new Truck(spec('atlas'), { ...asphalt(), height: s => s * 0.08 }, 0), {}, 3), s = t.s; run(t, {}, 5);
    expect(Math.abs(t.s - s)).toBeLessThan(0.05);
  });
});
