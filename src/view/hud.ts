// The gauges. They read the simulation and draw it; nothing in here decides anything.
import { CHECKPOINTS, type Game } from '../sim/game';
import { clamp } from '../sim/course2d.js';
import { stop } from '../sim/trucks';

const $ = (id: string) => document.getElementById(id)!, CREAM = '#fbf0d2', GREEN = '#8fc46a', SUN = '#f3ae24', RED = '#e2562b';
/** Rounded first, so that 179.96 s is 3:00.0 and not 2:60.0. */
export const clock = (t: number): string => { const q = Math.round(t * 10); return `${Math.floor(q / 600)}:${(q % 600 / 10).toFixed(1).padStart(4, '0')}`; };
/** Never rounded up: 74.6% must not look like the 75% that three stars need. */
export const percent = (h: number): string => `${h > 0 ? Math.max(1, Math.floor(h * 100 + 1e-9)) : 0}%`;
export const EASY = 0.72, STOP = 0.95;
/** Seconds the pedals are lit when they change their names. Our own estimate. */
const LIT = 0.8;

class Pane {
  readonly g: CanvasRenderingContext2D; w = 0; h = 0;
  constructor(private readonly el: HTMLCanvasElement) { this.g = el.getContext('2d')!; }
  size(): void { const r = this.el.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1); if (!r.width) return; this.w = this.el.offsetWidth; this.h = this.el.offsetHeight; this.el.width = Math.round(this.w * k); this.el.height = Math.round(this.h * k); this.g.setTransform(k, 0, 0, k, 0, 0); }
  clear(): CanvasRenderingContext2D { this.g.clearRect(0, 0, this.w, this.h); return this.g; }
}

/** A round instrument: the face is painted once with its rim, marks and figures; then only the needle moves. */
interface Face { max: number; step: number; small: number; label: (v: number) => string; zones: [number, number, string][]; name: string }
const FROM = Math.PI * 0.86, SWEEP = Math.PI * 1.28;
class Dial {
  readonly pane: Pane; private face: HTMLCanvasElement | null = null; private at = 0;
  constructor(id: string) { this.pane = new Pane($(id) as HTMLCanvasElement); }
  size(): void { this.pane.size(); this.face = null; }
  private angle(v: number, f: Face): number { return FROM + SWEEP * clamp(v / f.max, 0, 1.02); }
  private paint(f: Face): HTMLCanvasElement {
    const { w, h } = this.pane, k = Math.min(3, devicePixelRatio || 1), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d')!; g.setTransform(k, 0, 0, k, 0, 0); const x = w / 2, r = w / 2 - 1, y = r + 1, ring = (q: number, fill: string | CanvasGradient) => { g.beginPath(); g.arc(x, y, r * q, 0, 7); g.fillStyle = fill; g.fill(); };
    const rim = g.createLinearGradient(0, 0, w, h); rim.addColorStop(0, '#f2f0ea'); rim.addColorStop(0.28, '#8d8a84'); rim.addColorStop(0.5, '#d9d6cf'); rim.addColorStop(0.72, '#56534e'); rim.addColorStop(1, '#a5a199'); ring(1, rim); ring(0.93, '#0b0b0c');
    const face = g.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r); face.addColorStop(0, '#2b2c2e'); face.addColorStop(1, '#101112'); ring(0.9, face);
    g.lineCap = 'butt'; for (const [a, b, color] of f.zones) { g.beginPath(); g.arc(x, y, r * 0.83, this.angle(a, f), this.angle(b, f)); g.strokeStyle = color; g.lineWidth = r * 0.07; g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e9e5da'; g.strokeStyle = '#e9e5da'; g.font = `600 ${Math.max(9, r * 0.21)}px "Saira Condensed",sans-serif`;
    for (let v = 0; v <= f.max + 1e-6; v += f.small) { const a = this.angle(v, f), big = Math.abs(v / f.step - Math.round(v / f.step)) < 1e-6; g.lineWidth = big ? Math.max(1.4, r * 0.035) : 1; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.87, y + Math.sin(a) * r * 0.87); g.lineTo(x + Math.cos(a) * r * (big ? 0.72 : 0.79), y + Math.sin(a) * r * (big ? 0.72 : 0.79)); g.stroke(); const s = f.label(v); if (big && s) g.fillText(s, x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56); }
    g.fillStyle = 'rgba(233,229,218,.78)'; g.font = `600 ${Math.max(9, r * 0.19)}px "Saira Condensed",sans-serif`; g.fillText(f.name, x, y - r * 0.30); return c;
  }
  draw(v: number, f: Face, dt: number): void {
    const p = this.pane; if (!p.w) return; this.face ??= this.paint(f); this.at += (v - this.at) * (dt ? Math.min(1, dt * 14) : 1); const g = p.clear(), x = p.w / 2, r = p.w / 2 - 1, y = r + 1, a = this.angle(this.at, f); g.drawImage(this.face, 0, 0, p.w, p.h);
    g.save(); g.translate(x, y); g.rotate(a); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 3; g.shadowOffsetY = 2; g.fillStyle = '#e8442a'; g.beginPath(); g.moveTo(-r * 0.16, -r * 0.045); g.lineTo(r * 0.80, -r * 0.012); g.lineTo(r * 0.80, r * 0.012); g.lineTo(-r * 0.16, r * 0.045); g.fill(); g.restore();
    const cap = g.createRadialGradient(x - r * 0.04, y - r * 0.05, 0, x, y, r * 0.13); cap.addColorStop(0, '#77746e'); cap.addColorStop(1, '#17171a'); g.fillStyle = cap; g.beginPath(); g.arc(x, y, r * 0.12, 0, 7); g.fill();
    const glass = g.createLinearGradient(0, 0, 0, r); glass.addColorStop(0, 'rgba(255,255,255,.20)'); glass.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = glass; g.beginPath(); g.arc(x, y, r * 0.88, Math.PI * 1.08, Math.PI * 1.92); g.quadraticCurveTo(x, y - r * 0.38, x + Math.cos(Math.PI * 1.08) * r * 0.88, y + Math.sin(Math.PI * 1.08) * r * 0.88); g.fill();
  }
}
const STRAIN = (name: string): Face => ({ max: 1.3, step: 9, small: 0.13, label: () => '', zones: [[0, EASY, GREEN], [EASY, STOP, SUN], [STOP, 1.3, RED]], name });

export class Hud {
  private readonly dials = [new Dial('frontdial'), new Dial('reardial')]; private readonly faces = [STRAIN('FRONT'), STRAIN('REAR')]; private readonly revs = new Dial('revs'); private readonly strip = new Pane($('strip') as HTMLCanvasElement); private turns: Face | null = null; private turnsOf = '';
  private profile: number[] = []; private profileOf: unknown = null; private toastLeft = 0; private bigLeft = 0; private slow = 0;
  /** The game on the screen, whether its truck is in reverse, seconds the pedals stay lit after their names changed, and whether this game has said what reverse does. */
  private of: Game | null = null; private back = false; private lit = 0; private told = false;

  resize(): void { for (const p of [...this.dials, this.revs, this.strip]) p.size(); }
  toast(text: string, bad = false, seconds = bad ? 2.6 : 1.8): void { const t = $('toast'); t.textContent = text; t.classList.toggle('bad', bad); t.hidden = false; this.toastLeft = seconds; }
  big(text: string, seconds: number): void { $('big').textContent = text; this.bigLeft = seconds; }
  private put(id: string, text: string): void { const e = $(id); if (e.textContent !== text) e.textContent = text; }

  update(G: Game, dt: number, all = false): void {
    if (this.toastLeft > 0 && (this.toastLeft -= dt) <= 0) $('toast').hidden = true; if (this.bigLeft > 0 && (this.bigLeft -= dt) <= 0) this.put('big', ''); if (this.lit > 0) this.lit -= dt;
    const t = G.truck, max = Math.ceil((G.sp.redline + 400) / 1000) * 1000; if (!this.turns || this.turnsOf !== G.sp.id) { this.turnsOf = G.sp.id; this.turns = { max, step: 1000, small: 500, label: v => String(Math.round(v / 1000)), zones: [[G.sp.redline, max, RED]], name: '' }; this.revs.size(); }
    this.dials.forEach((d, a) => d.draw(t.strain[a], this.faces[a], dt)); this.revs.draw(t.rpm, this.turns, dt); this.slow -= dt; if (this.slow > 0 && !all) return; this.slow = 0.09; this.words(G); this.course(G);
  }

  private words(G: Game): void {
    const t = G.truck, P = G.sp, kmh = Math.abs(t.v) * 3.6, worst = Math.max(...t.strain), verdict = t.broken[0] || t.broken[1] ? 'Snapped' : worst > STOP ? 'Stop' : worst > EASY ? 'Easy' : 'Go';
    this.put('count', G.trail ? `${G.passed}/${G.ground.course.obs.length}` : `${Math.min(G.passed, CHECKPOINTS.length)}/${CHECKPOINTS.length}`); this.put('time', clock(G.time)); this.put('kmh', kmh < 9.5 ? kmh.toFixed(1) : String(Math.round(kmh)));
    this.put('verdict', verdict === 'Go' ? '' : verdict); $('verdict').style.color = verdict === 'Go' ? GREEN : verdict === 'Easy' ? SUN : '#ff7a52';
    for (const [id, k] of [['hf', 0], ['hr', 1]] as [string, number][]) { this.put(id, percent(t.health[k])); $(id).style.color = t.health[k] < 0.4 ? '#ff7a52' : t.health[k] < 0.75 ? SUN : CREAM; }
    const back = t.dir < 0; if (this.of !== G) { this.of = G; this.back = back; this.lit = 0; this.told = false; } else if (this.back !== back) { this.back = back; this.lit = LIT; }
    if (back && t.v < -0.6 && !this.told) { this.told = true; this.toast('Reverse. Gas brakes now.'); } // slower than that, gas still drives off forwards: see `dir` in truck.rs
    $('touch').classList.toggle('lit', this.lit > 0); this.put('left', back ? 'Reverse' : 'Brake'); this.put('right', back ? 'Brake' : 'Gas'); // backwards the physics swaps the two
    this.put('gear', back ? 'R' : P.belt ? t.low ? 'L' : 'H' : String(t.gear)); this.put('gmode', P.belt ? 'belt' : G.manual ? 'hand' : 'auto');
    this.put('unit', t.oil > 112 ? `${P.belt ? 'belt' : P.clutch ? 'clutch' : 'oil'} ${Math.round(t.oil)}°` : 'km/h'); $('unit').className = t.oil > 128 ? 'hot' : t.oil > 112 ? 'warm' : '';
    const box = $('modes'), now = t.nextRange ?? t.range; for (const b of box.querySelectorAll<HTMLElement>('[data-m]')) { const m = b.dataset.m as '2H'; b.hidden = !P.modes.includes(m); const name = stop(P.modes, m); if (b.textContent !== name) b.textContent = name; b.setAttribute('aria-pressed', String(now === m)); } box.style.setProperty('--at', String(P.modes.indexOf(now))); box.classList.toggle('busy', t.changing > 0);
    this.put('lockv', G.lockName); $('lock').setAttribute('aria-pressed', String(G.locks > 0)); $('lock').hidden = !G.lockSteps() && !G.locks; this.put('psiv', String(Math.round(t.psi))); $('psi').setAttribute('aria-pressed', String(t.psi < P.tyre.road - 0.5)); this.put('crawlv', G.crawl ? ['1.6', '2.9', '4.7'][G.crawl - 1] : 'Off'); $('crawl').setAttribute('aria-pressed', String(G.crawl > 0)); $('auto').setAttribute('aria-pressed', String(G.manual)); $('gears').classList.toggle('auto', !G.manual); $('crawl').classList.toggle('idle', !t.low); $('crawl').hidden = !P.modes.includes('4L');
    const s = G.sign, el = $('sign'), on = !!s && s.distance < 55 && G.phase === 'drive'; el.hidden = !on; if (s && on) { this.put('need', s.need); this.put('sname', s.name); this.put('shint', s.hint); el.classList.toggle('low', !s.enough); el.classList.toggle('near', s.distance < 6); }
    const r = $('rescue'); r.hidden = !G.help || G.phase !== 'drive'; this.put('rescue', G.trail ? 'Winch' : 'Back on the road');
  }

  /** The whole course: truck, obstacles or checkpoints, and which ones cost axle health. */
  private course(G: Game): void {
    const p = this.strip, g = p.clear(), c = G.ground.course, n = 90, pad = 9; if (!p.w) return; if (this.profileOf !== c) { this.profileOf = c; this.profile = Array.from({ length: n + 1 }, (_, i) => c.base(c.START + (c.FINISH - c.START) * i / n)); }
    const lo = Math.min(...this.profile), hi = Math.max(...this.profile), x = (s: number) => pad + (p.w - 2 * pad) * clamp((s - c.START) / (c.FINISH - c.START), 0, 1), y = (s: number) => { const q = clamp((s - c.START) / (c.FINISH - c.START), 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), h = this.profile[i] + (this.profile[i + 1] - this.profile[i]) * (q - i); return p.h - 9 - (h - lo) / (hi - lo) * (p.h - 18); };
    const line = (from: number, to: number, color: string, w: number) => { g.strokeStyle = color; g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= n; i++) { const s = from + (to - from) * i / n; g[i ? 'lineTo' : 'moveTo'](x(s), y(s)); } g.stroke(); };
    line(c.START, c.FINISH, 'rgba(12,30,18,.75)', 7); line(c.START, c.FINISH, CREAM, 2.5); if (G.truck.s > c.START + 1) line(c.START, Math.min(c.FINISH, G.truck.s), SUN, 3);
    (G.trail ? c.obs.map(o => o.s) : CHECKPOINTS).forEach((s, i) => { const done = i < G.passed, cost = G.costs[i] ?? 0; g.fillStyle = done ? cost > 0.005 ? RED : '#b9d98f' : CREAM; g.strokeStyle = '#12301f'; g.lineWidth = 1.5; g.beginPath(); g.rect(x(s) - 3.5, y(s) - 3.5, 7, 7); g.fill(); g.stroke(); }); g.fillStyle = SUN; g.strokeStyle = '#12301f'; g.lineWidth = 2; g.beginPath(); g.arc(x(G.truck.s), y(G.truck.s), 6.5, 0, 7); g.fill(); g.stroke();
  }
}
