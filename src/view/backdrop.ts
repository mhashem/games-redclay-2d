// Sky, sun, clouds, ridges and trees. Every layer repeats sideways and goes by at its own speed: the nearer, the faster.
import { Container, Graphics, Mesh, MeshGeometry, Sprite, Texture } from 'pixi.js';
import type { Ground } from '../sim/ground';
import { clamp, lerp } from '../sim/course2d.js';
import type { Lens } from './lens';
import { hex, type Theme } from './themes';

const N = 28, STEP = 1, BEFORE = 60, WIDE = 2400;

export class Backdrop {
  readonly view = new Container(); private readonly sky: Sprite; private readonly sun = new Graphics(); private readonly mesh: Mesh; private readonly pos: Float32Array; private readonly uv: Float32Array;
  /** How far each layer has moved, in pixels of the drawing; and where the camera was then. */
  private readonly gone: number[]; private was = NaN; private road = new Float32Array(1); private foot = NaN; private drift = 0;

  constructor(readonly look: Theme, readonly art: Texture) {
    const c = document.createElement('canvas'); c.width = 1; c.height = 256; const g = c.getContext('2d')!, q = g.createLinearGradient(0, 0, 0, 256); look.drawn.sky.forEach((s, i) => q.addColorStop(i, s)); g.fillStyle = q; g.fillRect(0, 0, 1, 256); this.sky = new Sprite(Texture.from(c));
    const L = look.layers.length, idx: number[] = []; this.gone = look.layers.map((_, i) => i * 517); this.pos = new Float32Array(L * (N + 1) * 6); this.uv = new Float32Array(L * (N + 1) * 6);
    for (let l = 0; l < L; l++) for (let i = 0; i < N; i++) for (const r of [0, 1]) { const k = (l * (N + 1) + i) * 3 + r; idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3); }
    this.mesh = new Mesh({ geometry: new MeshGeometry({ positions: this.pos, uvs: this.uv, indices: new Uint32Array(idx) }), texture: art }); this.view.addChild(this.sky, this.sun, this.mesh);
  }
  destroy(): void { const g = this.mesh.geometry; this.sky.texture.destroy(true); this.view.destroy({ children: true }); g.destroy(true); }

  /** The long shape of the road, smooth over some 25 m: the trees stand on that, not on every stone. */
  over(ground: Ground): void {
    const n = Math.ceil((ground.course.LEN + 2 * BEFORE) / STEP), h = Float32Array.from({ length: n }, (_, i) => ground.fresh(i * STEP - BEFORE)); let once = h;
    for (let k = 0; k < 2; k++) once = once.map((_, i) => { let y = 0; for (let d = -6; d <= 6; d++) y += once[clamp(i + d, 0, n - 1)]; return y / 13; }); this.road = once; this.foot = NaN;
  }
  private level(s: number): number { const q = clamp((s + BEFORE) / STEP, 0, this.road.length - 1.001), i = Math.floor(q); return lerp(this.road[i], this.road[i + 1], q - i); }

  draw(c: Lens, dt: number, wind: boolean): void {
    const { drawn, layers } = this.look, here = this.level(c.s); this.foot = Math.abs(here - this.foot) < 6 ? this.foot + (here - this.foot) * (1 - Math.exp(-2.5 * dt)) : here; /* also when there was none */ if (wind) this.drift += dt * 5;
    // One size for the whole backdrop, so that the peaks fit under the top of the screen; the near trees also shrink a little when the camera draws back
    const size = Math.min(c.cy / 700, c.w / 900), crawl = c.w / 9, y0 = c.cy + (c.h - this.foot) * c.zoom, by = Number.isNaN(this.was) || Math.abs(c.s - this.was) > 60 ? 0 : c.s - this.was; this.was = c.s;
    this.sky.width = c.w; this.sky.height = Math.max(y0 + 140 * size, 1); const [sx, sy, sr, colour] = drawn.sun, x = c.w * sx, y = Math.max(y0 - sy * size, sr * size * 0.9); this.sun.clear().circle(x, y, sr * size).fill(hex(colour));
    const { size: [, tall], scale, rows } = drawn.back;
    layers.forEach(([name, share, bend], l) => {
      const [top, high, reach] = rows[name], z = size * lerp(1, clamp(c.zoom / crawl, 0.3, 1.3), share * 0.8), v0 = (top + 0.5) / tall, v1 = (top + high - 1.5) / tall, sky = name === 'clouds'; this.gone[l] += by * share * c.zoom / z;
      for (let i = 0; i <= N; i++) {
        const X = c.w * i / N, k = (l * (N + 1) + i) * 6, foot = y0 - (bend ? (this.level(c.s + (X - c.cx) / c.zoom) - this.foot) * c.zoom * bend : 0), a = foot - reach * z, b = a + high / scale * z;
        this.pos[k] = this.pos[k + 2] = this.pos[k + 4] = X; this.pos[k + 1] = a; this.pos[k + 3] = b; this.pos[k + 5] = sky ? b : Math.max(b, c.H + 2); // below its foot a layer goes on in one colour: no gap, however far down one looks
        this.uv[k] = this.uv[k + 2] = this.uv[k + 4] = ((X - c.cx) / z + this.gone[l] + (sky ? this.drift : 0)) / WIDE; this.uv[k + 1] = v0; this.uv[k + 3] = this.uv[k + 5] = v1;
      }
    });
    this.mesh.geometry.getBuffer('aPosition').update(); this.mesh.geometry.getBuffer('aUV').update();
  }
}
