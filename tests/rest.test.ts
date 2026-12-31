import { describe, expect, test } from 'vitest';
import { asphalt, DEG, energy, input, pad, run, say, spec, Truck, TRUCKS, weight, stiffness } from './kit';
import { G, torqueAt } from '../src/sim/trucks';

describe('a truck at rest', () => {
  test('every parked truck carries exactly its own weight on four tyres, level and calm', () => {
    for (const P of [...TRUCKS, spec('atlasStock'), spec('mesaStock')]) {
      const t = run(new Truck(P, asphalt(), 0), {}, 5), share = weight(t) / (P.mass * G); let shake = 0;
      run(t, {}, 1, t => { shake = Math.max(shake, Math.hypot(t.vs, t.vy), Math.abs(weight(t) / (P.mass * G) - share)); });
      say(P.id, 'load/weight', share.toFixed(4), 'pitch', (t.pitch * DEG).toFixed(2), 'deg, shake', shake.toFixed(4), 'ride', t.axles.map(a => (a.d * 1000).toFixed(1)).join(' '), 'mm');
      expect(Math.abs(share - 1)).toBeLessThan(0.01);
      expect(t.wheels.every(w => w.on)).toBe(true);
      expect(Math.abs(t.pitch)).toBeLessThan(0.02); expect(Math.abs(t.roll)).toBeLessThan(0.01); // the idling engine leans a truck on live axles by a third of a degree
      expect(shake).toBeLessThan(0.005);
      for (const a of t.axles) expect(Math.abs(a.d)).toBeLessThan(0.01);
    }
  });

  test('a real crawler on a scale: Mesa puts 54.3% of its weight on the front axle', () => {
    const t = run(new Truck(spec('mesa'), asphalt(), 0), {}, 5), f = (t.wheels[0].load + t.wheels[1].load) / weight(t) * 100;
    say('Mesa front share', f.toFixed(2), '%');
    expect(Math.abs(f - 54.3)).toBeLessThan(0.6);
  });

  test('a player who lets Mesa down from 30 to 10 psi sees it sit 31 mm lower', () => {
    const P = spec('mesa'), h = (psi: number) => { const t = new Truck(P, asphalt(), 0); t.setPressure(psi); return run(t, {}, 5).y; }, low = (h(30) - h(10)) * 1000;
    say('Mesa sits lower by', low.toFixed(1), 'mm');
    expect(Math.abs(low - 31)).toBeLessThan(3);
for (const psi of [30, 10]) { const t = new Truck(P, asphalt(), 0); t.setPressure(psi); run(t, {}, 5); for (const w of t.wheels) expect(w.load / w.pen / stiffness(P.tyre, psi), 'the tyre is as stiff as the published formula says').toBeCloseTo(1, 1); }
  });

  test('the card in the garage reads the torque curve between its points, and nothing beyond the last', () => {
    const P = spec('ridge').torque, [a, x] = P[0], [b, y] = P[1]; expect(torqueAt(P, a - 100)).toBe(x); expect(torqueAt(P, (a + b) / 2)).toBeCloseTo((x + y) / 2, 9); expect(torqueAt(P, P.at(-1)![0] + 1)).toBe(0);
  });

  test('a truck let go in a dish-shaped valley only settles: it never makes energy', () => {
    for (const P of TRUCKS) {
      const t = new Truck(P, pad((s, l) => 0.02 * ((s - 6) ** 2 + l * l), () => 1), 0), neutral = input({ brake: 1e-6 });
      t.changing = 999; run(t, neutral, 0.7);
      let low = energy(t), gain = 0, far = 0;
      for (let i = 0; i < 120 * 14; i++) { t.changing = 999; t.step(neutral); far = Math.max(far, t.s); if (i % 30 === 29) { const e = energy(t); gain = Math.max(gain, e - low); low = Math.min(low, e); } }
      const total = P.mass * G * 0.72;
      say(P.id, 'largest gain', gain.toFixed(0), 'J of', total.toFixed(0), `(${(gain / total * 100).toFixed(2)}%)`, 'rolled to', far.toFixed(1), 'm');
      expect(far).toBeGreaterThan(6); // it really rolled through the bottom
      expect(gain).toBeLessThan(0.02 * total);
    }
  });

  test('a block under one front wheel tilts the axle, and the body follows by less than the block alone would tilt it', () => {
    const block = pad((s, l) => s > 0 && l > 0 ? 0.15 : 0, () => 1);
    const ridge = run(new Truck(spec('ridge'), block, 0), { hand: true }, 4), mesa = run(new Truck(spec('mesa'), block, 0), { hand: true }, 4);
    say('axle tilt Ridge', (ridge.axles[0].t * DEG).toFixed(1), 'Mesa', (mesa.axles[0].t * DEG).toFixed(1), 'deg; body roll', (ridge.roll * DEG).toFixed(1), (mesa.roll * DEG).toFixed(1));
    expect(mesa.axles[0].t).toBeGreaterThan(0.02);
    for (const t of [ridge, mesa]) { expect(t.roll).toBeGreaterThan(0.005); expect(t.roll).toBeLessThan(Math.atan(0.15 / (2 * t.sp.track))); }
    expect(ridge.sp.front.I).toBeCloseTo(ridge.sp.front.m * ridge.sp.track ** 2, 1);
  });
});
