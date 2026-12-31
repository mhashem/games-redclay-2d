// The bodywork as points that can touch the ground, worked out once from the outline in the data.
import type { TruckSpec } from './trucks';

/** Place, half width, and which way the bodywork faces there. A corner faces no way of its own. */
export interface BodyPoint { x: number; z: number; w: number; nx: number; nz: number }

/**
 * Points round the body, from the frame's balance point. The underside is flat across the skid plates and rises to the
 * sills, so it is felt along strips: the middle, the edge of the skid plates, halfway out, and the sides (sills, bumpers, cab).
 */
export function outline(P: TruckSpec): BodyPoint[][] {
  const low = (P.hull ?? []).filter(p => p[1] < 1), high = (P.hull ?? []).filter(p => p[1] >= 1); if (!low.length) return [];
  const lowest = Math.min(...low.map(p => p[1])), nose = Math.max(...low.map(p => p[0])), tail = Math.min(...low.map(p => p[0])), wide = 0.9 * P.half[0];
  const skid = low.filter(p => p[1] < lowest + 0.01 && p[0] < nose && p[0] > tail), sides = low.filter(p => !skid.includes(p));
  const ring = (q: number[][], w: number): BodyPoint[] => {
    const out: BodyPoint[] = [], add = (x: number, y: number, nx = 0, nz = 0) => { out.push({ x: x + P.back, z: y - P.cgS, w, nx, nz }); };
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / 0.3)), nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len; // facing out, going round anticlockwise
      add(a[0], a[1]); for (let k = 1; k < n; k++) add(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, nx, nz);
    }
    return out;
  };
  const keel = convex(low), sill = convex(sides), under = (q: number[][], x: number) => { let y = Infinity; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; if (a[0] !== b[0] && (x - a[0]) * (x - b[0]) <= 0) y = Math.min(y, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); } return y; };
  const half = convex([...new Set([...keel, ...sill].map(p => p[0]))].map(x => [x, (under(keel, x) + under(sill, x)) / 2]).concat(sides.filter(p => p[1] > 0.3)));
  const cab: BodyPoint[] = []; // only its top edge can reach the ground, when the truck lies over
  if (high.length > 1) { const x0 = Math.min(...high.map(p => p[0])), x1 = Math.max(...high.map(p => p[0])); for (let k = 0; k <= 4; k++) cab.push({ x: x0 + (x1 - x0) * k / 4 + P.back, z: high[0][1] - P.cgS, w: 0.68 * P.half[0], nx: 0, nz: 0 }); }
  return [ring(keel, 0), ring(keel, 0.3), ring(half, (0.3 + wide) / 2), [...ring(sill, wide), ...cab]];
}
function convex(p: number[][]): number[][] {
  const q = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: number[][]) => { const o: number[][] = []; for (const c of l) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (c[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (c[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(c); } o.pop(); return o; };
  return [...half(q), ...half(q.reverse())];
}
