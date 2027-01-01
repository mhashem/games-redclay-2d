// Mud on the truck, spot by spot. It sticks where a clod really hit the bodywork, runs down while it is wet, dries,
// and goes away only where water reaches it. Nothing in here touches the page, so tests can run it.
import type { TruckSpec } from '../sim/trucks';
import type { Cling } from './surfaces';
export const COLS = 128, ROWS = 56, SECTORS = 24;
/** Above this speed of the tread, 40 km/h, snow flies out of it again, m/s. From issue #38; how fast it does is tuned by eye. */
const HOLDS = 11.1;
/** How much of a full layer of snow standing water melts in a second. A guess: gone at once to the eye. */
const MELTS = 6;

/** Where the bodywork is: left edge, top edge, width and height in metres from the frame's balance point. */
export type Frame = readonly [number, number, number, number];
const clamp = (v: number, a: number, b: number): number => v < a ? a : v > b ? b : v;

/** What the bodywork does to snow at one place: how much of it stays there, 0 to 1, and whether the engine warms it from below. */
export interface Body { keeps(x: number, y: number): number; warm(x: number, y: number): boolean }
/**
 * Snow packs in round the wheels, lies thinner on the sides the higher it gets, and hardly holds on the cab, so the driver stays to be seen.
 * The cab lies under the highest points of the hull. All shares are guesses tuned by eye, and every engine is taken to be in front.
 */
export function bodyOf(sp: TruckSpec): Body {
  const hub = sp.axleY - sp.cgS, hull = sp.hull!.map(p => [p[0] + sp.back, p[1] - sp.cgS]), roof = Math.max(...hull.map(p => p[1])), high = hull.filter(p => p[1] > roof - 0.15).map(p => p[0]), belt = hub + 0.6 * (roof - hub), from = Math.min(...high) - 0.35, to = Math.max(...high) + 0.35;
  const cab = (x: number, y: number): boolean => y > belt && x > from && x < to, side = (y: number): number => 0.75 - 0.35 * clamp((y - hub) / (belt - hub), 0, 1);
  return { warm: (x, y) => x > sp.LfS - sp.R && y > hub + 1.5 * sp.R && !cab(x, y), keeps: (x, y) => cab(x, y) ? 0.1 : Math.min(Math.hypot(x - sp.LfS, y - hub), Math.hypot(x + sp.LrS, y - hub)) < 1.6 * sp.R ? 1 : side(y) };
}

export class Mud {
  /** For every spot: how much lies on it (red), how wet it is (green) and how much of it is snow (blue), 0 to 255. The rest is mud. */
  readonly data = new Uint8Array(COLS * ROWS * 4);
  /** Amount and wetness on two tyres, in sectors that turn with the wheel, and how much of the amount is snow. */
  readonly tread = [0, 1].map(() => ({ mud: new Float32Array(SECTORS), wet: new Float32Array(SECTORS), snow: new Float32Array(SECTORS) }));
  changed = true; private drip = 0; private rest = 0;
  /** Snow: whether there is any, pieces that are about to fall, what the bonnet has yet to melt. */
  private snowy = false; private loose = 0; private melt = 0;

  /** `solid` tells whether a spot of the picture is bodywork. */
  constructor(readonly frame: Frame, private readonly solid: (col: number, row: number) => boolean = () => true, private readonly body: Body = { keeps: () => 1, warm: () => false }) { for (let i = 0; i < COLS * ROWS; i++) this.data[i * 4 + 3] = 255; }

  private col(x: number): number { return (x - this.frame[0]) / this.frame[2] * COLS; }
  private row(y: number): number { return (this.frame[1] - y) / this.frame[3] * ROWS; }
  private x(col: number): number { return this.frame[0] + (col + 0.5) / COLS * this.frame[2]; }
  private y(row: number): number { return this.frame[1] - (row + 0.5) / ROWS * this.frame[3]; }
  /** Is there bodywork at this place? */
  hits(x: number, y: number): boolean { const c = Math.floor(this.col(x)), r = Math.floor(this.row(y)); return c >= 0 && r >= 0 && c < COLS && r < ROWS && this.solid(c, r); }

  /** How much snow holds at this place, 0 to 1. */
  keeps(x: number, y: number): number { return this.body.keeps(x, y); }

  /** A clod lands: `amount` 0 to 1 in the middle, thinning out over `radius` metres. A negative amount is a splash of clean water, which takes mud only. What comes last covers what was there. */
  splat(x: number, y: number, radius: number, amount: number, snow = false): void {
    const cx = this.col(x), cy = this.row(y), rx = Math.max(0.8, radius / this.frame[2] * COLS), ry = Math.max(0.8, radius / this.frame[3] * ROWS);
    for (let r = Math.max(0, Math.floor(cy - ry)); r <= Math.min(ROWS - 1, cy + ry); r++) for (let c = Math.max(0, Math.floor(cx - rx)); c <= Math.min(COLS - 1, cx + rx); c++) {
      const q = ((c + 0.5 - cx) / rx) ** 2 + ((r + 0.5 - cy) / ry) ** 2; if (q >= 1) continue; const k = (r * COLS + c) * 4, more = amount * (1 - q) * 255, white = this.data[k + 2], clay = this.data[k] - white;
      if (snow) { const all = Math.max(white, Math.min(this.body.keeps(this.x(c), this.y(r)) * 255, white + more)); this.snowy = true; this.data[k] = Math.min(255, clay + all); this.data[k + 2] = all; this.changed = true; continue; }
      const mud = clamp(clay + more, 0, 255), rest = Math.min(white, 255 - mud); this.data[k] = mud + rest; this.data[k + 2] = rest; this.data[k + 1] = Math.max(this.data[k + 1], 255 * (1 - q)); this.changed = true;
    }
  }

  /** Snow that a wheel with its middle at `x`, `y` throws up packs into the arch: most above the tyre and behind it. `across`: size of the lump, m. `way`: 1 when it rolls ahead, -1 in reverse. */
  pack(x: number, y: number, radius: number, across: number, way: number, chance: () => number): void {
    const a = Math.PI * (1.1 - 0.9 * chance()), far = radius * (1.05 + 0.5 * chance()); this.splat(x + way * Math.cos(a) * far, y + Math.sin(a) * far, 0.05 + 0.08 * chance(), across * 3, true);
  }

  /** Water stands at `depth(x, y)` metres above a spot of the body (negative: the spot is dry). Only what is under water is rinsed. */
  wash(depth: (x: number, y: number) => number, speed: number, dt: number): void {
    const take = (0.35 + 0.45 * Math.min(4, Math.abs(speed))) * dt * 255;
    for (let r = ROWS - 1; r >= 0; r--) { let any = false;
      for (let c = 0; c < COLS; c++) { const d = depth(this.x(c), this.y(r)); if (d <= 0) continue; any = true; const k = (r * COLS + c) * 4, white = this.data[k + 2], v = this.data[k] - white, rest = Math.max(0, white - Math.max(1, MELTS * dt * 255)); this.data[k] = rest + Math.max(0, v - Math.max(1, take * Math.min(1, 0.35 + d * 4))); this.data[k + 2] = rest; this.data[k + 1] = 255; this.changed = true; }
      if (!any && r < ROWS / 2) break; }
  }

  /** Wet mud slides down in trickles and dries. Snow falls off in pieces, see `shed`; `jolt` is how hard the road shakes the body, in g. */
  settle(dt: number, chance: () => number, jolt = 0): void {
    if (this.snowy) this.shed(dt, chance, jolt);
    this.drip += dt * 90; const d = this.data;
    for (; this.drip >= 1; this.drip--) { const c = Math.floor(chance() * COLS); for (let r = ROWS - 2; r >= 0; r--) { const k = (r * COLS + c) * 4, below = k + COLS * 4, clay = d[k] - d[k + 2]; if (clay > 120 && d[k + 1] > 110 && this.solid(c, r + 1) && d[below] < 235) { const m = Math.min(22, 255 - d[below], clay - 90); if (m <= 0) continue; d[k] -= m; d[below] += m; d[below + 1] = Math.max(d[below + 1], d[k + 1] - 6); this.changed = true; } } }
    this.rest += dt * 9; if (this.rest >= 1) { const n = Math.floor(this.rest); this.rest -= n; for (let k = 1; k < d.length; k += 4) if (d[k]) { d[k] = Math.max(0, d[k] - n); this.changed = true; } }
    for (const t of this.tread) for (let i = 0; i < SECTORS; i++) t.wet[i] = Math.max(0, t.wet[i] - dt * 0.04);
  }

  /** Every now and then a piece of snow comes off, sooner on a rough road, and what lies on the warm bonnet thins out. How fast is tuned by eye. */
  private shed(dt: number, chance: () => number, jolt: number): void {
    const d = this.data, take = (k: number, much: number): void => { const off = Math.min(d[k + 2], much); if (off) { d[k] -= off; d[k + 2] -= off; this.changed = true; } };
    this.loose += dt * (0.6 + 12 * clamp(jolt - 0.3, 0, 2));
    for (; this.loose >= 1; this.loose--) {
      const cx = chance() * COLS, cy = chance() * ROWS, big = 0.08 + 0.12 * chance(), rx = big / this.frame[2] * COLS, ry = big / this.frame[3] * ROWS;
      for (let r = Math.max(0, Math.floor(cy - ry)); r <= Math.min(ROWS - 1, cy + ry); r++) for (let c = Math.max(0, Math.floor(cx - rx)); c <= Math.min(COLS - 1, cx + rx); c++) if (((c + 0.5 - cx) / rx) ** 2 + ((r + 0.5 - cy) / ry) ** 2 < 1) take((r * COLS + c) * 4, 255);
    }
    this.melt += dt * 5; if (this.melt >= 1) { const n = Math.floor(this.melt); this.melt -= n; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (this.body.warm(this.x(c), this.y(r))) take((r * COLS + c) * 4, n); }
  }

  /** Tyre `i` (0 front, 1 rear), turned by `spin`: picks up mud where it touches the ground, loses it by spinning fast and in water up to `depth` metres. `clings`: the snow it rolls on. */
  roll(i: number, spin: number, radius: number, mud: number, depth: number, speed: number, dt: number, clings?: Cling): void {
    const T = this.tread[i], fast = Math.abs(speed), v = Math.min(12, fast);
    for (let k = 0; k < SECTORS; k++) {
      const at = (k + 0.5) / SECTORS * 2 * Math.PI - spin, up = (1 + Math.sin(at)) * radius, foot = up < 0.10 * radius; // height of this sector above the ground
      let white = T.snow[k], clay = T.mud[k] - white; if (fast > HOLDS) white = Math.max(0, white - dt * (fast - HOLDS) * 0.045);
      if (depth > up) { clay = Math.max(0, clay - dt * (0.5 + v * 0.35)); white = Math.max(0, white - dt * MELTS); T.wet[k] = 1; }
      else if (mud > 0.35 && foot) { clay = Math.min(1, clay + dt * (0.8 + v) * mud); white = Math.min(white, 1 - clay); T.wet[k] = 1; }
      else if (clings && foot && fast <= clings.upTo) { white = Math.max(white, Math.min(clings.most, white + dt * (0.8 + v) * clings.fast)); clay = Math.min(clay, 1 - white); }
      else if (v > 7 && clay > 0.35) clay -= dt * (v - 7) * 0.02 * T.wet[k];
      T.snow[k] = white; T.mud[k] = clay + white;
    }
  }

  /** Average amount of mud, 0 to 1, between two places along the truck and two heights; or of the snow in it. */
  amount(x0: number, x1: number, y0 = -9, y1 = 9, of: 'all' | 'snow' = 'all'): number { let sum = 0, n = 0; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const x = this.x(c), y = this.y(r); if (x < x0 || x > x1 || y < y0 || y > y1 || !this.solid(c, r)) continue; sum += this.data[(r * COLS + c) * 4 + (of === 'snow' ? 2 : 0)]; n++; } return n ? sum / n / 255 : 0; }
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
