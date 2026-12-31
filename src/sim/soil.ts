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
import { core, read, write } from './core';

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

// ---------- The formulas themselves are in core/src/soil.rs ----------
const earth = (S: Soil): number => write([S.n, S.kc, S.kphi, S.c, S.tan, S.K, S.floor]);

/** Sinkage of a rigid wheel of diameter D (Bekker). */
export const rigid = (S: Soil, b: number, D: number, N: number): number => { earth(S); return core.soil_rigid(b, D, N); };
/** A soft tyre lies flat and spreads its load, so it sinks less and has more ground to push on. It never presses harder than its air and side walls allow. */
export function sink(S: Soil, T: Print, N: number, i: number, depth: number): Sink { earth(S); core.soil_sink(T.b, T.R, T.p, N, i, depth); return { rest: read(16), depth: read(17), length: read(18), carried: read(19) }; }
/** Force it takes to press the rut from `from` down to `to`, N. A tyre that follows in the rut of another has little left to press. */
export const drag = (S: Soil, b: number, from: number, to: number): number => { earth(S); return core.soil_drag(b, from, to); };
/** The most push the ground gives after the tread has sheared it by `j` metres, N. */
export const push = (S: Soil, T: Print, N: number, at: Sink, j: number): number => { earth(S); return core.soil_push(T.b, T.R, T.p, N, at.length, at.carried, j); };
