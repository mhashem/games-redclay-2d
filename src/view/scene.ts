// Everything on the canvas, exactly from the side and back to front: sky and sun, hills, forest, plants, the truck, water, the ground,
// then dust and mud in the air. It only reads the simulation; it never changes it.
import { Application, Assets, Container, Graphics, Mesh, MeshGeometry, Rectangle, Sprite, Text, Texture, TilingSprite } from 'pixi.js';
import type { CourseName, Game } from '../sim/game';
import { wheelsOf } from '../sim/trucks';
import { CHECKPOINTS } from '../sim/game';
import { clamp, lerp, noise, rng } from '../sim/course2d.js';
import plantData from '../data/plants.json';
import { X, Y, type Lens } from './lens';
import { cover, dryness, Dust } from './dust';
import { thrown } from './mud';
import { Rig } from './rig';
import sprites from '../data/sprites.json';
import { isPainted, partsOf } from './painted';
import { Terrain } from './terrain';
import { picturesOf, themeOf, type Theme } from './themes';

export type View = 'side' | 'close';
const PLANTS = plantData as unknown as Record<string, Record<string, [number, number, number, number, number]>>;
type Kind = 'mud' | 'spray' | 'drop';
const COMMON = ['sky', 'range', 'hills', 'far', 'middle', 'near', 'plants', 'clay', 'mud', 'grit', 'moss', 'litter', 'bark'];

/** `reach`: how far over the bodywork a clod flies before it hits it; Infinity for one that passes by. */
interface Bit { on: boolean; kind: Kind; reach: number; s: number; y: number; vs: number; vy: number; size: number; grow: number; life: number; max: number; a: number; drag: number; g: number; sprite: Sprite }

/** A layer of jungle that bends with the road's rises and drops, so no bare gap opens under it on a steep hill. */
class Band {
  static readonly N = 28; readonly mesh: Mesh; private readonly pos = new Float32Array((Band.N + 1) * 4); private readonly uv = new Float32Array((Band.N + 1) * 4);
  constructor(readonly texture: Texture) { const idx: number[] = []; for (let i = 0; i < Band.N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } this.mesh = new Mesh({ geometry: new MeshGeometry({ positions: this.pos, uvs: this.uv, indices: new Uint32Array(idx) }), texture }); }
  /** foot: height on the screen of the layer's lower edge at each of the N + 1 columns. */
  lay(w: number, tall: number, foot: number[], scroll: number): void { const wide = this.texture.width * tall / this.texture.height; for (let i = 0; i <= Band.N; i++) { const x = w * i / Band.N, k = i * 4; this.pos[k] = this.pos[k + 2] = x; this.pos[k + 1] = foot[i] - tall; this.pos[k + 3] = foot[i]; this.uv[k] = this.uv[k + 2] = (x - scroll) / wide; this.uv[k + 1] = 0; this.uv[k + 3] = 1; } this.mesh.geometry.getBuffer('aPosition').update(); this.mesh.geometry.getBuffer('aUV').update(); }
}

type Plant = Sprite & { at: [number, number]; big: number };
const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); return Texture.from(c); };

export class Scene {
  readonly lens: Lens = { s: 0, h: 0, zoom: 100, w: 1, H: 1, cx: 0, cy: 0 };
  view: View = 'side'; calm = false; showcase = false;
  /** Share of the screen's height that gauges cover at the bottom and signs at the top. */
  cover: [number, number] = [0, 0];
  art: Record<string, Texture> = {};
  private rig!: Rig; private terrain!: Terrain; private game!: Game;
  private readonly sky = new Sprite(); private readonly layers: TilingSprite[] = []; private readonly bands: Band[] = []; private readonly rise = new Array<number>(Band.N + 1).fill(0);
  private readonly world = new Container(); private readonly verge = new Container(); private readonly fore = new Container(); private readonly marks = new Container(); private readonly logs = new Container();
  private readonly things = new Container(); private readonly thingSprites: Sprite[] = [];
  private readonly waterBack = new Graphics(); private readonly waterFront = new Graphics(); private readonly bits: Bit[] = []; private readonly air = new Container(); readonly dust = new Dust(); private readonly clouds: Sprite[] = []; private readonly behind = new Container(); private readonly warm = new Graphics();
  private readonly sun = new Sprite(); private readonly rays = new Container(); private readonly edge = new Sprite();
  private puff!: Texture; private billows: Texture[] = []; private clod!: Texture; private plantTex: Record<string, Texture> = {}; private look: Theme = themeOf('trail'); private readonly flakes = new Container(); private lead = 0; private wasAt = 0; private zoom = 0; private shake = 0; private time = 0; private back = 0; private nextBit = 0;
  /** Whether each wheel stood in mud or water in the last picture, and spray owed. */
  private readonly last = [0, 1].map(() => ({ wet: false, due: 0, air: 0, fall: 0 }));
  /** Bits of mud and water thrown so far, for the tests. */
  thrown = 0;

  constructor(readonly app: Application) {}

  async load(progress: (share: number) => void): Promise<void> {
    const base = import.meta.env.BASE_URL + 'art/', files = COMMON.map(n => ({ alias: n, src: `${base}${n}.webp` }));
    const got = await Assets.load(files, progress); for (const n of COMMON) { if (!got[n]) throw new Error(`Missing picture: ${n}`); this.art[n] = got[n]; }
    for (const n of ['clay', 'mud', 'grit', 'moss', 'litter', 'bark']) { const s = this.art[n].source; s.style.addressMode = 'repeat'; s.autoGenerateMipmaps = true; s.style.scaleMode = 'linear'; s.style.mipmapFilter = 'linear'; s.style.maxAnisotropy = 4; s.updateMipmaps(); }
    const dot = (soft: boolean) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; if (soft) { const R = rng(3); for (let i = 0; i < 26; i++) { const x = 32 + (R() - 0.5) * 30, y = 32 + (R() - 0.5) * 30, r = 8 + R() * 12, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.16)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); } } else { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(32, 32, 26, 20, 0.5, 0, 7); g.fill(); } return Texture.from(c); };
    this.puff = dot(true); this.clod = dot(false);
    // Clouds of dust: billows piled on each other, light on the side of the sun, darker below
    const billow = [0, 1, 2].map(k => paint(128, 128, g => { const R = rng(k + 61), ball = (x: number, y: number, r: number, light: number, a: number) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${light},${light},${light},${a})`); q.addColorStop(0.6, `rgba(${light},${light},${light},${a * 0.5})`); q.addColorStop(1, `rgba(${light},${light},${light},0)`); g.fillStyle = q; g.fillRect(0, 0, 128, 128); };
      ball(64, 66, 60, 238, 0.55); for (let i = 0; i < 30; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * 36, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d * 0.85; ball(x, y, 9 + R() * 17, Math.round(clamp(240 + (x - 64) * 0.4 - (y - 64) * 0.9 + (R() - 0.5) * 22, 190, 255)), 0.22); } }));
    for (const p of this.dust.puffs) { const f = new Sprite(billow[p.shape]); f.anchor.set(0.5); f.visible = false; this.clouds.push(f); } this.billows = billow;
    this.sun.texture = paint(256, 256, g => { const q = g.createRadialGradient(128, 128, 0, 128, 128, 128); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.10, 'rgba(255,255,255,.62)'); q.addColorStop(0.35, 'rgba(255,255,255,.20)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); }); this.sun.anchor.set(0.5); this.sun.blendMode = 'add';
    this.edge.texture = paint(256, 256, g => { const q = g.createRadialGradient(128, 116, 70, 128, 128, 184); q.addColorStop(0, 'rgba(8,10,14,0)'); q.addColorStop(1, 'rgba(8,10,14,.50)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); });
    const ray = paint(64, 256, g => { for (let y = 0; y < 256; y++) { const q = g.createLinearGradient(0, 0, 64, 0), a = Math.min(1, y / 40) * (1 - y / 256) ** 1.2 * 0.5; q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.35, `rgba(255,255,255,${a})`); q.addColorStop(0.6, `rgba(255,255,255,${a * 0.75})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, y, 64, 1); } });
    for (let i = 0; i < 7; i++) { const f = new Sprite(ray); f.anchor.set(0.5, 0); f.blendMode = 'add'; this.rays.addChild(f); }
    for (let i = 0; i < 90; i++) { const f = new Sprite(this.clod); f.anchor.set(0.5); f.alpha = 0.75; this.flakes.addChild(f); }
    for (let i = 0; i < 520; i++) { const sprite = new Sprite(this.puff); sprite.anchor.set(0.5); sprite.visible = false; this.air.addChild(sprite); this.bits.push({ on: false, kind: 'mud', reach: Infinity, s: 0, y: 0, vs: 0, vy: 0, size: 0, grow: 0, life: 0, max: 1, a: 0, drag: 0, g: 0, sprite }); }
  }

  /** Pictures of one land; loaded when its trail is chosen. */
  async loadLand(course: CourseName): Promise<void> {
    const base = import.meta.env.BASE_URL + 'art/', t = themeOf(course), names = picturesOf(t); if (!names.length) return; const got = await Assets.load(names.map(n => ({ alias: n, src: `${base}${n}.webp` })));
    for (const n of names) { if (!got[n]) throw new Error(`Missing picture: ${n}`); this.art[n] = got[n]; }
    for (const n of [t.road, t.verge]) { const s = this.art[n].source; s.style.addressMode = 'repeat'; s.autoGenerateMipmaps = true; s.style.mipmapFilter = 'linear'; s.style.maxAnisotropy = 4; s.updateMipmaps(); }
  }
  /** Put up the backdrop of the land: sky, two far layers, three that bend with the road, and its plants. */
  private dress(t: Theme): void {
    if (this.bands.length && this.look === t) return; this.look = t; for (const o of [...this.layers.splice(0), ...this.bands.splice(0).map(b => b.mesh)]) o.destroy(); for (const n of Object.keys(this.plantTex)) { this.plantTex[n].destroy(); delete this.plantTex[n]; }
    this.sky.texture = this.art[t.id === 'jungle' ? 'sky' : `${t.id}-sky`]; t.layers.forEach(([n], i) => { if (i < 2) this.layers.push(new TilingSprite({ texture: this.art[n], width: 10, height: 10 })); else { this.art[n].source.style.addressModeU = 'repeat'; this.bands.push(new Band(this.art[n])); } });
    const source = this.art[t.id === 'jungle' ? 'plants' : `${t.id}-plants`].source; for (const [n, [x, y, w, h]] of Object.entries(PLANTS[t.id])) this.plantTex[n] = new Texture({ source, frame: new Rectangle(x, y, w, h) });
  }

  /** Pictures of one truck; loaded when it is chosen. */
  async loadTruck(id: string, paint: number): Promise<void> {
    const base = import.meta.env.BASE_URL + 'art/', names = isPainted(id) ? partsOf(id, paint) : [`${id}-wheel`, `${id}-wheel-sun`, `${id}-wheel-face`, `${id}-axle0`, `${id}-axle1`, `${id}-body${paint}`, `${id}-body${paint}-sun`, `${id}-body-face`, ...'well' in (sprites as Record<string, object>)[id] ? [`${id}-well`] : []]; const got = await Assets.load(names.map(n => ({ alias: n, src: `${base}${n}.webp` })));
    for (const n of names) { if (!got[n]) throw new Error(`Missing picture: ${n}`); this.art[n] = got[n]; got[n].source.autoGenerateMipmaps = true; got[n].source.style.mipmapFilter = 'linear'; got[n].source.updateMipmaps(); }
  }

  /** How much further back the camera stands for a vehicle that is longer or higher than a large pickup. */
  private big = 1; private feet = [1, 1];
  /** Set the stage for a run. */
  setGame(game: Game, paint: number): void {
    const sameGround = this.game?.ground.course.name === game.ground.course.name; this.game = game; { const P = game.sp; this.feet = wheelsOf(P).map(w => w.R); this.big = Math.max(1, (P.half[1] + P.half[2]) / 5.5, (Math.max(...P.hull!.map(p => p[1])) - P.axleY + P.R) / 2.6); } this.app.stage.removeChildren(); for (const o of [this.verge, this.fore, this.marks, this.logs]) if (!sameGround) for (const q of o.removeChildren()) q.destroy();
    this.dress(themeOf(game.course)); if (this.terrain) this.terrain.reset(); if (!this.terrain || this.terrain.ground !== game.ground) this.terrain = new Terrain(game.ground, this.art, this.look);
    const old = this.rig as Rig | undefined; this.world.removeChildren(); old?.destroy(); this.rig = new Rig(game.sp, paint, this.art, this.look); if (!sameGround || !this.verge.children.length) this.plant();
    this.things.removeChildren(); this.thingSprites.length = 0;
    for (const o of game.loose.things) { const s = new Sprite(o.kind === 'rock' ? this.stone(o.shape) : this.twig()); s.anchor.set(0.5); s.tint = o.kind === 'rock' ? this.look.loose : 0xffffff; this.thingSprites.push(s); this.things.addChild(s); }
    this.world.addChild(this.verge, this.marks, this.waterBack, this.behind, this.rig.body, this.rig.wheels, this.things, this.waterFront, ...this.look.fill ? [this.rays] : [], this.terrain.view, this.logs, this.fore, this.air); this.dust.clear(); for (const f of this.clouds) { f.visible = false; f.tint = this.look.dust; } for (const o of this.last) { o.wet = false; o.due = 0; o.air = 0; o.fall = 0; }
    this.app.stage.addChild(this.sky, this.sun, ...this.layers, ...this.bands.map(b => b.mesh), this.world, this.warm, ...this.look.id === 'snow' ? [this.flakes] : [], this.edge); for (const b of this.bits) { b.on = false; b.sprite.visible = false; } this.zoom = 0; this.lead = 0;
  }
  private stones: Texture[] = []; private branch: Texture | null = null;
  private stone(shape: number): Texture {
    const k = shape % 5; if (this.stones[k]) return this.stones[k]; const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d')!, R = rng(k + 41); g.beginPath();
    for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, r = 36 + R() * 11; g[i ? 'lineTo' : 'moveTo'](48 + Math.cos(a) * r, 48 + Math.sin(a) * r * 0.82); } g.closePath(); g.clip(); const q = g.createLinearGradient(70, 10, 30, 90); q.addColorStop(0, '#b7a58c'); q.addColorStop(0.5, '#7d6a57'); q.addColorStop(1, '#33281f'); g.fillStyle = q; g.fillRect(0, 0, 96, 96);
    for (let i = 0; i < 260; i++) { g.fillStyle = R() < 0.5 ? 'rgba(30,22,16,.22)' : 'rgba(226,210,184,.16)'; g.fillRect(R() * 96, R() * 96, 1 + R() * 5, 1 + R() * 3); } return this.stones[k] = Texture.from(c);
  }
  private twig(): Texture { if (this.branch) return this.branch; const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d')!, q = g.createLinearGradient(0, 8, 0, 26); q.addColorStop(0, '#8a6f52'); q.addColorStop(1, '#2f2218'); g.strokeStyle = q; g.lineCap = 'round'; g.lineWidth = 11; g.beginPath(); g.moveTo(8, 18); g.quadraticCurveTo(60, 8, 120, 17); g.stroke(); return this.branch = Texture.from(c); }

  private readonly grain: Texture[] = [];
  /** The sawn end of a trunk: bark, rings and a few cracks. */
  private butt(k: number): Texture {
    k %= 4; return this.grain[k] ??= paint(128, 128, g => { const R = rng(k + 11), ring = (r: number, w: number) => { g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.2832, q = r * (1 + w * Math.sin(a * 3 + k) + w * 0.6 * Math.sin(a * 7 + k * 2)); g[i ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * q, 64 + Math.sin(a) * q); } g.closePath(); };
      ring(60, 0.02); g.fillStyle = '#2c2019'; g.fill(); ring(53, 0.02); const q = g.createLinearGradient(100, 20, 30, 110); q.addColorStop(0, '#c39a68'); q.addColorStop(1, '#6f5134'); g.fillStyle = q; g.fill(); for (let r = 48; r > 3; r -= 3 + R() * 3) { ring(r, 0.025); g.strokeStyle = `rgba(70,42,20,${0.25 + R() * 0.3})`; g.lineWidth = 1 + R(); g.stroke(); }
      g.strokeStyle = 'rgba(38,22,12,.7)'; for (let i = 0; i < 6; i++) { const a = R() * 6.28, n = 14 + R() * 34; g.lineWidth = 0.8 + R() * 0.7; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * n, 64 + Math.sin(a) * n); g.stroke(); } });
  }

  /** Plants behind the road and low tufts on its edge, trunks, signs before each obstacle, flags in the race. Placed by a fixed rule, so they never jump. */
  private plant(): void {
    const c = this.game.ground.course, R = rng(77), g = this.game.ground, stand = (to: Container, name: string, s: number, k: number, tint: number, sink: number) => { const p = new Sprite(this.plantTex[name]) as Plant; p.anchor.set(0.5, 0.96); p.at = [s, Math.min(g.fresh(s - 0.3 * k), g.fresh(s), g.fresh(s + 0.3 * k)) - sink]; p.big = PLANTS[this.look.id][name][4] * k * (R() < 0.5 ? -1 : 1); p.tint = tint; to.addChild(p); };
    for (const o of [this.verge, this.fore, this.marks, this.logs]) for (const q of o.removeChildren()) q.destroy();
    const back: [string, number, number, number, number][] = [], { tall, low, many: [mt, ml, mf], tint } = this.look, dry = (s: number) => g.water(s) < g.fresh(s) + 0.05, bare = (s: number) => this.look.id !== 'jungle' ? false : g.hard(s) > 0.5;
    for (let s = -24; s < c.LEN + 20; s += 1.05) { const lush = 0.5 + 0.5 * noise(s / 13, 4); if (R() < (0.35 + 0.5 * lush) * mt) back.push([tall[Math.floor(R() * tall.length)], s + R(), 0.75 + R() * 0.7, tint[0], 0.12]); if (R() < (0.45 + 0.4 * lush) * ml) back.push([low[Math.floor(R() * low.length)], s + R(), 0.6 + R() * 0.6, tint[1], 0.06]); if (R() < 0.25 * lush) back.push(['grass', s + R(), 0.6 + R() * 0.5, tint[1], 0.04]); }
    back.sort((a, b) => b[2] * PLANTS[this.look.id][b[0]][4] - a[2] * PLANTS[this.look.id][a[0]][4]); for (const q of back) if (dry(q[1])) stand(this.verge, q[0], q[1], q[2], q[3], q[4]);
    for (let s = -20; s < c.LEN + 20; s += 0.8) if (g.wet(s) < 0.2 && dry(s) && !bare(s) && g.stone(s) < 0.02 && R() < (0.25 + 0.35 * noise(s / 9, 8)) * mf) stand(this.fore, 'grass', s + R() * 0.7, 0.28 + R() * 0.30, tint[2], 0.05);
    for (const [s, r] of g.logs()) { const p = new Sprite(this.butt(Math.floor(R() * 4))) as Plant; p.anchor.set(0.5); p.at = [s, g.fresh(s) - r + 0.01]; p.big = r * 2.1; p.rotation = R() * 6; this.logs.addChild(p); }
    const post = (s: number, h: number, draw: (g: Graphics) => void, text = '') => { const o = new Container() as Container & { at: [number, number]; big: number }, d = new Graphics(); draw(d); o.addChild(d); if (text) { const t = new Text({ text, style: { fontFamily: 'Saira Condensed', fontWeight: '700', fontSize: 64, fill: 0x2a1d12 } }); t.anchor.set(0.5); t.scale.set(0.40 / 64); t.position.set(0, -h + 0.02); o.addChild(t); } o.at = [s, g.fresh(s)]; o.big = 1; return o; };
    if (this.game.trail) for (const o of c.obs) this.marks.addChild(post(o.s - o.half - 4, 1.75, d => { d.rect(-0.05, -2.02, 0.10, 2.1).fill(0x4a3826).rect(-0.05, -2.02, 0.03, 2.1).fill(0x2f2218); for (const i of [0, 1, 2]) d.rect(-0.43, -2.02 + i * 0.185, 0.86, 0.175).fill([0xb08c5e, 0xa27f53, 0xaa8659][i]).rect(-0.43, -2.02 + i * 0.185 + 0.145, 0.86, 0.03).fill({ color: 0x3a2716, alpha: 0.45 }); for (const x of [-0.36, 0.36]) for (const y of [-1.94, -1.56]) d.circle(x, y, 0.016).fill(0x2a2320); }, o.need));
    else for (const s of [...CHECKPOINTS, c.FINISH]) this.marks.addChild(post(s, 0, d => { d.rect(-0.05, -3.4, 0.1, 3.5).fill(0x4a3826); if (s === c.FINISH) for (let i = 0; i < 12; i++) d.rect(0.05 + (i % 6) * 0.2, -3.4 + Math.floor(i / 6) * 0.2, 0.2, 0.2).fill((i + Math.floor(i / 6)) % 2 ? 0x161612 : 0xf0e3c0); else d.poly([0.05, -3.4, 1.15, -3.12, 0.05, -2.84]).fill(0xd98f1c); }));
  }

  hit(strength: number): void { if (!this.calm) this.shake = Math.min(0.12, this.shake + strength); }

  private frame(dt: number, ds: number, dy: number): void {
    const c = this.lens, t = this.game.truck, { width: w, height: H } = this.app.screen, P = this.game.sp; const resized = c.w !== w || c.H !== H; c.w = w; c.H = H;
    const v = Math.hypot(t.vs, t.vy), [low, high] = this.cover, free = H * (1 - low - high); let across = lerp(9, w > H ? 45 : 24, clamp((v - 1.5) / (27.8 - 1.5), 0, 1)), look = clamp(t.vs, -4, 28) * 0.30, up = 0.35, tall = 4.7;
    if (this.view === 'close') { across = 6.4; look *= 0.25; up = 0.05; tall = 3.2; }
    if (this.showcase) { across = w > H ? H < 480 ? 11 : 9.6 : 6.6; look = w > H ? H < 480 ? -2.9 : -1.7 : 0; tall = w > H ? H < 480 ? 5 : 5.4 : 8.5; }
    across *= this.big; tall *= this.big;
    const want = Math.min(w / across, free / tall * Math.max(1, across / 9) ** -0.2), ease = this.zoom && !(dt === 0 && resized) ? 1 - Math.exp(-(this.view === 'side' ? 1.6 : 5) * dt) : 1;
    this.zoom += (want - this.zoom) * ease; this.lead += (look - this.lead) * (ease < 1 ? 1 - Math.exp(-2.2 * dt) : 1); c.zoom = this.zoom;
    const h = t.y + dy + up; const put = Math.abs(t.s - this.wasAt) > 4; this.wasAt = t.s; c.h = ease === 1 || put /* the winch: go there with it, or the truck is off the screen for a moment */ ? h : c.h + (h - c.h) * (1 - Math.exp(-9 * dt)); c.s = t.s + ds + this.lead + (P.half[1] - P.half[2]) / 2 * 0.4; c.cx = w / 2; c.cy = H * high + free * (this.showcase ? 0.62 : w > H ? 0.60 : 0.74);
    this.shake *= Math.exp(-7 * dt); if (this.shake > 0.002) { c.s += Math.sin(this.time * 71) * this.shake * 0.4; c.h += Math.sin(this.time * 57) * this.shake * 0.5; }
  }

  private puffAt(kind: Kind, s: number, y: number, vs: number, vy: number, size: number): void {
    const b = this.bits[this.nextBit = (this.nextBit + 1) % this.bits.length], soft = kind === 'spray'; Object.assign(b, { on: true, kind, s, y, vs, vy, size, reach: kind === 'mud' ? Math.random() < 0.55 ? 0.03 + Math.random() ** 1.6 * 0.9 : Infinity : 0, grow: soft ? 1.3 : 0, life: soft ? 0.6 : 1.4, a: soft ? 0.30 : kind === 'drop' ? 0.75 : 1, drag: soft ? 1.5 : 0, g: 9.8 }); b.max = b.life;
    b.sprite.texture = soft ? this.puff : this.clod; b.sprite.tint = { mud: this.look.clod, spray: 0xd4dad0, drop: 0xc4cdc4 }[kind]; b.sprite.rotation = Math.random() * 6; b.sprite.visible = true;
  }
  /** One wheel throws `n` bits of mud or water: at the angle at which it went in, see `thrown`. */
  private throw(n: number, water: boolean, s: number, y: number, wheel: number, along: number, into: number, slope: number): void {
    const R = Math.random, t = this.game.truck; this.thrown += n; for (let i = 0; i < n; i++) {
      const { vs, vy } = thrown(along, into, slope, R);
      if (!water) { const q = (vs - t.vs) / Math.max(1, vy), far = (0.15 + R() ** 1.7 * 1.3) / Math.hypot(1, q), [x, h] = this.rig.local(t, s + q * far + (R() - 0.5) * 0.3, y + wheel * 0.6 + far * (0.35 + 0.65 * R())); this.rig.mud.splat(x, h, 0.05 + R() * 0.18, 0.07 + 0.16 * R()); } /* the mist that flies with the clods */
      const fine = water && R() < 0.3; this.puffAt(water ? fine ? 'spray' : 'drop' : 'mud', s + (R() - 0.5) * 0.35, y + 0.03, vs, Math.max(0.3, vy), fine ? 0.12 + R() * 0.12 : water ? 0.012 + R() * 0.022 : 0.014 + R() ** 2.5 * 0.075);
    }
  }

  /** Draws the clouds: most behind the truck, some between it and the player. */
  private haze(dt: number): void {
    const t = this.game.truck, c = this.lens, g = this.game.ground, P = this.game.sp; let drawn = 0; this.dust.step(dt, t.s - (t.vs < 0 ? -P.LfS : P.LrS), P.LfS + P.LrS, t.vs, -0.35, s => g.height(s, 0));
    this.dust.puffs.forEach((p, i) => {
      const f = this.clouds[i], a = p.on ? cover(p) * (p.front ? 0.55 : 0.9) : 0, half = p.r * 1.45 * c.zoom, x = X(c, p.s); f.visible = a > 0.02 && x > -half && x < c.w + half; /* what nobody sees is not drawn */ if (!f.visible) return; const to = p.front ? this.air : this.behind; if (f.parent !== to) to.addChild(f);
      f.texture = this.billows[p.shape]; f.alpha = a; f.rotation = p.turn; f.position.set(x, Y(c, p.y)); f.width = f.height = half * 2; drawn += (Math.min(c.w, x + half) - Math.max(0, x - half)) * half * 2;
    }); this.dust.crowd = drawn / c.w / c.H;
  }

  private particles(dt: number): void {
    const t = this.game.truck, R = Math.random, c = this.lens, g = this.game.ground;
    if (dt > 0) for (const i of [0, 1]) {
      const o = t.wheels[i * 2 + 1], was = this.last[i], wheel = this.feet[i], foot = o.y - wheel, water = o.water, wet = o.on && (water || o.wet > 0.35), vs = t.vs - t.wp * (o.y - t.y), vy = t.vy + t.wp * (o.s - t.s), dir = Math.sign(vs || 1);
      // The angle of entry is measured against the surface as it lies ahead: water is level, mud follows the road over the next two metres
      const lie = water ? 0 : (g.height(o.s + 2 * dir, 0) - g.height(o.s, 0)) / (2 * dir), len = Math.hypot(1, lie), along = (vs + vy * lie) / len, into = Math.max(0, (vs * lie - vy) / len);
      const y = water ? Math.max(foot, g.water(o.s)) : foot; if (wet && !was.wet && Math.hypot(vs, vy) > 0.4) this.throw(Math.round(clamp(8 + 7 * Math.abs(along) + 16 * into, 0, 110)), water, o.s + wheel * 0.35 * dir, y, wheel, along, into, lie);
      const drop = o.on && was.air > 0.1 ? was.fall : 0; was.air = o.on ? 0 : was.air + dt; was.fall = into; /* a jolt over a stone is no landing */ was.wet = wet; const damp = this.dust.carried(i, wet, o.on ? Math.abs(along) * dt : 0); if (!o.on) continue;
      const slip = clamp(o.slip, -4, 8), spin = Math.abs(slip), v = Math.abs(along);
      was.due += dt * (water ? 26 * clamp(v / 3, 0, 1.6) : wet ? 60 * clamp(v / 3, 0, 1.8) + 14 * clamp(spin - 0.3, 0, 5) : spin > 1.5 ? 9 * clamp((v - 3) / 11, 0, 1) * (0.4 + i * 0.6) + 5 * clamp(spin - 0.8, 0, 5) * (o.rock > 0.5 ? 0.3 : 1) : 0);
      if (!wet) this.dust.tread(i, { s: o.s, foot, along, slip: o.slip, load: o.load, dry: dryness(this.look.dry, o, damp, g.cold(o.s) > 1, this.look.id === 'snow' ? g.bed(o.s)?.share ?? 0 : 0) * (this.calm ? 0.4 : 1) }, t.vs, dt, drop);
      for (; was.due >= 1; was.due--) {
        if (wet) { // the bow of mud or water in front of the tyre, and what the tread flings off behind
          if (R() < (water ? 0.75 : 0.45)) this.throw(1, water, o.s + wheel * 0.45 * dir, y, wheel, along * 0.8, into, lie);
          else { const a = 0.35 + R() * 1.1, p = (v * 0.55 + spin * 0.9) * (0.5 + R() * 0.6), back = -Math.sign(slip || along || 1); this.puffAt(water ? 'drop' : 'mud', o.s + back * wheel * Math.sin(a) * 0.95, foot + wheel * (1 - Math.cos(a)), t.vs * 0.8 + back * Math.cos(a) * p, Math.sin(a) * p + 0.5, water ? 0.012 + R() * 0.015 : 0.014 + R() ** 2 * 0.06); }
        } else { const back = -Math.sign(slip || along || 1); this.puffAt('mud', o.s + back * wheel * 0.5, foot + 0.08, t.vs * 0.6 + back * spin * 0.7, 0.8 + R() * 2, 0.010 + R() * 0.02); }
      }
    }
    for (const b of this.bits) {
      if (!b.on) continue; b.life -= dt; b.vy -= b.g * dt; const k = Math.exp(-b.drag * dt); b.vs *= k; b.vy *= k; b.s += b.vs * dt; b.y += b.vy * dt; b.size += b.grow * dt; let gone = b.life <= 0;
      if (b.g > 0 && b.y < Math.max(g.height(b.s, 0), g.water(b.s))) gone = true;
      // Mud sticks where it hits the bodywork; drops of clean water rinse the spot they cross
      if (!gone && dt > 0 && (b.kind === 'mud' || b.kind === 'drop')) { const [x, y] = this.rig.local(t, b.s, b.y); if (this.rig.mud.hits(x, y)) { if (b.kind === 'drop') this.rig.mud.splat(x, y, 0.05, -0.10); else { b.reach -= Math.hypot(b.vs - t.vs, b.vy - t.vy) * dt; if (b.reach <= 0) { this.rig.mud.splat(x, y, b.size * 2 + 0.02, 0.45 + 0.4 * Math.random()); gone = true; } } } }
      if (gone) { b.on = false; b.sprite.visible = false; continue; }
      const q = b.life / b.max; b.sprite.position.set(X(c, b.s), Y(c, b.y)); b.sprite.width = b.sprite.height = b.size * 2 * c.zoom; if (!b.drag) { b.sprite.rotation = Math.atan2(-b.vy, b.vs); b.sprite.width *= 1 + Math.min(1.2, Math.hypot(b.vs, b.vy) * 0.16); } /* drawn out along its path */ b.sprite.alpha = b.a * (b.drag ? Math.min(1, q) * Math.min(1, (1 - q) * 8 + 0.2) : 1);
    }
  }

  /** Water stands level. It covers what is in it: a dark sheet behind the truck, a clearer one in front. The ground is drawn over both. */
  private water(): void {
    const c = this.lens, g = this.game.ground, B = this.waterBack.clear(), F = this.waterFront.clear(), step = Math.max(0.08, 5 / c.zoom), [near, far, deep] = this.look.water;
    for (const f of g.course.fords) {
      if (Math.abs(f.s - c.s) > 16 + c.w / c.zoom) continue; let a = f.s, b = f.s; while (a > f.s - 13 && g.fresh(a) < f.level) a -= 0.1; while (b < f.s + 13 && g.fresh(b) < f.level) b += 0.1; a -= 0.15; b += 0.15;
      const t = this.game.truck, stir = clamp(Math.abs(t.v) / 3, 0, 1), wave = (s: number) => { let h = (Math.sin(s * 2.1 + this.time * 1.7) + 0.7 * Math.sin(s * 5.3 - this.time * 2.6)) * 0.008; for (const i of [0, 1]) { const o = t.wheels[i * 2 + 1]; if (!o.water) continue; const d = Math.abs(s - o.s); h += stir * 0.07 * Math.exp(-((d - 0.45) ** 2) * 9) + stir * 0.02 * Math.sin(d * 9 - this.time * 11) * Math.exp(-d * 0.6); } return h; };
      const top: number[] = []; for (let s = a; s <= b; s += step) top.push(X(c, s), Y(c, f.level + wave(s))); const x0 = top[0], x1 = top[top.length - 2], at = (d: number) => Y(c, f.level - d), sheet = (to: Graphics, d: number, color: number, alpha: number) => to.poly([x0, at(3.5), x0, at(d), ...d ? [] : top, x1, at(d), x1, at(3.5)]).fill({ color, alpha });
      sheet(B, 0, deep, 0.92); sheet(F, 0, near, 0.34); sheet(F, 0.10, near, 0.22); sheet(F, 0.24, deep, 0.30); sheet(F, 0.45, deep, 0.38);
      const line = (d: number, w: number, color: number, alpha: number) => { F.moveTo(top[0], top[1] + d * c.zoom); for (let i = 2; i < top.length; i += 2) F.lineTo(top[i], top[i + 1] + d * c.zoom); F.stroke({ width: Math.max(1, w * c.zoom), color, alpha }); };
      line(0.022, 0.05, far, 0.45); line(0, 0.016, 0xf4f1de, 0.70);
      for (let i = 0; i < 22; i++) { const s = a + ((i * 0.618 + this.time * 0.01 * (1 + i % 3)) % 1) * (b - a), d = 0.05 + (i * 0.37 % 1) * 0.28, w = (0.22 + 0.2 * Math.sin(i + this.time * 1.3)) * c.zoom * (1 - d); if (w > 2) F.moveTo(X(c, s) - w / 2, at(d)).lineTo(X(c, s) + w / 2, at(d)).stroke({ width: Math.max(1, 0.012 * c.zoom), color: far, alpha: 0.35 * (1 - d * 2) }); }
      for (const i of [0, 1]) { const o = t.wheels[i * 2 + 1]; if (o.water && stir > 0.08) for (let k = 0; k < 7; k++) { const s = o.s + Math.sign(t.v) * (0.25 + 0.09 * k) - 0.2, r = (0.035 + 0.03 * ((k * 0.7 + this.time * 3) % 1)) * stir; F.circle(X(c, s), Y(c, f.level + wave(s)), r * c.zoom).fill({ color: 0xf2efe0, alpha: 0.55 * stir }); } }
    }
  }

  draw(dt: number, rest = 0): void {
    this.time += dt; const t = this.game.truck, c = this.lens, ds = t.vs * rest, dy = t.vy * rest; this.frame(dt, ds, dy); const w = c.w, H = c.H, still = this.calm ? 0 : this.time;
    const wide = Math.max(w, H * 0.9 * this.sky.texture.width / this.sky.texture.height); this.sky.height = H * 0.9; this.sky.width = wide; this.sky.x = (w - wide) * 0.72; /* never squeezed */ this.sun.position.set(w * 0.74, H * 0.10); this.sun.width = this.sun.height = Math.max(w, H) * 1.15; this.sun.tint = this.look.glow[0]; this.sun.alpha = this.look.fill ? 0.85 : 0.75;
    // The foot of the forest follows the line of the road, a little below it, so no gap opens on a steep hill
    const g = this.game.ground, edge = (s: number) => (g.course.base(s - 6) + g.course.base(s) + g.course.base(s + 7)) / 3 - 0.35, foot = edge(c.s); for (let i = 0; i <= Band.N; i++) this.rise[i] = (edge(c.s + (w * i / Band.N - c.cx) / c.zoom) - foot) * c.zoom; this.back += (foot - this.back) * (Math.abs(foot - this.back) > 6 ? 1 : 1 - Math.exp(-2.5 * dt));
    this.look.layers.forEach(([n, share, metres, sink], i) => { const L = this.layers[i], far = 1 - share, z = lerp(Math.min(H / 7.5, w / 11), c.zoom, share * 0.75), y = c.cy - (this.back - c.h) * c.zoom + 0.55 * z - far * 0.5 * z, tall = Math.max(metres * z, i > 1 && this.look.fill ? y + 8 : 0), scale = tall / this.art[n].height; if (i > 1) { const bend = [0.6, 0.8, 1][i - 2]; this.bands[i - 2].lay(w, tall, this.rise.map(r => y - r * bend), -c.s * z * share - i * 517); return; } L.tileScale.set(scale); L.width = w; const full = this.art[n].height * scale; L.height = full - 4; L.tilePosition.y = -2; L.y = y - full + metres * sink * z + 2; /* 2 pixels off, or the lower edge shows as a line in the sky */ L.tilePosition.x = -c.s * z * share - i * 517; });
    const front = t.wheels[1], rear = t.wheels[3], reach = 1.2 + Math.abs(t.v) * 0.2; this.terrain.update(c, { front: front.s + ds, rear: rear.s + ds, half: (this.game.sp.half[1] + this.game.sp.half[2]) / 2, low: clamp(1.5 - (t.y - g.height(t.s, 0)) * 0.45, 0, 1), dirty: [Math.min(front.s, rear.s, t.s) - reach, Math.max(front.s, rear.s, t.s) + reach] });
    const level = g.water(t.s); this.rig.pose(t, c, ds, dy, dt, this.look.fill ? 0.92 : 1, level); const left = c.s - c.cx / c.zoom - 4, right = c.s + (w - c.cx) / c.zoom + 4;
    for (const box of [this.verge, this.fore, this.marks, this.logs]) for (const o of box.children as Plant[]) { const on = o.at[0] > left && o.at[0] < right; o.visible = on; if (!on) continue; o.position.set(X(c, o.at[0]), Y(c, o.at[1])); if (o instanceof Sprite) { const k = Math.abs(o.big) * c.zoom / Math.max(o.texture.width, o.texture.height); o.scale.set(k * Math.sign(o.big), k); if (box !== this.logs) o.skew.x = Math.sin(still * 1.1 + o.at[0]) * 0.02; } else (o as Container).scale.set(c.zoom); }
    this.game.loose.things.forEach((o, i) => { const s = this.thingSprites[i]; s.visible = o.s > left && o.s < right; if (!s.visible) return; s.position.set(X(c, o.s), Y(c, o.y)); if (o.kind === 'rock') { s.width = s.height = o.r * 2.25 * c.zoom; s.rotation = o.turn; } else { s.width = Math.max(o.r * 2.4, o.len * 0.45) * c.zoom; s.height = o.r * 3.2 * c.zoom; } });
    this.water(); this.particles(dt); this.haze(dt);
    if (this.look.fill) this.rays.children.forEach((f, i) => { const span = w + 500, x = ((i * 0.381 * span * 2.1 - c.s * c.zoom * 0.55) % span + span) % span - 250; f.position.set(x + H * 0.25, -20); f.rotation = 0.42; f.height = H * (0.95 + 0.2 * (i % 3) / 2); f.width = H * (0.14 + 0.09 * (i * 0.618 % 1)); f.tint = 0xffe2a8; f.alpha = 0.30 + 0.12 * Math.sin(still * 0.5 + i * 2.1); });
    this.warm.clear().rect(0, 0, w, H).fill({ color: this.look.glow[0], alpha: this.look.glow[1] }); this.edge.width = w; this.edge.height = H;
    if (this.look.id === 'snow') this.flakes.children.forEach((f, i) => { const k = 0.4 + (i * 0.618 % 1) * 0.6, x = i * 137.5 + Math.sin(this.time * 0.8 + i) * 14 - c.s * c.zoom * k * 0.9 - this.time * 26 * k, y = i * 71.3 + (this.calm ? 0 : this.time) * 62 * k + c.h * c.zoom * k * 0.5; f.position.set(((x % (w + 20)) + w + 20) % (w + 20) - 10, ((y % (H + 20)) + H + 20) % (H + 20) - 10); f.width = f.height = 2 + 3.4 * k; });
    this.app.render();
  }
}
