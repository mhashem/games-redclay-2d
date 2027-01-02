// The ground as the tyres feel it, drawn from the side: a line, under it the road in the colours of its soil, then the earth with its layers and
// stones. Slices along the road are built once and kept; where a tyre presses a rut, only the columns it touched are updated.
import { Buffer, BufferUsage, Container, Geometry, Mesh, Shader, State, UniformGroup, type Texture } from 'pixi.js';
import type { Ground } from '../sim/ground';
import { clamp, smooth } from '../sim/course2d.js';
import { SOILS } from '../sim/soil';
import type { Lens } from './lens';
import { rgb, type Theme } from './themes';
import { Tracks } from './tracks';

const DEPTH = [0, 0.04, 0.10, 0.2, 0.4, 0.8, 1.6, 4, 60], R = DEPTH.length, COLS = 40, F = 14;
/** Pixels of the drawing on one metre of ground. */
export const GRAIN = 200;
/** Thickness of the soils on the road in metres, as they are drawn. */
const ROWS = ['base', 'mud', 'soft', 'rock', 'ice', 'wood'], THICK = [74, 92, 104, 170, 104, 34].map(h => h / GRAIN);

/** How much of the depth of a rut its near edge hides where no tyre stands in it. Less than all of it, or nobody could look in. A guess tuned by eye. */
const EDGE = 0.25;
/** Ruts that are less deep than this look like a line and are not drawn, m. From issue #45. */
const SHOWS = 0.02;
/** Up to a rut of this depth, m, the mark of hard ground is as clear as it gets; from there to `SHOWS` the rut takes over. A guess. */
const FAINT = 0.01;
/** How far from the middle of a wheel the near edge of its rut begins to drop and where it is down, in wheel radii. A guess tuned by eye: closer in, the tyre would stand free; further out, a bank of soil would travel with it. */
const BANK = { from: 1, to: 2 };
/** The blocks of a tread: from one to the next, m, where the lugs of a mud tyre stand 8 to 12 cm apart; how far they lean, in blocks for each metre up or down; and how much of the way is block, not gap. All guesses tuned by eye. */
const TREAD = { each: 0.10, lean: 3, block: 0.5 };
/** The floor of a rut: how far up its blocks reach above the near edge, which hides the rest, as a share of its depth; and how much of the soil's colour is left in a block and in a gap, the rest is the dark of the lines. Guesses tuned by eye. */
const FLOOR = { above: 0.3, block: 0.15, gap: 0.6 };
/** The mark on hard ground: how far down it reaches, m, and at least, pixels. Rubber: how much of the road it covers, and how bright it is there and on the light edge, against the dark of the lines. Guesses tuned by eye. */
const BAND = { high: 0.09, least: 4 }, RUBBER = { covers: 0.8, road: 0.35, edge: 0.6 };
/** The dark line along every edge of the ground and the light one below it, m, and at least, pixels. Our own choice for the look. */
const LINE = { wide: 0.026, least: 1.5 }, LIGHT = { wide: 0.030, least: 1 };
/** The slope is taken over this far to either side, m, and the finest step between two columns is this, m. Our own choice. */
const SLOPE = 0.15, FINEST = 0.05;
/** A number as the shaders want it, always with a point. */
const num = (v: number) => v.toFixed(3);

// What the ground and the inside of its ruts have in common, so that both agree: where a point lies on the screen, the dark line and the blocks of the tread
const PLACE = `uniform vec4 uLens, uView;
vec4 onScreen(float s, float y) { return vec4((uView.x + (s - uLens.x) * uLens.z) / uView.z * 2. - 1., 1. - (uView.y - (y - uLens.y) * uLens.z) / uView.w * 2., 0., 1.); }`;
const LOOK = `uniform vec4 uLens, uInk;
float inkWide() { return max(${num(LINE.wide)} * uLens.z, ${num(LINE.least)}) * uLens.w; }
vec3 inked(vec3 c, float px) { float ink = inkWide(); return mix(uInk.rgb, c, smoothstep(ink - .5, ink + .5, px)); }
bool block(float way, float up) { return fract(way / ${num(TREAD.each)} + up * ${num(TREAD.lean)}) < ${num(TREAD.block)}; }`;

// The near edge of a rut: where a tyre stands in it the edge is as high as the road was before, and hides what has sunk; away from it, it is low
const VERT = `#version 300 es
in vec4 aPlace; in vec4 aSoil; in vec4 aMade; in vec2 aMark; uniform vec4 uFeet; out vec4 vPlace; out vec4 vSoil; out vec4 vMade; out vec2 vMark;
${PLACE}
float beside(vec2 foot) { return 1. - smoothstep(${num(BANK.from)}, ${num(BANK.to)}, abs(aPlace.x - foot.x) / max(foot.y, .001)); }
void main() { vPlace = aPlace; vPlace.y += aMade.w * mix(${num(EDGE)}, 1., max(beside(uFeet.xy), beside(uFeet.zw))); vSoil = aSoil; vMade = aMade; vMark = aMark; gl_Position = onScreen(aPlace.x, vPlace.y); }`;

// Nothing is lit here: every colour comes from the drawing, and every edge is a clear one.
const FRAG = `#version 300 es
precision highp float;
in vec4 vPlace; in vec4 vSoil; in vec4 vMade; in vec2 vMark; out vec4 color; // vPlace: along, height, depth, way along the line. vSoil: slope, mud, bare rock, height of the stone here. vMade: timber, ice, deep sand or snow, pressed in. vMark: tread and rubber on hard ground
uniform sampler2D uRoad, uEarth; uniform vec4 uCar; uniform vec4 uRow[6]; uniform vec4 uTop, uDeep, uMud[2], uSoft, uRock[4], uMark;
${LOOK}
float deep; vec3 c;
/** One soil: its row of the picture, laid along the line. Where there is little of it, it runs out in a wedge. */
void lay(vec4 row, float much) { float v = deep / max(row.z * much, 1e-4); vec4 t = texture(uRoad, vec2(vPlace.w * ${(GRAIN / 2400).toFixed(6)}, row.x + row.y * min(v, 1.))) * step(v, 1.) * step(.03, much); c = c * (1. - t.a) + t.rgb; }
void main() {
  float d = vPlace.z, px = d / max(length(vec2(dFdx(d), dFdy(d))), 1e-6), one = uLens.w, zig = abs(fract(vPlace.w * 2.3) * 2. - 1.) * .6 + abs(fract(vPlace.w * 5.1 + .3) * 2. - 1.) * .4; deep = d * inversesqrt(1. + vSoil.x * vSoil.x);
  c = mix(uTop.rgb, uDeep.rgb, min(1., d / 2.1)); vec4 e = texture(uEarth, vec2(vPlace.x * ${(GRAIN / 2400).toFixed(6)}, -vPlace.y * ${(GRAIN / 840).toFixed(6)})); c = c * (1. - e.a) + e.rgb; c *= mix(1., .72, smoothstep(2.1, 9., d));
  float mud = smoothstep(.10, .55, vSoil.y), rock = smoothstep(.05, .75, vSoil.z), soft = vMade.z, ice = sqrt(vMade.y), wood = step(.5, vMade.x);
  lay(uRow[0], 1. - .999 * max(wood, step(.7, max(mud, max(rock, ice))))); lay(uRow[2], soft); lay(uRow[1], mud); lay(uRow[3], rock); lay(uRow[4], ice);
  vec3 lit = vec3(uSoft.a, uMud[0].a, uMud[1].a); /* the plain road; see the constructor */ if (soft > .1) lit = uSoft.rgb; if (mud > .25) lit = uMud[1].rgb; if (rock > .3) lit = uRock[3].rgb; if (ice > .3) lit = vec3(.93, .99, 1.);
  // boards with the dark hollow under them
  if (wood > 0.) { c = mix(uInk.rgb * .62, c, step(.62 + .1 * zig, d)); lay(uRow[5], 1.); lit = vec3(.96, .80, .56); }
  // a stone in the road: pale, cut in three faces, with a line around what lies in the earth
  float h = vSoil.w, whole = h * 1.55 + .02; if (h > .012 && d < whole) {
    float k = d / whole + .22 * (zig - .5); c = k < .40 ? uRock[3].rgb : vSoil.x + .35 * (zig - .5) < .02 ? uRock[2].rgb : uRock[1].rgb; lit = uRock[3].rgb; float rest = whole - d, edge = rest / max(length(vec2(dFdx(rest), dFdy(rest))), 1e-6); if (edge < max(.022 * uLens.z, 1.2) * one) c = uRock[0].rgb;
  }
  float glow = inkWide() + max(${num(LIGHT.wide)} * uLens.z, ${num(LIGHT.least)}) * one;
  // on hard ground the tread stays as a thin band of blocks, and rubber where a tyre has spun on rock
  float band = step(px, glow + max(${num(BAND.high)} * uLens.z, ${num(BAND.least)}) * one) * (block(vPlace.w, deep) ? 1. : uMark.a); c = mix(c, uMark.rgb, band * vMark.x); c = mix(c, uInk.rgb * ${num(RUBBER.road)}, band * vMark.y * ${num(RUBBER.covers)}); lit = mix(lit, uInk.rgb * ${num(RUBBER.edge)}, vMark.y * ${num(RUBBER.covers)});
  // under the truck lies a flat shadow
  float x = (vPlace.x - (uCar.x + uCar.y) * .5) / uCar.z, shade = .15 * uCar.w * (1. - x * x); if (deep < shade) { c *= .74; lit *= .74; }
  // the line itself and the light on its edge, never thinner than the screen can show
  c = mix(c, lit, 1. - smoothstep(glow - .5, glow + .5, px)); color = vec4(inked(c, px), 1.);
}`;

// The inside of a rut, drawn behind the truck: from the road as it was before down to its floor, where the tread has left its blocks
const VERT_RUT = `#version 300 es
in vec4 aPlace; in vec4 aMade; out vec3 vRut;
${PLACE}
void main() { float up = aPlace.z > 0. ? 0. : aMade.w; vRut = vec3(aPlace.w, up, aMade.w); gl_Position = onScreen(aPlace.x, aPlace.y + up); }`;
const FRAG_RUT = `#version 300 es
precision highp float;
in vec3 vRut; out vec4 color; // way along the line, height above the floor, depth of the rut
uniform vec4 uTop;
${LOOK}
void main() {
  vec3 c = uTop.rgb; if (vRut.y < vRut.z * ${num(EDGE + FLOOR.above)}) c = mix(uInk.rgb, c, block(vRut.x, vRut.y) ? ${num(FLOOR.block)} : ${num(FLOOR.gap)});
  color = vec4(inked(c, (vRut.z - vRut.y) * uLens.z * uLens.w), 1.);
}`;

interface Slice {
  /** The same columns once more, for the inside of a rut. */ rut: Mesh<Geometry, Shader>; /** Depth of the deepest rut in it, m. */ deep: number;
  first: number; ds: number; data: Float32Array; buffer: Buffer; mesh: Mesh<Geometry, Shader>; version: number
}
const QUADS = (() => { const out: number[] = []; for (let r = 0; r < R - 1; r++) for (let c = 0; c < COLS; c++) { const k = c * R + r; out.push(k, k + 1, k + R, k + 1, k + R + 1, k + R); } return new Uint16Array(out); })();
/** Of every column only what stands above its floor. */
const TOPS = new Uint16Array(Array.from({ length: COLS }, (_, c) => [c * R, c * R + 1, c * R + R, c * R + 1, c * R + R + 1, c * R + R]).flat());

export class Terrain {
  /** What tyres leave where the ground is too hard for a rut. */ readonly tracks: Tracks;
  readonly view = new Container(); /** The inside of the ruts. It belongs behind the truck. */ readonly ruts = new Container(); private readonly slices = new Map<string, Slice>(); private readonly shader: Shader; private readonly hollow: Shader; private readonly lens: UniformGroup; private readonly way: Float64Array;

  constructor(readonly ground: Ground, art: Record<string, Texture>, look: Theme) {
    this.tracks = new Tracks(ground.course.LEN);
    const { colours: K, earth, road } = look.drawn, light = rgb(K.light), vec = (v: number[]) => ({ value: new Float32Array(v), type: 'vec4<f32>' as const, size: v.length / 4 }), one = (v: number[]) => ({ value: new Float32Array(v), type: 'vec4<f32>' as const });
    // The light edge of the plain road travels in the fourth numbers of the other colours
    this.lens = new UniformGroup({ uLens: one([0, 0, 0, 0]), uView: one([0, 0, 0, 0]), uCar: one([0, 0, 0, 0]), uFeet: one([0, 0, 0, 0]), uInk: one(rgb(K.ink)), uTop: one(rgb(earth[0])), uDeep: one(rgb(earth[1])), uMark: one(look.mark), uSoft: one(rgb(K.soft[2], light[0])), uMud: vec([...rgb(K.mud[0], light[1]), ...rgb(K.mud[3], light[2])]), uRock: vec(K.rock.flatMap(c => rgb(c))), uRow: vec(ROWS.flatMap((n, i) => [road.rows[n][0] / road.size[1], road.rows[n][1] / road.size[1], THICK[i], 0])) });
    this.shader = Shader.from({ gl: { vertex: VERT, fragment: FRAG }, resources: { lens: this.lens, uRoad: art[`${look.id}-road`].source, uEarth: art[`${look.id}-earth`].source } });
    this.hollow = Shader.from({ gl: { vertex: VERT_RUT, fragment: FRAG_RUT }, resources: { lens: this.lens } });
    // How long the line is from the start to every quarter metre, so that the drawing is not stretched on a steep face
    const n = Math.ceil((ground.course.LEN + 120) * 4); this.way = new Float64Array(n); for (let i = 1; i < n; i++) this.way[i] = this.way[i - 1] + Math.hypot(0.25, ground.fresh(i / 4 - 60) - ground.fresh((i - 1) / 4 - 60));
  }
  private along(s: number): number { const q = clamp((s + 60) * 4, 0, this.way.length - 1.001), i = Math.floor(q); return this.way[i] + (this.way[i + 1] - this.way[i]) * (q - i); }

  /** What the surface is made of, 0 to 1 each: bare rock, timber, ice, deep sand or fresh snow. Rock and ice run out in a wedge, not in a wall. */
  private made(s: number): [number, number, number, number] {
    const c = this.ground.course; let wood = this.ground.deck(s) ? 1 : 0, hard = 0, ice = 0; for (const o of c.obs) { const d = Math.abs(s - o.s); if (o.kind === 'bridge' && Math.abs(d - 1.15) < 0.3) wood = 0; /* two boards are missing */ if (o.kind === 'steps') hard = Math.max(hard, 1 - smooth(9, 14, d)); }
    for (const [q, w] of [[-2, 0.1], [-1, 0.25], [0, 0.3], [1, 0.25], [2, 0.1]]) { ice += w * (c.ice?.(s + q * 0.6) ?? 0); hard += w * this.ground.hard(s + q * 0.8); }
    const b = this.ground.bed(s), soft = b && (b.soil === SOILS.sand || b.soil === SOILS.snow) ? Math.sqrt(Math.min(1, b.share * b.depth / 0.3)) : 0; return [Math.min(1, hard) * (1 - wood), wood, ice, soft];
  }
  private build(first: number, ds: number): Slice {
    const g = this.ground, data = new Float32Array((COLS + 1) * R * F);
    for (let c = 0; c <= COLS; c++) { const s = (first + c) * ds, wet = g.wet(s), [hard, wood, ice, soft] = this.made(s), rock = g.stone(s), way = this.along(s); for (let r = 0; r < R; r++) { const k = (c * R + r) * F; data[k] = s; data[k + 2] = DEPTH[r]; data[k + 3] = way; data[k + 5] = wet; data[k + 6] = hard; data[k + 7] = rock; data[k + 8] = wood; data[k + 9] = ice; data[k + 10] = soft; } }
    const buffer = new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }), at = (location: number, offset: number) => ({ buffer, location, format: 'float32x4' as const, stride: F * 4, offset: offset * 4 }), state = State.for2d(); state.blend = false;
    const mesh = new Mesh({ geometry: new Geometry({ attributes: { aPlace: at(0, 0), aSoil: at(1, 4), aMade: at(2, 8), aMark: { ...at(3, 12), format: 'float32x2' } }, indexBuffer: QUADS.slice() }), shader: this.shader, state }); this.view.addChild(mesh);
    const rut = new Mesh({ geometry: new Geometry({ attributes: { aPlace: at(0, 0), aMade: at(1, 8) }, indexBuffer: TOPS.slice() }), shader: this.hollow, state }); this.ruts.addChild(rut); return { rut, deep: 0, first, ds, data, buffer, mesh, version: -1 };
  }
  private readonly heights = new Float64Array(COLS + 1 + 2 * Math.round(SLOPE / FINEST));
  private relief(o: Slice, from: number, to: number): void {
    const g = this.ground, wide = Math.max(1, Math.round(SLOPE / o.ds)), h = this.heights; for (let c = from - wide; c <= to + wide; c++) h[c + wide] = g.height((o.first + c) * o.ds); // every height once: this runs for each picture
    for (let c = from; c <= to; c++) { const y = h[c + wide], slope = (h[c + 2 * wide] - h[c]) / (2 * wide * o.ds), s = (o.first + c) * o.ds, print = g.print(s), { pressed, rubber } = this.tracks.at(s), flat = 1 - smooth(FAINT, SHOWS, print); /* where there is a rut, that is the mark */ o.deep = Math.max(o.deep, print); for (let r = 0; r < R; r++) { const k = (c * R + r) * F; o.data[k + 1] = y - DEPTH[r]; o.data[k + 4] = slope; o.data[k + 11] = print; o.data[k + 12] = pressed * flat; o.data[k + 13] = rubber * flat; } }
  }

  /** Lay out what the camera sees. `fine`: pixels of the screen on one of the page. `dirty`: where tyres pressed since last time. */
  update(c: Lens, fine: number, car: { front: number; rear: number; half: number; low: number; /** Half the length of road that each tyre hides, 0 when it does not stand in a rut. */ sunk: [number, number]; dirty: [number, number] }): void {
    const u = this.lens.uniforms as { uLens: Float32Array; uView: Float32Array; uCar: Float32Array; uFeet: Float32Array }; u.uLens.set([c.s, c.h, c.zoom, fine]); u.uView.set([c.cx, c.cy, c.w, c.H]); u.uCar.set([car.front, car.rear, car.half, car.low]); u.uFeet.set([car.front, car.sunk[0], car.rear, car.sunk[1]]); this.lens.update();
    const ds = c.zoom > 70 ? FINEST : c.zoom > 26 ? 0.1 : 0.2, span = ds * COLS, from = Math.floor((c.s - c.cx / c.zoom) / span), to = Math.floor((c.s + (c.w - c.cx) / c.zoom) / span), version = this.ground.version + this.tracks.version, seen = new Set<string>();
    for (let k = from; k <= to + 1; k++) {
      const id = `${ds}:${k}`; let o = this.slices.get(id); if (!o) { o = this.build(k * COLS, ds); this.slices.set(id, o); }
      if (o.version !== version) { const a = o.first * ds, lo = Math.max(0, Math.floor((car.dirty[0] - a) / ds) - 6), hi = Math.min(COLS, Math.ceil((car.dirty[1] - a) / ds) + 6); if (o.version < 0) { this.relief(o, 0, COLS); o.buffer.update(); } else if (hi >= lo) { this.relief(o, lo, hi); o.buffer.update(); } o.version = version; }
      seen.add(id); o.mesh.visible = k <= to; o.rut.visible = k <= to && o.deep > SHOWS;
    }
    for (const [id, o] of this.slices) if (!seen.has(id)) { if (this.slices.size > 48) this.drop(id, o); else { o.version = -1; o.mesh.visible = o.rut.visible = false; } }
  }
  private drop(id: string, o: Slice): void { for (const m of [o.mesh, o.rut]) { const g = m.geometry; m.destroy(); g.indexBuffer.destroy(); g.destroy(); } o.buffer.destroy(); this.slices.delete(id); }
  /** After a restart every rut and every mark is gone, so everything is drawn afresh. */
  reset(): void { this.tracks.clear(); for (const [id, o] of [...this.slices]) this.drop(id, o); }
}
