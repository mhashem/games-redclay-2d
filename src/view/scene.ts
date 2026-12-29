// Everything on the canvas, back to front: sky, hills, four layers of jungle, the ground with the truck standing in it,
// water, dust and mud. It only reads the simulation; it never changes it.
import { Application, Assets, Container, Graphics, Mesh, MeshGeometry, Rectangle, Sprite, Text, Texture, TilingSprite } from 'pixi.js';
import type { CourseName, Game } from '../sim/game';
import { CHECKPOINTS } from '../sim/game';
import { clamp, lerp, noise, rng } from '../sim/course2d.js';
import plantData from '../data/plants.json';
import { flat, UP, X, Y, type Lens } from './lens';
import { Rig } from './rig';
import { FRONT, Terrain } from './terrain';
import { picturesOf, themeOf, type Theme } from './themes';

export type View = 'side' | 'wheels' | 'bumper';
const PLANTS = plantData as unknown as Record<string, Record<string, [number, number, number, number, number]>>;
const COMMON = ['sky', 'range', 'hills', 'far', 'middle', 'near', 'plants', 'clay', 'mud', 'grit', 'moss', 'litter', 'bark'];

interface Bit { on: boolean; s: number; y: number; l: number; vs: number; vy: number; size: number; grow: number; life: number; max: number; a: number; drag: number; g: number; sprite: Sprite }

/** A layer of jungle that bends with the road's rises and drops, so no bare gap opens under it on a steep hill. */
class Band {
  static readonly N = 28; readonly mesh: Mesh; private readonly pos = new Float32Array((Band.N + 1) * 4); private readonly uv = new Float32Array((Band.N + 1) * 4);
  constructor(readonly texture: Texture) { const idx: number[] = []; for (let i = 0; i < Band.N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } this.mesh = new Mesh({ geometry: new MeshGeometry({ positions: this.pos, uvs: this.uv, indices: new Uint32Array(idx) }), texture }); }
  /** foot: height on the screen of the layer's lower edge at each of the N + 1 columns. */
  lay(w: number, tall: number, foot: number[], scroll: number): void { const wide = this.texture.width * tall / this.texture.height; for (let i = 0; i <= Band.N; i++) { const x = w * i / Band.N, k = i * 4; this.pos[k] = this.pos[k + 2] = x; this.pos[k + 1] = foot[i] - tall; this.pos[k + 3] = foot[i]; this.uv[k] = this.uv[k + 2] = (x - scroll) / wide; this.uv[k + 1] = 0; this.uv[k + 3] = 1; } this.mesh.geometry.getBuffer('aPosition').update(); this.mesh.geometry.getBuffer('aUV').update(); }
}

export class Scene {
  readonly lens: Lens = { s: 0, h: 0, zoom: 100, w: 1, H: 1, cx: 0, cy: 0 };
  view: View = 'side'; calm = false; showcase = false;
  /** Share of the screen's height that gauges cover at the bottom and signs at the top. */
  cover: [number, number] = [0, 0];
  art: Record<string, Texture> = {};
  private rig!: Rig; private terrain!: Terrain; private game!: Game;
  private readonly sky = new Sprite(); private readonly layers: TilingSprite[] = []; private readonly bands: Band[] = []; private readonly rise = new Array<number>(Band.N + 1).fill(0); private readonly floor = new Graphics();
  private readonly world = new Container(); private readonly verge = new Container(); private readonly fore = new Container(); private readonly marks = new Container(); private readonly marksNear = new Container();
  private readonly things = [new Container(), new Container(), new Container()]; private readonly thingSprites: Sprite[] = [];
  private readonly waterBack = new Graphics(); private readonly waterFront = new Graphics(); private readonly bits: Bit[] = []; private readonly dust = new Container(); private readonly warm = new Graphics();
  private puff!: Texture; private clod!: Texture; private plantTex: Record<string, Texture> = {}; private look: Theme = themeOf('trail'); private readonly flakes = new Container(); private lead = 0; private zoom = 0; private shake = 0; private time = 0; private due = [0, 0, 0, 0]; private back = 0; private nextBit = 0;

  constructor(readonly app: Application) {}

  async load(progress: (share: number) => void): Promise<void> {
    const base = import.meta.env.BASE_URL + 'art/', files = COMMON.map(n => ({ alias: n, src: `${base}${n}.webp` }));
    const got = await Assets.load(files, progress); for (const n of COMMON) { if (!got[n]) throw new Error(`Missing picture: ${n}`); this.art[n] = got[n]; }
    for (const n of ['clay', 'mud', 'grit', 'moss', 'litter', 'bark']) { const s = this.art[n].source; s.style.addressMode = 'repeat'; s.autoGenerateMipmaps = true; s.style.scaleMode = 'linear'; s.style.mipmapFilter = 'linear'; s.style.maxAnisotropy = 4; s.updateMipmaps(); }
    const dot = (soft: boolean) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; if (soft) { const R = rng(3); for (let i = 0; i < 26; i++) { const x = 32 + (R() - 0.5) * 30, y = 32 + (R() - 0.5) * 30, r = 8 + R() * 12, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.16)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); } } else { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(32, 32, 26, 20, 0.5, 0, 7); g.fill(); } return Texture.from(c); };
    this.puff = dot(true); this.clod = dot(false);
    for (let i = 0; i < 90; i++) { const f = new Sprite(this.clod); f.anchor.set(0.5); f.alpha = 0.75; this.flakes.addChild(f); }
    for (let i = 0; i < 240; i++) { const sprite = new Sprite(this.puff); sprite.anchor.set(0.5); sprite.visible = false; this.dust.addChild(sprite); this.bits.push({ on: false, s: 0, y: 0, l: 0, vs: 0, vy: 0, size: 0, grow: 0, life: 0, max: 1, a: 0, drag: 0, g: 0, sprite }); }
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
    const base = import.meta.env.BASE_URL + 'art/', names = [`${id}-wheel`, `${id}-axle0`, `${id}-axle1`, `${id}-body${paint}`, `${id}-roll${paint}`]; const got = await Assets.load(names.map(n => ({ alias: n, src: `${base}${n}.webp` })));
    for (const n of names) { if (!got[n]) throw new Error(`Missing picture: ${n}`); this.art[n] = got[n]; got[n].source.autoGenerateMipmaps = true; got[n].source.style.mipmapFilter = 'linear'; got[n].source.updateMipmaps(); }
  }

  /** Set the stage for a run. */
  setGame(game: Game, paint: number): void {
    const sameGround = this.game?.ground.course.name === game.ground.course.name; this.game = game; this.app.stage.removeChildren(); for (const o of [this.verge, this.fore, this.marks, this.marksNear]) if (!sameGround) for (const q of o.removeChildren()) q.destroy();
    this.dress(themeOf(game.course)); if (this.terrain) this.terrain.reset(); if (!this.terrain || this.terrain.ground !== game.ground) this.terrain = new Terrain(game.ground, this.art, this.look);
    const old = this.rig as Rig | undefined; this.world.removeChildren(); old?.destroy(); this.rig = new Rig(game.sp, paint, this.art); if (!sameGround || !this.verge.children.length) this.plant();
    for (const c of this.things) c.removeChildren(); this.thingSprites.length = 0;
    for (const o of game.loose.things) { const s = new Sprite(o.kind === 'rock' ? this.stone(o.shape) : this.twig()); s.anchor.set(0.5); s.tint = o.kind === 'rock' ? this.look.loose : 0xffffff; this.thingSprites.push(s); this.things[o.l < -0.84 ? 0 : o.l < 1.02 ? 1 : 2].addChild(s); }
    const [a, b, c] = this.terrain.layers; this.world.removeChildren();
    this.world.addChild(a, this.waterBack, this.verge, this.marks, this.things[0], this.rig.far, b, this.things[1], this.rig.body, this.rig.near, c, this.things[2], this.waterFront, this.fore, this.marksNear, this.dust);
    this.app.stage.addChild(this.sky, ...this.layers, ...this.bands.map(b => b.mesh), this.floor, this.world, this.warm, ...this.look.id === 'snow' ? [this.flakes] : []); for (const b of this.bits) { b.on = false; b.sprite.visible = false; } this.zoom = 0; this.lead = 0;
  }
  private stones: Texture[] = []; private branch: Texture | null = null;
  private stone(shape: number): Texture {
    const k = shape % 5; if (this.stones[k]) return this.stones[k]; const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d')!, R = rng(k + 41); g.beginPath();
    for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, r = 36 + R() * 11; g[i ? 'lineTo' : 'moveTo'](48 + Math.cos(a) * r, 48 + Math.sin(a) * r * 0.82); } g.closePath(); g.clip(); const q = g.createLinearGradient(70, 10, 30, 90); q.addColorStop(0, '#b7a58c'); q.addColorStop(0.5, '#7d6a57'); q.addColorStop(1, '#33281f'); g.fillStyle = q; g.fillRect(0, 0, 96, 96);
    for (let i = 0; i < 260; i++) { g.fillStyle = R() < 0.5 ? 'rgba(30,22,16,.22)' : 'rgba(226,210,184,.16)'; g.fillRect(R() * 96, R() * 96, 1 + R() * 5, 1 + R() * 3); } return this.stones[k] = Texture.from(c);
  }
  private twig(): Texture { if (this.branch) return this.branch; const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d')!, q = g.createLinearGradient(0, 8, 0, 26); q.addColorStop(0, '#8a6f52'); q.addColorStop(1, '#2f2218'); g.strokeStyle = q; g.lineCap = 'round'; g.lineWidth = 11; g.beginPath(); g.moveTo(8, 18); g.quadraticCurveTo(60, 8, 120, 17); g.stroke(); return this.branch = Texture.from(c); }

  /** Plants along both edges, signs before each obstacle, gates in the race. Placed by a fixed rule, so they never jump. */
  private plant(): void {
    const c = this.game.ground.course, R = rng(77), g = this.game.ground, add = (to: Container, name: string, s: number, l: number, k: number, tint: number) => { const p = new Sprite(this.plantTex[name]) as Sprite & { at: [number, number, number]; big: number }; p.anchor.set(0.5, 0.96); p.at = [s, g.fresh(s, l) - 0.04, l]; p.big = PLANTS[this.look.id][name][4] * k * (R() < 0.5 ? -1 : 1); p.tint = tint; to.addChild(p); };
    for (const o of [this.verge, this.fore, this.marks, this.marksNear]) for (const q of o.removeChildren()) q.destroy();
    const back: [string, number, number, number, number][] = [], { tall, low, many: [mt, ml, mf], tint } = this.look;
    for (let s = 4; s < c.LEN; s += 1.05) { const lush = 0.5 + 0.5 * noise(s / 13, 4); if (R() < (0.35 + 0.5 * lush) * mt) back.push([tall[Math.floor(R() * 6)], s + R(), -7.6 + R() * 1.4, 0.75 + R() * 0.7, tint[0]]); if (R() < (0.45 + 0.4 * lush) * ml) back.push([low[Math.floor(R() * 6)], s + R(), -5.9 + R() * 1.1, 0.7 + R() * 0.7, tint[1]]); if (R() < 0.20 * lush) back.push(['grass', s + R(), -4.7 + R() * 0.4, 0.6 + R() * 0.5, 0xffffff]); }
    back.sort((a, b) => a[2] - b[2]); for (const q of back) add(this.verge, ...q);
    for (let s = 6; s < c.LEN; s += 1.6) if (g.wet(s) < 0.2 && c.stone(s, 2.6) < 0.02 && R() < (0.30 + 0.3 * noise(s / 9, 8)) * mf) add(this.fore, R() < 0.7 || !this.plantTex.fern ? 'grass' : 'fern', s + R(), FRONT - 0.05, 0.45 + R() * 0.45, tint[2]);
    const post = (s: number, l: number, h: number, draw: (g: Graphics) => void, text = '') => { const o = new Container() as Container & { at: [number, number, number]; big: number }, d = new Graphics(); draw(d); o.addChild(d); if (text) { const t = new Text({ text, style: { fontFamily: 'Saira Condensed', fontWeight: '700', fontSize: 64, fill: 0x1b2412 } }); t.anchor.set(0.5); t.scale.set(0.42 / 64); t.position.set(0, -h + 0.02); o.addChild(t); } o.at = [s, g.fresh(s, l), l]; o.big = 1; return o; };
    if (this.game.trail) for (const o of c.obs) this.marks.addChild(post(o.s - o.half - 4, -4.5, 1.35, d => d.rect(-0.045, -1.2, 0.09, 1.3).fill(0x4a3826).rect(-0.42, -1.62, 0.84, 0.56).fill(0x3a2c1e).rect(-0.39, -1.59, 0.78, 0.5).fill(0xf0e3c0), o.need));
    else for (const s of [...CHECKPOINTS, c.FINISH]) for (const [to, l] of [[this.marks, -3.9], [this.marksNear, 2.75]] as [Container, number][]) to.addChild(post(s, l, 2.4, d => { d.rect(-0.05, l < 0 ? -3.1 : -0.9, 0.1, l < 0 ? 3.2 : 1).fill(0x3a2c1e); if (l < 0) { if (s === c.FINISH) for (let i = 0; i < 12; i++) d.rect(-0.05 + (i % 6) * 0.2, -3.1 + Math.floor(i / 6) * 0.2, 0.2, 0.2).fill((i + Math.floor(i / 6)) % 2 ? 0x161612 : 0xf0e3c0); else d.poly([0.05, -3.1, 1.15, -2.82, 0.05, -2.54]).fill(0xf3ae24); } else d.rect(-0.09, -0.95, 0.18, 0.3).fill(0xf3ae24); }));
  }

  hit(strength: number): void { if (!this.calm) this.shake = Math.min(0.12, this.shake + strength); }

  private frame(dt: number, ds: number, dy: number): void {
    const c = this.lens, t = this.game.truck, { width: w, height: H } = this.app.screen, P = this.game.sp; c.w = w; c.H = H;
    const v = Math.hypot(t.vs, t.vy), [low, high] = this.cover, free = H * (1 - low - high); let across = lerp(9, 45, clamp((v - 1.5) / (27.8 - 1.5), 0, 1)), look = clamp(t.vs, -4, 28) * 0.30, up = 0.35, tall = 4.7;
    if (this.view === 'wheels') { across = 5.2; look = 0; up = -0.28; tall = 2.5; } else if (this.view === 'bumper') { look += 0.5; }
    if (this.showcase) { across = w > H ? H < 480 ? 11 : 9.6 : 6.6; look = w > H ? H < 480 ? -2.9 : -1.7 : 0; tall = w > H ? H < 480 ? 5 : 5.4 : 8.5; }
    const want = Math.min(w / across, this.view === 'wheels' ? 1e9 : free / tall * Math.max(1, across / 9) ** -0.2), ease = this.zoom ? 1 - Math.exp(-(this.view === 'side' ? 1.6 : 5) * dt) : 1;
    this.zoom += (want - this.zoom) * ease; this.lead += (look - this.lead) * (ease < 1 ? 1 - Math.exp(-2.2 * dt) : 1); c.zoom = this.zoom;
    const h = flat(t.y + dy, 0) + up; c.h = ease === 1 ? h : c.h + (h - c.h) * (1 - Math.exp(-9 * dt)); c.s = t.s + ds + this.lead + (P.half[1] - P.half[2]) / 2 * 0.4; c.cx = w / 2; c.cy = H * high + free * (this.showcase ? 0.62 : 0.60);
    this.shake *= Math.exp(-7 * dt); if (this.shake > 0.002) { c.s += Math.sin(this.time * 71) * this.shake * 0.4; c.h += Math.sin(this.time * 57) * this.shake * 0.5; }
  }

  private puffAt(kind: 'dust' | 'mud' | 'spray' | 'drop', s: number, y: number, l: number, vs: number, vy: number, size: number): void {
    const b = this.bits[this.nextBit = (this.nextBit + 1) % this.bits.length], soft = kind === 'dust' || kind === 'spray'; Object.assign(b, { on: true, s, y, l, vs, vy, size, grow: kind === 'dust' ? 1.3 : kind === 'spray' ? 1.6 : 0, life: kind === 'dust' ? 1.5 : kind === 'spray' ? 0.7 : 1.1, a: kind === 'dust' ? 0.30 : kind === 'spray' ? 0.4 : kind === 'drop' ? 0.8 : 1, drag: soft ? 1.5 : 0, g: kind === 'dust' ? -0.12 : 9.8 }); b.max = b.life;
    b.sprite.texture = soft ? this.puff : this.clod; b.sprite.tint = { dust: this.look.dust, mud: this.look.clod, spray: 0xdcdccb, drop: 0xc9cdbd }[kind]; b.sprite.rotation = Math.random() * 6; b.sprite.visible = true;
  }
  splash(v: number): void { const t = this.game.truck, level = this.game.ground.water(t.s); if (level < -1e6) return; for (let i = 0; i < 34; i++) this.puffAt(i % 3 ? 'drop' : 'spray', t.s + 1.5 + Math.random(), level, Math.random() * 2 - 0.6, t.vs * 0.5 + (Math.random() - 0.3) * 4, 1 + Math.random() * v * 0.5, i % 3 ? 0.015 + Math.random() * 0.025 : 0.35); }

  private particles(dt: number): void {
    const t = this.game.truck, R = Math.random, c = this.lens;
    t.wheels.forEach((o, i) => {
      if (!o.on || !dt) return; const spin = Math.abs(o.slip), v = Math.abs(t.v), mud = o.wet > 0.35, rate = o.water ? 34 * clamp(v / 3, 0, 1.4) : (i > 1 ? 13 : 6) * clamp((v - 2) / 11, 0, 1) + 9 * clamp(spin - 0.6, 0, 5) * (mud ? 1.6 : 1); this.due[i] += rate * dt; const thr = clamp(o.slip, -3, 7), foot = o.y - this.game.sp.R;
      while (this.due[i] >= 1) { this.due[i]--; const s = o.s - this.game.sp.R * 0.5 * Math.sign(t.v || 1);
        if (o.water) { const level = this.game.ground.water(o.s), fine = R() < 0.35; this.puffAt(fine ? 'spray' : 'drop', o.s + (R() - 0.2) * 0.8, level, o.l + (R() - 0.3) * 0.4, t.vs * 0.5 + (R() - 0.5) * 1.8, 0.4 + R() * (0.8 + v * 0.45), fine ? 0.16 : 0.012 + R() * 0.02); }
        else if (mud) this.puffAt('mud', s, foot + 0.15, o.l + (R() - 0.5) * 0.2, t.vs * 0.3 - thr * 0.7 + (R() - 0.5) * 1.6, 1 + R() * (1.6 + Math.abs(thr) * 0.6), 0.03 + R() * 0.06);
        else if (o.rock < 0.5 || spin > 1) { this.puffAt('dust', s, foot + 0.1, o.l + (R() - 0.5) * 0.3, t.vs * 0.22 - thr * 0.25 + (R() - 0.5) * 0.8, 0.3 + R() * 0.7, 0.16 + R() * 0.26); if (spin > 1) this.puffAt('mud', s, foot + 0.08, o.l, t.vs * 0.3 - thr * 0.7, 0.8 + R() * 2, 0.02 + R() * 0.03); } }
    });
    for (const b of this.bits) { if (!b.on) continue; b.life -= dt; if (b.life <= 0) { b.on = false; b.sprite.visible = false; continue; } b.vy -= b.g * dt; const k = Math.exp(-b.drag * dt); b.vs *= k; b.vy *= k; b.s += b.vs * dt; b.y += b.vy * dt; b.size += b.grow * dt; const q = b.life / b.max; b.sprite.position.set(X(c, b.s), Y(c, b.y, b.l)); b.sprite.width = b.sprite.height = b.size * 2 * c.zoom; b.sprite.alpha = b.a * Math.min(1, q * (b.drag ? 1 : 4)) * (b.drag ? Math.min(1, (1 - q) * 8 + 0.2) : 1); }
  }

  /** Water stands at its own level, in front of and behind the truck. */
  private water(): void {
    const c = this.lens, g = this.game.ground, B = this.waterBack.clear(), Fr = this.waterFront.clear(), step = Math.max(0.12, 6 / c.zoom);
    for (const f of g.course.fords) {
      if (Math.abs(f.s - c.s) > 16 + c.w / c.zoom) continue; let a = f.s, b = f.s; while (a > f.s - 13 && g.fresh(a, 0) < f.level) a -= 0.25; while (b < f.s + 13 && g.fresh(b, 0) < f.level) b += 0.25;
      const x0 = X(c, a), x1 = X(c, b), mid = Y(c, f.level, -0.1), front = Y(c, f.level, FRONT), wave = (s: number, k: number) => (Math.sin(s * 2.1 + this.time * 1.7 + k) + Math.sin(s * 4.7 - this.time * 2.3 + k * 2)) * 0.012 * c.zoom;
      // The surface behind the truck: clear near the middle, mirroring the pale sky further off, fading out under the plants
      const [wn, wf, wd] = this.look.water, tone = (k: number) => [16, 8, 0].reduce((o, b) => o | Math.round(lerp(wn >> b & 255, wf >> b & 255, k)) << b, 0), bands = [[-0.1, tone(0), 0.62], [-1.4, tone(0.15), 0.62], [-2.7, tone(0.45), 0.60], [-3.9, tone(0.8), 0.56], [-5.0, wf, 0.44], [-5.9, wf, 0.24], [-6.6, wf, 0]];
      for (let i = 0; i < bands.length - 1; i++) { const [l0, color, alpha] = bands[i], l1 = bands[i + 1][0], k0 = -l0 * 0.05 * c.zoom, k1 = -l1 * 0.05 * c.zoom; B.poly([x0 + k0, Y(c, f.level, l0), x0 + k1, Y(c, f.level, l1), x1 - k1, Y(c, f.level, l1), x1 - k0, Y(c, f.level, l0)]).fill({ color, alpha }); }
      const top: number[] = [], bed: number[] = []; for (let s = a; s <= b; s += step) { top.push(X(c, s), front + wave(s, 0)); bed.unshift(X(c, s), Math.max(front, Y(c, g.fresh(s, FRONT), FRONT))); }
      Fr.poly([x0, mid, x1, mid, x1, front, ...[...Array(top.length / 2).keys()].reverse().flatMap(i => [top[i * 2], top[i * 2 + 1]]), x0, front]).fill({ color: tone(0.12), alpha: 0.52 }); Fr.poly([...top, ...bed]).fill({ color: wd, alpha: 0.80 });
      Fr.moveTo(top[0], top[1]); for (let i = 2; i < top.length; i += 2) Fr.lineTo(top[i], top[i + 1]); Fr.stroke({ width: Math.max(1.5, 0.02 * c.zoom), color: 0xe9e6c8, alpha: 0.75 });
      for (let i = 0; i < 26; i++) { const s = a + ((i * 0.618 + this.time * 0.012 * (1 + i % 3)) % 1) * (b - a), l = -5.4 + (i * 0.37 % 1) * 8, w = (0.25 + 0.3 * Math.sin(i + this.time * 1.3)) * c.zoom; if (w > 2) (l < -0.1 ? B : Fr).moveTo(X(c, s) - w / 2, Y(c, f.level, l)).lineTo(X(c, s) + w / 2, Y(c, f.level, l) + wave(s, i) * 0.3).stroke({ width: Math.max(1, 0.014 * c.zoom), color: 0xf4eccb, alpha: 0.42 }); }
      // Bow wave where a tyre pushes through
      for (const [i, o] of this.game.truck.wheels.entries()) if (o.water && Math.abs(this.game.truck.v) > 0.3) { const k = clamp(Math.abs(this.game.truck.v) / 4, 0.15, 1), x = X(c, o.s), y = Y(c, f.level, o.l + 0.16), r = (0.5 + 0.25 * k) * c.zoom; for (const q of [1, 1.35, 1.75]) (i % 2 ? Fr : B).ellipse(x - 0.12 * q * c.zoom * Math.sign(this.game.truck.v), y, r * q, r * 0.13 * q).stroke({ width: Math.max(1, 0.028 * k * c.zoom), color: 0xf6f2dc, alpha: (0.18 + 0.22 * k) / q }); }
    }
  }

  draw(dt: number, rest = 0): void {
    this.time += dt; const t = this.game.truck, c = this.lens, ds = t.vs * rest, dy = t.vy * rest; this.frame(dt, ds, dy); const w = c.w, H = c.H;
    this.sky.width = w; this.sky.height = H * 0.9;
    // The jungle's foot follows the ground at the far edge of the road
    const g = this.game.ground, edge = (s: number) => (g.course.base(s - 6) + g.course.base(s) + g.course.base(s + 7)) / 3 * UP + 9 * 0.139, foot = edge(c.s); for (let i = 0; i <= Band.N; i++) this.rise[i] = (edge(c.s + (w * i / Band.N - c.cx) / c.zoom) - foot) * c.zoom; this.back += (foot - this.back) * (Math.abs(foot - this.back) > 6 ? 1 : 1 - Math.exp(-2.5 * dt));
    this.look.layers.forEach(([n, share, metres, sink], i) => { const L = this.layers[i], far = 1 - share, z = lerp(Math.min(H / 7.5, w / 11), c.zoom, share * 0.75), y = c.cy - (this.back - c.h) * c.zoom + 0.55 * z - far * 0.5 * z, tall = Math.max(metres * z, i > 1 && this.look.fill ? y + 8 : 0), scale = tall / this.art[n].height; if (i > 1) { const bend = [0.6, 0.8, 1][i - 2]; this.bands[i - 2].lay(w, tall, this.rise.map(r => y - r * bend), -c.s * z * share - i * 517); return; } L.tileScale.set(scale); L.width = w; L.height = this.art[n].height * scale; L.y = y - L.height + metres * sink * z; L.tilePosition.x = -c.s * z * share - i * 517; });
    const fy = c.cy - (this.back - c.h) * c.zoom + 0.35 * c.zoom; this.floor.clear().poly([0, H, ...this.rise.flatMap((r, i) => [w * i / Band.N, Math.min(H, fy - r)]), w, H]).fill(this.look.floor);
    const press = 1.2; this.terrain.update(c, { s: t.s + ds - 0.1, half: (this.game.sp.half[1] + this.game.sp.half[2]) / 2 * 0.92, line: t.line, low: clamp(1.5 - (t.y - g.height(t.s, t.line)) * 0.45, 0, 1), dirty: [t.s - this.game.sp.LrS - press - Math.abs(t.v) * 0.2, t.s + this.game.sp.LfS + press + Math.abs(t.v) * 0.2] });
    this.rig.pose(t, c, ds, dy, dt); const left = c.s - c.cx / c.zoom - 2.5, right = c.s + (w - c.cx) / c.zoom + 2.5;
    for (const box of [this.verge, this.fore, this.marks, this.marksNear]) for (const o of box.children as (Container & { at: [number, number, number]; big: number })[]) { const on = o.at[0] > left && o.at[0] < right; o.visible = on; if (!on) continue; o.position.set(X(c, o.at[0]), Y(c, o.at[1], o.at[2])); if (o instanceof Sprite) { const k = Math.abs(o.big) * c.zoom / Math.max(o.texture.width, o.texture.height); o.scale.set(k * Math.sign(o.big), k); if (!this.calm) o.skew.x = Math.sin(this.time * 1.1 + o.at[0]) * 0.025; } else o.scale.set(c.zoom); }
    this.game.loose.things.forEach((o, i) => { const s = this.thingSprites[i]; s.visible = o.s > left && o.s < right; if (!s.visible) return; s.position.set(X(c, o.s), Y(c, o.y, o.l)); if (o.kind === 'rock') { s.width = s.height = o.r * 2.25 * c.zoom; s.rotation = o.turn; } else { s.width = Math.max(o.r * 2.4, o.len * 0.45) * c.zoom; s.height = o.r * 3.2 * c.zoom; } });
    this.water(); this.particles(dt);
    this.warm.clear().rect(0, 0, w, H).fill({ color: this.look.glow[0], alpha: this.look.glow[1] });
    if (this.look.id === 'snow') this.flakes.children.forEach((f, i) => { const k = 0.4 + (i * 0.618 % 1) * 0.6, x = i * 137.5 + Math.sin(this.time * 0.8 + i) * 14 - c.s * c.zoom * k * 0.9 - this.time * 26 * k, y = i * 71.3 + (this.calm ? 0 : this.time) * 62 * k + c.h * c.zoom * k * 0.5; f.position.set(((x % (w + 20)) + w + 20) % (w + 20) - 10, ((y % (H + 20)) + H + 20) % (H + 20) - 10); f.width = f.height = 2 + 3.4 * k; });
    this.app.render();
  }
}
