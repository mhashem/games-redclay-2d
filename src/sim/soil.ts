// Soft ground under a tyre: how deep it sinks, how hard the soil holds it back and how much push the soil can take.
//
//   Sinkage     Bekker:            pressure = (kc / b + kphi) * depth^n
//   Flat tyre   Schmid:            a tyre squashed by f and sunk by z rolls like a rigid wheel with a larger circle
//   Drag        Bekker:            the work of pressing the rut, per metre
//   Push        Mohr-Coulomb:      cohesion * area + load * tan(phi) is the most the soil can take
//               Janosi-Hanamoto:   it gives that only once it has been sheared some way, K
//   Digging     Lyasko:            a tyre that slips sinks (1 + i) / (1 - i / 2) times as deep
//
// `docs/NUMBERS.md` says where the soils come from. SI units: N, m, Pa.
import { clamp } from './course2d.js';

export interface Soil {
  /** How the soil hardens with depth, and its two stiffnesses, N/m^(n+1) and N/m^(n+2). */
  n: number; kc: number; kphi: number;
  /** Cohesion (Pa), inner friction as tan(phi), and the shear way after which it pushes back fully, m. */
  c: number; tan: number; K: number;
  /** Grip of the firm ground below the soft layer. */
  floor: number;
}
const soil = (n: number, kc: number, kphi: number, c: number, phi: number, K: number, floor: number): Soil => ({ n, kc: kc * 1000, kphi: kphi * 1000, c: c * 1000, tan: Math.tan(phi * Math.PI / 180), K, floor });

export const SOILS = {
  /** Dry sand. */ sand: soil(1.1, 0.9, 1523.4, 1.0, 30, 0.025, 0.60),
  /** Wet clay, 32% water. */ mud: soil(0.15, 1.5, 120, 13.8, 11, 0.01, 0.45),
  /** The bog: heavy clay, 40% water. It carries a load spread wide enough and gives way under anything more. */ bog: soil(0.11, 1.84, 103, 20.7, 6, 0.01, 0.45),
  /** Fresh snow. */ snow: soil(1.6, 4.4, 196.7, 1.0, 19.7, 0.04, 0.35)
} as const;

/** What lies on the road at one place: which soil, how thick, and how much of the tyre's track it covers (0 to 1). */
export interface Bed { soil: Soil; depth: number; share: number }

/** The tyre as the soil meets it: width of the tread and radius (m), and the pressure it puts on a hard road, from its air and its side walls (Pa). */
export interface Print { b: number; R: number; p: number }

export interface Sink {
  /** Depth under a tyre that only rolls, and under one that slips by `i`, both no deeper than the soft layer. */
  rest: number; depth: number;
  /** Length of the patch, m. */
  length: number;
  /** Part of the load that the soft soil carries; the rest stands on the firm ground below. */
  carried: number;
}

/** Sinkage of a rigid wheel of diameter D (Bekker). */
export const rigid = (S: Soil, b: number, D: number, N: number): number => (3 * N / (b * (3 - S.n) * (S.kc / b + S.kphi) * Math.sqrt(D))) ** (2 / (2 * S.n + 1));

/** A soft tyre lies flat and spreads its load, so it sinks less and has more ground to push on. It never presses harder than its air and side walls allow. */
export function sink(S: Soil, T: Print, N: number, i: number, depth: number): Sink {
  // squashed as far as it takes to stand on a hard road with a patch of load / pressure
  const D = 2 * T.R, f0 = (N / (T.p * T.b) / 2) ** 2 / D, most = (T.p / (S.kc / T.b + S.kphi)) ** (1 / S.n); let z = rigid(S, T.b, D, N), wide = D;
  for (let q = 0; q < 6; q++) { const f = f0 / Math.max(z, 1e-4); wide = D * (Math.sqrt(1 + f) + Math.sqrt(f)) ** 2; z = (z + rigid(S, T.b, wide, N)) / 2; }
  z = Math.min(z, most); const slip = clamp(Math.abs(i), 0, 0.98), dug = z * (1 + slip) / (1 - slip / 2);
  return { rest: Math.min(z, depth), depth: Math.min(dug, depth), length: Math.min(T.R * 1.2, Math.sqrt(wide * Math.min(z, depth))), carried: dug > depth ? (depth / dug) ** S.n : 1 };
}

/** Force it takes to press the rut from `from` down to `to`, N. A tyre that follows in the rut of another has little left to press. */
export function drag(S: Soil, b: number, from: number, to: number): number {
  return to <= from ? 0 : b * (S.kc / b + S.kphi) * (to ** (S.n + 1) - Math.max(0, from) ** (S.n + 1)) / (S.n + 1);
}

/** The most push the ground gives after the tread has sheared it by `j` metres, N. */
export function push(S: Soil, T: Print, N: number, at: Sink, j: number): number {
  const x = Math.abs(j) / S.K, sheared = x < 1e-4 ? x / 2 : 1 - (1 - Math.exp(-x)) / x;
  return (S.c * T.b * at.length * at.carried + N * at.carried * S.tan) * sheared + N * (1 - at.carried) * S.floor;
}
