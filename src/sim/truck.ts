// The 4x4 as a machine. SI units, no graphics.
//
//  Frame     one body with a place along the road (s), a height (y), pitch (nose up +) and roll (right side up +)
//  Axles     each heaves (d) along the frame's own up direction and tilts (t, right side up +). For independent
//            wheels the same two numbers describe both wheels, because their I is m * base^2: moving one leaves the other alone
//  Tyres     feel the ground along two strips; the tread is bristles that bend, then slide
//  Drive     engine and turbo > torque converter > gearbox > transfer case > axle differentials
//
//  Local axes: f forward, u the frame's up; "0" is up before roll. Tyres hold the truck across the road, so all
//  forces across the road cancel out and only s and y have speed, unless the whole truck slides sideways.
import { clamp, lerp } from './course2d.js';
import type { Surface } from './ground';
import { drag as pressing, push as shearing, sink } from './soil';
import { G, stiffness, torqueAt, type AxleData, type Range, type TruckSpec } from './trucks';

export const STEP = 1 / 120, SLICES = 2;
export const LINE_MAX = 1.2;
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
export type TruckEvent = { type: 'up' | 'down' | 'range' | 'refuse' | 'splash' } | { type: 'hit' | 'land'; v: number } | { type: 'break'; axle: number; why: 'blow' | 'twist' };

export interface Wheel {
  om: number; spin: number; z: number; load: number; slip: number; on: boolean;
  /** How far the tyre is squashed, m. */
  pen: number;
  s: number; y: number; l: number;
  /** How far the tread has sheared soft soil, m. */
  shear: number;
  /** How far soft soil gives way before this tyre. It meets the road that much lower, instead of a wall of soil at the front of its own rut. */
  settle: number;
  /** Depth of the rut under it, wetness, on rock, in water. */
  sunk: number; wet: number; rock: number; water: boolean; drive: number;
  /** Slope of the ground along the road where the tyre touches. */
  slope: number;
}
export interface Axle { d: number; v: number; t: number; w: number }

/** Something loose that a tyre can press on. Filled in by loose.ts. */
export interface LooseThings { top(s: number, l: number): number; push(s: number, l: number, fs: number, fy: number): void; near(s: number): boolean }

// Bodywork against the ground: the specification's starting values, which held up. In wet mud the body slides more easily.
const BODY_SPRING = 400000, BODY_DAMP = 12000, BODY_RUB = 0.3, BODY_RUB_WET = 0.2;

/** The walls of a hole in mud, sand or snow slide in until they stand at about 30 degrees. */
const SLUMP = 0.6;

interface Skin { mu: number; /** Part of the grip that is left when the tyre spins fast, and the slip it falls over, m/s. */ keep: number; fade: number; over: number; tread: number; roll: number; wet: number; soft: number; loose: number; rock: number; water: boolean; pad: boolean }
/** Place, half width, and which way the bodywork faces there. A corner faces no way of its own. */
interface BodyPoint { x: number; z: number; w: number; nx: number; nz: number; /** Slices until it is looked at again, left and right. A point far above the ground can wait. */ wait: number[] }

export class Truck {
  // Frame
  s = 0; y = 0; vs = 0; vy = 0; pitch = 0; roll = 0; wp = 0; wr = 0;
  /** Place across the road, and speed of an unwanted slide. */
  line = 0; slide = 0;
  axles: Axle[] = [];
  wheels: Wheel[] = [];
  /** Speed along the truck, m/s. */
  v = 0;
  // Drivetrain
  range: Range; low = false; nextRange: Range | null = null; changing = 0;
  /** Speed of the gearbox's output side as the engine sees it, rad/s. */
  shaft = 0;
  gear = 1; dir = 1; shift = 0; sinceShift = 9; blip = false; ask = 0; manual = false;
  eng: number; rpm: number; boost = 0; oil = 85; gas = 0; stop = 0; ped = 0; load = 0; tc = 1;
  /** What road and brakes held against the driven wheels in the last slice, Nm. */
  private road = 0; private roadWas = 0;
  /** Twist wound up in the locked transfer case, front against rear, Nm per wheel. */
  private wind = 0;
  /** Steps of axle locking in use, and the centre lock of a full-time truck. */
  locks = 0; centreLock = false; barOpen = false; psi: number;
  // Axles under load: smoothed twist and blow, the gauge, health
  twist = [0, 0]; blow = [0, 0]; strain = [0, 0]; peak = [0, 0]; health = [1, 1]; broken = [false, false]; wear = false;
  // Crawl control
  private stopping = 0;
  private cc = 0; private cv = NaN; private ca = 0;
  // For the picture and the sound
  slip = 0; scrape = 0; belly = 0; down = 4; air = 0; wading = 0; hurt = 0;
  events: TruckEvent[] = [];
  loose: LooseThings | null = null;

  /** Slope of the ground across the road under each axle, shared by its two tyres (from the slice before). */
  private readonly shelf = [0, 0];
  private readonly body: BodyPoint[][];
  private readonly drive = [0, 0, 0, 0];
  private readonly g5: number[];
  private pad = { gas: 0, brake: 0, hand: false };

  constructor(readonly sp: TruckSpec, public ground: Surface, s: number) {
    this.range = sp.modes.includes('4H') ? '4H' : sp.modes[0];
    this.eng = sp.idle * Math.PI / 30; this.rpm = sp.idle; this.psi = sp.tyre.road; this.g5 = sp.touch.map(() => 0);
    this.body = outline(sp);
    this.place(s);
  }

  /** Stand the truck on the highest ground under its wheels, at rest. */
  place(s: number, line = 0): void {
    const P = this.sp; let y = -Infinity;
    for (const x of [P.LfS, -P.LrS]) for (const e of [-1, 1]) y = Math.max(y, this.ground.height(s + x, line + e * P.track));
    for (const r of this.body) for (const b of r) b.wait = [0, 0];
    Object.assign(this, { s, line, y: y + P.R - P.axleY + P.cgS + 0.03, vs: 0, vy: 0, pitch: 0, roll: 0, wp: 0, wr: 0, slide: 0, v: 0, gas: 0, stop: 0, ped: 0, eng: P.idle * Math.PI / 30, rpm: P.idle, gear: 1, dir: 1, shift: 0, sinceShift: 9, boost: 0, oil: 85, changing: 0, nextRange: null, cc: 0, ca: 0, cv: NaN, scrape: 0, belly: 0, air: 0, hurt: 0, slip: 0, wind: 0, road: 0, roadWas: 0 });
    this.axles = [0, 1].map(() => ({ d: 0, v: 0, t: 0, w: 0 }));
    this.wheels = [0, 1, 2, 3].map(() => ({ om: 0, spin: 0, z: 0, shear: 0, settle: 0, load: 0, slip: 0, on: false, pen: 0, s, y, l: 0, sunk: 0, wet: 0, rock: 0, water: false, drive: 0, slope: 0 }));
    this.twist = [0, 0]; this.blow = [0, 0]; this.strain = [0, 0]; this.peak = [0, 0];
  }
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
  askGear(way: 1 | -1): void { this.ask = way; }

  // ---------- One step of 1/120 s ----------

  step(inp: Input): void {
    const P = this.sp, dt = STEP;
    if (this.changing > 0 && (this.changing -= dt) <= 0) {
      const was = this.low; this.range = this.nextRange ?? this.range; this.nextRange = null; this.low = this.range === '4L';
      if (was !== this.low) { this.gear = clamp(this.gear + (this.low ? 1 : -1), 1, P.gears.length); this.sinceShift = 0; }
      this.events.push({ type: 'range' });
    }
    // Lockers work in steps: the first step of the truck's own list, then the next
    const speed = Math.abs(this.v), asked = inp.locks ?? 0;
    const can = this.low ? true : !P.lockLow && this.range === '4H' && speed < 9;
    this.locks = can ? Math.min(asked, P.lockers.length) : 0;
    this.centreLock = P.centre !== undefined && (this.low || asked > 0);
    this.barOpen = P.swayOff && this.low && speed < 8.5;
    this.manual = !!inp.manual;

    let { gas, brake } = inp;
    if (inp.crawl && this.low && gas <= 0 && brake <= 0) ({ gas, brake } = this.crawl(CRAWL[inp.crawl - 1], dt)); else { this.cc = 0; this.ca = 0; this.cv = NaN; }
    this.pad = { gas, brake, hand: !!inp.hand };
    this.gas += clamp(gas - this.gas, -6 * dt, 3.4 * dt); this.stop += clamp(brake - this.stop, -9 * dt, 5 * dt);
    // Holding the brake at a standstill selects reverse. A brake that was pressed to stop the truck must first have held it for a moment,
    // and on a hill it goes on holding until it is pressed anew: on a steep drop it must not turn into gas backwards
    if (inp.brake <= 0) this.stopping = 0; else if (speed >= 0.5 && this.dir > 0) this.stopping = 0.4; else if (Math.abs(this.pitch) < 0.12) this.stopping = Math.max(0, this.stopping - dt);
    if (inp.brake > 0 && inp.gas < 0.1 && speed < 0.5 && !this.stopping) this.dir = -1; else if (gas > 0 && this.v > -0.6 || inp.brake < 0.1 && this.v > 0.5) this.dir = 1;

    // The line across the road: at most 0.5 m/s, and never more than half the rolling speed
    const most = Math.min(0.5, 0.5 * speed) * dt;
    const to = inp.line !== undefined ? clamp(clamp(inp.line, -LINE_MAX, LINE_MAX) - this.line, -most, most) : clamp(inp.steer ?? 0, -1, 1) * most;
    this.line = to > 0 ? Math.max(this.line, Math.min(LINE_MAX, this.line + to)) : Math.min(this.line, Math.max(-LINE_MAX, this.line + to));

    for (let i = 0; i < SLICES; i++) this.slice(dt / SLICES, to / dt);

    const deep = this.ground.water(this.s) - this.ground.height(this.s, this.line);
    if (deep > 0.15 && this.wading <= 0.15 && speed > 3) this.events.push({ type: 'splash' });
    this.wading = Math.max(0, deep);
    if (!this.down) this.air += dt; else { if (this.air > 0.22) this.events.push({ type: 'land', v: this.air }); this.air = 0; }
  }

  /** Holds a walking pace by itself. Aims at a gentle change of speed, not at the speed, or it surges on hills. */
  private crawl(want: number, dt: number): { gas: number; brake: number } {
    const e = want - this.v, now = Number.isNaN(this.cv) ? 0 : (this.v - this.cv) / dt; this.cv = this.v;
    this.ca += (now - this.ca) * Math.min(1, dt * 5);
    const push = clamp(0.9 * e, -0.7, 0.45) - 0.9 * this.ca, ease = clamp((1.05 - Math.max(...this.strain)) * 4, 0.1, 1);
    this.cc = clamp(this.cc + push * dt * (e > 0 ? 0.7 : 1), 0, 0.9) * (ease < 1 ? 1 - 1.8 * dt : 1);
    return { gas: clamp(this.cc + 0.16 * e - 0.12 * this.ca, 0, 0.9) * ease, brake: clamp((-e - 0.15) * 1.1, 0, 0.7) };
  }

  // ---------- Engine to wheels: fills this.drive ----------

  private power(dt: number): void {
    const P = this.sp, W = this.wheels, D = this.drive, four = this.range !== '2H', back = this.dir < 0, speed = Math.abs(this.v);
    const ratio = (back ? -P.reverse : P.gears[this.gear - 1]) * (this.low ? P.low : 1) * P.final;
    // A centre differential turns at the mean of its two outputs, weighted as it shares the torque, or power would come from nowhere
    const open = four && P.centre !== undefined && !this.centreLock, ft = open ? P.centre! / 2 : 0.25;
    // With front and rear locked together, a snapped axle is left out and the other one gets everything
    const only = this.planar && four && !open && this.broken[0] !== this.broken[1] ? this.broken[0] ? 1 : 0 : -1;
    const shaft = (only >= 0 ? (W[only * 2].om + W[only * 2 + 1].om) / 2 : four ? (W[0].om + W[1].om) * ft + (W[2].om + W[3].om) * (0.5 - ft) : (W[2].om + W[3].om) / 2) * ratio;
    this.shaft = shaft; const asked = back ? this.stop : this.gas, pedal = back ? this.gas : this.stop; let gas = asked;
    this.sinceShift += dt; this.ped += (asked - this.ped) * Math.min(1, dt * (asked > this.ped ? 5 : this.gear > 3 ? 0.9 : 1.6));
    if (this.shift > 0) { this.shift -= dt; gas = this.blip ? Math.max(gas, 0.35) : gas * (P.shiftCut ?? 0.2); }
    let slip = 0; for (const o of W) if (o.on) slip = Math.max(slip, Math.abs(o.slip));
    this.tc = !this.low && gas > 0 && slip > 1.8 ? clamp(1 - (slip - 1.8) / 3.5, 0.22, 1) : 1; gas *= this.tc;

    const rpm = this.eng * 30 / Math.PI, sr = clamp(shaft / Math.max(20, this.eng), -1, 1.6);
    const spool = P.turbo ? gas * clamp((rpm - 900) / 900, 0, 1) : 0;
    this.boost += (spool - this.boost) * Math.min(1, dt * (spool > this.boost ? 3.2 + rpm / 700 : 7));

    // Torque converter, or its clutch when it locks up
    const solid = P.lockup && !this.low && !back && this.gear > 1 && this.shift <= 0 && sr > 0.86 && shaft > 125 && !(asked > 0.92 && rpm < 2400);
    const pump = solid ? clamp(9 * (this.eng - shaft), -260, 560) : sr < 1 ? P.stall * this.eng ** 2 * (1 - Math.max(0, sr) ** 5) : -1.5 * this.eng * (sr - 1);
    let turbine = solid ? pump : sr < 1 ? pump * Math.max(1, 1.95 - 1.12 * Math.max(0, sr)) : Math.max(-140, pump);
    // Friction in the gears takes a tenth of the power that passes, whichever way it goes: it weakens the push and helps to hold back
    const work = (T: number, at: number) => lerp(0.9, 1 / 0.9, clamp(-at * Math.sign(T) / 5, 0, 1));
    if ((this.planar || Math.abs(ratio) > 60) && !solid && this.changing <= 0) {
      // Low gears make the converter so stiff that its push would flip to and fro from slice to slice, by thousands of Nm that no real shaft feels.
      // (The four-wheel trucks of the specification were tuned without this and none gears down further than 52 to 1.)
      // So find the push that fits the shaft speed at the end of this slice, where the shaft is turned by the push less what the road holds back
      const push = (x: number) => x < 1 ? P.stall * this.eng ** 2 * (1 - Math.max(0, x) ** 5) * Math.max(1, 1.95 - 1.12 * Math.max(0, x)) : Math.max(-140, -1.5 * this.eng * (x - 1));
      const turns = ratio * dt / ((four && only < 0 ? 4 : 2) * P.wheelI), held = (this.road + this.roadWas) / 2, most = 1.95 * P.stall * this.eng ** 2; let lo = -140, hi = most;
      for (let i = 0; i < 18; i++) { const T = (lo + hi) / 2, at = shaft + turns * (T * ratio * work(T, shaft) - held); if (push(clamp(at / Math.max(20, this.eng), -1, 1.6)) > T) lo = T; else hi = T; }
      turbine = (lo + hi) / 2;
    }
    this.oil = Math.min(150, this.oil + (Math.max(0, pump * (this.eng - shaft)) / 9000 - (this.oil - 85) * (0.010 + 0.0012 * speed)) * dt);
    const hot = 1 - 0.6 * clamp((this.oil - 130) / 12, 0, 1);
    const held = P.launch !== undefined && !this.low && !back && this.gear < 5 ? lerp(P.launch, 1, clamp(speed / 22, 0, 1)) : 1;
    let Te = held * hot * torqueAt(P.torque, rpm) * (1 - P.turbo * (1 - Math.min(1, this.boost / Math.max(0.05, gas)))) * gas * clamp((P.redline + 150 - rpm) / 150, 0, 1) - (12 + 0.011 * rpm) * (1 - gas);
    if (rpm < P.idle) Te += 1.2 * (P.idle - rpm);
    this.eng = clamp(this.eng + (Te - pump) / P.engineI * dt, 60, (P.redline + 500) * Math.PI / 30); this.rpm = rpm; this.load = gas;
    const out = this.changing > 0 ? 0 : turbine * ratio * work(turbine, shaft);

    if (!back && this.shift <= 0 && this.changing <= 0) this.choose(shaft * 30 / Math.PI, asked, pedal, slip); else if (back) this.ask = 0;

    // Transfer case
    if (four) {
      const diff = ((W[0].om + W[1].om) - (W[2].om + W[3].om)) / 2; let tie: number;
      if (only >= 0) { this.wind = 0; tie = only ? out * 0.25 : -out * 0.25; }
      else if (open || !this.planar) { this.wind = 0; const max = open ? 80 + 0.33 * Math.abs(out) : 2600 + 0.4 * P.mass; tie = clamp(diff * 65 * P.wheelI, -max, max) / 2; } // as specified
      else { this.wind += diff * 2000 * P.wheelI * dt; tie = this.wind + diff * 45 * P.wheelI; } // the game: chain and shafts of steel, which twist a little, so front and rear turn as one however the load is shared
      D[0] = D[1] = out * ft - tie; D[2] = D[3] = out * (0.5 - ft) + tie;
    } else { this.wind = 0; D[0] = D[1] = 0; D[2] = D[3] = out / 2; }
    // Axle differentials: locked, open, or open with a braked spinning wheel
    const which = this.locks ? P.lockers[this.locks - 1] : '';
    for (const a of [0, 2]) {
      const A = W[a], B = W[a + 1], diff = A.om - B.om, over = Math.abs(diff) * P.R, locked = which.includes(a ? 'R' : 'F');
      const most = locked ? 1.5 * P.mass * P.R / 0.42 : 140, t = clamp(diff * (locked ? 80 * P.wheelI : 14), -most, most);
      const nip = !locked && P.atrac && this.low && asked > 0 && over > 1.3 ? clamp((over - 1.3) * 900, 0, a ? 1500 : 1000) * Math.sign(diff) : 0;
      const left = Math.abs(A.om) > Math.abs(B.om); // the faster wheel is braked, its partner gets 80% of that
      D[a] -= t + (left ? nip : 0.8 * nip); D[a + 1] += t + (left ? 0.8 * nip : nip);
      if (this.broken[a / 2]) D[a] = D[a + 1] = 0;
    }
  }

  private choose(sh: number, asked: number, pedal: number, slip: number): void {
    const P = this.sp, now = P.gears[this.gear - 1], lower = this.gear > 1 ? sh * P.gears[this.gear - 2] / now : Infinity;
    if (this.manual) {
      if (this.ask > 0 && this.gear < P.gears.length) this.change(this.gear + 1);
      else if (this.ask < 0 && this.gear > 1) { if (lower < P.redline - 150) this.change(this.gear - 1); else this.events.push({ type: 'refuse' }); }
      else if (this.gear > 1 && sh < 620) this.change(this.gear - 1);
      this.ask = 0; return;
    }
    this.ask = 0;
    const hold = P.gradeHold && this.low && asked < 0.05 && this.pitch < -0.06 ? 2300 : 0;
    const up = 1650 + (P.redline - 2100) * Math.max(0.7 * asked, this.ped) ** 1.25 + (pedal > 0.1 ? 900 : 0) + hold;
    if (this.sinceShift <= 0.35) return;
    if (this.gear < P.gears.length && sh > up && slip < 3 && this.down > 1) this.change(this.gear + 1);
    else if (this.gear > 1 && lower < up * 0.78) this.change(this.gear - 1);
  }
  private change(g: number): void {
    const down = g < this.gear; this.gear = g; this.shift = this.sp.shiftTime; this.sinceShift = 0; this.blip = down && this.manual;
    this.events.push({ type: down ? 'down' : 'up' });
  }

  // ---------- The ground's grip under one tyre ----------

  private skin(s: number, l: number): Skin {
    const g = this.ground, T = this.sp.tyre, low = Math.max(0, 35 / this.psi - 1);
    if (g.pad) return { mu: g.pad(s, l) * T.asphalt, keep: 0.84, fade: 0.16, over: 3.5, tread: 1, roll: 0.013 + 0.007 * low, wet: 0, soft: 0, loose: 0, rock: 0, water: false, pad: true };
    const soft = clamp(1 - this.psi / 35, -0.2, 0.85), level = g.water(s), water = level > -Infinity && g.height(s, l) < level, rock = Math.max(clamp(g.stone(s, l) * 40, 0, 1), g.hard?.(s) ?? 0), wet = water ? 0 : g.wet(s), grip = rock ? 1 : g.grip(s), K = T.tread, cold = K && g.cold?.(s) || 0;
    const tread = !K || water ? 1 : lerp(cold > 1 ? K.ice : cold ? K.snow : lerp(K.dirt, K.mud, wet), K.rock, rock);
    // Packed snow and ice, as measured: braked on snow 0.35, spinning 0.20; on ice 0.09 and 0.07
    if (this.planar && !rock && !water && (g.cold?.(s) ?? 0)) { const ice = g.cold!(s) > 1; return { mu: (ice ? 0.09 : 0.35) * tread * (1 + 0.18 * soft), keep: ice ? 0.78 : 0.57, fade: ice ? 0.22 : 0.43, over: 1.5, tread, roll: (ice ? 0.015 : 0.03) + 0.008 * low, wet, soft: g.soft?.(s) ?? 0, loose: g.loose?.(s) ?? 0, rock, water, pad: false }; }
    return {
      keep: 0.84, fade: 0.16, over: 3.5, tread,
      mu: (water ? 0.60 : lerp(lerp(0.80, 0.45, wet), 0.88, rock)) * grip * tread * (1 + 0.18 * soft),
      roll: (water ? 0.024 : lerp(0.024, 0.05, wet)) + 0.008 * low, wet, soft: rock ? 0 : g.soft?.(s) ?? 0, loose: rock ? 0 : g.loose?.(s) ?? 1 - grip, rock, water, pad: false
    };
  }

  // ---------- One slice of 1/240 s: all forces, then new speeds, then new places ----------

  private slice(dt: number, side: number): void {
    const P = this.sp, W = this.wheels, D = this.drive, ground = this.ground;
    this.power(dt);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cr = Math.cos(this.roll), sr = Math.sin(this.roll), wp = this.wp, wr = this.wr;
    const speed = Math.abs(this.v), gf = -G * sp, g0 = -G * cp, Kz = stiffness(P.tyre, this.psi), kb = P.bristle * (0.55 + 0.45 * clamp(this.psi / 35, 0.2, 1.1));
    const hw = 0.62 * P.tyre.foot / 2000, across = side + this.slide;
    // Sums: along the truck, up on the frame, across; twist in pitch and roll. M* build the pitch and forward equation
    this.roadWas = this.road; this.road = 0; let Ff = P.mass * gf, spring = 0, cross = 0, Tp = 0, Tr = 0, M12 = 0, M22 = P.Ipitch, down = 0, slipMax = 0, push = 0, hold = 0, hung = false;
    const dv = [0, 0], dw = [0, 0], Si = [0, 0], F0i = [0, 0];

    for (let a = 0; a < 2; a++) {
      const A = this.axles[a], S: AxleData = a ? P.rear : P.front, rest = a ? P.restR : P.restF, xa = a ? -P.LrS : P.LfS, live = !S.ifs, Zc = P.axleY - P.cgS + A.d;
      const sway = (!a && this.barOpen ? 0 : S.sway) * A.t / (2 * S.base), lean = live ? this.roll + A.t : this.roll, cl = Math.cos(lean), sl = Math.sin(lean);
      // Springs, dampers and stops
      let lift = 0, bend = 0;
      for (const e of [-1, 1]) {
        const x = A.d + e * S.base * A.t, v = A.v + e * S.base * A.w;
        let f = Math.max(0, S.spring * (rest + x)) + (v > 0 ? S.bump * (x > 0.55 * S.up ? 1.8 : 1) : S.rebound) * v;
        if (x > S.up) f += S.stop * (x - S.up) + 5000 * Math.max(0, v);
        if (x < -S.down) f += 0.6 * S.stop * (x + S.down) + 3000 * v;
        f = clamp(f, -9000, 70000) + e * sway; lift += f; bend += e * S.base * f;
      }
      // Tyres
      const shelfSin = this.shelf[a] / Math.sqrt(1 + this.shelf[a] ** 2);
      let F0 = 0, turn = 0, frameRoll = 0, shelfN = 0, shelfG = 0;
      for (let k = 0; k < 2; k++) {
        const i = a * 2 + k, o = W[i], e = k ? 1 : -1, arm = e * P.track;
        const Z = cr * Zc + arm * (live ? sl : sr + A.t * cr), dZ = -sr * wr * Zc + cr * A.v + arm * (live ? cl * (wr + A.w) : cr * (wr + A.w) - A.t * sr * wr);
        o.s = this.s + cp * xa - sp * Z; o.y = this.y + sp * xa + cp * Z; o.l = this.line + arm * cl;
        const vs = this.vs - wp * (o.y - this.y) - sp * dZ, vy = this.vy + wp * (o.s - this.s) + cp * dZ;
        // Two strips of feelers. Where the ground really touches lies between them, where its slope matches the curve of the tyre
        const T = P.touch, n = T.length, g5 = this.g5, junk = this.loose?.near(o.s) ? this.loose : null; let sum = 0, at = 0, two0 = 0, two1 = 0, gap0 = -Infinity, gap1 = -Infinity, lev0 = 0, lev1 = 0, onJunk = 0, deepest = 0;
        for (const m of [-hw, hw]) {
          const l = o.l + m * cl; let best = -Infinity, level = 0;
          for (let j = 0; j < n; j++) {
            let g = ground.height(o.s + T[j], l); if (o.settle > 0) g -= Math.max(0, o.settle - ground.print(o.s + T[j], l));
            if (junk) { const h = junk.top(o.s + T[j], l); if (h > g) { g = h; const d = g + Math.sqrt(P.R * P.R - T[j] * T[j]) * cl - o.y - m * sl; if (d > deepest) { deepest = d; onJunk = 1; } } }
            g5[j] = g;
          }
          for (let j = 0; j < n; j++) {
            const d = g5[j] + Math.sqrt(P.R * P.R - T[j] * T[j]) * cl - o.y - m * sl;
            if (d > best) { best = d; level = g5[j]; }
            if (d > 0) {
              if (d > deepest) { deepest = d; onJunk = 0; }
              const lo = Math.max(0, j - 1), up = Math.min(n - 1, j + 1), q = (g5[up] - g5[lo]) / (T[up] - T[lo]);
              sum += d; at += d * clamp(P.R * q / Math.sqrt(1 + q * q), (T[j] + T[lo]) / 2, (T[j] + T[up]) / 2);
            }
          }
          if (m < 0) { gap0 = best; lev0 = level; two0 = Math.max(0, best); } else { gap1 = best; lev1 = level; two1 = Math.max(0, best); }
        }
        const pen = (two0 + two1) / 2, hard = Math.max(two0, two1); o.on = pen > 0; o.pen = pen;
        let N = 0, Fx = 0, Fs = 0, Fy = 0; const reach = P.R - pen;
        // A leaning tyre rolls onto its shoulder, so it touches square to the ground and not in the plane of the wheel
        const foot = shelfSin;
        const srf = this.skin(o.s, o.l); if (onJunk && srf.keep < 0.8) Object.assign(srf, { mu: 0.5, keep: 0.84, fade: 0.16, over: 3.5 }); // a bare stone in the snow
        o.wet = srf.wet; o.rock = srf.rock; o.water = srf.water;
        if (o.on) {
          down++;
          const c = clamp(at / sum / P.R, -0.84, 0.84), g1 = o.slope = c / Math.sqrt(1 - c * c), most = Math.min(gap0, gap1) > -0.07 ? 1.9 : 0.35, g2 = clamp((lev1 - lev0) / (2 * hw * Math.max(0.3, cl)), -most, most);
          const ny = 1 / Math.sqrt(1 + g1 * g1 + g2 * g2), vc = vy + reach * foot * (live ? wr + A.w : wr), vn = (vc - g1 * vs - g2 * across) * ny;
          N = clamp(Kz * pen * ny + (hard > 0.8 * P.wall ? 700000 * (hard - 0.8 * P.wall) : 0) - P.tyreC * vn, 0, 20 * P.mass);
          const tx = 1 / Math.sqrt(1 + g1 * g1), ty = g1 * tx, vt = vs * tx + vc * ty, slip = o.om * P.R - vt; o.slip = slip;
          // Bristles bend with slip and are renewed as the tread rolls through the patch
          o.z += (slip - o.z * Math.abs(o.om * P.R) / P.relax) * dt;
          Fx = kb * clamp(N / 5000, 0.15, 1.6) * o.z + P.bristleC * slip * clamp(N / 5000, 0, 1);
          let muE = Math.max(srf.mu * (srf.keep + srf.fade * Math.exp(-((slip / srf.over) ** 2))) * (1.06 - 0.06 * N / 5000), 0.4 * srf.mu);
          // Deep mud, sand and fresh snow: the soil decides, see soil.ts
          const bed = this.planar && N > 1 && !srf.pad && !srf.rock && !srf.water && !onJunk ? ground.bed?.(o.s) ?? null : null, share = bed ? bed.share : 0, turn1 = Math.abs(o.om * P.R);
          const tread = { b: P.tyre.foot / 1000, R: P.R, p: (this.psi + 4) * 6895 }, under = bed && sink(bed.soil, tread, N, slip / Math.max(turn1, Math.abs(vt), 0.25), bed.depth);
          if (bed && under) { o.shear = clamp(o.shear + (slip - o.shear * turn1 / under.length) * dt, -0.4, 0.4); muE = lerp(muE, shearing(bed.soil, tread, N, under, o.shear) / N * srf.tread, share); } else o.shear = 0;
          o.settle += ((under ? under.rest * share : 0) - o.settle) * Math.min(1, 15 * dt);
          // Grip already spent holding a side slope. The axle ties its two tyres, so the walls of a rut cancel out and only the shared slope counts
          const lean2 = this.shelf[a], spent = N * Math.abs(lean2), lim = Math.sqrt(Math.max(0, (muE * N) ** 2 - spent ** 2));
          push -= N * g2; hold += muE * N; shelfN += N; shelfG += N * g2;
          if (Math.abs(Fx) > lim) { const q = lim / Math.abs(Fx); Fx *= q; o.z = clamp(o.z * q, -0.08, 0.08); }
          slipMax = Math.max(slipMax, Math.abs(slip));
          // Soft ground gives way, and a spinning tyre digs its own hole
          let drag = 0; o.sunk = 0;
          if (!srf.pad && !srf.rock && !srf.water && !onJunk) {
            const q = Math.min((this.psi + 4) * 6895, N / (P.tyre.foot / 1000 * 0.22)), give = lerp(1 / 4.5e7, 1 / 1.35e6, Math.max(srf.wet, srf.soft)) + srf.loose * 6e-8;
            const dig = Math.min(Math.abs(slip), 5) * (0.0012 + 0.10 * srf.loose + 0.045 * srf.wet) * 0.6, want = Math.min(q * give + dig, 0.012 + 0.28 * srf.loose + 0.27 * srf.wet), have = ground.print(o.s, o.l);
            const wide = P.tyre.foot / 2000;
            if (share < 1 && want * (1 - share) > have + 0.0015) ground.press(o.s, o.l, wide, want * (1 - share), Math.min(1, 11 * dt));
            drag = 0.95 * Math.max(0, want - 0.7 * have) * (1 - share); o.sunk = have;
            if (bed && under) {
              // Rolling presses the rut at once; spinning digs on, some 30 cm a second at most
              if (under.rest * share > have + 0.0015) ground.press(o.s, o.l, wide, under.rest * share, Math.min(1, 11 * dt), SLUMP); else if (under.depth * share > have + 0.003) ground.press(o.s, o.l, wide, under.depth * share, Math.min(1, 0.3 * Math.min(1, Math.abs(slip)) * dt / (under.depth * share - have)), SLUMP);
              // What pressing the rut takes, counted from the depth another wheel left ahead, beyond what slides into this one. The wall of a hole the tyre dug itself holds back too, and only the greater of the two counts
              const way = Math.sign(vt), ahead = ground.print(o.s + way * Math.max(0.4, 0.3 + under.rest / SLUMP), o.l), natural = ground.fresh ? (ground.fresh(o.s + 0.2, o.l) - ground.fresh(o.s - 0.2, o.l)) / 0.4 : 0;
              drag += share * Math.max(0, pressing(bed.soil, tread.b, ahead, under.rest) / N - Math.max(0, (g1 - natural) * way));
            }
          }
          const Ft = Fx - (srf.roll + drag) * N * clamp(2 * vt, -1, 1);
          // Friction across the road answers the ground's push, as far as the grip goes
          const held = spent > muE * N ? muE * N / spent : 1;
          Fs = -N * g1 * ny + Ft * tx; Fy = N * ny * (1 + g2 * lean2 * held) + Ft * ty;
          if (onJunk) this.loose!.push(o.s, o.l, -0.6 * Fs, -0.6 * Fy);
        } else { o.z = 0; o.slip = 0; o.sunk = 0; o.shear = 0; if (o.settle > 0 && !ground.bed?.(o.s)) o.settle = 0; } // a hop over soft ground must not lift the ground
        o.load = N; o.drive = D[i];

        const along = Fs * cp + Fy * sp, up = -Fs * sp + Fy * cp; F0 += up; Ff += along; Tp -= along * Z;
        const shiftAcross = two0 + two1 > 0 ? hw * (two1 - two0) / (two0 + two1) * cl : 0, camber = up * (reach * foot + shiftAcross);
        turn += up * arm * (live ? cl : cr); if (live) turn += camber; else frameRoll += camber - up * arm * A.t * sr; // independent wheels sit at their own heights

        // Wheel spin: what the engine gives, less what the road takes, then the brakes
        o.om += (D[i] - Fx * P.R - (o.on ? 0 : 0.4 * o.om)) / P.wheelI * dt;
        const pedal = this.dir < 0 ? this.gas : this.stop; let br = pedal * P.brakes[a];
        if (speed > 3 && o.on) br *= clamp(1 - (1 - Math.abs(o.om * P.R) / speed - 0.07) / 0.09, 0.1, 1);
        if (this.pad.hand && a) br = Math.max(br, 3400);
        if (this.pad.gas <= 0 && this.pad.brake <= 0 && speed < 0.4) br = Math.max(br, 700);
        const before = o.om - (D[i] - Fx * P.R - (o.on ? 0 : 0.4 * o.om)) / P.wheelI * dt, lose = br / P.wheelI * dt, was = o.om; o.om = Math.abs(o.om) <= lose ? 0 : o.om - Math.sign(o.om) * lose; o.spin += o.om * dt; if ((a || this.range !== '2H') && !(this.broken[a] && this.broken[0] !== this.broken[1])) this.road += D[i] - (o.om - before) / dt * P.wheelI;
        Tp += D[i] - (was - o.om) / dt * P.wheelI; // turning effort lifts the nose, braking drops it
      }
      const tyresUp = F0; // the housing's own weight on the ground is no blow to the shafts
      // The axle housing is the lowest part of a live axle. On a rock or a mud hump it carries weight, and the tyres lose it
      const H = P.housing[a];
      if (H) {
        const Zh = cr * Zc + H.x * sl + H.up * cl, dZ = -sr * wr * Zc + cr * A.v + (H.x * cl - H.up * sl) * (wr + A.w), s = this.s + cp * xa - sp * Zh, y = this.y + sp * xa + cp * Zh, l = this.line + H.x * cl;
        let deep = 0, at = 0;
        for (const q of [-0.7, 0, 0.7]) { const d = ground.height(s + q * H.r, l) - 0.15 * ground.wet(s) - (y - H.r * Math.sqrt(1 - q * q)); if (d > deep) { deep = d; at = q; } }
        if (deep > 0) {
          const ny = Math.sqrt(1 - at * at), nx = -at, vs = this.vs - wp * (y - this.y) - sp * dZ, vy = this.vy + wp * (s - this.s) + cp * dZ, vn = vs * nx + vy * ny, vt = vs * ny - vy * nx;
          const N = clamp(BODY_SPRING * deep * ny - BODY_DAMP * vn, 0, 150000), F = -lerp(BODY_RUB, BODY_RUB_WET, ground.wet(s)) * N * clamp(vt * 5, -1, 1), Fs = N * nx + F * ny, Fy = N * ny - F * nx, along = Fs * cp + Fy * sp, up = -Fs * sp + Fy * cp;
          F0 += up; Ff += along; Tp -= along * Zh; turn += up * (H.x * cl - H.up * sl); hung = true; this.scrape = Math.max(this.scrape, clamp(Math.abs(vt) / 3, 0, 1));
        }
      }
      this.shelf[a] = shelfN > 0 ? shelfG / shelfN : 0;
      // Prop shaft: twists a live axle one way and the frame the other
      if (live) { const t = clamp(0.8 * (D[a * 2] + D[a * 2 + 1]) / P.final, -4000, 4000); turn += t; frameRoll -= t; }

      const h = -cr * Zc, spin = S.m * (wp * wp * xa + 2 * wp * A.v);
      M12 += S.m * h; M22 += S.m * h * h; Ff += spin; Tp += (S.m * gf + spin) * h; Tr += frameRoll + bend; cross += F0; spring += lift; Si[a] = lift; F0i[a] = F0;
      dv[a] = (F0 * cr - lift) / S.m + g0 * cr - wp * wp * h; dw[a] = (turn - bend) / S.I;

      // How hard this axle works: twist in its shafts, and the blow coming up through its wheels
      const twist = Math.max(Math.abs(D[a * 2]), Math.abs(D[a * 2 + 1])) / S.shaft, blow = Math.max(tyresUp * cr / S.blow, Math.max(W[a * 2].load, W[a * 2 + 1].load) / (0.66 * S.blow));
      this.twist[a] += (twist - this.twist[a]) * Math.min(1, 12 * dt); this.blow[a] += (blow - this.blow[a]) * Math.min(1, 30 * dt);
      const strain = Math.max(this.twist[a], this.blow[a]), hit = this.blow[a] > this.twist[a];
      this.strain[a] = Math.max(strain, this.strain[a] - 1.6 * dt); this.peak[a] = Math.max(this.peak[a], strain);
      if (this.wear && strain > 1 && !this.broken[a] && (this.health[a] -= ((strain - 1) * (hit ? 7 : 1.1) + 0.05) * dt) <= 0) { this.health[a] = 0; this.broken[a] = true; this.events.push({ type: 'break', axle: a, why: hit ? 'blow' : 'twist' }); }
    }

    // Bodywork on the ground
    const B = this.touchBody(cp, sp, cr, sr, dt, hung); Ff += B.f; Tp += B.tp; Tr += B.tr;
    // Air and water
    const v = Math.hypot(this.vs, this.vy), air = 0.62 * P.cda * v + (this.wading > 0.15 ? 260 * Math.min(v, 9) : 0);
    Ff -= air * (this.vs * cp + this.vy * sp);

    // Everything together. Forward motion and pitch are solved as a pair, because the axles hang below the frame's balance point
    const ar = (cross + B.up) * sr / P.mass + g0 * sr, au = (spring + B.up * cr) / P.sprung + g0 * cr, a0 = au * cr + ar * sr;
    for (let a = 0; a < 2; a++) {
      const S = a ? P.rear : P.front, xa = a ? -P.LrS : P.LfS, side1 = F0i[a] * sr + S.m * (g0 * sr - ar), Zc = P.axleY - P.cgS + this.axles[a].d;
      Tp += (Si[a] * cr + side1 * sr) * xa; Tr -= side1 * Zc;
    }
    const det = P.mass * M22 - M12 * M12, af = (Ff * M22 - Tp * M12) / det, alpha = (Tp * P.mass - Ff * M12) / det, 
      rolling = this.hang(Tr / P.Iroll, dw, cr, hold);
    this.vs += (af * cp - a0 * sp) * dt; this.vy += (af * sp + a0 * cp) * dt; this.wp += alpha * dt; this.wr += rolling * dt;
    this.s += this.vs * dt; this.y += this.vy * dt; this.pitch = halfTurn(this.pitch + this.wp * dt); this.roll = halfTurn(this.roll + this.wr * dt);
    for (let a = 0; a < 2; a++) {
      const A = this.axles[a], xa = a ? -P.LrS : P.LfS;
      A.v += (dv[a] - au - alpha * xa * cr) * dt; A.w += (dw[a] - rolling) * dt; A.d += A.v * dt;
    }
    // An axle at the end of its tilt takes the frame along
    for (let a = 0; a < 2; a++) {
      const A = this.axles[a], I = (a ? P.rear : P.front).I, next = A.t + A.w * dt;
      if (Math.abs(next) > P.tilt && next * A.w > 0) { const kick = (A.w - (clamp(A.t, -P.tilt, P.tilt) - A.t) / dt) / (1 / I + 1 / P.Iroll); this.wr += kick / P.Iroll; for (const q of this.axles) q.w -= kick / P.Iroll; A.w -= kick / I; }
    }
    for (const A of this.axles) A.t = clamp(A.t + A.w * dt, -P.tilt, P.tilt);
    if (this.planar) { this.roll = this.wr = 0; for (const A of this.axles) A.t = A.w = 0; }

    // Too steep across the road for the grip: the whole truck slides downhill
    if (this.slide || Math.abs(push) > hold) {
      const was = this.slide, way = Math.sign(was || push); this.slide += (push - way * hold) / P.mass * dt;
      if (was && was * this.slide <= 0) this.slide = 0;
      this.line += this.slide * dt;
    }
    this.v = this.vs * Math.cos(this.pitch) + this.vy * Math.sin(this.pitch); this.slip = slipMax; this.down = down;
  }

  /**
   * Tyres hold their place across the road, so when the body leans its balance point swings sideways above them,
   * and that swing has weight. Returns the frame's roll acceleration and corrects those of the axles.
   * The sideways force it takes can never pass the grip; with the wheels in the air there is none.
   */
  /**
   * The game itself is flat: left and right wheels meet the same ground, so nothing can lean or roll over sideways. Nose and tail can
   * still go right over. The tests of the specification drive the same truck with this off, on ground that differs from side to side.
   */
  planar = false;
  private hang(roll0: number, tilt: number[], cr: number, hold: number): number {
    const P = this.sp, share = [P.Lr / (P.Lf + P.Lr), P.Lf / (P.Lf + P.Lr)], c = [0, 0]; let arm = 0;
    for (let a = 0; a < 2; a++) { arm += share[a] * (P.cgS - P.axleY - this.axles[a].d) * cr; if ((a ? P.rear : P.front).ifs) arm += share[a] * P.R * cr; else c[a] = share[a] * P.R * cr; }
    const swing = arm * roll0 + c[0] * tilt[0] + c[1] * tilt[1], give = arm * arm / P.Iroll + c[0] * c[0] / P.front.I + c[1] * c[1] / P.rear.I;
    const force = clamp(P.sprung * swing / (1 + P.sprung * give), -hold, hold);
    tilt[0] -= c[0] / P.front.I * force; tilt[1] -= c[1] / P.rear.I * force;
    return roll0 - arm / P.Iroll * force;
  }

  /** The body's outline against the ground, on both sides. Its force is shared by the points that touch. */
  private touchBody(cp: number, sp: number, cr: number, sr: number, dt: number, touch: boolean): { f: number; up: number; tp: number; tr: number } {
    const out = { f: 0, up: 0, tp: 0, tr: 0 }, g = this.ground; let fast = 0;
    this.scrape *= 1 - 6 * dt; this.hurt = Math.max(0, this.hurt - dt);
    for (const strip of this.body) for (let e = -1; e <= 1; e += 2) {
      if (e > 0 && !strip[0].w) continue; // the middle has no two sides
      const k = e > 0 ? 1 : 0;
      let sum = 0, deep = 0, X = 0, Z = 0, S = 0, L = 0, Y = 0, bx = 0, bz = 0, edge = 0;
      for (const b of strip) {
        if (b.wait[k]-- > 0) continue;
        const z = cr * b.z + e * b.w * sr, y = this.y + sp * b.x + cp * z, s = this.s + cp * b.x - sp * z, l = this.line + e * b.w * cr - (b.z + this.sp.cgS - this.sp.axleY + this.sp.R) * sr, raw = g.height(s, l) - y, d = raw - 0.15 * g.wet(s); // soft mud only holds a body up lower down
        b.wait[k] = raw > -0.1 ? 0 : Math.min(12, Math.floor((-raw - 0.04) / 0.02));
        if (d > 0) { sum += d; X += d * b.x; Z += d * z; S += d * s; L += d * l; Y += d * (-sr * b.z + e * b.w * cr); if (d > deep) deep = d; if (b.nx || b.nz) { bx -= d * b.nx; bz -= d * b.nz; edge += d; } }
      }
      if (!deep) continue;
      X /= sum; Z /= sum; S /= sum; L /= sum; Y /= sum; touch = true;
      // A corner is pushed square to the ground, a flat side is pushed square to itself: a log slides along a belly, it does not hook it
      const slope = clamp((g.height(S + 0.12, L) - g.height(S - 0.12, L)) / 0.24, -2, 2), up1 = 1 / Math.sqrt(1 + slope * slope), part = edge / sum; let nx = -slope * up1 * (1 - part), ny = up1 * (1 - part);
      if (part) { const h = Math.hypot(bx, bz) || 1, fx = bx / h, fz = bz / h * cr, wx = fx * cp - fz * sp, wy = fx * sp + fz * cp; if (wy > 0.2) { nx += wx * part; ny += wy * part; } else { nx -= slope * up1 * part; ny += up1 * part; } }
      const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
      const dz = this.wr * Y, y = sp * X + cp * Z, x = cp * X - sp * Z, vs = this.vs - this.wp * y - sp * dz, vy = this.vy + this.wp * x + cp * dz;
      const vn = vs * nx + vy * ny, vt = vs * ny - vy * nx, N = clamp(BODY_SPRING * deep * ny - BODY_DAMP * vn, 0, 150000), F = -lerp(BODY_RUB, BODY_RUB_WET, g.wet(S)) * N * clamp(vt * 5, -1, 1);
      const Fs = N * nx + F * ny, Fy = N * ny - F * nx, f = Fs * cp + Fy * sp, up = -Fs * sp + Fy * cp;
      out.f += f; out.up += up; out.tp += up * X - f * Z; out.tr += up * Y; fast = Math.max(fast, -vn); this.scrape = Math.max(this.scrape, clamp(Math.abs(vt) / 3, 0, 1));
    }
    this.belly = clamp(this.belly + (touch ? 4 : -2) * dt, 0, 1);
    if (fast > 1.3 && !this.hurt) { this.events.push({ type: 'hit', v: fast }); this.hurt = 0.5; }
    return out;
  }
}

/** An angle within half a turn either way, so a truck that rolled right over and landed on its wheels counts as upright. */
const halfTurn = (a: number): number => a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a;

/**
 * Points round the body, from the frame's balance point. The underside is flat across the skid plates and rises to the
 * sills, so it is felt along strips: the middle, the edge of the skid plates, halfway out, and the sides (sills, bumpers, cab).
 */
function outline(P: TruckSpec): BodyPoint[][] {
  const low = (P.hull ?? []).filter(p => p[1] < 1), high = (P.hull ?? []).filter(p => p[1] >= 1); if (!low.length) return [];
  const lowest = Math.min(...low.map(p => p[1])), nose = Math.max(...low.map(p => p[0])), tail = Math.min(...low.map(p => p[0])), wide = 0.9 * P.half[0];
  const skid = low.filter(p => p[1] < lowest + 0.01 && p[0] < nose && p[0] > tail), sides = low.filter(p => !skid.includes(p));
  const ring = (q: number[][], w: number): BodyPoint[] => {
    const out: BodyPoint[] = [], add = (x: number, y: number, nx = 0, nz = 0) => { out.push({ x: x + P.back, z: y - P.cgS, w, nx, nz, wait: [0, 0] }); };
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / 0.3)), nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len; // facing out, going round anticlockwise
      add(a[0], a[1]); for (let k = 1; k < n; k++) add(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, nx, nz);
    }
    return out;
  };
  const keel = convex(low), sill = convex(sides), under = (q: number[][], x: number) => { let y = Infinity; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; if (a[0] !== b[0] && (x - a[0]) * (x - b[0]) <= 0) y = Math.min(y, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); } return y; };
  const half = convex([...new Set([...keel, ...sill].map(p => p[0]))].map(x => [x, (under(keel, x) + under(sill, x)) / 2]).concat(sides.filter(p => p[1] > 0.3)));
  const cab: BodyPoint[] = []; // only its top edge can reach the ground, when the truck lies over
  if (high.length > 1) { const x0 = Math.min(...high.map(p => p[0])), x1 = Math.max(...high.map(p => p[0])); for (let k = 0; k <= 4; k++) cab.push({ x: x0 + (x1 - x0) * k / 4 + P.back, z: high[0][1] - P.cgS, w: 0.68 * P.half[0], nx: 0, nz: 0, wait: [0, 0] }); }
  return [ring(keel, 0), ring(keel, 0.3), ring(half, (0.3 + wide) / 2), [...ring(sill, wide), ...cab]];
}
function convex(p: number[][]): number[][] {
  const q = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: number[][]) => { const o: number[][] = []; for (const c of l) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (c[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (c[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(c); } o.pop(); return o; };
  return [...half(q), ...half(q.reverse())];
}
