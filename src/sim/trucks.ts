// The trucks as data. Every number comes from trucks.json, which came with the specification, or from own-trucks.json, the trucks added
// since; this file only works out what follows from them.
import raw from '../data/trucks.json';
import own from '../data/own-trucks.json';
import housings from '../data/housings.json';

export type Range = '2H' | '4H' | '4L';
export interface AxleData { ifs?: boolean; m: number; I: number; base: number; spring: number; bump: number; rebound: number; up: number; down: number; stop: number; sway: number; shaft: number; blow: number }
export interface TyreData { size: string; foot: number; od: number; rim: number; road: number; trail: number; floor: number; asphalt: number; bead?: boolean;
  /** Size class in inches, where makers round the real diameter. */ inch?: number;
  /** What the tread is good at, against an ordinary tyre: 1 is the same grip. */ tread?: Tread }
export interface Tread { dirt: number; mud: number; rock: number; snow: number; ice: number }
/** Springs, dampers and arms as they are seen. Each pair is front, rear. Coil and shock: [ahead of the axle, above the wheel centre] below, [ahead of the axle, height from the zero of `cg`] above.
 * Arms: [above the wheel centre, how far towards the middle of the truck, height] of the end on the frame. */
export interface Rods { coilover?: boolean; coil: number[][]; shock: number[][]; lower: number[][]; upper: number[][] }
export interface TruckData {
  id: string; basedOn?: string; name: string; kind?: string;
  mass: number; sprung: number; I: number[]; Lf: number; Lr: number; cg: number; axleY: number; track: number; R: number; tilt: number; cda: number;
  front: AxleData; rear: AxleData; tyre: TyreData; feel?: number[];
  tyreC: number; wheelI: number; bristle: number; bristleC: number; relax: number;
  idle: number; redline: number; engineI: number; firing: number; turbo: number; stall: number; launch?: number; lockup: boolean;
  torque: number[][]; gears: number[]; reverse: number; final: number; low: number; shiftTime: number; shiftCut?: number;
  modes: Range[]; lowBelow: number; lowTime: number; centre?: number; lockers: string[]; lockLow: boolean;
  swayOff: boolean; atrac: boolean; gradeHold?: boolean; portal?: number; brakes: number[];
  half: number[]; paints?: string[]; medals2D?: number[]; hull?: number[][];
  /** Tail lamps, in the axes of the hull, where they are not at the very end of the picture. */
  lamps?: number[]; rods?: Rods;
}
/** The round housing in the middle of a live axle: metres right of the middle, radius, above the wheel centre. */
export interface Housing { x: number; r: number; up: number }
/** A truck with everything the simulation derives from its data. */
export interface TruckSpec extends TruckData {
  /** Frame's own balance point: distances to the axles and height. */
  LfS: number; LrS: number; cgS: number; back: number;
  restF: number; restR: number; Ipitch: number; Iroll: number;
  housing: (Housing | null)[];
  /** Side wall height, m. */
  wall: number;
  /** Where the tread feels the ground, metres from the wheel centre. */
  touch: number[];
}

export const G = 9.81;

/** Vertical stiffness of a radial tyre from its size and pressure (Rhyne, 2005), N/m. */
export const stiffness = (t: { foot: number; od: number }, psi: number): number => (0.00028 * psi * 6.895 * Math.sqrt(t.foot * t.od) + 3.45) * 9806.65;

/** Engine torque at full gas: straight lines between the points of the data. */
export function torqueAt(points: number[][], rpm: number): number {
  if (rpm <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (rpm <= points[i][0]) { const [a, x] = points[i - 1], [b, y] = points[i]; return x + (y - x) * (rpm - a) / (b - a); }
  return 0;
}

const housingOf = (id: string, end: 'front' | 'rear'): Housing | null => (housings as unknown as Record<string, Partial<Record<'front' | 'rear', Housing>>>)[id]?.[end] ?? null;

export function derive(v: TruckData): TruckSpec {
  const f = v.front, r = v.rear, L = v.Lf + v.Lr, back = (f.m * v.Lf - r.m * v.Lr) / v.sprung;
  return {
    ...v, back, LfS: v.Lf + back, LrS: v.Lr - back,
    cgS: (v.mass * v.cg - (f.m + r.m) * v.axleY) / v.sprung,
    restF: (v.mass * v.Lr / L - f.m) * G / 2 / f.spring,
    restR: (v.mass * v.Lf / L - r.m) * G / 2 / r.spring,
    Ipitch: Math.max(v.I[0] - f.m * v.Lf ** 2 - r.m * v.Lr ** 2, 0.55 * v.I[0]),
    Iroll: Math.max(v.I[2] - f.I - r.I, 0.55 * v.I[2]),
    housing: [f.ifs ? null : housingOf(v.id, 'front'), r.ifs ? null : housingOf(v.id, 'rear')],
    wall: (v.tyre.od - v.tyre.rim) / 2000,
    touch: v.feel ?? [-0.84, -0.5, 0, 0.5, 0.84].map(k => k * v.R)
  };
}

const list = [...raw, ...own] as unknown as TruckData[]; // new trucks go to the end, so what a player saved still names the same truck
const byId = (id: string): TruckData => {
  const v = list.find(t => t.id === id);
  if (!v) throw new Error(`No truck called ${id}`);
  if (!v.basedOn) return v;
  const { portal, hull, kind, paints, medals2D, ...rest } = byId(v.basedOn); void portal; void hull; void kind; void paints; void medals2D;
  return { ...rest, ...v };
};

export const spec = (id: string): TruckSpec => derive(byId(id));
/** The trucks a player can choose. */
export const TRUCKS: TruckSpec[] = list.filter(t => !t.basedOn).map(derive);
