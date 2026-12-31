// Tools shared by the physics tests: endless test surfaces and a stopwatch.
import { STEP, Truck, type Input } from '../src/sim/truck';
import type { Surface } from '../src/sim/ground';
import { G, spec, TRUCKS } from '../src/sim/trucks';

export { TRUCKS, spec, STEP, Truck };
/** Vertical stiffness of a radial tyre from its size and pressure (Rhyne, 2005), N/m. */
export const stiffness = (t: { foot: number; od: number }, psi: number): number => (0.00028 * psi * 6.895 * Math.sqrt(t.foot * t.od) + 3.45) * 9806.65;
export const DEG = 180 / Math.PI, MPH = 2.23694;
export const NONE: Input = { gas: 0, brake: 0 };
export const input = (o: Partial<Input> = {}): Input => ({ ...NONE, ...o });

/** An endless surface of any shape. `mu` is grip measured in dry asphalt; without it the ground is packed clay. */
export function pad(height: (s: number, l: number) => number = () => 0, mu?: (s: number, l: number) => number, rock = false): Surface {
  return { height, stone: () => rock ? 1 : 0, wet: () => 0, grip: () => 1, print: () => 0, press: () => { }, water: () => -Infinity, pad: mu };
}
export const asphalt = (): Surface => pad(undefined, () => 1);

export function run(t: Truck, inp: Partial<Input> | ((t: Truck) => Partial<Input>), seconds: number, each?: (t: Truck, time: number) => void): Truck {
  for (let i = 0; i < Math.round(seconds / STEP); i++) { t.step(input(typeof inp === 'function' ? inp(t) : inp)); each?.(t, i * STEP); }
  return t;
}
export const weight = (t: Truck): number => t.wheels.reduce((a, w) => a + w.load, 0);

/** Everything the truck holds: movement, height, and what its springs and tyres store. */
export function energy(t: Truck): number {
  const P = t.sp; let e = 0.5 * P.sprung * (t.vs ** 2 + t.vy ** 2) + P.sprung * G * t.y + 0.5 * P.Ipitch * t.wp ** 2 + 0.5 * P.Iroll * t.wr ** 2;
  for (let a = 0; a < 2; a++) {
    const S = a ? P.rear : P.front, A = t.axles[a], y = (t.wheels[a * 2].y + t.wheels[a * 2 + 1].y) / 2, h = P.cgS - P.axleY - A.d, x = a ? -P.LrS : P.LfS;
    e += 0.5 * S.m * ((t.v + t.wp * h) ** 2 + (t.vy * Math.cos(t.pitch) - t.vs * Math.sin(t.pitch) + t.wp * x + A.v) ** 2) + 0.5 * S.I * (t.wr + A.w) ** 2 + S.m * G * y;
    for (const k of [-1, 1]) {
      const d = A.d + k * S.base * A.t, full = Math.max(0, (a ? P.restR : P.restF) + d);
      e += 0.5 * S.spring * full ** 2 + 0.5 * S.stop * Math.max(0, d - S.up) ** 2 + 0.3 * S.stop * Math.max(0, -d - S.down) ** 2;
    }
    e += 0.25 * S.sway * A.t ** 2 * 2;
  }
  const K = stiffness(P.tyre, t.psi);
  return e + t.wheels.reduce((s, w) => s + 0.5 * P.wheelI * w.om ** 2 + (w.on ? 0.5 * K * w.pen ** 2 : 0), 0);
}
export const say = (...a: unknown[]): void => console.log(...a);
