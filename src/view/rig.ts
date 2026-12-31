// The truck on screen, exactly from the side: two wheels and the bodywork, photographed clean from our own models (tools/art). The light is
// put together here, from the sun and sky of each land, and the mud lies where the simulation and the splashes put it. Vehicles that were
// drawn instead of photographed bring one finished picture per part; see painted.ts for what lies behind their bodywork.
import { BufferImageSource, Container, Graphics, Mesh, MeshGeometry, Shader, Sprite, UniformGroup, Texture } from 'pixi.js';
import type { Truck } from '../sim/truck';
import { wheelsOf, type TruckSpec } from '../sim/trucks';
import sprites from '../data/sprites.json';
import { X, Y, type Lens } from './lens';
import { COLS, Mud, ROWS, SECTORS } from './mud';
import { rods, type Point } from './rods';
import { boxOf, isPainted, paintingOf, Under } from './painted';
import type { Theme } from './themes';

type Box = [number, number, number, number];
const RINGS = [0, 0.3, 0.5, 0.62, 0.72, 0.81, 0.89, 0.95, 1], SPOKES = 56;

const VERT = `#version 300 es
in vec2 aPosition; in vec2 aUV; out vec2 vUV; out vec2 vAt; uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main() { vUV = aUV; vAt = aPosition; mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix; gl_Position = vec4((m * vec3(aPosition, 1.)).xy, 0., 1.); }`;
// uLamp: where the sun stands as seen by this part (it turns with the truck, and with the wheel), and the shade of the trees
// A drawing has its light in it already: only the colour of the land's light is laid over it, so it keeps the look it was approved with
const FRAG = (wheel: boolean, drawn: boolean) => `#version 300 es
precision highp float; in vec2 vUV; in vec2 vAt; out vec4 color; uniform sampler2D uSky, ${drawn ? '' : 'uSunny, uFace, '}uClay, uGrit; uniform vec4 uLamp, uSun, uAir, uClod;
${wheel ? `uniform vec4 uRing[${SECTORS / 2}];` : 'uniform sampler2D uMud;'}
vec3 film(vec3 x) { x *= 1.0856; x = vec3(dot(x, vec3(.59719, .35458, .04823)), dot(x, vec3(.076, .90834, .01566)), dot(x, vec3(.0284, .13383, .83777))); x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081);
  return clamp(vec3(dot(x, vec3(1.60475, -.53108, -.07367)), dot(x, vec3(-.10208, 1.10813, -.00605)), dot(x, vec3(-.00327, -.07276, 1.07602))), 0., 1.); }
void main() {
  vec4 a = texture(uSky, vUV); if (a.a < .004) { color = vec4(0.); return; }
${drawn ? `  vec3 n = vec3(0., 0., 1.), c = pow(a.rgb / a.a, vec3(2.2)) * (.45 * uAir.rgb + .52 * uSun.rgb * uLamp.w);` : `  vec3 n = normalize(texture(uFace, vUV).xyz * 2. - 1.); const vec3 L0 = vec3(.396, .693, .594);
  float was = max(dot(n, L0), 0.), now = max(dot(n, uLamp.xyz), 0.), turn = clamp((now + .10) / (was + .10), 0., 1.7);
  vec3 sky = pow(a.rgb / a.a, vec3(2.2)) * 1.6 * uAir.rgb, sun = pow(texture(uSunny, vUV).rgb, vec3(2.2)) * 4. * uSun.rgb * uLamp.w, c = sky + sun * turn;`}
  float g1 = texture(uGrit, vAt * 2.1).r, g2 = texture(uGrit, vAt * .7 + .4).g, g3 = texture(uClay, vAt * 3.7).r;
${wheel ? `  vec2 r = vUV * 2. - 1.; float far = length(r), at = fract(atan(-r.y, r.x) / 6.28318) * ${SECTORS}. - .5; int i = int(mod(floor(at), ${SECTORS}.)), j = int(mod(floor(at) + 1., ${SECTORS}.)); vec4 vi = uRing[i / 2], vj = uRing[j / 2];
  vec2 mw = mix(i % 2 == 0 ? vi.xy : vi.zw, j % 2 == 0 ? vj.xy : vj.zw, fract(at)); float much = mw.x * mix(.55, 1.15, smoothstep(.35, .85, far)), damp = mw.y;` : `  vec4 mw = texture(uMud, vUV); float much = mw.r, damp = mw.g;`}
  // clods with ragged edges and some thickness; a thin film of dust lies round them
  float grain = g1 * .55 + g2 * .30 + g3 * .25, k = smoothstep(1. - much * 1.15, 1.16 - much * 1.05, grain + .12) * step(.02, much); k = max(k, (1. - exp(-much * 3.2)) * .72 * clamp(.35 + 1.1 * grain, 0., 1.)); vec2 lip = clamp(vec2(dFdx(k), -dFdy(k)) * .8, -.5, .5); vec3 m = normalize(n - vec3(lip, 0.));
  vec3 dirt = uClod.rgb * (.55 + .95 * g3) * mix(1.25, .60, damp); vec3 lit = dirt * (uAir.rgb * .62 * (.62 + .38 * m.y) + uSun.rgb * 1.75 * max(dot(m, uLamp.xyz), 0.) * uLamp.w) + uSun.rgb * .20 * damp * pow(max(dot(normalize(uLamp.xyz + vec3(0., 0., 1.)), m), 0.), 24.) * uLamp.w;
  ${drawn ? `float under = sqrt(dot(c, vec3(.2126, .7152, .0722))); c = mix(c, film(lit) * (.50 + 1.5 * under), k * ${wheel ? 'mix(.30, .88, smoothstep(.45, .70, far))' : '.92'})` : 'c = mix(c, lit, k); c = film(c)'}; /* a drawing keeps its lines under the mud, and a wheel its spokes */ float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, .92); color = vec4(pow(c, vec3(1. / 2.2)) * a.a, a.a);
}`;

class Tyre {
  readonly mesh: Mesh<MeshGeometry, Shader>; private readonly pos: Float32Array; private readonly uv: Float32Array; readonly light: UniformGroup;
  constructor(id: string, axle: number, art: Record<string, Texture>, look: Theme) {
    const n = RINGS.length * (SPOKES + 1), idx: number[] = []; this.pos = new Float32Array(n * 2); this.uv = new Float32Array(n * 2);
    for (let r = 0; r < RINGS.length - 1; r++) for (let a = 0; a < SPOKES; a++) { const k = r * (SPOKES + 1) + a; idx.push(k, k + 1, k + SPOKES + 1, k + 1, k + SPOKES + 2, k + SPOKES + 1); }
    this.light = lamp(look, { uRing: { value: new Float32Array(SECTORS * 2), type: 'vec4<f32>', size: SECTORS / 2 } }); const drawn = isPainted(id), T = (s: string) => art[`${id}-wheel${s}`].source, own = drawn ? { uSky: T(String(art[`${id}-wheel${axle}`] ? axle : 0)) } : { uSky: T(''), uSunny: T('-sun'), uFace: T('-face') };
    this.mesh = new Mesh({ geometry: new MeshGeometry({ positions: this.pos, uvs: this.uv, indices: new Uint32Array(idx) }), shader: Shader.from({ gl: { vertex: VERT, fragment: FRAG(true, drawn) }, resources: { light: this.light, ...own, uClay: art.clay.source, uGrit: art.grit.source } }) });
  }
  /** Standing on ground that slopes by `slope`, pressed `pen` metres flat, turned by `spin`. */
  pose(R: number, rim: number, pen: number, slope: number, spin: number): void {
    const len = Math.sqrt(1 + slope * slope), nx = -slope / len, ny = 1 / len, tx = ny, ty = -nx, floor = -(R - pen); let k = 0;
    for (const q of RINGS) for (let a = 0; a <= SPOKES; a++, k += 2) {
      const w = a / SPOKES * 2 * Math.PI, r = q * R; let x = Math.cos(w) * r, y = Math.sin(w) * r;
      this.uv[k] = 0.5 + 0.5 * q * Math.cos(w + spin); this.uv[k + 1] = 0.5 - 0.5 * q * Math.sin(w + spin);
      if (pen > 0 && r > rim) { // the side wall gives way evenly between the rim and the flat spot, and bulges
        const soft = (r - rim) / (R - rim), d = x * nx + y * ny, deep = Math.max(0, floor - d * R / r) * soft; if (deep > 0) { const along = x * tx + y * ty; x += nx * deep + tx * Math.sign(along) * deep * 0.5; y += ny * deep + ty * Math.sign(along) * deep * 0.5; }
      }
      this.pos[k] = x; this.pos[k + 1] = -y;
    }
    this.mesh.geometry.getBuffer('aPosition').update(); this.mesh.geometry.getBuffer('aUV').update();
  }
}
const vec = (v: number[]) => ({ value: new Float32Array(v), type: 'vec4<f32>' as const }), tint = (c: number, k: number) => [c >> 16 & 255, c >> 8 & 255, c & 255].map(v => (v / 255) ** 2.2 * k);
const lamp = (look: Theme, more = {}): UniformGroup => new UniformGroup({ uLamp: vec([0.396, 0.693, 0.594, 1]), uSun: vec([...look.sun.slice(0, 3).map(v => v / 1.34), 0]), uAir: vec([...look.air.slice(0, 3).map(v => v / 0.47), 0]), uClod: vec([...tint(look.clod, look.id === 'jungle' ? 3.2 : 1), 0]), ...more });
/** The sun of every land stands high on the right, a little in front. */
const SUN = [0.396, 0.693, 0.594];

export class Rig {
  private readonly feet: ReturnType<typeof wheelsOf>; readonly body = new Container(); readonly wheels = new Container(); readonly mud: Mud;
  private readonly tyres: Tyre[]; private readonly drums = new Graphics(); private readonly springs = new Graphics(); private readonly axles: (Sprite | null)[] = [null, null];
  private readonly skin: Mesh<MeshGeometry, Shader>; private readonly light: UniformGroup; private readonly map: BufferImageSource; private readonly glow = new Graphics(); private readonly liner: Sprite | null = null; private readonly under: Under | null = null; private readonly boxes: Record<string, Box>; private shade = 1;

  constructor(readonly sp: TruckSpec, paint: number, art: Record<string, Texture>, look: Theme) {
    this.feet = wheelsOf(sp); const id = sp.id, drawn = isPainted(id); this.boxes = drawn ? { body0: boxOf(sp) } : (sprites as unknown as Record<string, Record<string, Box>>)[id]; const b = this.boxes.body0;
    this.mud = new Mud(b, outline(art[`${id}-body${paint}`])); this.map = new BufferImageSource({ resource: this.mud.data, width: COLS, height: ROWS, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' }); this.map.style.scaleMode = 'linear';
    this.tyres = [0, 1].map(a => new Tyre(id, a, art, look)); this.wheels.addChild(this.drums, ...this.tyres.map(t => t.mesh));
    for (const a of [0, 1]) { const q = this.boxes[`axle${a}`]; if (!q) continue; const s = this.axles[a] = new Sprite(art[`${id}-axle${a}`]); s.position.set(q[0], -q[1]); s.width = q[2]; s.height = q[3]; }
    this.light = lamp(look); const T = (s: string) => art[`${id}-body${s}`].source, own = drawn ? { uSky: T(`${paint}`) } : { uSky: T(`${paint}`), uSunny: T(`${paint}-sun`), uFace: T('-face') };
    this.skin = new Mesh({ geometry: new MeshGeometry({ positions: new Float32Array([b[0], -b[1], b[0] + b[2], -b[1], b[0] + b[2], -b[1] + b[3], b[0], -b[1] + b[3]]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }), shader: Shader.from({ gl: { vertex: VERT, fragment: FRAG(false, drawn) }, resources: { light: this.light, ...own, uMud: this.map, uClay: art.clay.source, uGrit: art.grit.source } }) });
    if (drawn) { this.under = new Under(sp, art, look); if (paintingOf(id).closed) this.lay(this.liner = new Sprite(wells(art[`${id}-body${paint}`], b, sp)), b); this.body.addChild(...this.liner ? [this.liner] : [], this.under.view, this.skin, this.glow); return; }
    const w = this.boxes.well, q = w ?? b, liner = this.liner = new Sprite(w ? art[`${id}-well`] : wells(art[`${id}-body${paint}`], b, sp)); this.lay(liner, q);
    if (w) { const k = look.air.slice(0, 3).map((v, i) => v + 0.28 * look.sun[i]), l = k.map(v => Math.round(v / Math.max(...k) * 255)); this.springs.tint = liner.tint = l[0] << 16 | l[1] << 8 | l[2]; } // they lie in the shade: light of the sky, and a little of the sun from the ground
    this.body.addChild(liner, ...this.axles.filter(a => a !== null), this.springs, this.skin, this.glow);
  }
  private lay(s: Sprite, [x, y, w, h]: Box): void { s.position.set(x, -y); s.width = w; s.height = h; }
  /** Gives back what a new rig does not reuse. */
  destroy(): void {
    if (this.liner && !this.boxes.well) this.liner.texture.destroy(true); // drawn for this truck alone
    for (const m of [this.skin, ...this.tyres.map(t => t.mesh)]) { const { geometry, shader } = m; m.removeFromParent(); m.destroy(); geometry.destroy(true); shader?.destroy(); }
    for (const o of [this.wheels, this.body]) o.destroy({ children: true }); this.map.destroy();
  }

  /** Coil, damper and arms of one axle, just as long and as steep as the simulation has them. */
  private arms(a: number, d: number): void {
    const g = this.springs, r = rods(this.sp, a, d), over = !!this.sp.rods!.coilover;
    /** A round bar lit from above: dark edge, colour, a bright line on the side of the light. */
    const bar = (p: Point, q: Point, w: number, dark: number, mid: number, light: number) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l, k = (ny > 0 || ny === 0 && nx > 0 ? 1 : -1) * w * 0.24; for (const [o, width, color] of [[0, w, dark], [k * 0.3, w * 0.72, mid], [k, w * 0.20, light]]) g.moveTo(p[0] + nx * o, -(p[1] + ny * o)).lineTo(q[0] + nx * o, -(q[1] + ny * o)).stroke({ width, color, cap: 'round' }); };
    const disc = (p: Point, R: number, color: number) => { g.poly(Array.from({ length: 36 }, (_, i) => i % 2 ? -p[1] + R * Math.sin((i - 1) * Math.PI / 18) : p[0] + R * Math.cos(i * Math.PI / 18))).fill(color); }, eye = (p: Point, R: number) => { disc(p, R, 0x1a1a1a); disc(p, R * 0.72, 0x6d6f70); disc(p, R * 0.34, 0x222222); }, at = (p: Point, q: Point, k: number): Point => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    for (const [p, q] of [r.upper, r.lower]) { bar(p, q, over ? 0.062 : 0.052, 0x141414, over ? 0x5d6163 : 0x2f3031, over ? 0xb9bfc2 : 0x707375); eye(p, 0.045); eye(q, 0.042); }
    // Damper: a body that hangs from the frame, a bright rod that slides in it
    const damper = (p: Point, q: Point, w: number, dark: number, mid: number, light: number) => { bar(p, at(p, q, 0.62), w * 0.40, 0x55595c, 0xc9ced1, 0xffffff); bar(at(p, q, 0.42), q, w, dark, mid, light); eye(p, w * 0.42); };
    if (!over) damper(...r.shock, 0.060, 0x4a3206, 0xb9801a, 0xf0c668); else { bar(...r.shock, 0.066, 0x10233d, 0x2b5f9e, 0x8fb9e6); for (const k of [0.16, 0.84]) bar(at(...r.shock, k - 0.02), at(...r.shock, k + 0.02), 0.076, 0x16181a, 0x4b5054, 0x9aa1a5); } // or the reservoir of the coil-over
    // Coil: the far half of every turn first, then the damper inside it, then the near half
    const [p, q] = r.coil, l = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l, R = over ? 0.062 : 0.070, n = over ? 10 : 8, on = (k: number, side: number): Point => [p[0] + ux * l * k - uy * R * side, p[1] + uy * l * k + ux * R * side];
    for (let i = 0; i < n; i++) { const A = on((i + 0.5) / n, 1), B = on((i + 1) / n, -1); g.moveTo(A[0], -A[1]).lineTo(B[0], -B[1]).stroke({ width: 0.026, color: 0x0f0f10 }); }
    if (over) { bar(p, at(p, q, 0.5), 0.028, 0x55595c, 0xc9ced1, 0xffffff); bar(at(p, q, 0.36), q, 0.066, 0x2a2c2e, 0x8b9094, 0xe2e6e8); }
    const wire = over ? [0x17181a, 0x55595d, 0xd2d7da] : [0x101011, 0x3a3d40, 0xa4aaae]; for (let i = 0; i < n; i++) { const A = on(i / n, -1), B = on((i + 0.5) / n, 1); bar(A, B, 0.030, wire[0], wire[1], wire[2]); }
    for (const k of [0, 1]) bar(on(k, -1.25), on(k, 1.25), 0.026, 0x141414, 0x44474a, 0x8c9195); // plates the coil sits between
  }
  /** A place on the screen's world as the bodywork sees it: metres ahead of and above the balance point. */
  local(t: Truck, s: number, y: number): [number, number] { const c = Math.cos(t.pitch), q = Math.sin(t.pitch), a = s - t.s, b = y - t.y; return [a * c + b * q, -a * q + b * c]; }

  pose(t: Truck, c: Lens, ds: number, dy: number, dt: number, shade: number, water: number): void {
    const P = this.sp, z = c.zoom; this.shade += (shade - this.shade) * Math.min(1, dt * 5);
    // Mud comes from the ground and goes in the water; both only where they touch
    if (dt > 0) { this.mud.settle(dt, Math.random); if (water > -1e6) { const q = Math.sin(t.pitch), k = Math.cos(t.pitch); this.mud.wash((x, y) => water - (t.y + x * q + y * k), t.v, dt); } }
    this.drums.clear(); const lit = (u: UniformGroup, a: number) => { (u.uniforms.uLamp as Float32Array).set([SUN[0] * Math.cos(a) + SUN[1] * Math.sin(a), -SUN[0] * Math.sin(a) + SUN[1] * Math.cos(a), SUN[2], this.shade]); u.update(); };
    for (const i of [0, 1]) {
      const o = t.wheels[i * 2 + 1], T = this.tyres[i], { R, tyre } = this.feet[i], rim = tyre.rim / 2000, x = X(c, o.s + ds), y = Y(c, o.y + dy); T.mesh.position.set(x, y); T.mesh.scale.set(z); T.pose(R, rim, o.on ? Math.min(o.pen, R - rim) : 0, o.slope, o.spin);
      this.drums.circle(x, y, rim * 0.92 * z).fill(0x0d0b0a).circle(x, y, rim * 0.58 * z).fill(0x2b2723);
      if (dt > 0) this.mud.roll(i, o.spin, R, o.on ? o.wet : 0, water > -1e6 ? water - (o.y - R) : -1, o.om * R, dt); const ring = T.light.uniforms.uRing as Float32Array, m = this.mud.tread[i]; for (let k = 0; k < SECTORS; k++) { ring[k * 2] = m.mud[k]; ring[k * 2 + 1] = m.wet[k]; } lit(T.light, -o.spin);
    }
    lit(this.light, t.pitch); if (this.mud.changed) { this.map.update(); this.mud.changed = false; }
    this.body.position.set(X(c, t.s + ds), Y(c, t.y + dy)); this.body.rotation = -t.pitch; this.body.scale.set(z); this.springs.clear();
    this.under?.pose(t.axles[0].d, t.axles[1].d);
    if (!this.under) for (const a of [0, 1]) {
      const A = t.axles[a], xa = a ? -P.LrS : P.LfS, spr = this.axles[a]; if (spr) { spr.y = -this.boxes[`axle${a}`][1] - A.d; spr.tint = P.rods ? this.liner!.tint : 0xb8b0a4; }
      if (P.rods) { this.arms(a, A.d); continue; }
      // Coil and damper, as long as the simulation has them
      const foot = P.axleY - P.cgS + A.d + (P.portal ?? 0), top = P.axleY - P.cgS + P.R * 0.98, x = xa + (a ? 0.10 : -0.08), n = 7, w = 0.062;
      this.springs.moveTo(x + 0.13, -foot + 0.06).lineTo(x + 0.05, -top).stroke({ width: 0.055, color: 0x1c1a18 }).moveTo(x + 0.10, -(foot + (top - foot) * 0.45)).lineTo(x + 0.05, -top).stroke({ width: 0.026, color: 0x8f8a7e });
      for (let i = 0; i < n; i++) { const y0 = foot + (top - foot) * i / n, y1 = foot + (top - foot) * (i + 0.55) / n; this.springs.moveTo(x - w, -y0).lineTo(x + w, -y1).stroke({ width: 0.022, color: P.id === 'ridge' ? 0x2c2a27 : 0x6e2217 }); }
    }
    this.glow.clear(); const [lx, ly] = P.lamps ? [P.lamps[0] + P.back, P.lamps[1] - P.cgS] : [this.boxes.body0[0] + 0.12, P.axleY - P.cgS + 0.78];
    if (t.dir > 0 && t.stop > 0.05) for (const [r, al] of [[0.30, 0.10], [0.17, 0.22], [0.07, 0.8]]) this.glow.circle(lx, -ly, r).fill({ color: 0xff2a12, alpha: al });
    if (t.dir < 0) for (const [r, al] of [[0.24, 0.10], [0.06, 0.8]]) this.glow.circle(lx + 0.01, -ly + 0.14, r).fill({ color: 0xfff3da, alpha: al });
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
