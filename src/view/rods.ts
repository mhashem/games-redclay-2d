// Where the ends of springs, dampers and arms are, as the bodywork sees them: metres ahead of the balance point of the frame, and above it.
import type { TruckSpec } from '../sim/trucks';
export type Point = [number, number];
export type Bar = [low: Point, high: Point];

/** `a`: 0 front, 1 rear; `d`: how far the axle has moved up from rest. */
export function rods(P: TruckSpec, a: number, d: number): { coil: Bar; shock: Bar; lower: Bar; upper: Bar } {
  const R = P.rods!, x = a ? -P.LrS : P.LfS, hub = P.axleY - P.cgS + d, inward = a ? 1 : -1;
  const strut = ([dx, up, tx, top]: number[]): Bar => [[x + dx, hub + up], [x + tx, top - P.cgS]], arm = ([up, far, y]: number[]): Bar => [[x, hub + up], [x + inward * far, y - P.cgS]];
  return { coil: strut(R.coil[a]), shock: strut(R.shock[a]), lower: arm(R.lower[a]), upper: arm(R.upper[a]) };
}
