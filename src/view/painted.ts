// The drawn vehicles: their pictures come from tools/art/painted.py, which also measures where every part belongs. In here is what lies
// behind the bodywork, the axles with their arms and the springs, which follow the wheels of the simulation.
import { Container, Graphics, Matrix, Sprite, Texture } from 'pixi.js';
import type { TruckSpec } from '../sim/trucks';
import pictures from '../data/painted.json';

type Box = [left: number, top: number, width: number, height: number];
type Spot = [x: number, y: number];
/** Metres from the middle between the wheels, heights from the centre of the front wheel. Each pair is front, rear. */
interface Painting { body: Box; wheel: number[]; axle: Box[]; spring: Box[]; hub: Spot[]; link: Spot[]; mount: Spot[];
  /** Lower end of the spring at rest, and in its picture, which may show it at full length. */ foot: Spot[]; drawn: Spot[];
  /** Bodywork that closes over the wheels: the arches are dark inside. */ closed?: boolean; /** Middle of the rear lamp. */ tail?: Spot }
const PAINTINGS = pictures as unknown as Record<string, Painting>;

/** What hangs at a wheel whose axle has snapped, for a live axle and for an independent wheel: the same two pictures for every vehicle, see tools/art/broken. */
const TORN = ['broken-axle', 'broken-shaft'];
export const paintingOf = (id: string): Painting => PAINTINGS[id];
/** The pictures to load for a vehicle in one of its paints. */
export const partsOf = (id: string, paint: number): string[] => [`body${paint}`, ...PAINTINGS[id].wheel[0] === PAINTINGS[id].wheel[1] ? ['wheel0'] : ['wheel0', 'wheel1'], 'axle0', 'axle1', 'spring0', 'spring1'].map(n => `${id}-${n}`).concat(TORN);
/** Where the zero of the drawing lies for the frame, whose own zero is its balance point. */
const zero = (P: TruckSpec): Spot => [(P.LfS - P.LrS) / 2, P.axleY - P.cgS];
export const boxOf = (P: TruckSpec): Box => { const [x, y] = zero(P), b = PAINTINGS[P.id].body; return [b[0] + x, b[1] + y, b[2], b[3]]; };
/** The rear lamp, as the frame sees it. */
export const tailOf = (P: TruckSpec): Spot => { const T = PAINTINGS[P.id].tail, [x, y] = zero(P); return T ? [T[0] + x, T[1] + y] : [P.lamps![0] + P.back, P.lamps![1] - P.cgS]; };

/** Lays a picture so that `pin` stays where it is and `end` comes to lie at `to`. `bend`: the whole picture turns and grows a little, as arms do; without it only its length changes, as with a spring. */
export function stretch(pin: Spot, end: Spot, to: Spot, bend: boolean): Matrix {
  const [ax, ay, bx, by] = [end[0] - pin[0], end[1] - pin[1], to[0] - pin[0], to[1] - pin[1]], a = Math.atan2(ay, ax), b = Math.atan2(by, bx), k = Math.hypot(bx, by) / Math.hypot(ax, ay);
  return new Matrix().translate(-pin[0], -pin[1]).rotate(-a).scale(k, bend ? k : 1).rotate(b).translate(pin[0], pin[1]);
}

export class Under {
  readonly view = new Container(); private readonly parts: { box: Container; pin: Spot; end: Spot; rest: Spot; axle: number; bend: boolean }[] = [];
  constructor(P: TruckSpec, art: Record<string, Texture>) {
    const Q = PAINTINGS[P.id], [x, y] = zero(P); this.view.position.set(x, -y);
    // The skid plates: the lowest edge of the body that touches the ground, a little below what the drawings show
    const low = P.hull!.map(p => p[1]).reduce((a, b) => Math.min(a, b)), keel = P.hull!.filter(p => p[1] < low + 0.01).map(p => p[0] + P.back - x), [a, b] = [Math.min(...keel), Math.max(...keel)], h = low - P.axleY;
    if (b - a > 0.5) this.view.addChild(new Graphics().poly([a - 0.16, -h - 0.17, a, -h, b, -h, b + 0.16, -h - 0.17]).fill(0x46444a).stroke({ width: 0.014, color: 0x17161a, join: 'round' }));
    const down = ([a, b]: Spot): Spot => [a, -b]; // the picture counts downwards
    for (const a of [1, 0]) for (const [name, box, pin, end, rest] of [['axle', Q.axle[a], Q.link[a], Q.hub[a], Q.hub[a]], ['spring', Q.spring[a], Q.mount[a], Q.drawn[a], Q.foot[a]]] as const) {
      const s = new Sprite(art[`${P.id}-${name}${a}`]), hold = new Container(); s.position.set(box[0], -box[1]); s.width = box[2]; s.height = box[3]; s.tint = 0xdcdcdc; /* they lie in the shade of the body */ hold.addChild(s); this.view.addChild(hold); this.parts.push({ box: hold, pin: down(pin), end: down(end), rest: down(rest), axle: a, bend: name === 'axle' });
    }
  }
  /** `up`: how far each axle has moved up from rest. */
  pose(...up: [front: number, rear: number]): void { for (const p of this.parts) p.box.setFromMatrix(stretch(p.pin, p.end, [p.rest[0], p.rest[1] - up[p.axle]], p.bend)); }
}

/** Radians that the top of a wheel leans back from upright, and its width against its height. */
export interface Askew { lean: number; narrow: number }
/** Seen at a wheel whose axle has snapped: the bent housing or the torn half shaft, and the tread, which shows because the wheel leans. */
export class Torn {
  readonly view = new Container(); private readonly tread = new Graphics(); private readonly part: Sprite;
  constructor(P: TruckSpec, axle: number, R: number, art: Record<string, Texture>) {
    this.part = new Sprite(art[TORN[(axle ? P.rear : P.front).ifs ? 1 : 0]]); this.part.anchor.set(20 / 230, 30 / 130); // the centre of the wheel in the drawing, where 100 units are its radius; drawn a little larger, or the tyre hides too much of it
    const k = 1.15 * R / 100 * 230 / this.part.texture.width; this.part.scale.set(axle ? k : -k, k); /* drawn for the rear; it points to the middle of the truck */
    for (const [out, color] of [[0.20, 0x17161a], [0.15, 0x3a393f], [0.07, 0x252429]] as const) this.tread.ellipse((axle ? 1 : -1) * out * R, 0, R, R).fill(color); this.view.addChild(this.part, this.tread); this.view.visible = false;
  }
  /** At the middle of the wheel, as the bodywork sees it. Without `how` the axle is sound. */
  pose([x, y]: Spot, how: Askew | undefined, pitch: number): void { this.view.visible = !!how; if (!how) return; this.view.position.set(x, -y); this.tread.rotation = pitch - how.lean; this.tread.scale.x = how.narrow; }
}
