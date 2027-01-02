// Everything on the canvas, exactly from the side and back to front: the backdrop, plants and stones beside the road, the truck, water, the ground,
// then dust and mud in the air. It only reads the simulation; it never changes it.
import { Application, Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { CourseName, Game } from '../sim/game';
import { G, wheelsOf } from '../sim/trucks';
import { CHECKPOINTS } from '../sim/game';
import { clamp, lerp, noise, rng } from '../sim/course2d.js';
import { Backdrop } from './backdrop';
import { X, Y, type Lens } from './lens';
import { dryness, Dust, seen, size } from './dust';
import { Lumps } from './lumps';
import { cloudOn, throwsOn, under, type Cloud } from './surfaces';
import { thrown } from './mud';
import { Rig } from './rig';
import { outline, ring, rise, Splash, strength } from './splash';
import { partsOf } from './painted';
import { GRAIN, Terrain } from './terrain';
import { hex, picturesOf, themeOf, type Theme } from './themes';

export type View = 'side' | 'close';
type Kind = 'mud' | 'drop' | 'lump' | 'chip';

/** `reach`: how far over the bodywork a clod flies before it hits it; Infinity for one that passes by. */
interface Bit { on: boolean; kind: Kind; reach: number; s: number; y: number; vs: number; vy: number; size: number; life: number; max: number; sprite: Sprite }

/** Half the size of a drop, m. Tuned by eye. */
const bead = (chance: () => number): number => 0.018 + 0.032 * chance() ** 2;
/** How high above the surface a drop or a clod starts, m, or it would be down at once. By eye. */
const CLEAR = 0.03;
/** A ring on the water seen almost from the side: its height against its width, and how far below the surface its line starts, m, so that it lies on the water. By eye. */
const FLAT = 0.06, BELOW = 0.03;

type Plant = Sprite & { at: [number, number]; big: number }; // `big`: metres on one pixel of its picture, below zero when it looks the other way
const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); return Texture.from(c); };

export class Scene {
  readonly lens: Lens = { s: 0, h: 0, zoom: 100, w: 1, H: 1, cx: 0, cy: 0 };
  view: View = 'side'; calm = false; showcase = false;
  /** Share of the screen's height that gauges cover at the bottom and signs at the top. */
  cover: [number, number] = [0, 0];
  private aside = 0;
  /** On the first screen: how many pixels at the left belong to the words. The camera is there at once. */
  beside(words: number): void { if (words !== this.aside) { this.aside = words; this.zoom = 0; } }
  art: Record<string, Texture> = {};
  private rig!: Rig; private terrain!: Terrain; private game!: Game;
  private backdrop!: Backdrop;
  private readonly world = new Container(); private readonly verge = new Container(); private readonly fore = new Container(); private readonly marks = new Container(); private readonly boards = new Container(); private readonly logs = new Container();
  private readonly things = new Container(); private readonly thingSprites: Sprite[] = [];
  private readonly waterBack = new Graphics(); private readonly waterFront = new Graphics(); private readonly sheets = new Graphics(); private readonly bits: Bit[] = []; private readonly air = new Container(); readonly dust = new Dust(); readonly splash = new Splash(); private readonly clouds: Sprite[] = []; private readonly behind = new Container();
  private looks!: Record<Cloud['look'], Texture[]>; private clod!: Texture; /** In the colours of the land, lit from above. */ private lump?: Texture; private pieces: Record<string, Texture> = {}; private look!: Theme; private readonly flakes = new Container(); private lead = 0; private wasAt = 0; private zoom = 0; private shake = 0; private time = 0; private nextBit = 0;
  /** Whether each wheel stood in mud or water in the last picture, and how many bits it still owes. */
  private readonly last = [0, 1].map(() => ({ wet: false, due: 0, air: 0, fall: 0, lumps: new Lumps() }));
  /** Bits of mud, water and snow thrown so far, for the tests. */
  thrown = 0;

  constructor(readonly app: Application) {}

  /** What needs no picture: drops, clods and the clouds of dust, drawn here in flat colours. */
  load(): void {
    const disc = (g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    this.clod = paint(64, 64, g => { g.fillStyle = '#fff'; g.beginPath(); for (const [x, y] of [[8, 34], [18, 14], [40, 9], [57, 26], [52, 46], [30, 56]]) g.lineTo(x, y); g.fill(); });
    // A cloud: round billows piled on each other, white where the sun is, a shade darker below
    const billow = [0, 1, 2].map(k => paint(128, 128, g => { const R = rng(k + 61), balls = Array.from({ length: 11 }, (_, i) => { const a = i / 11 * 6.283 + R() * 0.4, d = 20 + R() * 16; return [64 + Math.cos(a) * d, 66 + Math.sin(a) * d * 0.8, 13 + R() * 11]; }); balls.push([64, 66, 34]); for (const [x, y, r] of balls) disc(g, x, y, r, '#d8d4d0'); for (const [x, y, r] of balls) disc(g, x + r * 0.10, y - r * 0.20, r * 0.82, '#ffffff'); }));
    for (const p of this.dust.puffs) { const f = new Sprite(billow[p.shape]); f.anchor.set(0.5); f.visible = false; this.clouds.push(f); }
    // Powder snow: thin streaks blown out lengthwise, long ones at the bottom and torn ones on top, whiter where the light falls
    const veil = [0, 1, 2].map(k => paint(128, 128, g => { const R = rng(k + 91), streaks = Array.from({ length: 12 }, (_, i) => { const up = i / 11; return [64 + (R() - 0.5) * 60 * up, 108 - 84 * up + R() * 8, (60 - 34 * up) * (0.8 + 0.2 * R()), 17 - 6 * up]; }); for (const [c, lift] of [['#dbe5ee', 0], ['#ffffff', 5]] as const) for (const [x, y, long, thick] of streaks) { g.fillStyle = c; g.beginPath(); g.moveTo(x - long, y - lift); g.quadraticCurveTo(x - long * 0.2, y - lift - thick * 2, x + long, y - lift); g.quadraticCurveTo(x + long * 0.2, y - lift + thick, x - long, y - lift); g.fill(); } }));
    this.looks = { billow, veil };
    for (let i = 0; i < 90; i++) { const f = new Sprite(this.clod); f.anchor.set(0.5); f.alpha = 0.75; this.flakes.addChild(f); }
    for (let i = 0; i < 520; i++) { const sprite = new Sprite(this.clod); sprite.anchor.set(0.5); sprite.visible = false; this.air.addChild(sprite); this.bits.push({ on: false, kind: 'mud', reach: Infinity, s: 0, y: 0, vs: 0, vy: 0, size: 0, life: 0, max: 1, sprite }); }
  }

  /** Pictures of one land; loaded when its trail is chosen. */
  async loadLand(course: CourseName): Promise<void> {
    await this.fetch(picturesOf(themeOf(course))); for (const n of picturesOf(themeOf(course))) { const s = this.art[n].source; s.style.addressModeU = 'repeat'; if (n.endsWith('-earth')) s.style.addressModeV = 'repeat'; s.style.maxAnisotropy = 4; s.style.update(); }
  }
  private async fetch(names: string[]): Promise<void> {
    const got = await Assets.load(names.map(n => ({ alias: n, src: `${import.meta.env.BASE_URL}art/${n}.webp` })));
    for (const n of names) { if (!got[n]) throw new Error(`Missing picture: ${n}`); if (this.art[n] === got[n]) continue; const s = (this.art[n] = got[n]).source; s.autoGenerateMipmaps = true; s.style.mipmapFilter = 'linear'; s.updateMipmaps(); }
  }
  /** Put up the backdrop of the land, and cut out what stands beside its roads. */
  private dress(t: Theme): void {
    if (this.look === t) return; if (this.look) this.backdrop.destroy(); this.look = t; this.backdrop = new Backdrop(t, this.art[`${t.id}-back`]); for (const o of Object.values(this.pieces)) o.destroy(); this.pieces = {};
    const [light, shade] = t.drawn.colours.soft; for (const b of this.bits) b.sprite.texture = this.clod; this.lump?.destroy(true);
    this.lump = paint(64, 64, g => { const edge = [[3, 36], [9, 14], [30, 3], [52, 10], [61, 31], [54, 54], [30, 61], [10, 54]]; for (const [c, k] of [[shade, 1], [light, 0.64]] as const) { g.fillStyle = c; g.beginPath(); for (const [x, y] of edge) g.lineTo(32 + (x - 32) * k - 4 * (1 - k), 32 + (y - 32) * k - 28 * (1 - k)); g.fill(); } });
    const { source } = this.art[`${t.id}-road`]; for (const [n, [x, y, w, h]] of Object.entries(t.drawn.road.pieces)) this.pieces[n] = new Texture({ source, frame: new Rectangle(x, y, w, h) });
  }

  /** Pictures of one truck; loaded when it is chosen. */
  loadTruck(id: string, paint: number): Promise<void> { return this.fetch(partsOf(id, paint)); }

  /** How much further back the camera stands for a vehicle that is longer or higher than a large pickup. */
  private big = 1; private feet = [1, 1]; private chains = [false, false];
  /** Set the stage for a run. */
  setGame(game: Game, paint: number): void {
    const sameGround = this.game?.ground.course.name === game.ground.course.name, sameBoards = sameGround && this.game.sp === game.sp; this.game = game; { const P = game.sp; this.feet = wheelsOf(P).map(w => w.R); this.chains = wheelsOf(P).map(w => !!w.tyre.chains); this.big = Math.max(1, (P.half[1] + P.half[2]) / 5.5, (Math.max(...P.hull!.map(p => p[1])) - P.axleY + P.R) / 2.6); } this.app.stage.removeChildren(); for (const o of [this.verge, this.fore, this.marks, this.logs]) if (!sameGround) for (const q of o.removeChildren()) q.destroy();
    this.dress(themeOf(game.course)); if (this.terrain) this.terrain.reset(); if (!this.terrain || this.terrain.ground !== game.ground) this.terrain = new Terrain(game.ground, this.art, this.look);
    const old = this.rig as Rig | undefined; this.world.removeChildren(); old?.destroy(); this.rig = new Rig(game.sp, paint, this.art, this.look); if (!sameGround || !this.verge.children.length) this.plant(); if (!sameBoards) this.board();
    this.things.removeChildren(); this.thingSprites.length = 0;
    for (const o of game.loose.things) { const s = new Sprite(this.pieces[o.kind === 'rock' ? `rock${o.shape % 4}` : 'twig']); s.anchor.set(0.5); this.thingSprites.push(s); this.things.addChild(s); }
    this.world.addChild(this.verge, this.marks, this.boards, this.waterBack, this.behind, this.rig.body, this.rig.wheels, this.things, this.sheets, this.waterFront, this.terrain.view, this.logs, this.fore, this.air); this.dust.clear(); this.splash.clear(); for (const f of this.clouds) { f.visible = false; f.tint = this.look.dust; } for (const o of this.last) { o.wet = false; o.due = 0; o.air = 0; o.fall = 0; }
    this.backdrop.over(game.ground); this.app.stage.addChild(this.backdrop.view, this.world, ...this.look.id === 'snow' ? [this.flakes] : []); for (const b of this.bits) { b.on = false; b.sprite.visible = false; } this.zoom = 0; this.lead = 0;
  }
  /** Plants behind the road and low tufts on its edge, trunks, flags in the race. Placed by a fixed rule, so they never jump. */
  private plant(): void {
    const c = this.game.ground.course, R = rng(77), g = this.game.ground, { road } = this.look.drawn; for (const o of [this.verge, this.fore, this.marks, this.logs]) for (const q of o.removeChildren()) q.destroy();
    const stand = (to: Container, name: string, s: number, k: number, sink: number) => { const p = new Sprite(this.pieces[name]) as Plant, [, , w, , ax, ay, f] = road.pieces[name], half = w / f / GRAIN * k * 0.35; p.anchor.set(ax, ay); p.at = [s, Math.min(g.fresh(s - half), g.fresh(s), g.fresh(s + half)) - sink]; p.big = k / f / GRAIN * (R() < 0.5 ? -1 : 1); to.addChild(p); };
    const back: [string, number, number][] = [], { tall, low, edge, many: [mt, ml, me], grown } = this.look, dry = (s: number) => g.water(s) < g.fresh(s) + 0.05, one = (from: string[]) => from[Math.floor(R() * from.length)];
    // They stand in clumps with open places between, as in the drawing
    for (let s = -40; s < c.LEN + 40; s += 0.9) { const lush = clamp(0.5 + 0.9 * noise(s / 11, 4), 0, 1); if (R() < 1.5 * lush * mt) back.push([one(tall), s + R(), (0.75 + R() * 0.6) * grown]); if (R() < (0.4 + 0.6 * lush) * ml) back.push([one(low), s + R(), 0.7 + R() * 0.8]); }
    back.sort((a, b) => b[2] - a[2]); for (const [n, s, k] of back) if (dry(s)) stand(this.verge, n, s, k, 0.05);
    // In front of the wheels only little things, and none where the road is wet, bare or broken: a hole must stay to be seen
    for (let s = -40; s < c.LEN + 40; s += 1.1) if (g.wet(s) < 0.1 && dry(s) && g.stone(s) < 0.02 && g.hard(s) < 0.3 && Math.abs(g.fresh(s + 0.4) - g.fresh(s - 0.4)) < 0.35 && R() < me * clamp(0.5 + 0.9 * noise(s / 9, 8), 0, 1)) stand(this.fore, one(edge), s + R() * 0.7, 0.32 + R() * 0.22, 0.03);
    for (const [s, r] of g.logs()) { const n = `log${Math.floor(R() * 3)}`, p = new Sprite(this.pieces[n]) as Plant; p.anchor.set(0.5); p.at = [s, g.fresh(s) - r + 0.01]; p.big = r * 2.1 / this.pieces[n].width; p.rotation = R() * 6; this.logs.addChild(p); }
    if (!this.game.trail) for (const s of [...CHECKPOINTS, c.FINISH]) this.marks.addChild(this.post(s, (d, wood) => { d.rect(-0.05, -3.4, 0.1, 3.5).fill(0xf4ecd8).stroke(wood); if (s === c.FINISH) { for (let i = 0; i < 12; i++) d.rect(0.05 + (i % 6) * 0.2, -3.4 + Math.floor(i / 6) * 0.2, 0.2, 0.2).fill((i + Math.floor(i / 6)) % 2 ? 0x1b1a20 : 0xfff6e0); d.rect(0.05, -3.4, 1.2, 0.4).stroke(wood); } else d.poly([0.05, -3.4, 1.15, -3.12, 0.05, -2.84]).fill(0xf39c2d).stroke(wood); }));
  }
  /** Something that stands upright beside the road, drawn in metres from its foot. */
  private post(s: number, draw: (g: Graphics, wood: { width: number; color: number; join: 'round' }) => void): Container { const o = new Container() as Container & { at: [number, number]; big: number }, d = new Graphics(); draw(d, { width: 0.03, color: hex(this.look.drawn.colours.ink), join: 'round' }); o.addChild(d); o.at = [s, this.game.ground.fresh(s)]; o.big = 1; return o; }
  /** A board before each obstacle. What it says depends on the vehicle, so a new one gets new boards while the plants stay. */
  private board(): void {
    for (const q of this.boards.removeChildren()) q.destroy({ children: true }); if (!this.game.trail) return;
    for (const o of this.game.ground.course.obs) {
      const p = this.post(o.s - o.half - 4, (d, wood) => { d.rect(-0.055, -2.0, 0.11, 2.1).fill(0xa8703f).stroke(wood); d.poly([-0.46, -2.04, 0.44, -2.07, 0.47, -1.45, -0.44, -1.48]).fill(0xe8b87c).stroke(wood); d.poly([-0.44, -1.60, 0.465, -1.57, 0.47, -1.45, -0.44, -1.48]).fill(0xc98f56); for (const x of [-0.37, 0.38]) d.circle(x, -1.96, 0.022).fill(wood.color); });
      const t = new Text({ text: this.game.asks(o), style: { fontFamily: 'Saira Condensed', fontWeight: '700', fontSize: 64, fill: 0x2a1d12 } }); t.anchor.set(0.5); t.scale.set(0.40 / 64); t.position.set(0, -1.73); p.addChild(t); this.boards.addChild(p);
    }
  }

  hit(strength: number): void { if (!this.calm) this.shake = Math.min(0.12, this.shake + strength); }

  private frame(dt: number, ds: number, dy: number): void {
    const c = this.lens, t = this.game.truck, { width: w, height: H } = this.app.screen, P = this.game.sp; const resized = c.w !== w || c.H !== H; c.w = w; c.H = H;
    const v = Math.hypot(t.vs, t.vy), [low, high] = this.cover, free = H * (1 - low - high); let across = lerp(9, w > H ? 45 : 24, clamp((v - 1.5) / (27.8 - 1.5), 0, 1)), look = clamp(t.vs, -4, 28) * 0.30, up = 0.35, tall = 4.7;
    if (this.view === 'close') { across = 6.4; look *= 0.25; up = 0.05; tall = 3.2; }
    if (this.showcase) { across = w > H ? H < 480 ? 11 : 9.6 : 6.6; look = w > H ? H < 480 ? -2.9 : -1.7 : 0; tall = w > H ? H < 480 ? 5 : 5.4 : 6.2; }
    across *= this.big; tall *= this.big;
    const room = this.showcase && this.aside ? w - this.aside - 16 : Infinity, long = P.half[1] + P.half[2]; /* beside the words it gets smaller before it goes behind them */
    const want = Math.min(w / across, free / tall * Math.max(1, across / 9) ** -0.2, room / long), ease = this.zoom && !(dt === 0 && resized) ? 1 - Math.exp(-(this.view === 'side' ? 1.6 : 5) * dt) : 1;
    if (this.showcase && this.aside) { const off = (P.half[1] - P.half[2]) / 2 * 0.4; look = Math.min(look, (w / 2 - this.aside) / want - P.half[2] - off); }
    this.zoom += (want - this.zoom) * ease; this.lead += (look - this.lead) * (ease < 1 ? 1 - Math.exp(-2.2 * dt) : 1); c.zoom = this.zoom;
    const h = t.y + dy + up; const put = Math.abs(t.s - this.wasAt) > 4; this.wasAt = t.s; c.h = ease === 1 || put /* the winch: go there with it, or the truck is off the screen for a moment */ ? h : c.h + (h - c.h) * (1 - Math.exp(-9 * dt)); c.s = t.s + ds + this.lead + (P.half[1] - P.half[2]) / 2 * 0.4; c.cx = w / 2; c.cy = H * high + free * (this.showcase ? w > H && H < 480 ? 0.53 : 0.62 : w > H ? 0.60 : 0.74);
    this.shake *= Math.exp(-7 * dt); if (this.shake > 0.002) { c.s += Math.sin(this.time * 71) * this.shake * 0.4; c.h += Math.sin(this.time * 57) * this.shake * 0.5; }
  }

  private puffAt(kind: Kind, s: number, y: number, vs: number, vy: number, size: number): void {
    const b = this.bits[this.nextBit = (this.nextBit + 1) % this.bits.length]; Object.assign(b, { on: true, kind, s, y, vs, vy, size, reach: kind === 'mud' || kind === 'lump' ? Math.random() < 0.55 ? 0.03 + Math.random() ** 1.6 * 0.9 : Infinity : 0, life: 1.4 }); b.max = b.life;
    b.sprite.texture = kind === 'lump' ? this.lump! : this.clod; b.sprite.tint = { mud: this.look.clod, drop: Math.random() < 0.5 ? 0xffffff : this.look.water[1], lump: 0xffffff, chip: 0xffffff }[kind]; b.sprite.rotation = kind === 'lump' ? Math.random() - 0.5 /* its shaded side stays below */ : Math.random() * 6; b.sprite.visible = false; /* until it has its own place and size */
  }
  /** One wheel throws `n` bits of mud or water: at the angle at which it went in, see `thrown`. */
  private throw(n: number, water: boolean, s: number, y: number, wheel: number, along: number, into: number, slope: number): void {
    const R = Math.random, t = this.game.truck; this.thrown += n; for (let i = 0; i < n; i++) {
      const { vs, vy } = thrown(along, into, slope, R);
      if (!water) { const q = (vs - t.vs) / Math.max(1, vy), far = (0.15 + R() ** 1.7 * 1.3) / Math.hypot(1, q), [x, h] = this.rig.local(t, s + q * far + (R() - 0.5) * 0.3, y + wheel * 0.6 + far * (0.35 + 0.65 * R())); this.rig.mud.splat(x, h, 0.05 + R() * 0.18, 0.07 + 0.16 * R()); } /* the mist that flies with the clods */
      const up = Math.max(0.3, vy); this.puffAt(water ? 'drop' : 'mud', s + (R() - 0.5) * 0.35, y + CLEAR, vs, water ? rise(up, CLEAR, R) : up, water ? bead(R) : 0.014 + R() ** 2.5 * 0.075);
    }
  }

  /** Draws the clouds: most behind the truck, some between it and the player. */
  private haze(dt: number): void {
    const t = this.game.truck, c = this.lens, g = this.game.ground, P = this.game.sp; let drawn = 0; this.dust.step(dt, t.s - (t.vs < 0 ? -P.LfS : P.LrS), P.LfS + P.LrS, t.vs, -0.35, s => g.height(s, 0));
    this.dust.puffs.forEach((p, i) => {
      const f = this.clouds[i], a = p.on ? seen(p) : 0, [long, tall] = size(p), half = long * c.zoom, x = X(c, p.s); f.visible = a > 0.02 && x > -half && x < c.w + half; /* what nobody sees is not drawn */ if (!f.visible) return; const to = p.front ? this.air : this.behind; if (f.parent !== to) to.addChild(f);
      f.texture = this.looks[p.cloud.look][p.shape]; f.alpha = a * (p.front ? 0.30 : 0.80); f.rotation = p.turn * p.cloud.flat; f.position.set(x, Y(c, p.y)); f.width = half * 2; f.height = tall * c.zoom * 2; drawn += (Math.min(c.w, x + half) - Math.max(0, x - half)) * f.height;
    }); this.dust.crowd = drawn / c.w / c.H;
  }

  private particles(dt: number): void {
    const t = this.game.truck, R = Math.random, c = this.lens, g = this.game.ground;
    if (dt > 0) for (const i of [0, 1]) {
      const o = t.wheels[i * 2 + 1], was = this.last[i], wheel = this.feet[i], foot = o.y - wheel, water = o.water, wet = water || o.on && o.wet > 0.35, vs = t.vs - t.wp * (o.y - t.y), vy = t.vy + t.wp * (o.s - t.s), dir = Math.sign(vs || 1);
      // The angle of entry is measured against the surface as it lies ahead: water is level, mud follows the road over the next two metres
      const lie = water ? 0 : (g.height(o.s + 2 * dir, 0) - g.height(o.s, 0)) / (2 * dir), len = Math.hypot(1, lie), along = (vs + vy * lie) / len, into = Math.max(0, (vs * lie - vy) / len);
      const y = water ? Math.max(foot, g.water(o.s)) : foot; const quick = Math.hypot(vs, vy), much = water ? strength(quick) : Number(quick > 0.4); const ford = water ? g.ford(o.s) : undefined, shore = ford && g.shores(ford); if (shore) this.splash.roll(i, o.s + wheel * 0.45 * dir, y, along, much, dt, shore);
      if (wet && !was.wet && much) { if (shore) this.splash.enter(o.s + wheel * 0.35 * dir, y, along, into, much, shore); this.throw(Math.round(much * clamp(8 + 7 * Math.abs(along) + 16 * into, 0, 110)), water, o.s + wheel * 0.35 * dir, y, wheel, along, into, lie); }
      const drop = o.on && was.air > 0.1 ? was.fall : 0; was.air = o.on ? 0 : was.air + dt; was.fall = into; /* a jolt over a stone is no landing */ was.wet = wet; const damp = this.dust.carried(i, wet, o.on ? Math.abs(along) * dt : 0);
      const own = wet ? undefined : throwsOn(under(g, o)); for (const l of was.lumps.tread(own, { on: o.on, along, into, slope: lie, slip: o.slip, load: o.load, rock: o.rock, chains: this.chains[i] }, dt)) { this.thrown++; this.puffAt(l.look, o.s - wheel * Math.sin(l.at), foot + wheel * (1 - Math.cos(l.at)), l.vs, l.vy, l.across / 2); if (l.look === 'lump') { const [x, h] = this.rig.local(t, o.s, o.y); this.rig.mud.pack(x, h, wheel, l.across, dir, R); } }
      if (!o.on) continue;
      const slip = clamp(o.slip, -4, 8), spin = Math.abs(slip), v = Math.abs(along);
      was.due += dt * (own ? 0 : water ? 26 * clamp(v / 3, 0, 1.6) * much : wet ? 60 * clamp(v / 3, 0, 1.8) + 14 * clamp(spin - 0.3, 0, 5) : spin > 1.5 ? 9 * clamp((v - 3) / 11, 0, 1) * (0.4 + i * 0.6) + 5 * clamp(spin - 0.8, 0, 5) * (o.rock > 0.5 ? 0.3 : 1) : 0);
      if (!wet) { const { much, cloud } = cloudOn(under(g, o)); this.dust.tread(i, { s: o.s, foot, along, slip: o.slip, load: o.load, dry: dryness(this.look.dry * much, o, damp) * (this.calm ? 0.4 : 1), cloud }, t.vs, dt, drop); }
      for (; was.due >= 1; was.due--) {
        if (wet) { // the bow of mud or water in front of the tyre, and what the tread flings off behind
          if (R() < (water ? 0.75 : 0.45)) this.throw(1, water, o.s + wheel * 0.45 * dir, y, wheel, along * 0.8, into, lie);
          else { const a = 0.35 + R() * 1.1, p = (v * 0.55 + spin * 0.9) * (0.5 + R() * 0.6), back = -Math.sign(slip || along || 1); const from = foot + wheel * (1 - Math.cos(a)), up = Math.sin(a) * p + 0.5; this.puffAt(water ? 'drop' : 'mud', o.s + back * wheel * Math.sin(a) * 0.95, from, t.vs * 0.8 + back * Math.cos(a) * p, water ? rise(up, Math.max(0, from - y), R) : up, water ? bead(R) : 0.014 + R() ** 2 * 0.06); }
        } else { const back = -Math.sign(slip || along || 1); this.puffAt('mud', o.s + back * wheel * 0.5, foot + 0.08, t.vs * 0.6 + back * spin * 0.7, 0.8 + R() * 2, 0.010 + R() * 0.02); }
      }
    }
    this.splash.step(dt); for (const b of this.bits) {
      if (!b.on) continue; b.life -= dt; b.vy -= G * dt; b.s += b.vs * dt; b.y += b.vy * dt; let gone = b.life <= 0, stuck = false;
      const floor = Math.max(g.height(b.s, 0), g.water(b.s)); if (b.y < floor) gone = true;
      // Mud and snow stick where they hit the bodywork; drops of clean water rinse the spot they cross. Where little snow holds, most lumps have to fly on:
      // `splat` would leave the cab clean by itself, but every lump would vanish in front of it
      if (!gone && dt > 0 && (b.kind === 'mud' || b.kind === 'lump' || b.kind === 'drop')) { const [x, y] = this.rig.local(t, b.s, b.y); if (this.rig.mud.hits(x, y)) { if (b.kind === 'drop') this.rig.mud.splat(x, y, 0.05, -0.10); else { b.reach -= Math.hypot(b.vs - t.vs, b.vy - t.vy) * dt; if (b.reach <= 0 && b.kind === 'lump' && R() > this.rig.mud.keeps(x, y)) b.reach = Infinity; /* it bounces off */ else if (b.reach <= 0) { this.rig.mud.splat(x, y, b.size * 2 + 0.02, 0.45 + 0.4 * R(), b.kind === 'lump'); gone = stuck = true; } } } }
      if (gone) { b.on = false; b.sprite.visible = false; if (b.kind === 'lump' && !stuck && b.size > 0.025 && b.life > 0) for (let k = 0; k < 3; k++) this.puffAt('lump', b.s, floor + 0.03, b.vs * 0.3 + R() - 0.5, 0.5 + R(), b.size * (0.2 + 0.15 * R())); /* a big one breaks up where it lands */ continue; }
      b.sprite.visible = true; b.sprite.position.set(X(c, b.s), Y(c, b.y)); b.sprite.width = b.sprite.height = b.size * 2 * c.zoom; if (b.kind !== 'lump') { b.sprite.rotation = Math.atan2(-b.vy, b.vs); b.sprite.width *= 1 + Math.min(1.2, Math.hypot(b.vs, b.vy) * 0.16); } /* drawn out along its path */
    }
  }

  /** Water stands level. It covers what is in it: a dark sheet behind the truck, a clearer one in front. The ground is drawn over both. */
  private water(): void {
    const c = this.lens, g = this.game.ground, B = this.waterBack.clear(), F = this.waterFront.clear(), step = Math.max(0.08, 5 / c.zoom), [near, far, deep] = this.look.water;
    for (const f of g.course.fords) {
      if (Math.abs(f.s - c.s) > 16 + c.w / c.zoom) continue; let [a, b] = g.shores(f); a -= 0.25; b += 0.25; // the ground is drawn over its ends
      const t = this.game.truck, stir = clamp(Math.abs(t.v) / 3, 0, 1), wave = (s: number) => { let h = (Math.sin(s * 2.1 + this.time * 1.7) + 0.7 * Math.sin(s * 5.3 - this.time * 2.6)) * 0.008; for (const i of [0, 1]) { const o = t.wheels[i * 2 + 1]; if (!o.water) continue; const d = Math.abs(s - o.s); h += stir * 0.07 * Math.exp(-((d - 0.45) ** 2) * 9) + stir * 0.02 * Math.sin(d * 9 - this.time * 11) * Math.exp(-d * 0.6); } return h; };
      const top: number[] = []; for (let s = a; s <= b; s += step) top.push(X(c, s), Y(c, f.level + wave(s))); const x0 = top[0], x1 = top[top.length - 2], at = (d: number) => Y(c, f.level - d), sheet = (to: Graphics, d: number, color: number, alpha: number) => to.poly([x0, at(3.5), x0, at(d), ...d ? [] : top, x1, at(d), x1, at(3.5)]).fill({ color, alpha });
      sheet(B, 0, deep, 1); sheet(B, 0, near, 0.55); sheet(F, 0, near, 0.46); sheet(F, 0.22, deep, 0.42); sheet(F, 0.52, deep, 0.45);
      F.poly([...top, ...top.reduceRight<number[]>((l, v, i) => i % 2 ? l : [...l, v, top[i + 1] + (0.030 + 0.014 * Math.sin(v / c.zoom * 3.1 + i)) * c.zoom], [])]).fill({ color: far, alpha: 0.95 });
      for (let i = 0; i < 18; i++) { const s = a + ((i * 0.618 + this.time * 0.01 * (1 + i % 3)) % 1) * (b - a), d = 0.10 + (i * 0.37 % 1) * 0.36, w = (0.30 + 0.24 * Math.sin(i + this.time * 1.3)) * c.zoom * (1 - d); if (w > 2) F.moveTo(X(c, s) - w / 2, at(d)).lineTo(X(c, s) + w / 2, at(d)).stroke({ width: Math.max(1.5, 0.026 * c.zoom), color: far, alpha: 0.55, cap: 'round' }); }
      for (const i of [0, 1]) { const o = t.wheels[i * 2 + 1]; const foam = strength(Math.abs(t.v)); if (o.water && foam) for (let k = 0; k < 7; k++) { const s = o.s + Math.sign(t.v) * (0.25 + 0.09 * k) - 0.2, r = (0.035 + 0.03 * ((k * 0.7 + this.time * 3) % 1)) * foam; F.circle(X(c, s), Y(c, f.level + wave(s)), r * c.zoom).fill(far); } }
      for (const r of this.splash.rings) if (r.on && r.s > a && r.s < b) { const [half, thick] = ring(r); F.ellipse(X(c, r.s), at(BELOW + half * FLAT), half * c.zoom, half * FLAT * c.zoom).stroke({ width: thick * c.zoom, color: far }); }
    }
  }

  /** The sheets that the wheels throw up: white, with the light colour of the water further down. */
  private curtains(): void {
    const c = this.lens, G = this.sheets.clear(); for (const p of this.splash.sheets) if (p.on) for (const [share, color] of [[1, 0xffffff], [0.55, this.look.water[1]]] as const) G.poly(outline(p, share).flatMap(([x, y]) => [X(c, p.s + x), Y(c, p.y + y)])).fill(color);
  }

  draw(dt: number, rest = 0): void {
    this.time += dt; const t = this.game.truck, c = this.lens, ds = t.vs * rest, dy = t.vy * rest; this.frame(dt, ds, dy); const w = c.w, H = c.H, still = this.calm ? 0 : this.time;
    this.backdrop.draw(c, dt, !this.calm); const g = this.game.ground;
    const front = t.wheels[1], rear = t.wheels[3], reach = 1.2 + Math.abs(t.v) * 0.2; this.terrain.update(c, this.app.renderer.resolution, { front: front.s + ds, rear: rear.s + ds, half: (this.game.sp.half[1] + this.game.sp.half[2]) / 2, low: clamp(1.5 - (t.y - g.height(t.s, 0)) * 0.45, 0, 1), dirty: [Math.min(front.s, rear.s, t.s) - reach, Math.max(front.s, rear.s, t.s) + reach] });
    const level = g.water(t.s); this.rig.pose(t, c, ds, dy, dt, level, g); const left = c.s - c.cx / c.zoom - 4, right = c.s + (w - c.cx) / c.zoom + 4;
    for (const box of [this.verge, this.fore, this.marks, this.boards, this.logs]) for (const o of box.children as Plant[]) { const on = o.at[0] > left && o.at[0] < right; o.visible = on; if (!on) continue; o.position.set(X(c, o.at[0]), Y(c, o.at[1])); if (o instanceof Sprite) { o.scale.set(o.big * c.zoom, Math.abs(o.big) * c.zoom); if (box !== this.logs) o.skew.x = Math.sin(still * 1.1 + o.at[0]) * 0.015; } else (o as Container).scale.set(c.zoom); }
    this.game.loose.things.forEach((o, i) => { const s = this.thingSprites[i]; s.visible = o.s > left && o.s < right; if (!s.visible) return; s.position.set(X(c, o.s), Y(c, o.y)); if (o.kind === 'rock') { s.width = s.height = o.r * 2.25 * c.zoom; s.rotation = o.turn; } else { s.width = Math.max(o.r * 2.4, o.len * 0.45) * c.zoom; s.height = o.r * 3.2 * c.zoom; } });
    this.water(); this.particles(dt); this.curtains(); this.haze(dt);
    if (this.look.id === 'snow') this.flakes.children.forEach((f, i) => { const k = 0.4 + (i * 0.618 % 1) * 0.6, x = i * 137.5 + Math.sin(still * 0.8 + i) * 14 - c.s * c.zoom * k * 0.9 - still * 26 * k, y = i * 71.3 + still * 62 * k + c.h * c.zoom * k * 0.5; f.position.set(((x % (w + 20)) + w + 20) % (w + 20) - 10, ((y % (H + 20)) + H + 20) % (H + 20) - 10); f.width = f.height = 2 + 3.4 * k; });
    this.app.render();
  }
}
