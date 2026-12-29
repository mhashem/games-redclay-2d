// The truck on screen: photographs of our own models (tools/art), hung on the simulation at the same scale.
// Wheels stand where the simulation has them and go flat by exactly `pen`; axles and springs move with the suspension.
import { Container, Graphics, Mesh, MeshGeometry, Rectangle, Shader, Sprite, Texture, UniformGroup } from 'pixi.js';
import type { Truck } from '../sim/truck';
import type { TruckSpec } from '../sim/trucks';
import sprites from '../data/sprites.json';
import rolls from '../data/rolls.json';
import { UP, X, Y, type Lens } from './lens';

type Box = [number, number, number, number];
const RINGS = [0, 0.3, 0.5, 0.62, 0.72, 0.81, 0.89, 0.95, 1], SPOKES = 56;

class Tyre {
  readonly mesh: Mesh<MeshGeometry>; private readonly pos: Float32Array; private readonly uv: Float32Array;
  constructor(texture: Texture, far: boolean) {
    const n = RINGS.length * (SPOKES + 1), idx: number[] = []; this.pos = new Float32Array(n * 2); this.uv = new Float32Array(n * 2);
    for (let r = 0; r < RINGS.length - 1; r++) for (let a = 0; a < SPOKES; a++) { const k = r * (SPOKES + 1) + a; idx.push(k, k + 1, k + SPOKES + 1, k + 1, k + SPOKES + 2, k + SPOKES + 1); }
    this.mesh = new Mesh({ geometry: new MeshGeometry({ positions: this.pos, uvs: this.uv, indices: new Uint32Array(idx) }), texture }); if (far) this.mesh.tint = 0x6a625a;
  }
  /** Standing on ground that slopes by `slope`, pressed `pen` metres flat, turned by `spin`. */
  pose(R: number, rim: number, pen: number, slope: number, spin: number, zoom: number): void {
    const len = Math.sqrt(1 + slope * slope), nx = -slope / len, ny = 1 / len, tx = ny, ty = -nx, floor = -(R - pen); let k = 0;
    for (const q of RINGS) for (let a = 0; a <= SPOKES; a++, k += 2) {
      const w = a / SPOKES * 2 * Math.PI, r = q * R; let x = Math.cos(w) * r, y = Math.sin(w) * r;
      this.uv[k] = 0.5 + 0.5 * q * Math.cos(w + spin); this.uv[k + 1] = 0.5 - 0.5 * q * Math.sin(w + spin);
      if (pen > 0 && r > rim) { // the side wall gives way evenly between the rim and the flat spot, and bulges
        const soft = (r - rim) / (R - rim), d = x * nx + y * ny;
        const deep = Math.max(0, floor - d * R / r) * soft; if (deep > 0) { const along = x * tx + y * ty; x += nx * deep + tx * Math.sign(along) * deep * 0.5; y += ny * deep + ty * Math.sign(along) * deep * 0.5; }
      }
      this.pos[k] = x * zoom; this.pos[k + 1] = -y * UP * zoom;
    }
    this.mesh.geometry.getBuffer('aPosition').update(); this.mesh.geometry.getBuffer('aUV').update();
  }
}

// Clay that builds up on the body: thick at the sills, thin higher up
const DIRT_V = `#version 300 es
in vec2 aPosition; in vec2 aUV; out vec2 vUV; out vec2 vAt; uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main() { vUV = aUV; vAt = aPosition; mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix; gl_Position = vec4((m * vec3(aPosition, 1.)).xy, 0., 1.); }`;
const DIRT_F = `#version 300 es
precision mediump float; in vec2 vUV; in vec2 vAt; out vec4 color; uniform sampler2D uBody, uClay, uGrit; uniform vec4 uDirt;
void main() {
  float a = texture(uBody, vUV).a; float grain = texture(uGrit, vAt * .9).r * .6 + texture(uGrit, vAt * .21).g * .5 + texture(uClay, vAt * 2.7).r * .25;
  float high = smoothstep(uDirt.y - .1, uDirt.y + 1.15, -vAt.y), want = uDirt.x * (1.25 - high * 1.15);
  float k = smoothstep(1.02 - want, 1.22 - want, grain) * .93 + uDirt.x * .22 * (1. - high);
  vec3 c = mix(vec3(.60, .36, .23), texture(uClay, vAt * .7).rgb * vec3(1.25, .88, .72), .5) * mix(1., .50, uDirt.z) * mix(1.05, .8, high);
  k = clamp(k, 0., .95) * a; color = vec4(c * k, k);
}`;

/** Pictures of the whole truck lying over, every 15 degrees: place on the sheet, then left, top, width and height in metres. */
type Pose = [number, number, number, number, number, number, number, number];
const TIPPED = 0.52, BACK_UP = 0.44; // radians: from here on, and back again, the truck is shown lying over

/** The way a pitched truck lies on the picture, all the way round. */
const slant = (pitch: number): number => -Math.atan2(Math.sin(pitch) * UP, Math.cos(pitch));

export class Rig {
  readonly far = new Container(); readonly body = new Container(); readonly near = new Container();
  private readonly tyres: Tyre[]; private readonly hubs = new Graphics(); private readonly springs = new Graphics(); private readonly axles: (Sprite | null)[] = [null, null];
  private readonly skin: Sprite; private readonly dirt: Mesh<MeshGeometry, Shader>; private readonly dirtU: UniformGroup; private readonly glow = new Graphics(); private readonly boxes: Record<string, Box>;
  private readonly over = new Sprite(); private readonly poses: { angle: number; box: Pose; texture: Texture }[]; private lying = false; private fade = 0;
  /** How dirty the body is, 0 to 1, and how wet. */
  grime = 0.12; wet = 0;

  constructor(readonly sp: TruckSpec, paint: number, art: Record<string, Texture>) {
    const id = sp.id; this.boxes = (sprites as unknown as Record<string, Record<string, Box>>)[id];
    this.tyres = [0, 1, 2, 3].map(i => new Tyre(art[`${id}-wheel`], i % 2 === 0));
    this.far.addChild(this.tyres[0].mesh, this.tyres[2].mesh); this.near.addChild(this.hubs, this.tyres[1].mesh, this.tyres[3].mesh);
    const place = (s: Sprite, b: Box) => { s.position.set(b[0], -b[1]); s.width = b[2]; s.height = b[3]; return s; };
    for (const a of [0, 1]) if (this.boxes[`axle${a}`]) this.axles[a] = place(new Sprite(art[`${id}-axle${a}`]), this.boxes[`axle${a}`]);
    const skin = art[`${id}-body${paint}`], b = this.boxes.body0; this.skin = place(new Sprite(skin), b);
    this.dirtU = new UniformGroup({ uDirt: { value: new Float32Array([0, sp.axleY - sp.cgS, 0, 0]), type: 'vec4<f32>' } });
    this.dirt = new Mesh({ geometry: new MeshGeometry({ positions: new Float32Array([b[0], -b[1], b[0] + b[2], -b[1], b[0] + b[2], -b[1] + b[3], b[0], -b[1] + b[3]]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }), shader: Shader.from({ gl: { vertex: DIRT_V, fragment: DIRT_F }, resources: { dirt: this.dirtU, uBody: skin.source, uClay: art.clay.source, uGrit: art.grit.source } }) });
    this.poses = Object.entries((rolls as unknown as Record<string, Record<string, Pose>>)[id]).map(([deg, box]) => ({ angle: +deg * Math.PI / 180, box, texture: new Texture({ source: art[`${id}-roll${paint}`].source, frame: new Rectangle(box[0], box[1], box[2], box[3]) }) }));
    this.over.visible = false; this.near.addChild(this.over);
    this.body.addChild(...this.axles.filter(a => a !== null), this.springs, this.skin, this.dirt, this.glow);
  }

  /** Gives back what a new rig does not reuse. */
  destroy(): void { for (const p of this.poses) p.texture.destroy(); for (const o of [this.far, this.near, this.body]) o.destroy({ children: true }); }

  /**
   * A truck that lies over shows its real roof, side or underside: the nearest of the 21 pictures, stretched a few per cent
   * so its outline changes smoothly between two of them. A flat side view squeezed thin is never shown.
   */
  private lies(t: Truck, c: Lens, ds: number, dy: number, dt: number): boolean {
    const lean = Math.abs(t.roll); this.lying = lean > (this.lying ? BACK_UP : TIPPED);
    this.fade = Math.min(1, Math.max(0, this.fade + (this.lying ? dt : -dt) / 0.12)); const on = this.fade > 0, only = this.fade >= 1; this.over.visible = on; this.over.alpha = this.fade; // one picture melts into the other
    this.body.visible = this.hubs.visible = !only; for (const T of this.tyres) T.mesh.visible = !only; if (!on) return false;
    const a = (t.roll + 2 * Math.PI) % (2 * Math.PI), list = this.poses; let i = 0; for (let k = 1; k < list.length; k++) if (Math.abs(list[k].angle - a) < Math.abs(list[i].angle - a)) i = k;
    const p = list[i], q = list[a > p.angle ? i + 1 : i - 1] ?? p, k = q === p ? 0 : (a - p.angle) / (q.angle - p.angle), z = c.zoom, mix = (n: number) => p.box[n] + (q.box[n] - p.box[n]) * k, top = mix(5), tall = mix(7), O = this.over;
    O.tint = 0xffffff - (Math.round(this.grime * 40) << 16 | Math.round(this.grime * 78) << 8 | Math.round(this.grime * 104)); O.texture = p.texture; O.pivot.set(0); O.anchor.set(-p.box[4] / p.box[6], top / tall); O.position.set(X(c, t.s + ds), Y(c, t.y + dy, t.line)); O.rotation = slant(t.pitch); O.scale.set(p.box[6] * z / p.box[2], tall * z / p.box[3]); return only;
  }

  pose(t: Truck, c: Lens, ds: number, dy: number, dt: number): void {
    const P = this.sp, z = c.zoom, rim = P.tyre.rim / 2000;
    t.wheels.forEach((o, i) => { const T = this.tyres[i]; T.mesh.position.set(X(c, o.s + ds), Y(c, o.y + dy, o.l)); T.pose(P.R, rim, o.on ? Math.min(o.pen, P.R - rim) : 0, o.slope, o.spin, z); });
    if (this.lies(t, c, ds, dy, dt)) return;
    // Brake drums behind the spokes
    this.hubs.clear(); for (const i of [1, 3]) { const m = this.tyres[i].mesh.position; this.hubs.ellipse(m.x, m.y, rim * 0.92 * z, rim * 0.92 * UP * z).fill(0x17130f).ellipse(m.x, m.y, rim * 0.62 * z, rim * 0.62 * UP * z).fill(0x3b332c); }
    // The body leans towards or away from the viewer: its near side rises or drops
    const B = this.body, lift = Math.sin(t.roll) * 0.55; B.position.set(X(c, t.s + ds), Y(c, t.y + dy + lift * Math.cos(t.pitch), t.line)); B.rotation = slant(t.pitch); B.scale.set(z, z * Math.cos(t.roll));
    this.springs.clear();
    for (const a of [0, 1]) {
      const A = t.axles[a], S = a ? P.rear : P.front, xa = a ? -P.LrS : P.LfS, near = A.d + S.base * A.t, spr = this.axles[a];
      if (spr) spr.y = -this.boxes[`axle${a}`][1] - (S.ifs ? A.d + P.track * A.t : A.d + 0.25 * A.t) * UP;
      // Coil and damper on the near side, as long as the simulation has them
      const foot = (P.axleY - P.cgS + near + (P.portal ?? 0)) * UP - S.base * 0.139, top = (P.axleY - P.cgS + P.R * 0.98) * UP - S.base * 0.139, x = xa + (a ? 0.10 : -0.08), n = 7, w = 0.062;
      this.springs.moveTo(x + 0.13, -foot + 0.06).lineTo(x + 0.05, -top).stroke({ width: 0.055, color: 0x2b2a28 }).moveTo(x + 0.10, -(foot + (top - foot) * 0.45)).lineTo(x + 0.05, -top).stroke({ width: 0.026, color: 0xb9b4a6 });
      for (let i = 0; i < n; i++) { const y0 = foot + (top - foot) * i / n, y1 = foot + (top - foot) * (i + 0.55) / n; this.springs.moveTo(x - w, -y0).lineTo(x + w, -y1).stroke({ width: 0.022, color: P.id === 'ridge' ? 0x3c3a36 : 0x9c2c1c }); }
    }
    // Mud cakes on while driving through it, dust settles slowly, streams rinse it
    const v = Math.abs(t.v), mud = Math.max(...t.wheels.map(w => w.wet)), wash = t.wading > 0.2 ? 1 : 0;
    this.grime = Math.min(1, Math.max(0.1, this.grime + dt * v * (wash ? -0.012 : mud > 0.4 ? 0.012 : 0.0006))); this.wet = Math.min(1, Math.max(0, this.wet + dt * (wash || mud > 0.4 ? 0.8 : -0.03)));
    (this.dirtU.uniforms.uDirt as Float32Array)[0] = this.grime; (this.dirtU.uniforms.uDirt as Float32Array)[2] = this.wet; this.dirtU.update();
    this.glow.clear(); const b = this.boxes.body0, ty = -(P.axleY - P.cgS + 0.78) * UP;
    if (t.dir > 0 && t.stop > 0.05) for (const [r, al] of [[0.30, 0.10], [0.17, 0.22], [0.07, 0.8]]) this.glow.circle(b[0] + 0.12, ty, r).fill({ color: 0xff2a12, alpha: al });
    if (t.dir < 0) for (const [r, al] of [[0.24, 0.10], [0.06, 0.8]]) this.glow.circle(b[0] + 0.13, ty + 0.14, r).fill({ color: 0xfff3da, alpha: al });
  }
}
