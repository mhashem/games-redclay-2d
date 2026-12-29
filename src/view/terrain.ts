// The ground as the tyres feel it, drawn as a lit height field. Slices along the road are built once and kept; where a
// tyre presses a rut, only the rows it touched are updated. Three parts, so the truck's wheels can stand between them.
import { Buffer, BufferUsage, Container, Geometry, Mesh, Shader, State, UniformGroup, type Texture } from 'pixi.js';
import type { Ground } from '../sim/ground';
import { smooth } from '../sim/course2d.js';
import { NEAR, UP, type Lens } from './lens';
import type { Theme } from './themes';

/** Rows across the road, from the jungle side to the viewer's side. */
export const ROWS = [-9, -7.4, -6.2, -5.4, -4.8, -4.2, -3.6, -3.1, -2.6, -2.2, -1.85, -1.55, -1.28, -1.05, -0.84, -0.62, -0.38, -0.12, 0.12, 0.38, 0.62, 0.84, 1.02, 1.2, 1.42, 1.7, 2.05, 2.45, 2.9];
const N = ROWS.length, SKIRT = 3, R = N + SKIRT, COLS = 32, F = 9, DEEP = [0.5, 1.6, 60];
export const FRONT = ROWS[N - 1];
const LEFT = ROWS.indexOf(-0.84), RIGHT = ROWS.indexOf(1.02);
// Where the trunks of the "logs" obstacle lie, to give them bark: place from its middle, radius (LOGS in course2d.js)
const LOGS = [[-6, 0.13], [-1.2, 0.17], [4.2, 0.185]];

const VERT = `#version 300 es
in vec4 aPlace; in vec4 aSoil; in float aDip;
uniform vec4 uLens; uniform vec4 uView;
out vec4 vPlace; out vec4 vSoil; out float vDip;
void main() {
  vPlace = aPlace; vSoil = aSoil; vDip = aDip;
  float x = (aPlace.x - uLens.x) * uLens.z + uView.x;
  float y = uView.y - (aPlace.y * ${UP.toFixed(6)} - aPlace.z * ${NEAR.toFixed(6)} - uLens.y) * uLens.z;
  gl_Position = vec4(x / uView.z * 2. - 1., 1. - y / uView.w * 2., 0., 1.);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec4 vPlace; in vec4 vSoil; in float vDip; out vec4 color;
uniform sampler2D uClay, uMud, uGrit, uMoss, uLitter, uBark; uniform vec4 uCar, uSun, uAir, uHaze, uMix; uniform vec4 uSoil[8];
vec3 dye(vec3 c, vec4 t) { return mix(c, vec3(dot(c, vec3(.33))), t.w) * t.rgb; }
// vPlace: along, height, across, depth below the edge of the picture's cut
// vSoil: slope along, slope across, wet, what it is (1 rock, 2 timber, 3 ice)
void main() {
  vec2 q = vPlace.xz; float cut = vPlace.w, wet = vSoil.z;
  float ice = clamp(vSoil.w - 2., 0., 1.), bark = clamp(vSoil.w - 1., 0., 1.) * (1. - ice), rock = clamp(vSoil.w, 0., 1.) * (1. - bark) * (1. - ice), ragged = cut > 0. ? .28 * (texture(uGrit, vec2(q.x * .23, vPlace.y * .19)).r + texture(uMud, vec2(q.x * .07, .3)).r - .8) : 0., sunk = 1. - smoothstep(.20, .30, cut + ragged); rock *= sunk; bark *= sunk; ice *= sunk;
  mat2 turn = mat2(.788, .616, -.616, .788);
  vec2 qa = q / 2.3, qb = turn * q / 6.7;
  if (cut > 0.) { qa = vec2(q.x, vPlace.y) / 1.7; qb = turn * qa * .37; }
  vec3 n1 = texture(uMoss, q * .021).rgb, n2 = texture(uGrit, turn * q * .13).rgb;
  vec3 clay = dye(mix(texture(uClay, qa).rgb, texture(uClay, qb).rgb, .38), uSoil[0]);
  vec3 grit = dye(texture(uGrit, turn * qa * 1.3).rgb, uSoil[1]);
  clay = mix(clay, grit, smoothstep(.42, .62, n1.g + .4 * (n2.r - .5)) * uMix.x);
  vec3 litter = dye(texture(uLitter, qa * .9).rgb, uSoil[2]), moss = dye(texture(uMoss, qb * 2.1).rgb, uSoil[3]);
  litter = mix(litter, moss, smoothstep(.35, .6, n1.r + .3 * n2.g) * uMix.y);
  float edge = abs(q.y) + (n2.g - .5) * 2.2 + (n1.r - .5) * 1.6, road = 1. - smoothstep(4.0, 5.0, edge);
  vec3 mud = texture(uMud, turn * qa * .9).rgb; float mudH = dot(mud, vec3(.4)); mud = dye(mud, uSoil[4]);
  vec3 stone = vec3(dot(mix(texture(uGrit, qa * 1.5).rgb, texture(uMud, turn * qa * 1.3).rgb, .55), vec3(.42, .42, .22))) * uSoil[5].rgb;
  float top = 1. / sqrt(1. + dot(vSoil.xy, vSoil.xy));
  stone = mix(stone, moss * 1.25, smoothstep(.62, .95, top + .5 * (n2.g - .5)) * smoothstep(.30, .55, n1.g + .35 * n2.b) * uMix.z);
  vec3 trunk = texture(uBark, vec2(q.y * .55, q.x * 1.5)).rgb * uSoil[6].rgb;
  vec3 c = mix(litter, clay, road); c = mix(c, mud * .72, smoothstep(.15, .7, wet)); c = mix(c, stone, rock); c = mix(c, trunk, bark); c = mix(c, vec3(.40, .56, .66) * (.75 + .6 * n1.g + .25 * n2.g), ice * .85);
  if (cut > 0.) c = mix(c, uSoil[7].rgb * (.55 + texture(uGrit, qa * 1.3).g), smoothstep(uSoil[7].w * .8, uSoil[7].w * 1.2 + .1, cut + ragged));
  // the ground's own fine relief, taken from the scans
  float lum = dot(c, vec3(.33)); vec2 fine = clamp(vec2(dFdx(lum), dFdy(lum)) * 2.2, -.6, .6);
  vec3 n = normalize(vec3(-vSoil.x - fine.x, 1., -vSoil.y + fine.y));
  if (cut > 0.) n = normalize(vec3(-fine.x * 2., .32 + fine.y * 2., 1.));
  vec3 sun = normalize(vec3(.46, .60, .62)); float lit = max(dot(n, sun), 0.);
  // light falling through the canopy, and the shadow of the truck
  float shade = mix(uSun.w, 1., smoothstep(.30, .52, texture(uMoss, (q + vec2(q.y * .5, 0.)) * .043 + .17).g + .25 * (texture(uGrit, q * .11).g - .4)));
  if (cut > 0.) shade = .62;
  vec2 k = vec2(q.x - uCar.x + q.y * .35, q.y - uCar.z);
  float under = smoothstep(uCar.y + .55, uCar.y - .35, abs(k.x)) * smoothstep(1.55, .55, abs(k.y + .28)) * uCar.w; if (cut > 0.) under = 0.;
  shade *= 1. - .80 * under;
  float hollow = clamp(1. + vDip * 3.2, .42, 1.15);
  vec3 light = uSun.rgb * lit * shade + uAir.rgb * (.55 + .45 * n.y) * hollow * (1. - .55 * under);
  vec3 o = c * light;
  // wet mud shines, and water stands in its hollows
  float pool = cut > 0. ? 0. : smoothstep(.45, .75, wet * (1.25 - mudH) + max(-vDip, 0.) * 2.2) * (1. - rock);
  float damp = smoothstep(.02, .10, -vDip) * .5 * road * (1. - rock); o *= 1. - .30 * damp * (1. - wet);
  pool = max(pool, ice * .9);
  vec3 h = normalize(sun + vec3(0., .14, .99)), ns = normalize(mix(n, vec3(0., 1., 0.), pool * .85)); float spec = pow(max(dot(ns, h), 0.), mix(18., 90., pool));
  o += vec3(1., .86, .62) * spec * max(wet, ice * .55) * mix(.35, 1.1, pool) * shade; o = mix(o, vec3(.62, .60, .50) * (.5 + .5 * shade), pool * wet * .22);
  if (cut > 0.) { float seam = texture(uGrit, vec2(q.x * .06, vPlace.y * .35)).g; o = mix(o, vec3(dot(o, vec3(.33))), .22) * mix(.78, .13, smoothstep(0., 1.7, cut)) * (.72 + .6 * seam) * vec3(.96, .84, .76); o += vec3(.20, .11, .05) * smoothstep(.07, .0, cut); }
  o = mix(o, uHaze.rgb, smoothstep(-3.5, -10., q.y) * uHaze.w);
  o = o / (o * .32 + .84); color = vec4(pow(max(o, 0.), vec3(.94)), 1.);
}`;

interface Slice { first: number; ds: number; data: Float32Array; heights: Float32Array; buffer: Buffer; parts: Mesh<Geometry, Shader>[]; version: number }

const quads = (a: number, b: number): Uint16Array => {
  const out: number[] = [];
  for (let r = a; r < b; r++) for (let c = 0; c < COLS; c++) { const k = c * R + r; out.push(k, k + 1, k + R, k + 1, k + R + 1, k + R); }
  return new Uint16Array(out);
};
const PARTS = [quads(0, LEFT), quads(LEFT, RIGHT), quads(RIGHT, R - 1)];

export class Terrain {
  /** Behind the left wheels, between the wheels, in front of the right wheels. */
  readonly layers = [new Container(), new Container(), new Container()];
  private readonly slices = new Map<string, Slice>();
  private readonly shader: Shader;
  private readonly lens: UniformGroup;

  constructor(readonly ground: Ground, art: Record<string, Texture>, look: Theme) {
    this.lens = new UniformGroup({ uLens: { value: new Float32Array(4), type: 'vec4<f32>' }, uView: { value: new Float32Array(4), type: 'vec4<f32>' }, uCar: { value: new Float32Array(4), type: 'vec4<f32>' }, ...Object.fromEntries([['uSun', look.sun], ['uAir', look.air], ['uHaze', look.haze], ['uMix', look.mix]].map(([n, v]) => [n, { value: new Float32Array(v as number[]), type: 'vec4<f32>' as const }])), uSoil: { value: new Float32Array(look.soil.flat()), type: 'vec4<f32>', size: 8 } });
    const maps: Record<string, unknown> = { lens: this.lens };
    for (const [u, n] of [['uClay', look.road], ['uMud', 'mud'], ['uGrit', 'grit'], ['uMoss', 'moss'], ['uLitter', look.verge], ['uBark', 'bark']]) maps[u] = art[n].source;
    this.shader = Shader.from({ gl: { vertex: VERT, fragment: FRAG }, resources: maps });
  }

  /** What is on the surface: rock, bark or plain soil. */
  private what(s: number, l: number): number {
    const g = this.ground, ice = g.course.ice?.(s) ?? 0; let w = Math.max(Math.min(1, g.stone(s, l) * 22), g.course.look?.(s, l) ?? 0); if (ice > 0.5 && w < 0.5 && Math.abs(l) < 6) return 3; if (g.course.look) return w;
    for (const o of g.course.obs) {
      const d = s - o.s; if (Math.abs(d) > o.half + 2) continue;
      if (o.kind === 'logs') { for (const [q, r] of LOGS) if (Math.abs(d - q) < r * 1.02) w = 2; }
      else if (o.kind === 'steps') w = Math.max(w, 0.9 * (1 - smooth(8, 13, Math.abs(d + 0.5))));
    }
    return w;
  }

  private build(first: number, ds: number): Slice {
    const g = this.ground, data = new Float32Array((COLS + 1) * R * F), heights = new Float32Array((COLS + 3) * N);
    for (let c = -1; c <= COLS + 1; c++) for (let r = 0; r < N; r++) heights[(c + 1) * N + r] = g.fresh((first + c) * ds, ROWS[r]);
    for (let c = 0; c <= COLS; c++) {
      const s = (first + c) * ds, wet = g.wet(s);
      for (let r = 0; r < R; r++) { const k = (c * R + r) * F, l = ROWS[Math.min(r, N - 1)]; data[k] = s; data[k + 2] = l; data[k + 3] = r < N ? 0 : DEEP[r - N]; data[k + 6] = wet; data[k + 7] = this.what(s, l); }
    }
    const buffer = new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    const at = (location: number, format: 'float32x4' | 'float32', offset: number) => ({ buffer, location, format, stride: F * 4, offset: offset * 4 });
    const state = State.for2d(); state.blend = false;
    const parts = PARTS.map((idx, i) => {
      const geometry = new Geometry({ attributes: { aPlace: at(0, 'float32x4', 0), aSoil: at(1, 'float32x4', 4), aDip: at(2, 'float32', 8) }, indexBuffer: idx });
      const m = new Mesh({ geometry, shader: this.shader, state }); this.layers[i].addChild(m); return m;
    });
    const o: Slice = { first, ds, data, heights, buffer, parts, version: -1 };
    return o;
  }

  /** Heights with the ruts pressed in, slopes, and how hollow each spot is. */
  private relief(o: Slice, from: number, to: number): void {
    const g = this.ground, H = o.heights, h = (c: number, r: number) => H[(c + 1) * N + r] - (Math.abs(ROWS[r]) < 5 ? g.print((o.first + c) * o.ds, ROWS[r]) : 0);
    let before = new Float32Array(N), here = new Float32Array(N), after = new Float32Array(N); for (let r = 0; r < N; r++) { before[r] = h(from - 1, r); here[r] = h(from, r); }
    for (let c = from; c <= to; c++) {
      for (let r = 0; r < N; r++) after[r] = h(c + 1, r);
      for (let r = 0; r < R; r++) {
        const k = (c * R + r) * F, q = Math.min(r, N - 1), a = Math.max(0, q - 1), b = Math.min(N - 1, q + 1), a2 = Math.max(0, q - 2), b2 = Math.min(N - 1, q + 2); let y = here[q];
        // Where the road rises towards the viewer it would hide the wheels, so the picture is cut close beside them there
        if (q > RIGHT) y = Math.min(y, here[RIGHT] + (ROWS[q] - ROWS[RIGHT]) * NEAR / UP + 0.1);
        o.data[k + 1] = r < N ? y : y - DEEP[r - N]; o.data[k + 4] = (after[q] - before[q]) / (2 * o.ds); o.data[k + 5] = (here[b] - here[a]) / (ROWS[b] - ROWS[a]);
        o.data[k + 8] = y - (before[q] + after[q] + here[a2] + here[b2]) / 4;
      }
      const t = before; before = here; here = after; after = t;
    }
  }

  /** Lay out what the camera sees. Slices ahead are built one a frame, so nothing stutters. `dirty`: where tyres pressed since last time. */
  update(c: Lens, car: { s: number; half: number; line: number; low: number; dirty: [number, number] }): void {
    const u = this.lens.uniforms as { uLens: Float32Array; uView: Float32Array; uCar: Float32Array };
    u.uLens.set([c.s, c.h, c.zoom, 0]); u.uView.set([c.cx, c.cy, c.w, c.H]); u.uCar.set([car.s, car.half, car.line, car.low]); this.lens.update();
    const ds = c.zoom > 32 ? 0.1 : c.zoom > 20 ? 0.2 : 0.4, span = ds * COLS, from = Math.floor((c.s - c.cx / c.zoom) / span), to = Math.floor((c.s + (c.w - c.cx) / c.zoom) / span), version = this.ground.version, seen = new Set<string>();
    for (let k = from; k <= to + 1; k++) {
      if ((k + 1) * span < 0.5 || k * span > this.ground.course.LEN + 40) continue;
      const id = `${ds}:${k}`; let o = this.slices.get(id);
      if (!o) { o = this.build(k * COLS, ds); this.slices.set(id, o); }
      if (o.version !== version) {
        const a = o.first * ds, lo = Math.max(0, Math.floor((car.dirty[0] - a) / ds) - 1), hi = Math.min(COLS, Math.ceil((car.dirty[1] - a) / ds) + 1);
        if (o.version < 0) { this.relief(o, 0, COLS); o.buffer.update(); } else if (hi >= lo) { this.relief(o, lo, hi); o.buffer.update(); }
        o.version = version;
      }
      seen.add(id); for (const m of o.parts) m.visible = k <= to;
    }
    for (const [id, o] of this.slices) if (!seen.has(id)) { if (this.slices.size > 36) this.drop(id, o); else { o.version = -1; for (const m of o.parts) m.visible = false; } }
  }
  private drop(id: string, o: Slice): void { for (const m of o.parts) { const g = m.geometry; m.destroy(); g.indexBuffer.destroy(); g.destroy(); } o.buffer.destroy(); this.slices.delete(id); }
  /** After a restart every rut is gone, so everything is drawn afresh. */
  reset(): void { for (const [id, o] of [...this.slices]) this.drop(id, o); }
}
