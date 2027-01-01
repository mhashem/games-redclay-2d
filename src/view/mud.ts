// Mud on the truck, spot by spot. It sticks where a clod really hit the bodywork, runs down while it is wet, dries,
// and goes away only where water reaches it. Nothing in here touches the page, so tests can run it.
import type { Cling } from './surfaces';
export const COLS = 128, ROWS = 56, SECTORS = 24;
/** Above this speed of the tread, 40 km/h, snow flies out of it again, m/s. From issue #38; how fast it does is tuned by eye. */
const HOLDS = 11.1;

/** Where the bodywork is: left edge, top edge, width and height in metres from the frame's balance point. */
export type Frame = readonly [number, number, number, number];
const clamp = (v: number, a: number, b: number): number => v < a ? a : v > b ? b : v;

export class Mud {
  /** For every spot: how much mud (red) and how wet it is (green), 0 to 255. */
  readonly data = new Uint8Array(COLS * ROWS * 4);
  /** Amount and wetness on two tyres, in sectors that turn with the wheel, and how much of the amount is snow. */
  readonly tread = [0, 1].map(() => ({ mud: new Float32Array(SECTORS), wet: new Float32Array(SECTORS), snow: new Float32Array(SECTORS) }));
  changed = true; private drip = 0; private rest = 0;

  /** `solid` tells whether a spot of the picture is bodywork. */
  constructor(readonly frame: Frame, private readonly solid: (col: number, row: number) => boolean = () => true) { for (let i = 0; i < COLS * ROWS; i++) this.data[i * 4 + 3] = 255; }

  private col(x: number): number { return (x - this.frame[0]) / this.frame[2] * COLS; }
  private row(y: number): number { return (this.frame[1] - y) / this.frame[3] * ROWS; }
  /** Is there bodywork at this place? */
  hits(x: number, y: number): boolean { const c = Math.floor(this.col(x)), r = Math.floor(this.row(y)); return c >= 0 && r >= 0 && c < COLS && r < ROWS && this.solid(c, r); }

  /** A clod lands: `amount` 0 to 1 in the middle, thinning out over `radius` metres. A negative amount is a splash of clean water. */
  splat(x: number, y: number, radius: number, amount: number): void {
    const cx = this.col(x), cy = this.row(y), rx = Math.max(0.8, radius / this.frame[2] * COLS), ry = Math.max(0.8, radius / this.frame[3] * ROWS);
    for (let r = Math.max(0, Math.floor(cy - ry)); r <= Math.min(ROWS - 1, cy + ry); r++) for (let c = Math.max(0, Math.floor(cx - rx)); c <= Math.min(COLS - 1, cx + rx); c++) {
      const q = ((c + 0.5 - cx) / rx) ** 2 + ((r + 0.5 - cy) / ry) ** 2; if (q >= 1) continue; const k = (r * COLS + c) * 4;
      this.data[k] = clamp(this.data[k] + amount * (1 - q) * 255, 0, 255); this.data[k + 1] = Math.max(this.data[k + 1], 255 * (1 - q)); this.changed = true;
    }
  }

  /** Water stands at `depth(x, y)` metres above a spot of the body (negative: the spot is dry). Only what is under water is rinsed. */
  wash(depth: (x: number, y: number) => number, speed: number, dt: number): void {
    const [x0, top, w, h] = this.frame, take = (0.35 + 0.45 * Math.min(4, Math.abs(speed))) * dt * 255;
    for (let r = ROWS - 1; r >= 0; r--) { let any = false;
      for (let c = 0; c < COLS; c++) { const d = depth(x0 + (c + 0.5) / COLS * w, top - (r + 0.5) / ROWS * h); if (d <= 0) continue; any = true; const k = (r * COLS + c) * 4, v = this.data[k]; if (v) this.data[k] = Math.max(0, v - Math.max(1, take * Math.min(1, 0.35 + d * 4))); this.data[k + 1] = 255; this.changed = true; }
      if (!any && r < ROWS / 2) break; }
  }

  /** Wet mud slides down in trickles and dries. */
  settle(dt: number, chance: () => number): void {
    this.drip += dt * 90; const d = this.data;
    for (; this.drip >= 1; this.drip--) { const c = Math.floor(chance() * COLS); for (let r = ROWS - 2; r >= 0; r--) { const k = (r * COLS + c) * 4, below = k + COLS * 4; if (d[k] > 120 && d[k + 1] > 110 && this.solid(c, r + 1) && d[below] < 235) { const m = Math.min(22, 255 - d[below], d[k] - 90); if (m <= 0) continue; d[k] -= m; d[below] += m; d[below + 1] = Math.max(d[below + 1], d[k + 1] - 6); this.changed = true; } } }
    this.rest += dt * 9; if (this.rest >= 1) { const n = Math.floor(this.rest); this.rest -= n; for (let k = 1; k < d.length; k += 4) if (d[k]) { d[k] = Math.max(0, d[k] - n); this.changed = true; } }
    for (const t of this.tread) for (let i = 0; i < SECTORS; i++) t.wet[i] = Math.max(0, t.wet[i] - dt * 0.04);
  }

  /** Tyre `i` (0 front, 1 rear), turned by `spin`: picks up mud where it touches the ground, loses it by spinning fast and in water up to `depth` metres. `clings`: the snow it rolls on. */
  roll(i: number, spin: number, radius: number, mud: number, depth: number, speed: number, dt: number, clings?: Cling): void {
    const T = this.tread[i], fast = Math.abs(speed), v = Math.min(12, fast);
    for (let k = 0; k < SECTORS; k++) {
      if (fast > HOLDS) { const off = Math.min(T.snow[k], dt * (fast - HOLDS) * 0.06); T.snow[k] -= off; T.mud[k] -= off; }
      const at = (k + 0.5) / SECTORS * 2 * Math.PI - spin, up = (1 + Math.sin(at)) * radius; // height of this sector above the ground
      if (depth > up) { T.mud[k] = Math.max(0, T.mud[k] - dt * (0.5 + v * 0.35)); T.wet[k] = 1; }
      else if (mud > 0.35 && up < 0.10 * radius) { T.mud[k] = Math.min(1, T.mud[k] + dt * (0.8 + v) * mud); T.wet[k] = 1; }
      else if (clings && fast <= clings.upTo && up < 0.10 * radius && T.snow[k] < clings.most) { const more = Math.min(clings.most - T.snow[k], dt * (0.8 + v) * clings.fast); T.snow[k] += more; T.mud[k] = Math.max(T.snow[k], Math.min(1, T.mud[k] + more)); }
      else if (v > 7 && T.mud[k] > 0.35) T.mud[k] -= dt * (v - 7) * 0.02 * T.wet[k];
    }
  }

  /** Average amount of mud, 0 to 1, between two places along the truck and two heights. */
  amount(x0: number, x1: number, y0 = -9, y1 = 9): number { let sum = 0, n = 0; const [a, top, w, h] = this.frame; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const x = a + (c + 0.5) / COLS * w, y = top - (r + 0.5) / ROWS * h; if (x < x0 || x > x1 || y < y0 || y > y1 || !this.solid(c, r)) continue; sum += this.data[(r * COLS + c) * 4]; n++; } return n ? sum / n / 255 : 0; }
}

/**
 * How a wheel throws mud or water when it drops into it. `along` and `into` are the wheel's speed along the ground and down into it, `slope`
 * is the rise of the ground. A flat entry pushes a low jet forward; a steep one throws it up, to the front and to the back.
 */
export function thrown(along: number, into: number, slope: number, chance: () => number): { vs: number; vy: number } {
  const steep = Math.atan2(into, Math.abs(along) + 0.3), ahead = chance() < 0.86 - 0.40 * Math.min(1, steep / 1.2) ? 1 : -1;
  const up = 0.62 + 0.72 * steep + (chance() - 0.5) * 0.8, power = (0.58 * Math.abs(along) + 1.15 * into) * (0.45 + 0.75 * chance()), turn = Math.atan(slope), dir = Math.sign(along || 1) * ahead;
  const x = Math.cos(up) * dir * power + along * 0.35, y = Math.sin(up) * power; return { vs: x * Math.cos(turn) - y * Math.sin(turn), vy: x * Math.sin(turn) + y * Math.cos(turn) };
}
