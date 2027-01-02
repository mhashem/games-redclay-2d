// The 4x4 as the game sees it. The machine itself is in core/src/truck.rs: what is read and set here are its own numbers, in its own memory.
import { clamp } from './course2d.js';
import { AXLE, END, FRAME, TYRE, WHEEL, WHOLE, core, freeWith, fresh, groundOf, mem, numbers, pair, write } from './core';
import type { Surface } from './ground';
import { outline } from './hull';
import type { Loose } from './loose';
import { wheelsOf, type AxleData, type Range, type TruckSpec, type WheelSpec } from './trucks';

/** One step of the game, and the slices the physics cuts it into. */
export const STEP = 1 / 120, SLICES = 2;
export const LINE_MAX = 1.2;
/** The speed at which water begins to splash, m/s. */
export const SPLASHES = core.splashes();
export const CRAWL = [0.45, 0.8, 1.3];

export interface Input {
  /** Right pedal and left pedal, 0 to 1. The brake selects reverse at a standstill and is then the gas. */
  gas: number; brake: number; hand?: boolean;
  /** Wanted place across the road (m), or a push to one side (-1 to 1). */
  line?: number; steer?: number;
  /** Steps of locking, 0 = open. */
  locks?: number;
  manual?: boolean;
  /** Crawl control: 0 off, 1 to 3. */
  crawl?: number;
}
export type TruckEvent = { type: 'up' | 'down' | 'range' | 'refuse' | 'rolled' } | { type: 'hit' | 'land' | 'splash'; v: number } | { type: 'break'; axle: number; why: 'blow' | 'twist' };

export interface Wheel {
  om: number; spin: number; z: number; load: number; slip: number; on: boolean;
  /** How far the tyre is squashed, m. */
  pen: number;
  s: number; y: number; l: number;
  /** How far the tread has sheared soft soil, m. */
  shear: number;
  /** How far soft soil gives way before this tyre. */
  settle: number;
  /** Depth of the rut under it, wetness, on rock, in water. */
  sunk: number; wet: number; rock: number; water: boolean; drive: number;
  /** Slope of the ground along the road where the tyre touches. */
  slope: number;
}
export interface Axle { d: number; v: number; t: number; w: number }

/** `of` keeps the truck over there alive as long as anybody holds a part of it here. */
class Numbers { constructor(readonly at: number, readonly of: object) { } }
class WheelNumbers extends Numbers { } numbers(WheelNumbers, WHEEL, ['on', 'water']);
class AxleNumbers extends Numbers { } numbers(AxleNumbers, AXLE);

const RANGES: Range[] = ['2H', '4H', '4L'];
/** Where the parts of the state begin, counted in numbers. The same order as `State` in core/src/state.rs. */
const PAIRS = FRAME.length, AXLES = PAIRS + 12, WHEELS = AXLES + 2 * AXLE.length, EVENTS = WHEELS + 4 * WHEEL.length;

/** The truck's data in the order the other side reads it. */
function list(P: TruckSpec): number[] {
  const W = wheelsOf(P), locks = (v: string) => (v.includes('F') ? 1 : 0) + (v.includes('R') ? 2 : 0), whole: Record<string, number | boolean> = {
    mass: P.mass, sprung: P.sprung, i_pitch: P.Ipitch, i_roll: P.Iroll, lf: P.Lf, lr: P.Lr, lf_s: P.LfS, lr_s: P.LrS, cg_s: P.cgS, track: P.track, tilt: P.tilt, cda: P.cda,
    idle: P.idle, redline: P.redline, engine_i: P.engineI, engine_drag: P.drag ?? 1, clutch: P.clutch?.[0] ?? 0, bite: P.clutch?.[1] ?? 0, grab: P.clutch?.[2] ?? 0, belt: P.belt?.[0] ?? 0, belt_slow: P.belt?.[1] ?? 0, belt_fast: P.belt?.[2] ?? 0, spool: locks(P.spool ?? ''), park: P.park ?? 1, cool: P.cool ?? 1, turbo: P.turbo, stall: P.stall, launch: P.launch ?? 1, shift_cut: P.shiftCut ?? 0.2, lockup: P.lockup,
    reverse: P.reverse, last: P.final, low: P.low, shift_time: P.shiftTime, centre: P.centre ?? 0, lock_low: P.lockLow, sway_off: P.swayOff, atrac: P.atrac, grade_hold: !!P.gradeHold
  }, ends = [P.front, P.rear].map((S: AxleData, a) => { const H = P.housing[a]; return { ifs: !!S.ifs, m: S.m, i: S.I, base: S.base, spring: S.spring, bump: S.bump, rebound: S.rebound, up: S.up, down: S.down, stop: S.stop, sway: S.sway, shaft: S.shaft, blow: S.blow, rest: a ? P.restR : P.restF, brakes: P.brakes[a], housing: !!H, house_x: H?.x ?? 0, house_r: H?.r ?? 0, house_up: H?.up ?? 0, gas: S.gas ?? 0 } as Record<string, number | boolean>; }),
    tyre = (W: WheelSpec): Record<string, number | boolean> => { const T = W.tyre.tread; return { r: W.R, axle_y: W.axleY, wall: W.wall, tyre_c: W.tyreC, wheel_i: W.wheelI, bristle: W.bristle, bristle_c: W.bristleC, relax: W.relax, bears: W.bears ?? 5000, foot: W.tyre.foot, od: W.tyre.od, air: W.air, asphalt: W.tyre.asphalt,
      tread: !!T, tread_dirt: T?.dirt ?? 1, tread_mud: T?.mud ?? 1, tread_sand: T?.sand ?? T?.dirt ?? 1, tread_rock: T?.rock ?? 1, tread_snow: W.tyre.chains?.[0] ?? T?.snow ?? 1, tread_ice: W.tyre.chains?.[1] ?? T?.ice ?? 1 }; };
  const pick = (names: string[], from: Record<string, number | boolean>) => names.map(n => { if (!(n in from)) throw new Error(`The physics wants a number the truck does not have: ${n}`); return Number(from[n]); }), many = <T>(l: T[], one: (v: T) => number[]) => [l.length, ...l.flatMap(one)];
  return [...pick(WHOLE, whole), ...ends.flatMap(e => pick(END, e)), ...W.flatMap(w => pick(TYRE, tyre(w))), ...many(P.torque, v => v), ...many(P.gears, v => [v]), ...many(P.lockers, v => [locks(v)]), ...W.flatMap(w => many(w.touch, v => [v])), ...many(outline(P), strip => many(strip, b => [b.x, b.z, b.w, b.nx, b.nz]))];
}

/** All the numbers of the frame and the drivetrain. What each one means is written in core/src/state.rs. */
export interface Truck {
  s: number; y: number; vs: number; vy: number; pitch: number; roll: number; wp: number; wr: number; line: number; slide: number; v: number;
  low: boolean; changing: number; shaft: number; gear: number; dir: number; backing: boolean; shift: number; sinceShift: number; blip: boolean; ask: number; manual: boolean;
  eng: number; rpm: number; boost: number; oil: number; gas: number; stop: number; ped: number; load: number; tc: number;
  locks: number; centreLock: boolean; barOpen: boolean; psi: number; wear: boolean;
  slip: number; scrape: number; belly: number; down: number; air: number; wading: number; hurt: number; planar: boolean; belt: number;
}
export class Truck {
  private readonly own: number; readonly at: number; private on: number; private onLoose = 0; private with: Loose | null = null; private under: Surface;
  readonly axles: Axle[]; readonly wheels: Wheel[];
  /** Front and rear axle under load: smoothed twist and blow, the gauge, the worst so far, health, snapped or not. */
  private readonly pairs: { twist: number[]; blow: number[]; strain: number[]; peak: number[]; health: number[]; broken: boolean[] };
  events: TruckEvent[] = [];

  constructor(readonly sp: TruckSpec, ground: Surface, s: number) {
    this.under = ground; this.on = groundOf(ground); const own = this.own = fresh(core.truck_new(write(list(sp)), this.on, s, RANGES.indexOf(sp.modes.includes('4H') ? '4H' : sp.modes[0]), sp.tyre.road)); freeWith(this, () => core.truck_free(own));
    const at = this.at = core.truck_state(own) / 8, p = (k: number) => pair<number>(at + PAIRS + 2 * k);
    this.pairs = { twist: p(0), blow: p(1), strain: p(2), peak: p(3), health: p(4), broken: pair<boolean>(at + PAIRS + 10, true) };
    this.axles = [0, 1].map(a => new AxleNumbers(at + AXLES + a * AXLE.length, this) as unknown as Axle); this.wheels = [0, 1, 2, 3].map(i => new WheelNumbers(at + WHEELS + i * WHEEL.length, this) as unknown as Wheel);
  }
  get twist(): number[] { return this.pairs.twist; } get blow(): number[] { return this.pairs.blow; } get strain(): number[] { return this.pairs.strain; } get peak(): number[] { return this.pairs.peak; }
  get health(): number[] { return this.pairs.health; } set health(v: number[]) { [this.pairs.health[0], this.pairs.health[1]] = v; }
  get broken(): boolean[] { return this.pairs.broken; } set broken(v: boolean[]) { [this.pairs.broken[0], this.pairs.broken[1]] = v; }
  get range(): Range { return RANGES[mem[this.at + RANGE]]; } set range(r: Range) { mem[this.at + RANGE] = RANGES.indexOf(r); }
  get nextRange(): Range | null { return RANGES[mem[this.at + NEXT]] ?? null; } set nextRange(r: Range | null) { mem[this.at + NEXT] = r ? RANGES.indexOf(r) : -1; }
  get ground(): Surface { return this.under; } set ground(g: Surface) { this.under = g; this.on = groundOf(g); }
  /** Stones and branches that the tyres can press on. */
  get loose(): Loose | null { return this.with; } set loose(o: Loose | null) { this.with = o; this.onLoose = o?.handle ?? 0; }

  /** Stand the truck on the highest ground under its wheels, at rest. */
  place(s: number, line = 0): void { core.truck_place(this.own, this.on, s, line); }
  repair(): void { this.health = [1, 1]; this.broken = [false, false]; }

  // ---------- The driver's switches ----------

  /** Ask for 2H, 4H or 4L. Returns why not, or ''. */
  setRange(r: Range): '' | 'slow' | 'none' | 'wait' {
    const P = this.sp;
    if (r === this.range) { this.nextRange = null; this.changing = 0; return ''; } // changed your mind: stay where you are
    if (!P.modes.includes(r)) return 'none';
    if (this.changing > 0) return r === this.nextRange ? '' : 'wait';
    const low = r === '4L' || this.range === '4L';
    if (Math.abs(this.v) > (low ? P.lowBelow : 27)) return 'slow';
    this.nextRange = r; this.changing = low ? P.lowTime : 0.15;
    return '';
  }
  /** Tyre pressure, standing still only, never below what the rim holds. */
  setPressure(psi: number): '' | 'slow' {
    if (Math.abs(this.v) > 0.6) return 'slow';
    this.psi = clamp(psi, this.sp.tyre.floor, this.sp.tyre.road);
    return '';
  }
  /** The grip a tyre of this truck finds at a place. */
  mu(s: number, l = 0): number { return core.truck_mu(this.own, this.on, s, l); }
  askGear(way: 1 | -1): void { this.ask = way; }

  /** One step of 1/120 s. */
  step(inp: Input): void {
    core.truck_step(this.own, this.on, this.onLoose, inp.gas, inp.brake, inp.hand ? 1 : 0, inp.line ?? NaN, inp.steer ?? 0, inp.locks ?? 0, inp.manual ? 1 : 0, inp.crawl ? CRAWL[inp.crawl - 1] : 0);
    const at = this.at + EVENTS, n = mem[at]; if (!n) return; mem[at] = 0;
    for (let i = 0; i < n; i++) this.events.push(event(mem[at + 1 + i * 3], mem[at + 2 + i * 3], mem[at + 3 + i * 3]));
  }
}
const RANGE = FRAME.indexOf('range'), NEXT = FRAME.indexOf('next_range');
numbers(Truck, FRAME, ['low', 'blip', 'manual', 'backing', 'centreLock', 'barOpen', 'wear', 'planar']);

const KINDS = ['up', 'down', 'range', 'refuse', 'splash', 'hit', 'land', 'break', 'rolled'] as const;
function event(kind: number, a: number, b: number): TruckEvent { const type = KINDS[kind]; return type === 'break' ? { type, axle: a, why: b ? 'blow' : 'twist' } : type === 'hit' || type === 'land' || type === 'splash' ? { type, v: a } : { type }; }
