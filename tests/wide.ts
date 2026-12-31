// The courses as the specification drives them: left and right wheels on ground of their own, with ruts pressed into a grid.
// Only its physics targets use this. The game has one line of ground, see src/sim/ground.ts.
import { clamp, course, type Course, type Ford } from '../src/sim/course2d.js';
import { BUCKET, CELL_S, type CourseName, type Surface } from '../src/sim/ground';
import { isLand, land } from '../src/sim/lands';

const CELL_L = 0.12, HALF_WIDTH = 5.7, COLS = Math.ceil(2 * HALF_WIDTH / CELL_L) + 1;

export class Wide implements Surface {
  readonly flat = false;
  readonly course: Course;
  private readonly rows: number;
  private readonly prints: Float32Array;
  private readonly rocks: [number, number, number, number][][] = [];
  private used = false;
  /** Goes up when a print changes, so the picture knows when to redraw. */
  version = 0;

  constructor(name: CourseName) {
    this.course = isLand(name) ? land(name) : course(name);
    this.rows = Math.ceil(this.course.LEN / CELL_S) + 1;
    this.prints = new Float32Array(COLS * this.rows);
    // The course code looks at every rock on each call. Sorting them by place gives the same answer sooner.
    for (const k of this.course.rocks) for (let b = Math.floor((k[0] - k[2]) / BUCKET); b <= Math.floor((k[0] + k[2]) / BUCKET); b++) (this.rocks[b] ??= []).push(k);
  }

  stone(s: number, l: number): number {
    const near = this.rocks[Math.floor(s / BUCKET)];
    if (!near) return 0;
    let best = 0;
    for (const [a, b, r, h] of near) { const q = ((s - a) ** 2 + (l - b) ** 2) / (r * r); if (q < 1) best = Math.max(best, h * (1 - q) ** 0.75); }
    return best;
  }

  /** The long shape of the road. Both strips of a tyre ask for the same places, so the last answers are kept. */
  private readonly seenAt = new Float64Array(64).fill(NaN); private readonly seen = new Float64Array(64); private next = 0;
  base(s: number): number {
    for (let i = 0; i < 12; i++) { const q = (this.next - 1 - i) & 63; if (this.seenAt[q] === s) return this.seen[q]; }
    const y = this.course.base(s); this.seenAt[this.next] = s; this.seen[this.next] = y; this.next = this.next + 1 & 63; return y;
  }
  /** The course before any truck drove on it. */
  fresh(s: number, l: number): number {
    return this.base(s) + this.course.detail(s, l) + this.stone(s, l);
  }
  height(s: number, l: number): number { return this.used ? this.fresh(s, l) - this.print(s, l) : this.fresh(s, l); }
  wet(s: number): number { return this.course.wet(s); }
  grip(s: number): number { return this.course.grip(s); }
  /** 1 on packed snow, 2 on ice, for the tread of the tyres. The logs and planks of the snow course are swept clean. */
  cold(s: number): number { return this.course.name !== 'snow' || this.course.obs.some(o => (o.kind === 'corduroy' || o.kind === 'bridge') && Math.abs(s - o.s) < o.half) ? 0 : this.course.grip(s) < 0.4 ? 2 : 1; }
  loose(s: number): number { return this.course.loose?.(s) ?? 1 - this.course.grip(s); }
  soft(s: number): number { return this.course.soft?.(s) ?? 0; }
  hard(s: number): number { return this.course.hard?.(s) ?? 0; }
  ford(s: number): Ford | undefined { return this.course.fords.find(f => Math.abs(s - f.s) < 13); }
  water(s: number): number { return this.ford(s)?.level ?? -Infinity; }

  print(s: number, l: number): number {
    if (!this.used) return 0;
    const u = (l + HALF_WIDTH) / CELL_L, v = s / CELL_S, a = Math.floor(u), b = Math.floor(v);
    if (a < 0 || b < 0 || a >= COLS - 1 || b >= this.rows - 1) return 0;
    const f = u - a, g = v - b, q = b * COLS + a, P = this.prints;
    return (P[q] * (1 - f) + P[q + 1] * f) * (1 - g) + (P[q + COLS] * (1 - f) + P[q + COLS + 1] * f) * g;
  }

  /** Move every cell under the tread towards `depth` by `share`, and squeeze up a lip of 22% beside it. */
  press(s: number, l: number, half: number, depth: number, share: number): void {
    const P = this.prints;
    const b0 = Math.max(0, Math.round((s - 0.16) / CELL_S)), b1 = Math.min(this.rows - 1, Math.round((s + 0.16) / CELL_S));
    const a0 = Math.max(0, Math.ceil((l - half - 0.2 + HALF_WIDTH) / CELL_L)), a1 = Math.min(COLS - 1, Math.floor((l + half + 0.2 + HALF_WIDTH) / CELL_L));
    let any = false;
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const q = b * COLS + a, old = P[q], deep = depth;
      if (Math.abs(a * CELL_L - HALF_WIDTH - l) < half + 0.03) {
        if (deep > old) { P[q] += (deep - old) * clamp(share, 0, 1); any = true; }
      } else if (deep > 0.03) {
        const lip = -0.22 * deep;
        if (lip < old && old <= 0) { P[q] += (lip - old) * clamp(share, 0, 1) * 0.6; any = true; }
      }
    }
    if (any) { this.used = true; this.version++; }
  }

  /** A restart: every rut is gone. */
  heal(): void { if (this.used) { this.prints.fill(0); this.used = false; this.version++; } }
}
