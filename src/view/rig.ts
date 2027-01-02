// The truck on screen, exactly from the side: two wheels, the bodywork, and what lies behind it (see painted.ts). All of it is drawn, with its
// light already in it; the mud lies on top, where the simulation and the splashes put it.
import { BufferImageSource, Container, Graphics, Mesh, MeshGeometry, Shader, Sprite, UniformGroup, Texture } from 'pixi.js';
import type { Ground } from '../sim/ground';
import type { Truck } from '../sim/truck';
import { G, wheelsOf, type TruckSpec } from '../sim/trucks';
import { X, Y, type Lens } from './lens';
import { bodyOf, COLS, Mud, ROWS, SECTORS } from './mud';
import { type Askew, boxOf, paintingOf, tailOf, Torn, Under } from './painted';
import { clingsOn, under } from './surfaces';
import type { Theme } from './themes';

type Box = [number, number, number, number];
const RINGS = [0, 0.3, 0.5, 0.62, 0.72, 0.81, 0.89, 0.95, 1], SPOKES = 56;

const VERT = `#version 300 es
in vec2 aPosition; in vec2 aUV; out vec2 vUV; out vec2 vAt; uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main() { vUV = aUV; vAt = aPosition; mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix; gl_Position = vec4((m * vec3(aPosition, 1.)).xy, 0., 1.); }`;
// Mud in flat colours: patches with a ragged edge, a darker one where it is wet, and a thin film round them. The lines of the drawing stay to be seen.
// Snow lies in the same patches, white with a pale blue edge; where both lie, each patch is the one or the other
const FRAG = (wheel: boolean) => `#version 300 es
precision highp float; in vec2 vUV; in vec2 vAt; out vec4 color; uniform sampler2D uSkin; uniform vec4 uClod;
${wheel ? `uniform vec4 uRing[${SECTORS}];` : 'uniform sampler2D uMud;'}
float dice(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 4375.85); }
float hills(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(dice(i), dice(i + vec2(1., 0.)), f.x), mix(dice(i + vec2(0., 1.)), dice(i + 1.), f.x), f.y); }
void main() {
  vec4 a = texture(uSkin, vUV); if (a.a < .004) { color = vec4(0.); return; } vec3 c = a.rgb / a.a;
${wheel ? `  vec2 r = vUV * 2. - 1.; float far = length(r), at = fract(atan(-r.y, r.x) / 6.28318) * ${SECTORS}. - .5; int i = int(mod(floor(at), ${SECTORS}.)), j = int(mod(floor(at) + 1., ${SECTORS}.)); vec2 p = r * .55;
  vec3 mw = mix(uRing[i].xyz, uRing[j].xyz, fract(at)); float much = mw.x * mix(.45, 1.15, smoothstep(.35, .85, far)), damp = mw.y;` : `  vec4 mw = texture(uMud, vUV); vec2 p = vAt; float much = mw.r, damp = mw.g;`}
  float grain = hills(p * 8.) * .55 + hills(p * 21. + 7.) * .30 + hills(p * 47.) * .15, soft = max(fwidth(grain), .02), k = smoothstep(-soft, soft, much * 1.05 - grain * .85 - .06), thick = smoothstep(-soft, soft, much * .80 - grain - .06);
  float snowy = step(.15 + .7 * hills(p * 11. + 17.), mw.z / max(mw.x, .004));
  float under = dot(c, vec3(.30, .59, .11)); vec3 mud = uClod.rgb * mix(1.12, .88, thick) * mix(1.10, .74, step(.45, damp)); mud += .16 * step(.45, damp) * step(.70, hills(p * 13. + 3.)); mud *= .62 + .62 * min(under * 1.6, 1.);
  vec3 white = mix(vec3(.80, .88, .94), vec3(.97, .99, 1.), thick) * (.78 + .22 * min(under * 3., 1.)); mud = mix(mud, white, snowy);
  c = mix(c, mix(uClod.rgb, vec3(1.), snowy) * (.55 + .75 * under), .45 * min(much * 1.4, 1.)); c = mix(c, mud, k * ${wheel ? 'mix(.35, .95, smoothstep(.45, .70, far))' : '.95'}); color = vec4(min(c, 1.) * a.a, a.a);
}`;

class Tyre {
  readonly mesh: Mesh<MeshGeometry, Shader>; private readonly pos: Float32Array; private readonly uv: Float32Array; readonly coat: UniformGroup;
  constructor(id: string, axle: number, art: Record<string, Texture>, look: Theme) {
    const n = RINGS.length * (SPOKES + 1), idx: number[] = []; this.pos = new Float32Array(n * 2); this.uv = new Float32Array(n * 2);
    for (let r = 0; r < RINGS.length - 1; r++) for (let a = 0; a < SPOKES; a++) { const k = r * (SPOKES + 1) + a; idx.push(k, k + 1, k + SPOKES + 1, k + 1, k + SPOKES + 2, k + SPOKES + 1); }
    this.coat = clod(look, { uRing: { value: new Float32Array(SECTORS * 4), type: 'vec4<f32>', size: SECTORS } });
    this.mesh = new Mesh({ geometry: new MeshGeometry({ positions: this.pos, uvs: this.uv, indices: new Uint32Array(idx) }), shader: Shader.from({ gl: { vertex: VERT, fragment: FRAG(true) }, resources: { coat: this.coat, uSkin: (art[`${id}-wheel${axle}`] ?? art[`${id}-wheel0`]).source } }) });
  }
  /** Standing on ground that slopes by `slope`, pressed `pen` metres flat, turned by `spin`. `askew`: how a wheel on a broken shaft stands. */
  pose(R: number, rim: number, pen: number, slope: number, spin: number, askew?: Askew): void {
    const len = Math.sqrt(1 + slope * slope), nx = -slope / len, ny = 1 / len, tx = ny, ty = -nx, floor = -(R - pen); let k = 0;
    for (const q of RINGS) for (let a = 0; a <= SPOKES; a++, k += 2) {
      const w = a / SPOKES * 2 * Math.PI, r = q * R; let x = Math.cos(w) * r, y = Math.sin(w) * r;
      this.uv[k] = 0.5 + 0.5 * q * Math.cos(w + spin); this.uv[k + 1] = 0.5 - 0.5 * q * Math.sin(w + spin);
      if (pen > 0 && r > rim) { // the side wall gives way evenly between the rim and the flat spot, and bulges
        const soft = (r - rim) / (R - rim), d = x * nx + y * ny, deep = Math.max(0, floor - d * R / r) * soft; if (deep > 0) { const along = x * tx + y * ty; x += nx * deep + tx * Math.sign(along) * deep * 0.5; y += ny * deep + ty * Math.sign(along) * deep * 0.5; }
      }
      this.pos[k] = x; this.pos[k + 1] = -y;
    }
    if (askew) { // squeezed across its long side, then set down on the ground again
      const c = Math.cos(askew.lean), s = Math.sin(askew.lean); let low = Infinity; for (let i = 0; i < this.pos.length; i += 2) { const a = (this.pos[i] * c - this.pos[i + 1] * s) * (1 - askew.narrow); this.pos[i] -= a * c; this.pos[i + 1] += a * s; low = Math.min(low, this.pos[i] * nx - this.pos[i + 1] * ny); }
      for (let i = 0; i < this.pos.length; i += 2) { this.pos[i] += nx * (floor - low); this.pos[i + 1] -= ny * (floor - low); }
    }
    this.mesh.geometry.getBuffer('aPosition').update(); this.mesh.geometry.getBuffer('aUV').update();
  }
}
const clod = (look: Theme, more = {}): UniformGroup => new UniformGroup({ uClod: { value: new Float32Array([look.clod >> 16 & 255, look.clod >> 8 & 255, look.clod & 255, 255].map(v => v / 255)), type: 'vec4<f32>' as const }, ...more });

/** A wheel on a broken shaft: its top leans in by 8 to 12 degrees and it wobbles as it turns. Front, rear. */
const askew = (axle: number, spin: number): Askew => ({ lean: (axle ? -1 : 1) * (10 + 2 * Math.sin(spin)) * Math.PI / 180, narrow: 0.72 + 0.05 * Math.cos(spin) });
/** How far a broken wheel has moved out of its place, away from the middle of the truck, in radii. */
const ASTRAY = 0.18;

export class Rig {
  /** Where the bodywork is, as its frame sees it: left, top, width, height. */ readonly box: Box;
  private readonly feet: ReturnType<typeof wheelsOf>; readonly body = new Container(); readonly wheels = new Container(); readonly mud: Mud;
  private readonly tyres: Tyre[]; private readonly skin: Mesh<MeshGeometry, Shader>; private readonly map: BufferImageSource; private readonly glow = new Graphics(); private readonly liner: Sprite | null = null; private readonly under: Under; private readonly torn: Torn[]; /** How fast the body rose in the last picture, m/s. */ private rose = 0;

  constructor(readonly sp: TruckSpec, paint: number, art: Record<string, Texture>, look: Theme) {
    this.feet = wheelsOf(sp); const id = sp.id, b = this.box = boxOf(sp), picture = art[`${id}-body${paint}`];
    this.mud = new Mud(b, outline(picture), bodyOf(sp)); this.map = new BufferImageSource({ resource: this.mud.data, width: COLS, height: ROWS, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' }); this.map.style.scaleMode = 'linear';
    this.tyres = [0, 1].map(a => new Tyre(id, a, art, look)); this.wheels.addChild(...this.tyres.map(t => t.mesh));
    this.skin = new Mesh({ geometry: new MeshGeometry({ positions: new Float32Array([b[0], -b[1], b[0] + b[2], -b[1], b[0] + b[2], -b[1] + b[3], b[0], -b[1] + b[3]]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }), shader: Shader.from({ gl: { vertex: VERT, fragment: FRAG(false) }, resources: { coat: clod(look), uSkin: picture.source, uMud: this.map } }) });
    this.under = new Under(sp, art); if (paintingOf(id).closed) { const s = this.liner = new Sprite(wells(picture, b, sp)); s.position.set(b[0], -b[1]); s.width = b[2]; s.height = b[3]; this.body.addChild(s); } this.torn = [0, 1].map(a => new Torn(sp, a, this.feet[a].R, art)); this.body.addChild(this.under.view, this.skin, this.glow, ...this.torn.map(q => q.view));
  }
  /** Gives back what a new rig does not reuse. */
  destroy(): void {
    this.liner?.texture.destroy(true); // drawn for this truck alone
    for (const m of [this.skin, ...this.tyres.map(t => t.mesh)]) { const { geometry, shader } = m; m.removeFromParent(); m.destroy(); geometry.destroy(true); shader?.destroy(); }
    for (const o of [this.wheels, this.body]) o.destroy({ children: true }); this.map.destroy();
  }

  /** A place on the screen's world as the bodywork sees it: metres ahead of and above the balance point. */
  local(t: Truck, s: number, y: number): [number, number] { const c = Math.cos(t.pitch), q = Math.sin(t.pitch), a = s - t.s, b = y - t.y; return [a * c + b * q, -a * q + b * c]; }

  pose(t: Truck, c: Lens, ds: number, dy: number, dt: number, water: number, g: Ground): void {
    const z = c.zoom;
    // Mud comes from the ground and goes in the water; both only where they touch
    if (dt > 0) { this.mud.settle(dt, Math.random, Math.abs(t.vy - this.rose) / dt / G); this.rose = t.vy; if (water > -1e6) { const q = Math.sin(t.pitch), k = Math.cos(t.pitch); this.mud.wash((x, y) => water - (t.y + x * q + y * k), t.v, dt); } }
    for (const i of [0, 1]) {
      const o = t.wheels[i * 2 + 1], T = this.tyres[i], { R, tyre } = this.feet[i], rim = tyre.rim / 2000, broken = t.broken[i], stray = broken ? (i ? -1 : 1) * ASTRAY * R / Math.hypot(1, o.slope) : 0, s = o.s + stray, y = o.y + stray * o.slope /* along the ground */; T.mesh.position.set(X(c, s + ds), Y(c, y + dy)); T.mesh.scale.set(z);
      const how = broken ? askew(i, o.spin) : undefined; T.pose(R, rim, o.on ? Math.min(o.pen, R - rim) : 0, o.slope, o.spin, how); this.torn[i].pose(this.local(t, s, y), how, t.pitch);
      if (dt > 0) this.mud.roll(i, o.spin, R, o.on ? o.wet : 0, water > -1e6 ? water - (o.y - R) : -1, o.om * R, dt, o.on && !o.water ? clingsOn(under(g, o)) : undefined); const ring = T.coat.uniforms.uRing as Float32Array, m = this.mud.tread[i]; for (let k = 0; k < SECTORS; k++) { ring[k * 4] = m.mud[k]; ring[k * 4 + 1] = m.wet[k]; ring[k * 4 + 2] = m.snow[k]; } T.coat.update();
    }
    if (this.mud.changed) { this.map.update(); this.mud.changed = false; }
    this.body.position.set(X(c, t.s + ds), Y(c, t.y + dy)); this.body.rotation = -t.pitch; this.body.scale.set(z); this.under.pose(t.axles[0].d, t.axles[1].d);
    this.glow.clear(); const [x, y] = tailOf(this.sp);
    if (t.dir > 0 && t.stop > 0.05) for (const [r, al] of [[0.24, 0.20], [0.13, 0.35], [0.06, 0.9]]) this.glow.circle(x, -y, r).fill({ color: 0xff4a2a, alpha: al });
    if (t.dir < 0) for (const [r, al] of [[0.20, 0.20], [0.05, 0.9]]) this.glow.circle(x + 0.01, -y + 0.12, r).fill({ color: 0xfff3da, alpha: al });
  }
}
/** Which spots of the mud map are bodywork, read once from the picture's own outline. */
function outline(t: Texture): (col: number, row: number) => boolean {
  const c = document.createElement('canvas'); c.width = COLS; c.height = ROWS; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(t.source.resource as CanvasImageSource, 0, 0, COLS, ROWS); const d = g.getImageData(0, 0, COLS, ROWS).data; return (col, row) => d[(row * COLS + col) * 4 + 3] > 120;
}
/** The dark inside of the wheel arches: every gap between the bodywork above a wheel and the height of the sills. Without it you would look right through the truck. */
function wells(t: Texture, b: Box, P: TruckSpec): Texture {
  const W = 640, H = Math.round(W * b[3] / b[2]), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(t.source.resource as CanvasImageSource, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H), a = (x: number, y: number) => d.data[(y * W + x) * 4 + 3], col = (m: number) => Math.round((m - b[0]) / b[2] * W), mid = col((P.LfS - P.LrS) / 2), arch = Math.round((b[1] - (P.axleY - P.cgS + P.R * 1.75)) / b[3] * H); let sill = H - 1; while (sill > 0 && a(mid, sill) < 128) sill--;
  const out = g.createImageData(W, H); for (const at of [P.LfS, -P.LrS]) for (let x = Math.max(0, col(at - P.R * 1.4)); x <= Math.min(W - 1, col(at + P.R * 1.4)); x++) { if (a(x, arch) < 128) continue; for (let q = arch; q <= sill; q++) { const k = (q * W + x) * 4, v = 1 - (q - arch) / (sill - arch + 1); out.data[k] = 20 - 8 * v; out.data[k + 1] = 18 - 7 * v; out.data[k + 2] = 17 - 7 * v; out.data[k + 3] = 255; } }
  g.putImageData(out, 0, 0); return Texture.from(c);
}
