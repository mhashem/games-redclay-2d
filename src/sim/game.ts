// The rules: what counts, what it costs, who helps when you are stuck. No page and no drawing in here.
import rules from '../data/rules.json';
import { clamp, type Obstacle } from './course2d.js';
import { Ground, type CourseName } from './ground';
import { Loose } from './loose';
import { fit, G, stop, type Range, type Stop, type TruckSpec } from './trucks';
import { CRAWL, STEP, Truck, type TruckEvent } from './truck';

export type { CourseName };
export type Phase = 'count' | 'drive' | 'done';
export interface Pedals { gas: number; brake: number; hand: boolean }
export interface Best { time: number; stars: number; tows: number; medal: number; splits: number[] }
export type GameEvent = TruckEvent | { type: 'count'; left: number } | { type: 'go' } | { type: 'cleared'; name: string; cost: number } | { type: 'checkpoint'; gap: number | null } | { type: 'done' } | { type: 'towed'; tip: string } | { type: 'righted' | 'blow'; cost: number } | { type: 'say'; text: string; bad?: boolean };

export const NAMES: Record<string, [string, string]> = {
  climb: ['Loose climb', 'Steady gas, do not let the tyres dig'], ruts: ['Deep ruts', 'Crawl through, one axle at a time'], logs: ['Fallen trunks', 'One axle at a time'],
  rocks: ['Rock garden', 'Softer tyres, slow and steady'], bog: ['Bog', 'Keep your momentum'], steps: ['Rock steps', 'Creep up, one axle at a time'], side: ['Long rollers', 'Ease over each one'],
  ford: ['Ford', 'Walking pace, no splash'], boulders: ['Boulder field', 'One axle at a time'], ditch: ['Ditch', 'Down slowly, up with steady gas'], drop: ['Steep drop', 'Low range holds you back'],
  whoops: ['Whoops', 'Ease off, let the springs work'], dune: ['Big dune', 'Keep your momentum to the top'], ledge: ['Rock shelves', 'Front wheels up, then the rear'], sand: ['Soft sand', 'Low pressure, never stop'], crest: ['Sharp crest', 'Creep over, mind the belly'],
  twist: ['Deep holes', 'Slow, both ends will dip'], drift: ['Snow drifts', 'Roll through, do not spin'], ice: ['Ice sheet', 'Feather the gas, no sudden brake'], corduroy: ['Log road', 'Slow, the logs shake the axles'], bridge: ['Broken bridge', 'Two boards are missing, creep over'],
  stairs: ['Rock stairs', 'Creep up, one step at a time'], gully: ['Three gullies', 'Down slowly, up with steady gas'], slab: ['Slickrock slab', 'Low range, steady gas'], washout: ['Washout', 'The road has sunk, creep in'], potholes: ['Potholes', 'Slow, let the springs work']
};
export const CHECKPOINTS = [501, 978, 1454, 1931];
/** Obstacles that a slow truck cannot pass however well it grips. */
const MOMENTUM = new Set(['climb', 'bog', 'dune', 'sand', 'drift', 'slab', 'drop']);
/** Seconds of pedal without getting a metre further, for a truck that rolls to and fro in a hole. */
export const BARREN = 12;
export const STUCK_AFTER = 2.2, STUCK_BELOW = 0.12, PULL_BACK = 9;
/** A rollover in the race: seconds until the run is stopped, and seconds it costs. */
const ROLL_STOP = 1, ROLL_COST = 5;
/** A hard blow in the race: the tyres carry this many times the weight of the truck, or a little less once air is let out. It costs this many seconds, and what follows within `apart` seconds belongs to it. */
const { weights: BLOW, soft: BLOW_SOFT, cost: BLOW_COST, apart: BLOW_APART } = rules.blow;
/** Seconds on all four wheels after which a truck stood well there. On a bumpy race nobody stays down for longer at full speed: with half a
 *  second the truck was put back by up to 1.4 km. Our own estimate. */
const STOOD = 0.1;
/** Seconds the right way up, hops included, after which a rollover is behind it. Our own estimate. */
const RECOVERED = 1;
/** What the sign says to a vehicle that has not got the range it asks for. */
const WITHOUT: Record<string, string> = { drop: 'Brake gently all the way down', slab: 'First gear, steady gas' };
const RANK: Record<Range, number> = { '2H': 0, '4H': 1, '4L': 2 };

export class Game {
  readonly ground: Ground; readonly loose: Loose; readonly truck: Truck;
  phase: Phase; count = 3; time = 0; tows = 0;
  /** Seconds the truck has been stuck, and whether help is on offer. */
  stuck = 0; help = false;
  /** Obstacles or checkpoints behind the player, and what each obstacle cost the weaker axle. */
  passed = 0; costs: number[] = []; splits: number[] = [];
  stars = 0; medal = 0;
  /** How often the truck ended up on its roof, how many hard blows it took in the race, and the seconds that both have put on the clock. */
  rolls = 0; blows = 0; fined = 0;
  // The driver's switches
  locks = 0; crawl = 0; manual = false;
  events: GameEvent[] = [];
  private before = [1, 1]; private moving = 0; private anchor = -99; private idle = 0; private readonly psiSteps: number[];
  /** Furthest place reached, and seconds of pedal since the truck last got a metre further. */
  private furthest = -99; private barren = 0; private spinning = 0;
  /** A rollover that is not over yet, seconds left until the race is stopped for it, how long the truck has been the right way up and how long on its wheels, and where it last stood well. */
  private fell = false; private over = 0; private upright = 0; private stood = 0; private stand: number;
  /** Seconds until another blow is a new one, and whether the truck has been upside down since it last stood well. */
  private sore = 0; private turned = false;
  /** Which obstacle the last winch was for, the advice given there already, and what snapped the axle last. */
  private towedAt = -1; private told: string[] = []; private snap: '' | 'blow' | 'twist' = '';

  constructor(readonly course: CourseName, readonly sp: TruckSpec, readonly best: Best | null = null, ground?: Ground) {
    this.ground = ground ?? new Ground(course); this.ground.heal();
    this.loose = new Loose(this.ground); this.truck = new Truck(sp, this.ground, this.ground.course.START); this.truck.planar = true;
    this.truck.loose = this.loose; this.truck.wear = course !== 'race'; this.loose.wake(this.truck.s);
    this.phase = course === 'race' ? 'count' : 'drive';
    this.stand = this.truck.s; const T = sp.tyre; this.psiSteps = [T.road, Math.round((T.road + T.trail) / 2), T.trail, T.floor];
    for (let i = 0; i < 120; i++) this.truck.step({ gas: 0, brake: 0, hand: true }); this.truck.events.length = 0; // let it settle
  }

  get trail(): boolean { return this.course !== 'race'; }
  /** Weaker axle, 0 to 1. */
  get health(): number { return Math.min(...this.truck.health); }
  get progress(): number { const c = this.ground.course; return clamp((this.truck.s - c.START) / (c.FINISH - c.START), 0, 1); }

  /** The best range this vehicle has for a place that asks for `need`. */
  fit(need: Range): Range { return fit(this.sp.modes, need); }
  /** What an obstacle asks of this vehicle, in the words of its own lever. The board beside the road and the sign at the top both say this. */
  asks(o: Obstacle): Stop | 'Slow' { const need = o.need as Range, best = this.fit(need); return need === '4L' && best !== need ? 'Slow' : stop(this.sp.modes, best); }
  /** The obstacle ahead or under the truck, what the sign tells this vehicle, and whether the selected range is enough for it. */
  get sign(): { kind: string; name: string; hint: string; need: Stop | 'Slow'; enough: boolean; distance: number } | null {
    const o = this.trail ? this.ground.course.obs[this.passed] : undefined; if (!o) return null;
    const t = this.truck, need = o.need as Range, best = this.fit(need), asked = t.nextRange ?? t.range, [name, hint] = NAMES[o.kind];
    return { kind: o.kind, name, hint: best === need ? hint : WITHOUT[o.kind] ?? hint, need: this.asks(o), enough: RANK[asked] >= RANK[best], distance: Math.max(0, o.s - o.half - (t.s + this.sp.half[1])) };
  }

  // ---------- Switches ----------
  private say(text: string, bad = false): void { this.events.push({ type: 'say', text, bad }); }

  setRange(r: Range): boolean {
    const t = this.truck, was = t.nextRange ?? t.range, why = t.setRange(r);
    if (why === 'none') this.say(`This truck has no ${r}`, true);
    if (why === 'slow') { const low = r === '4L' || t.range === '4L'; this.say(low ? `Slow down below ${Math.floor(this.sp.lowBelow * 3.6)} km/h for ${r}` : 'Slow down first', true); }
    if (why) return false;
    if (this.sp.centre !== undefined && (r === '4L') !== (was === '4L')) this.locks = 0; // the centre lock is no axle lock
    if (was !== r) { if (r !== '4L') { this.crawl = 0; this.locks = Math.min(this.locks, this.lockSteps(r)); } this.say({ '2H': '2H, rear wheels only', '4H': '4H, all four wheels', '4L': '4L, low range' }[r]); }
    return true;
  }
  /** Left and right wheels meet the same ground, so only a lock between front and rear matters: Atlas has one. */
  lockSteps(r: Range = this.truck.nextRange ?? this.truck.range): number { return this.sp.centre !== undefined && r !== '4L' ? 1 : 0; }
  get lockName(): string { return this.locks ? 'Centre' : 'Open'; }
  stepLocks(): void {
    const n = this.lockSteps(); if (!n) return;
    this.locks = (this.locks + 1) % (n + 1); this.say(this.locks ? 'Centre locked: front and rear turn together' : 'Centre open');
  }
  /** Road, middle, trail, floor pressure, then round again. */
  stepTyres(): boolean {
    const t = this.truck, i = this.psiSteps.findIndex(p => p < t.psi - 0.5), next = i < 0 ? this.psiSteps[0] : this.psiSteps[i], was = t.psi;
    if (t.setPressure(next)) { this.say('Stop to change the tyre pressure', true); return false; }
    this.say(`${Math.round(t.psi)} psi${t.psi < was ? ', softer: more grip' : ', road pressure'}`); return true;
  }
  stepCrawl(): void {
    if (!this.truck.low) { this.crawl = 0; this.say(this.sp.modes.includes('4L') ? 'Crawl control works in 4L' : 'No crawl control without a low range', true); return; }
    this.crawl = (this.crawl + 1) % (CRAWL.length + 1); this.say(this.crawl ? `Crawl control ${(CRAWL[this.crawl - 1] * 3.6).toFixed(1)} km/h` : 'Crawl control off');
  }
  setManual(on: boolean): void { if (this.sp.belt) { this.say('A belt drive has no gears to change'); return; } this.manual = on; this.say(on ? 'Manual gears' : 'Automatic gears'); }
  askGear(way: 1 | -1): void { if (!this.manual) this.setManual(true); if (this.manual) this.truck.askGear(way); }

  /** What the obstacle under the truck has cost so far: the most either axle lost. */
  private charge(): number { const t = this.truck, lost = Math.max(0, ...t.health.map((h, a) => this.before[a] - h)); this.before = [...t.health]; return this.costs[this.passed] = (this.costs[this.passed] ?? 0) + lost; }

  /** What a friend beside the road would say after a winch: another piece of advice each time in a row, as far as it applies. */
  private tip(): string {
    const o = this.trail ? this.ground.course.obs[this.passed] : undefined, snap = this.snap; this.snap = ''; if (!o) return ''; const t = this.truck, asked = t.nextRange ?? t.range, need = this.fit(o.need as Range), tips: string[] = [];
    if (this.towedAt !== this.passed) this.told = []; this.towedAt = this.passed; if (snap) return snap === 'blow' ? 'Slower, one axle at a time' : 'Less gas once a tyre grips';
    if (RANK[asked] < RANK[need]) tips.push(`Try ${need}`); if (t.psi > this.sp.tyre.trail + 0.5) tips.push('Let air out of the tyres');
    if (this.ground.cold(o.s) && o.kind !== 'drift' && this.spinning > 0.5) tips.push('Less gas, spinning wheels lose the snow'); tips.push(MOMENTUM.has(o.kind) ? 'Take a run-up and stay on the gas' : 'Push harder over the edge', 'Back up, then go faster'); let next = tips.find(x => !this.told.includes(x)); if (!next) { const last = this.told.at(-1); this.told = []; next = tips.find(x => x !== last)!; } this.told.push(next); return next;
  }

  /** Winch on the trail, back on the road in the race. */
  rescue(): void {
    if (this.phase !== 'drive' || !this.help) return;
    const t = this.truck, c = this.ground.course; let to = clamp(t.s - PULL_BACK, c.START, c.FINISH - PULL_BACK); // who slid over the finish on the roof comes back for it
    if (this.trail) { const o = c.obs[this.passed]; if (o && t.s > o.s - o.half - PULL_BACK) to = Math.max(c.START, o.s - o.half - PULL_BACK); this.charge(); t.repair(); this.before = [1, 1]; if (!this.fell) this.tows++; /* a rollover has paid for it already */ }
    else to = Math.max(c.START, t.s - 4);
    this.putBack(to); this.events.push({ type: 'towed', tip: this.tip() });
  }
  private putBack(to: number): void { this.truck.place(to); this.truck.events.length = 0; this.stuck = this.idle = this.barren = 0; this.furthest = to; this.help = this.fell = false; this.stood = this.upright = this.crawl = 0; this.loose.wake(to); }

  // ---------- One step of 1/120 s ----------
  step(p: Pedals): void {
    const t = this.truck, dt = STEP;
    if (this.phase === 'count') {
      const was = Math.ceil(this.count); this.count -= dt; if (Math.ceil(this.count) !== was && this.count > 0) this.events.push({ type: 'count', left: Math.ceil(this.count) });
      if (this.count <= 0) { this.phase = 'drive'; this.events.push({ type: 'go' }); }
      this.move({ gas: 0, brake: 0, hand: true }); return;
    }
    if (this.phase === 'done') { this.move({ gas: 0, brake: Math.abs(t.v) > 0.3 && t.dir > 0 ? 0.5 : 0, hand: true }); return; }
    this.time += dt; if (p.brake > 0.05) this.crawl = 0; this.move(p);
    if (this.over > 0) { if ((this.over -= dt) <= 0) { this.over = 0; this.fine(ROLL_COST); this.putBack(this.stand); this.events.push({ type: 'righted', cost: ROLL_COST }); } return; }
    if (!this.trail) this.feel(dt);

    const tipped = Math.cos(t.pitch) < 0.41, still = Math.abs(t.v) < 1, snapped = t.broken[0] || t.broken[1];
    const pressing = p.gas > 0.05 || p.brake > 0.05 || this.crawl > 0;
    this.stuck = pressing && Math.abs(t.v) < STUCK_BELOW && t.changing <= 0 || tipped && still ? this.stuck + dt : 0;
    this.spinning += ((t.slip > 0.7 ? 1 : 0) - this.spinning) * dt;
    // A truck that shakes in place against a log or a wall is stuck too, though it never stands still: 5 s of pedal within 30 cm
    if (Math.abs(t.s - this.anchor) > 0.3 || t.changing > 0) { this.anchor = t.s; this.idle = 0; } else if (pressing) this.idle += dt;
    // Whoever backs up further than the winch would pull does it on purpose, and starts anew from there
    if (t.s > this.furthest + 1 || p.brake > 0.05 && t.s < this.furthest - PULL_BACK) { this.furthest = t.s; this.barren = 0; } else if (p.gas > 0.05 || this.crawl > 0) this.barren += dt;
    this.moving = Math.abs(t.v) > 0.3 && !tipped ? this.moving + dt : 0;
    this.stood = !tipped && t.wheels.every(w => w.on) ? this.stood + dt : 0; if (this.stood > STOOD) this.stand = t.s;
    this.upright = tipped ? 0 : this.upright + dt; if (this.upright > RECOVERED) this.fell = false;
    this.help = snapped || (this.help ? (this.moving < 0.5 || this.idle > 1 || this.barren >= BARREN) && Math.abs(t.v) < 3 : this.stuck >= STUCK_AFTER || this.idle >= 5 || this.barren >= BARREN && Math.abs(t.v) < 1);

    if (tipped) return; // nothing counts upside down: neither an obstacle nor a checkpoint nor the finish
    const c = this.ground.course, rear = t.s - this.sp.LrS;
    if (this.trail) {
      const o = c.obs[this.passed];
      if (o && rear > o.s + o.half) { const cost = Math.min(1, this.charge()); this.passed++; this.events.push({ type: 'cleared', name: NAMES[o.kind][0], cost }); }
    } else if (this.passed < CHECKPOINTS.length && t.s >= CHECKPOINTS[this.passed]) {
      const b = this.best?.splits[this.passed]; this.splits.push(this.time); this.passed++; this.events.push({ type: 'checkpoint', gap: b === undefined ? null : this.time - b });
    }
    if (t.s >= c.FINISH) this.finish();
  }
  private move(p: Pedals): void {
    this.loose.wake(this.truck.s);
    this.truck.step({ gas: p.gas, brake: p.brake, hand: p.hand, locks: this.locks, manual: this.manual, crawl: this.crawl });
    this.loose.step();
    for (const e of this.truck.events.splice(0)) { if (e.type === 'rolled' && !this.roll()) continue; this.events.push(e); if (e.type === 'break') this.snap = e.why; }
  }
  private fine(seconds: number): void { this.time += seconds; this.fined += seconds; }
  /** From how many weights on the tyres a blow is a hard one. A soft tyre takes the peak off the same fall, as a soft spring does: by the root
   *  of its stiffness, which follows its pressure. So the limit comes down with it, until the stops of the axles do the work and not the air. */
  private get hardFrom(): number { return Math.max(BLOW_SOFT, 1 + (BLOW - 1) * Math.sqrt(this.truck.psi / this.sp.tyre.road)); }
  /** Whoever comes down too hard, or runs into a slope too fast, pays for it in the race. A trail has its axles for that. A full turn
   *  that ends on the wheels stays free: it is fun, and to land it is skill. */
  private feel(dt: number): void {
    const hard = this.truck.wheels.reduce((sum, w) => sum + w.load, 0) > this.hardFrom * this.sp.mass * G;
    if (hard && this.sore <= 0 && !this.turned) { this.blows++; this.fine(BLOW_COST); this.events.push({ type: 'blow', cost: BLOW_COST }); }
    this.sore = hard ? BLOW_APART : this.sore - dt; if (Math.cos(this.truck.pitch) < 0) this.turned = true; else if (this.stood > STOOD) this.turned = false;
  }
  /** The truck lies on its roof: the race is stopped soon, a trail costs a winch. Until it has stood well again it is the same accident. */
  private roll(): boolean {
    if (this.phase !== 'drive' || this.fell) return false;
    this.fell = true; this.rolls++; if (this.trail) this.tows++; else { this.over = ROLL_STOP; this.help = false; } return true;
  }
  private finish(): void {
    this.phase = 'done';
    if (this.trail) this.stars = this.tows === 0 && this.health >= 0.75 ? 3 : this.tows <= 2 && this.health >= 0.40 ? 2 : 1;
    else { this.splits.push(this.time); const m = this.sp.medals2D ?? []; this.medal = this.time <= m[0] ? 3 : this.time <= m[1] ? 2 : this.time <= m[2] ? 1 : 0; }
    this.events.push({ type: 'done' });
  }
  result(): Best { return { time: this.time, stars: this.stars, tows: this.tows, medal: this.medal, splits: this.splits }; }
}

/** Is a a better result than b? Stars first on the trail, then fewer tows, then time. In the race only time counts. */
export const better = (course: CourseName, a: Best, b: Best | null): boolean => !b || (course === 'race' ? a.time < b.time : a.stars !== b.stars ? a.stars > b.stars : a.tows !== b.tows ? a.tows < b.tows : a.time < b.time);
