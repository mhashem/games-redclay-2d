// The marks that tyres leave on ground too hard for a rut: a line of cells along the road, as long as the course. It only watches the simulation.
// A cell remembers the strongest mark it ever got, so a place shows its track however often and in whichever direction somebody drives over it.
import { CELL_S } from '../sim/ground';
import { clamp } from '../sim/course2d.js';
import { trackOn, type Mix } from './surfaces';

/** What a wheel tells its track. */
export interface Foot { s: number; on: boolean; slip: number; rock: number; wet: number; water: boolean }
/** How clear the tread is to be seen, and how much rubber lies there, 0 to 1. */
export interface Mark { pressed: number; rubber: number }

/** Half of the tyre's length on the ground, m. A guess, the same for every tyre. */
const PATCH = 0.1;
/** Further than this no wheel gets from one picture to the next: it has been put somewhere else, m. A guess: a truck would have to do 300 m/s at 60 pictures a second. */
const JUMP = 5;

export class Tracks {
  /** Goes up when a mark changes, so the picture knows when to redraw. */ version = 0;
  private readonly pressed: Float32Array; private readonly rubber: Float32Array; /** Where each axle left its last mark. */ private readonly last = [NaN, NaN];
  constructor(length: number) { const n = Math.ceil(length / CELL_S) + 2; this.pressed = new Float32Array(n); this.rubber = new Float32Array(n); }

  /** One axle since the last picture: every cell it came over is marked. */
  tread(axle: number, mix: Mix, o: Foot): void {
    const was = this.last[axle]; this.last[axle] = o.on ? o.s : NaN; if (!o.on) return;
    const from = Math.abs(o.s - was) < JUMP ? was : o.s, mark = trackOn(mix, o), pressed = Math.fround(mark.pressed), rubber = Math.fround(mark.rubber), /* as the cells keep them, or an old mark would count as new */ a = Math.max(0, Math.round((Math.min(from, o.s) - PATCH) / CELL_S)), b = Math.min(this.pressed.length - 1, Math.round((Math.max(from, o.s) + PATCH) / CELL_S));
    for (let i = a; i <= b; i++) if (pressed > this.pressed[i] || rubber > this.rubber[i]) { this.pressed[i] = Math.max(pressed, this.pressed[i]); this.rubber[i] = Math.max(rubber, this.rubber[i]); this.version++; }
  }
  /** A restart: the road is as good as new. */
  clear(): void { this.pressed.fill(0); this.rubber.fill(0); this.last.fill(NaN); this.version++; }
  at(s: number): Mark {
    const q = clamp(s / CELL_S, 0, this.pressed.length - 1.001), i = Math.floor(q), f = q - i, mid = (l: Float32Array) => l[i] * (1 - f) + l[i + 1] * f; return { pressed: mid(this.pressed), rubber: mid(this.rubber) };
  }
}
