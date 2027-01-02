// The trucks as data. Every number comes from trucks.json, which came with the specification, or from own-trucks.json, the trucks added
// since; this file only works out what follows from them.
import raw from '../data/trucks.json';
import own from '../data/own-trucks.json';
import housings from '../data/housings.json';
import rules from '../data/rules.json';

export type Range = '2H' | '4H' | '4L';
export interface AxleData { ifs?: boolean; m: number; I: number; base: number; spring: number; bump: number; rebound: number; up: number; down: number; stop: number; sway: number; shaft: number; blow: number;
  /** The spring is a column of nitrogen this high at rest, m. */ gas?: number }
export interface TyreData { size: string; foot: number; od: number; rim: number; road: number; trail: number; floor: number; asphalt: number; bead?: boolean;
  /** Size class in inches, where makers round the real diameter. */ inch?: number;
  /** What the tread is good at, against an ordinary tyre: 1 is the same grip. */ tread?: Tread;
  /** Snow chains, worn on the frozen pass: their grip on packed snow and on ice, against an ordinary tyre. */ chains?: number[] }
export interface Tread { dirt: number; mud: number; rock: number; snow: number; ice: number; /** Dry sand, where that differs from dirt. */ sand?: number }
/** The wheels of one axle. */
export interface WheelData { R: number; axleY: number; tyre: TyreData; feel?: number[]; tyreC: number; wheelI: number; bristle: number; bristleC: number; relax: number;
  /** Load the tyre is made for, N. Without it 5,000, a car's. */ bears?: number }
export interface TruckData {
  id: string; basedOn?: string; name: string; kind?: string;
  mass: number; sprung: number; I: number[]; Lf: number; Lr: number; cg: number; axleY: number; track: number; R: number; tilt: number; cda: number;
  front: AxleData; rear: AxleData; tyre: TyreData; feel?: number[];
  tyreC: number; wheelI: number; bristle: number; bristleC: number; relax: number; bears?: number;
  /** Other wheels at the back. Without it all four are the same. */
  rearTyre?: WheelData;
  /** Friction clutch instead of a converter: Nm it carries, rpm where it bites and where it holds fully. */
  clutch?: number[];
  /** Belt drive instead of gears: tallest ratio (the lowest is the one entry of `gears`), rpm with the pedal up and on full gas. */
  belt?: number[];
  /** Drag of the engine and hold of the parked brakes, against an ordinary truck. */
  drag?: number; park?: number;
  /** Heat that gearbox oil, clutch or belt can take, against an ordinary truck. */
  cool?: number;
  /** Axles without a differential, or with one that is always locked. */
  spool?: string;
  idle: number; redline: number; engineI: number; firing: number; turbo: number; stall: number; launch?: number; lockup: boolean;
  torque: number[][]; gears: number[]; reverse: number; final: number; low: number; shiftTime: number; shiftCut?: number;
  modes: Range[]; lowBelow: number; lowTime: number; centre?: number; lockers: string[]; lockLow: boolean;
  swayOff: boolean; atrac: boolean; gradeHold?: boolean; portal?: number; brakes: number[];
  half: number[]; paints?: string[]; hull?: number[][];
  /** Gold, silver and bronze of the race, s. Ours are in rules.json and win over those that came with the specification. */
  medals2D?: number[];
  /** Tail lamps, in the axes of the hull, where they are not at the very end of the picture. */
  lamps?: number[];
}
/** The round housing in the middle of a live axle: metres right of the middle, radius, above the wheel centre. */
export interface Housing { x: number; r: number; up: number }
/** A truck with everything the simulation derives from its data. */
export interface TruckSpec extends TruckData {
  /** Frame's own balance point: distances to the axles and height. */
  LfS: number; LrS: number; cgS: number; back: number;
  restF: number; restR: number; Ipitch: number; Iroll: number;
  housing: (Housing | null)[];
}
export interface WheelSpec extends WheelData {
  /** Side wall height, m. */
  wall: number;
  /** Where the tread feels the ground, metres from the wheel centre. */
  touch: number[];
  /** Its pressure against the one the driver chose. */
  air: number;
}

export const G = 9.81;

/** Engine torque at full gas: straight lines between the points of the data. For the card in the garage; the engine itself has its own in core/src/spec.rs. */
export function torqueAt(points: number[][], rpm: number): number {
  if (rpm <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (rpm <= points[i][0]) { const [a, x] = points[i - 1], [b, y] = points[i]; return x + (y - x) * (rpm - a) / (b - a); }
  return 0;
}

const housingOf = (id: string, end: 'front' | 'rear'): Housing | null => (housings as unknown as Record<string, Partial<Record<'front' | 'rear', Housing>>>)[id]?.[end] ?? null;

const wheel = (w: WheelData, road: number): WheelSpec => ({ ...w, wall: (w.tyre.od - w.tyre.rim) / 2000, touch: w.feel ?? [-0.84, -0.5, 0, 0.5, 0.84].map(k => k * w.R), air: w.tyre.road / road });
/** The wheels of the front and of the rear axle. */
export const wheelsOf = (v: TruckData): [WheelSpec, WheelSpec] => [wheel(v, v.tyre.road), wheel(v.rearTyre ?? v, v.tyre.road)];
/** The best a vehicle has for a place that asks for `need`: 4H where there is no low range, 2H where only the rear wheels drive. */
export const fit = (modes: Range[], need: Range): Range => modes.includes(need) ? need : modes.includes('4H') ? '4H' : modes[0];

/** What the lever calls a range. Where it has only one stop there is nothing to choose, so it says which wheels drive. */
export type Stop = Range | 'RWD' | '4x4';
export const stop = (modes: Range[], r: Range): Stop => modes.length > 1 ? r : r === '2H' ? 'RWD' : '4x4';

export function derive(v: TruckData): TruckSpec {
  const f = v.front, r = v.rear, L = v.Lf + v.Lr, back = (f.m * v.Lf - r.m * v.Lr) / v.sprung;
  return {
    ...v, medals2D: (rules.medals as Record<string, number[]>)[v.id] ?? v.medals2D, back, LfS: v.Lf + back, LrS: v.Lr - back,
    cgS: (v.mass * v.cg - (f.m + r.m) * v.axleY - r.m * ((v.rearTyre?.axleY ?? v.axleY) - v.axleY)) / v.sprung,
    restF: (v.mass * v.Lr / L - f.m) * G / 2 / f.spring,
    restR: (v.mass * v.Lf / L - r.m) * G / 2 / r.spring,
    Ipitch: Math.max(v.I[0] - f.m * v.Lf ** 2 - r.m * v.Lr ** 2, 0.55 * v.I[0]),
    Iroll: Math.max(v.I[2] - f.I - r.I, 0.55 * v.I[2]),
    housing: [f.ifs ? null : housingOf(v.id, 'front'), r.ifs ? null : housingOf(v.id, 'rear')]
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
