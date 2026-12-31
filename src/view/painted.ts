// Vehicles that were drawn: their pictures come from tools/art/painted.py, which also measures where every part belongs. In here is what lies
// behind the bodywork, the axles with their arms and the springs, which follow the wheels of the simulation.
import { Container, Matrix, Sprite, Texture } from 'pixi.js';
import type { TruckSpec } from '../sim/trucks';
import pictures from '../data/painted.json';
import type { Theme } from './themes';

type Box = [left: number, top: number, width: number, height: number];
type Spot = [x: number, y: number];
/** Metres from the middle between the wheels, heights from the centre of the front wheel. Each pair is front, rear. */
interface Painting { body: Box; wheel: number[]; axle: Box[]; spring: Box[]; hub: Spot[]; link: Spot[]; mount: Spot[];
  /** Lower end of the spring at rest, and in its picture, which may show it at full length. */ foot: Spot[]; drawn: Spot[];
  /** Bodywork that closes over the wheels: the arches are dark inside. */ closed?: boolean }
const PAINTINGS = pictures as unknown as Record<string, Painting>;

export const isPainted = (id: string): boolean => id in PAINTINGS;
export const paintingOf = (id: string): Painting => PAINTINGS[id];
/** The pictures to load for a vehicle in one of its paints. */
export const partsOf = (id: string, paint: number): string[] => [`body${paint}`, ...PAINTINGS[id].wheel[0] === PAINTINGS[id].wheel[1] ? ['wheel0'] : ['wheel0', 'wheel1'], 'axle0', 'axle1', 'spring0', 'spring1'].map(n => `${id}-${n}`);
/** Where the zero of the drawing lies for the frame, whose own zero is its balance point. */
const zero = (P: TruckSpec): Spot => [(P.LfS - P.LrS) / 2, P.axleY - P.cgS];
export const boxOf = (P: TruckSpec): Box => { const [x, y] = zero(P), b = PAINTINGS[P.id].body; return [b[0] + x, b[1] + y, b[2], b[3]]; };

/** Lays a picture so that `pin` stays where it is and `end` comes to lie at `to`. `bend`: the whole picture turns and grows a little, as arms do; without it only its length changes, as with a spring. */
export function stretch(pin: Spot, end: Spot, to: Spot, bend: boolean): Matrix {
  const [ax, ay, bx, by] = [end[0] - pin[0], end[1] - pin[1], to[0] - pin[0], to[1] - pin[1]], a = Math.atan2(ay, ax), b = Math.atan2(by, bx), k = Math.hypot(bx, by) / Math.hypot(ax, ay);
  return new Matrix().translate(-pin[0], -pin[1]).rotate(-a).scale(k, bend ? k : 1).rotate(b).translate(pin[0], pin[1]);
}

export class Under {
  readonly view = new Container(); private readonly parts: { box: Container; pin: Spot; end: Spot; rest: Spot; axle: number; bend: boolean }[] = [];
  constructor(P: TruckSpec, art: Record<string, Texture>, look: Theme) {
    const Q = PAINTINGS[P.id], [x, y] = zero(P); this.view.position.set(x, -y);
    // They lie in the shade of the body: light of the sky, and a little of the sun
    const light = look.air.slice(0, 3).map((v, i) => 0.62 * v / 0.47 + 0.28 * look.sun[i] / 1.34).map(v => Math.round(Math.min(1, v) ** (1 / 2.2) * 255)), tint = light[0] << 16 | light[1] << 8 | light[2];
    const down = ([a, b]: Spot): Spot => [a, -b]; // the picture counts downwards
    for (const a of [1, 0]) for (const [name, box, pin, end, rest] of [['axle', Q.axle[a], Q.link[a], Q.hub[a], Q.hub[a]], ['spring', Q.spring[a], Q.mount[a], Q.drawn[a], Q.foot[a]]] as const) {
      const s = new Sprite(art[`${P.id}-${name}${a}`]), hold = new Container(); s.position.set(box[0], -box[1]); s.width = box[2]; s.height = box[3]; s.tint = tint; hold.addChild(s); this.view.addChild(hold); this.parts.push({ box: hold, pin: down(pin), end: down(end), rest: down(rest), axle: a, bend: name === 'axle' });
    }
  }
  /** `up`: how far each axle has moved up from rest. */
  pose(...up: [front: number, rear: number]): void { for (const p of this.parts) p.box.setFromMatrix(stretch(p.pin, p.end, [p.rest[0], p.rest[1] - up[p.axle]], p.bend)); }
}
