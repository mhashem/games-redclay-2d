// The ground as the tyres feel it, seen from the side: one line, and the earth under it. Slices along the road are built once and
// kept; where a tyre presses a rut, only the columns it touched are updated.
import { Buffer, BufferUsage, Container, Geometry, Mesh, Shader, State, UniformGroup, type Texture } from 'pixi.js';
import type { Ground } from '../sim/ground';
import { smooth } from '../sim/course2d.js';
import type { Lens } from './lens';
import type { Theme } from './themes';

const DEPTH = [0, 0.03, 0.08, 0.16, 0.3, 0.55, 1, 1.8, 3.2, 7, 60], R = DEPTH.length, COLS = 40, F = 10;

const VERT = `#version 300 es
in vec4 aPlace; in vec4 aSoil; in vec2 aMade; out vec2 vMade; uniform vec4 uLens; uniform vec4 uView; out vec4 vPlace; out vec4 vSoil;
void main() { vPlace = aPlace; vSoil = aSoil; vMade = aMade; float x = (aPlace.x - uLens.x) * uLens.z + uView.x, y = uView.y - (aPlace.y - uLens.y) * uLens.z; gl_Position = vec4(x / uView.z * 2. - 1., 1. - y / uView.w * 2., 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec4 vPlace; in vec4 vSoil; in vec2 vMade; out vec4 color; // vPlace: along, height, depth, height of the rock here. vSoil: slope, wet, bare rock, hollow. vMade: timber, ice
uniform sampler2D uClay, uMud, uGrit, uMoss, uLitter, uBark; uniform vec4 uCar, uSun, uAir, uMix; uniform vec4 uSoil[8];
vec3 dye(vec3 c, vec4 t) { return mix(c, vec3(dot(c, vec3(.33))), t.w) * t.rgb; }
void main() {
  vec2 q = vPlace.xy; float d = vPlace.z, wet = vSoil.y; mat2 turn = mat2(.788, .616, -.616, .788);
  float wood = vMade.x, ice = vMade.y, hard = vSoil.z;
  vec3 g1 = texture(uGrit, q * .31).rgb, g2 = texture(uGrit, turn * q * .87).rgb, m1 = texture(uMoss, q * .11 + .3).rgb; float rag = (g1.r - .4) * .16 + (g2.g - .4) * .07;
  // topsoil, then the earth below it with its layers and buried stones
  vec3 top = dye(mix(texture(uClay, q * .47).rgb, texture(uClay, turn * q * .16).rgb, .35), uSoil[0]); top = mix(top, dye(texture(uGrit, q * .8).rgb, uSoil[1]), smoothstep(.42, .62, m1.g + .4 * (g2.r - .5)) * uMix.x);
  vec3 earth = uSoil[7].w > 50. ? dye(texture(uClay, turn * q * .22).rgb, uSoil[0]) * vec3(.62, .52, .46) : uSoil[7].rgb * (.55 + g1.g); float layer = texture(uGrit, vec2(q.x * .021, (q.y + d * .2) * .33)).g; earth *= .74 + .62 * layer;
  float pebble = smoothstep(.60, .74, g1.b * .55 + texture(uMud, turn * q * .55).r * .55) * smoothstep(.12, .5, d); earth = mix(earth, vec3(dot(g2, vec3(.4))) * uSoil[5].rgb * .62, pebble * .55);
  float deep = uSoil[7].w > 50. ? .34 : uSoil[7].w * .55; vec3 c = mix(top, earth, smoothstep(deep * .55, deep * 1.25, d + rag * 1.8));
  // mud, rock, timber, ice
  vec3 mud = dye(texture(uMud, q * .55).rgb, uSoil[4]); c = mix(c, mud * .62, smoothstep(.15, .7, wet) * (1. - smoothstep(.45, 1.1, d + rag * 2.)));
  float bed = max(vPlace.w * 1.7, hard * hard * hard * 40.), inside = smoothstep(.0, .05, bed + rag * .3 - d) * step(.01, bed); vec3 stone = vec3(dot(mix(g2, texture(uMud, q * .9).rgb, .5), vec3(.42, .42, .22))) * uSoil[5].rgb;
  float seam = texture(uGrit, vec2(q.x * .017 + q.y * .02, q.y * .62)).r; stone *= mix(1., .52 + 1.15 * seam, hard); stone *= mix(1., .72 + .5 * smoothstep(.42, .55, texture(uMoss, vec2(q.x * .09, q.y * .9)).g), hard);
  stone = mix(stone, dye(texture(uMoss, q * .8).rgb, uSoil[3]) * 1.2, smoothstep(.09, .0, d + rag * .5) * smoothstep(.30, .55, m1.g) * uMix.z); c = mix(c, stone, inside);
  vec3 plank = texture(uBark, vec2(q.x * .32, d * 2.6 + .1)).rgb * uSoil[6].rgb * 1.15; c = mix(c, plank, wood * step(d, .15)); c = mix(c, vec3(.018, .014, .012), wood * step(.15, d) * (1. - smoothstep(.5, .9, d)));
  c = mix(c, vec3(.42, .60, .70) * (.62 + .9 * g1.g) + .10 * smoothstep(.58, .62, g2.r), step(.02, ice) * smoothstep(.0, .10, .60 * sqrt(ice) - d + rag * .4));
  // light: the sun rakes over the edge, the sky fills it, and the dark grows with depth
  float lum = dot(c, vec3(.33)); vec2 fine = clamp(vec2(dFdx(lum), dFdy(lum)) * 2.4, -.6, .6), n2 = normalize(vec2(-vSoil.x, 1.)), L = normalize(vec2(.46, .60));
  float edge = exp(-d * 26.), face = clamp(.50 + fine.x * .5 - fine.y * .7, .2, 1.1), shade = mix(uSun.w, 1., smoothstep(.30, .52, texture(uMoss, vec2(q.x * .043 + .17, .4)).g + .1 * (g1.g - .4))); shade = mix(shade, .5 + .5 * uSun.w, smoothstep(.0, .35, d));
  float w1 = exp(-pow((q.x - uCar.x) * 1.9, 2.)), w2 = exp(-pow((q.x - uCar.y) * 1.9, 2.)), body = smoothstep(uCar.z + .5, uCar.z - .5, abs(q.x - (uCar.x + uCar.y) * .5 - .12)), under = uCar.w * max(max(w1, w2) * .75, body * .55) * exp(-d * 5.);
  float sun = mix(face * exp(-d * .62) * .95, max(dot(n2, L), 0.) * 1.3, edge) * shade * (1. - under), hollow = mix(1., clamp(1. + vSoil.w * 3., .5, 1.12), exp(-d * 5.));
  vec3 o = c * (uSun.rgb * sun + uAir.rgb * (.38 + .62 * exp(-d * .7)) * hollow * (1. - .6 * under)); o *= mix(1., .62, smoothstep(.8, 5., d));
  float pool = max(smoothstep(.45, .8, wet), ice) * edge; o += uSun.rgb * pool * (.09 + .30 * pow(max(dot(n2, L), 0.), 12.)) * shade; o += uSun.rgb * .10 * exp(-d * 60.) * (1. - under) * shade;
  o = o / (o * .32 + .84); color = vec4(pow(max(o, 0.), vec3(.94)), 1.);
}`;

interface Slice { first: number; ds: number; data: Float32Array; buffer: Buffer; mesh: Mesh<Geometry, Shader>; version: number }
const QUADS = (() => { const out: number[] = []; for (let r = 0; r < R - 1; r++) for (let c = 0; c < COLS; c++) { const k = c * R + r; out.push(k, k + 1, k + R, k + 1, k + R + 1, k + R); } return new Uint16Array(out); })();

export class Terrain {
  readonly view = new Container(); private readonly slices = new Map<string, Slice>(); private readonly shader: Shader; private readonly lens: UniformGroup;

  constructor(readonly ground: Ground, art: Record<string, Texture>, look: Theme) {
    this.lens = new UniformGroup({ uLens: { value: new Float32Array(4), type: 'vec4<f32>' }, uView: { value: new Float32Array(4), type: 'vec4<f32>' }, uCar: { value: new Float32Array(4), type: 'vec4<f32>' }, ...Object.fromEntries([['uSun', look.sun], ['uAir', look.air], ['uMix', look.mix]].map(([n, v]) => [n, { value: new Float32Array(v as number[]), type: 'vec4<f32>' as const }])), uSoil: { value: new Float32Array(look.soil.flat()), type: 'vec4<f32>', size: 8 } });
    const maps: Record<string, unknown> = { lens: this.lens }; for (const [u, n] of [['uClay', look.road], ['uMud', 'mud'], ['uGrit', 'grit'], ['uMoss', 'moss'], ['uLitter', look.verge], ['uBark', 'bark']]) maps[u] = art[n].source;
    this.shader = Shader.from({ gl: { vertex: VERT, fragment: FRAG }, resources: maps });
  }

  /** What the surface is made of, 0 to 1 each: bare rock, timber, ice. Rock and ice run out in a wedge, not in a wall. */
  private made(s: number): [number, number, number] {
    const c = this.ground.course; let wood = 0, hard = 0, ice = 0; for (const o of c.obs) { const d = Math.abs(s - o.s); if (o.kind === 'bridge' && d < 3.6) wood = Math.abs(d - 1.15) < 0.3 ? 0 : 1; if (o.kind === 'steps') hard = Math.max(hard, 1 - smooth(9, 14, d)); }
    for (const [q, w] of [[-2, 0.1], [-1, 0.25], [0, 0.3], [1, 0.25], [2, 0.1]]) { ice += w * (c.ice?.(s + q * 0.6) ?? 0); hard += w * this.ground.hard(s + q * 0.8); } return [Math.min(1, hard) * (1 - wood), wood, ice];
  }
  private build(first: number, ds: number): Slice {
    const g = this.ground, data = new Float32Array((COLS + 1) * R * F);
    for (let c = 0; c <= COLS; c++) { const s = (first + c) * ds, wet = g.wet(s), [hard, wood, ice] = this.made(s), rock = g.stone(s, 0); for (let r = 0; r < R; r++) { const k = (c * R + r) * F; data[k] = s; data[k + 2] = DEPTH[r]; data[k + 3] = rock; data[k + 5] = wet; data[k + 6] = hard; data[k + 8] = wood; data[k + 9] = ice; } }
    const buffer = new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }), at = (location: number, offset: number) => ({ buffer, location, format: (location === 2 ? 'float32x2' : 'float32x4') as 'float32x2' | 'float32x4', stride: F * 4, offset: offset * 4 }), state = State.for2d(); state.blend = false;
    const mesh = new Mesh({ geometry: new Geometry({ attributes: { aPlace: at(0, 0), aSoil: at(1, 4), aMade: at(2, 8) }, indexBuffer: QUADS.slice() }), shader: this.shader, state }); this.view.addChild(mesh); return { first, ds, data, buffer, mesh, version: -1 };
  }
  private relief(o: Slice, from: number, to: number): void {
    const g = this.ground, h = (c: number) => g.height((o.first + c) * o.ds, 0), wide = Math.max(1, Math.round(0.3 / o.ds));
    for (let c = from; c <= to; c++) { const y = h(c), slope = (h(c + 1) - h(c - 1)) / (2 * o.ds), dip = y - (h(c - wide) + h(c + wide)) / 2; for (let r = 0; r < R; r++) { const k = (c * R + r) * F; o.data[k + 1] = y - DEPTH[r]; o.data[k + 4] = slope; o.data[k + 7] = dip; } }
  }

  /** Lay out what the camera sees. `dirty`: where tyres pressed since last time. */
  update(c: Lens, car: { front: number; rear: number; half: number; low: number; dirty: [number, number] }): void {
    const u = this.lens.uniforms as { uLens: Float32Array; uView: Float32Array; uCar: Float32Array }; u.uLens.set([c.s, c.h, c.zoom, 0]); u.uView.set([c.cx, c.cy, c.w, c.H]); u.uCar.set([car.front, car.rear, car.half, car.low]); this.lens.update();
    const ds = c.zoom > 70 ? 0.05 : c.zoom > 26 ? 0.1 : 0.2, span = ds * COLS, from = Math.floor((c.s - c.cx / c.zoom) / span), to = Math.floor((c.s + (c.w - c.cx) / c.zoom) / span), version = this.ground.version, seen = new Set<string>();
    for (let k = from; k <= to + 1; k++) {
      const id = `${ds}:${k}`; let o = this.slices.get(id); if (!o) { o = this.build(k * COLS, ds); this.slices.set(id, o); }
      if (o.version !== version) { const a = o.first * ds, lo = Math.max(0, Math.floor((car.dirty[0] - a) / ds) - 6), hi = Math.min(COLS, Math.ceil((car.dirty[1] - a) / ds) + 6); if (o.version < 0) { this.relief(o, 0, COLS); o.buffer.update(); } else if (hi >= lo) { this.relief(o, lo, hi); o.buffer.update(); } o.version = version; }
      seen.add(id); o.mesh.visible = k <= to;
    }
    for (const [id, o] of this.slices) if (!seen.has(id)) { if (this.slices.size > 48) this.drop(id, o); else { o.version = -1; o.mesh.visible = false; } }
  }
  private drop(id: string, o: Slice): void { const g = o.mesh.geometry; o.mesh.destroy(); g.indexBuffer.destroy(); g.destroy(); o.buffer.destroy(); this.slices.delete(id); }
  /** After a restart every rut is gone, so everything is drawn afresh. */
  reset(): void { for (const [id, o] of [...this.slices]) this.drop(id, o); }
}
