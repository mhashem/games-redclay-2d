// The gauges. They read the simulation and draw it; nothing in here decides anything.
import { CHECKPOINTS, type Game } from '../sim/game';
import { clamp } from '../sim/course2d.js';
import type { View } from './scene';

const $ = (id: string) => document.getElementById(id)!, CREAM = '#fbf0d2', GREEN = '#8fc46a', SUN = '#f3ae24', RED = '#e2562b', DIM = 'rgba(251,240,210,.28)';
export const clock = (t: number): string => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
/** Never rounded up: 74.6% must not look like the 75% that three stars need. */
export const percent = (h: number): string => `${h > 0 ? Math.max(1, Math.floor(h * 100 + 1e-9)) : 0}%`;
export const EASY = 0.72, STOP = 0.95;
const shade = (v: number): string => v > STOP ? RED : v > EASY ? SUN : GREEN;

class Pane {
  readonly g: CanvasRenderingContext2D; w = 0; h = 0;
  constructor(private readonly el: HTMLCanvasElement) { this.g = el.getContext('2d')!; }
  size(): void { const r = this.el.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1); if (!r.width) return; this.w = this.el.offsetWidth; this.h = this.el.offsetHeight; this.el.width = Math.round(this.w * k); this.el.height = Math.round(this.h * k); this.g.setTransform(k, 0, 0, k, 0, 0); }
  clear(): CanvasRenderingContext2D { this.g.clearRect(0, 0, this.w, this.h); return this.g; }
}

export class Hud {
  private readonly axle = new Pane($('axledial') as HTMLCanvasElement); private readonly revs = new Pane($('revs') as HTMLCanvasElement); private readonly rear = new Pane($('rearview') as HTMLCanvasElement); private readonly strip = new Pane($('strip') as HTMLCanvasElement); private readonly slice = new Pane($('slice') as HTMLCanvasElement);
  private readonly shown = [0, 0]; private profile: number[] = []; private profileOf: unknown = null; private toastLeft = 0; private bigLeft = 0; private slow = 0; private rpm = 0;

  resize(): void { for (const p of [this.axle, this.revs, this.rear, this.strip, this.slice]) p.size(); }
  toast(text: string, bad = false): void { const t = $('toast'); t.textContent = text; t.classList.toggle('bad', bad); t.hidden = false; this.toastLeft = bad ? 2.6 : 1.8; }
  big(text: string, seconds: number): void { $('big').textContent = text; this.bigLeft = seconds; }
  private put(id: string, text: string): void { const e = $(id); if (e.textContent !== text) e.textContent = text; }

  update(G: Game, view: View, dt: number, all = false): void {
    if (this.toastLeft > 0 && (this.toastLeft -= dt) <= 0) $('toast').hidden = true; if (this.bigLeft > 0 && (this.bigLeft -= dt) <= 0) this.put('big', '');
    const t = G.truck; for (const a of [0, 1]) this.shown[a] += (Math.min(1.3, t.strain[a]) - this.shown[a]) * Math.min(1, dt * 14); this.rpm += (t.rpm - this.rpm) * Math.min(1, dt * 16);
    this.dials(G); if (view === 'bumper') this.road(G); this.slow -= dt; if (this.slow > 0 && !all) return; this.slow = 0.09; this.words(G); this.course(G);
  }

  private words(G: Game): void {
    const t = G.truck, P = G.sp, kmh = Math.abs(t.v) * 3.6, worst = Math.max(...t.strain), verdict = t.broken[0] || t.broken[1] ? 'Snapped' : worst > STOP ? 'Stop' : worst > EASY ? 'Easy' : 'Go';
    this.put('count', G.trail ? `${G.passed}/${G.ground.course.obs.length}` : `${Math.min(G.passed, CHECKPOINTS.length)}/${CHECKPOINTS.length}`); this.put('time', clock(G.time)); this.put('kmh', kmh < 9.5 ? kmh.toFixed(1) : String(Math.round(kmh)));
    this.put('verdict', verdict); $('verdict').style.color = verdict === 'Go' ? GREEN : verdict === 'Easy' ? SUN : '#ff7a52';
    for (const [id, k] of [['hf', 0], ['hr', 1]] as [string, number][]) { this.put(id, percent(t.health[k])); $(id).style.color = t.health[k] < 0.4 ? '#ff7a52' : t.health[k] < 0.75 ? SUN : CREAM; }
    this.put('gear', t.dir < 0 ? 'R' : String(t.gear)); this.put('gmode', G.manual ? 'manual' : 'auto'); this.put('range', t.changing > 0 && t.nextRange ? `${t.nextRange}…` : t.range); this.put('press', `${Math.round(t.psi)} psi`); this.put('lean', `${Math.round(Math.abs(t.roll) * 57.3)}°`);
    const oil = $('oil'); oil.hidden = t.oil <= 112; if (!oil.hidden) { this.put('oil', `Oil ${Math.round(t.oil)}°C`); oil.classList.toggle('bad', t.oil > 128); }
    for (const b of document.querySelectorAll<HTMLElement>('#modes [data-m]')) { const m = b.dataset.m as '2H'; b.hidden = !P.modes.includes(m); b.setAttribute('aria-pressed', String((t.nextRange ?? t.range) === m)); b.classList.toggle('busy', t.changing > 0 && t.nextRange === m); }
    this.put('lockv', G.lockName); $('lock').setAttribute('aria-pressed', String(G.locks > 0)); this.put('psiv', String(Math.round(t.psi))); $('psi').setAttribute('aria-pressed', String(t.psi < P.tyre.road - 0.5)); this.put('crawlv', G.crawl ? ['1.6', '2.9', '4.7'][G.crawl - 1] : 'Off'); $('crawl').setAttribute('aria-pressed', String(G.crawl > 0)); this.put('auto', G.manual ? 'M' : 'D'); $('auto').setAttribute('aria-pressed', String(G.manual));
    const s = G.sign, el = $('sign'), on = !!s && s.distance < 55 && G.phase === 'drive'; el.hidden = !on; if (s && on) { this.put('need', s.need); this.put('sname', s.name); this.put('shint', s.hint); el.classList.toggle('low', !s.enough); }
    const r = $('rescue'); r.hidden = !G.help || G.phase !== 'drive'; this.put('rescue', G.trail ? 'Winch' : 'Back on the road');
  }

  /** The main dial: a needle for each axle. */
  private dials(G: Game): void {
    if (!this.axle.w) return; const t = G.truck; { const p = this.axle, g = p.clear(), R = Math.min(p.w / 2 - 10, p.h - 10), x = p.w / 2, y = p.h - 3, at = (v: number) => Math.PI * (1 + clamp(v, 0, 1.3) / 1.3); g.lineCap = 'butt'; g.lineWidth = 8;
      for (const [a, b, c] of [[0, EASY, GREEN], [EASY, STOP, SUN], [STOP, 1.3, RED]] as [number, number, string][]) { g.strokeStyle = c; g.beginPath(); g.arc(x, y, R, at(a) + 0.015, at(b) - 0.015); g.stroke(); }
      ([['F', CREAM, 0], ['R', '#9fd0ff', 1]] as [string, string, number][]).forEach(([name, c, k]) => { const a = at(this.shown[k]); g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); g.moveTo(x + Math.cos(a) * R * 0.62, y + Math.sin(a) * R * 0.62); g.lineTo(x + Math.cos(a) * (R + 5), y + Math.sin(a) * (R + 5)); g.stroke(); g.fillStyle = c; g.font = '700 14px "Saira Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x + Math.cos(a) * R * 0.48, y + Math.sin(a) * R * 0.48); }); }
    { const p = this.revs, g = p.clear(), x = p.w / 2, y = p.h / 2, R = p.w / 2 - 5, max = G.sp.redline + 500, at = (v: number) => Math.PI * (0.75 + 1.5 * clamp(v / max, 0, 1)); g.lineWidth = 4; g.strokeStyle = DIM; g.beginPath(); g.arc(x, y, R, at(0), at(max)); g.stroke(); g.strokeStyle = RED; g.beginPath(); g.arc(x, y, R, at(G.sp.redline), at(max)); g.stroke();
      g.strokeStyle = CREAM; g.lineWidth = 1.5; for (let r = 0; r <= max; r += 1000) { const a = at(r); g.beginPath(); g.moveTo(x + Math.cos(a) * (R - 3), y + Math.sin(a) * (R - 3)); g.lineTo(x + Math.cos(a) * (R - 8), y + Math.sin(a) * (R - 8)); g.stroke(); } const a = at(this.rpm); g.strokeStyle = SUN; g.lineWidth = 4; g.beginPath(); g.arc(x, y, R, at(0), a); g.stroke(); g.lineWidth = 3; g.beginPath(); g.moveTo(x + Math.cos(a) * (R - 13), y + Math.sin(a) * (R - 13)); g.lineTo(x + Math.cos(a) * (R + 3), y + Math.sin(a) * (R + 3)); g.stroke(); }
    { // Both axles from behind, tilting as they do in the simulation. Front above, rear below
      const p = this.rear, g = p.clear(), P = G.sp, z = (p.w - 16) / (2 * P.track + 0.3), w = 0.24 * z, h = P.R * 2 * z * 0.72; [0, 1].forEach(a => { const A = t.axles[a], S = a ? P.rear : P.front, y = p.h * (a ? 0.76 : 0.27); g.save(); g.translate(p.w / 2, y); g.rotate(-t.roll); if (!S.ifs) g.rotate(-A.t); g.strokeStyle = shade(t.strain[a]); g.lineWidth = 4; g.beginPath(); if (S.ifs) { for (const e of [-1, 1]) { g.moveTo(0, 0); g.lineTo(e * P.track * z, -(A.d + e * P.track * A.t) * z); } } else { g.moveTo(-P.track * z, 0); g.lineTo(P.track * z, 0); } g.stroke(); g.fillStyle = CREAM; g.beginPath(); g.arc(0, 0, 4, 0, 7); g.fill();
        for (const e of [-1, 1]) { const o = t.wheels[a * 2 + (e > 0 ? 1 : 0)], dy = S.ifs ? -(A.d + e * P.track * A.t) * z : 0; g.fillStyle = o.on ? CREAM : 'rgba(251,240,210,.35)'; g.fillRect(e * P.track * z - w / 2, dy - h / 2, w, h); } g.restore(); }); }
  }

  /** The whole course: truck, obstacles or checkpoints, and which ones cost axle health. */
  private course(G: Game): void {
    const p = this.strip, g = p.clear(), c = G.ground.course, n = 90, pad = 9; if (!p.w) return; if (this.profileOf !== c) { this.profileOf = c; this.profile = Array.from({ length: n + 1 }, (_, i) => c.base(c.START + (c.FINISH - c.START) * i / n)); }
    const lo = Math.min(...this.profile), hi = Math.max(...this.profile), x = (s: number) => pad + (p.w - 2 * pad) * clamp((s - c.START) / (c.FINISH - c.START), 0, 1), y = (s: number) => { const q = clamp((s - c.START) / (c.FINISH - c.START), 0, 1) * n, i = Math.min(n - 1, Math.floor(q)), h = this.profile[i] + (this.profile[i + 1] - this.profile[i]) * (q - i); return p.h - 9 - (h - lo) / (hi - lo) * (p.h - 18); };
    const line = (from: number, to: number, color: string, w: number) => { g.strokeStyle = color; g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= n; i++) { const s = from + (to - from) * i / n; g[i ? 'lineTo' : 'moveTo'](x(s), y(s)); } g.stroke(); };
    line(c.START, c.FINISH, 'rgba(12,30,18,.75)', 7); line(c.START, c.FINISH, CREAM, 2.5); if (G.truck.s > c.START + 1) line(c.START, Math.min(c.FINISH, G.truck.s), SUN, 3);
    (G.trail ? c.obs.map(o => o.s) : CHECKPOINTS).forEach((s, i) => { const done = i < G.passed, cost = G.costs[i] ?? 0; g.fillStyle = done ? cost > 0.005 ? RED : '#b9d98f' : CREAM; g.strokeStyle = '#12301f'; g.lineWidth = 1.5; g.beginPath(); g.rect(x(s) - 3.5, y(s) - 3.5, 7, 7); g.fill(); g.stroke(); }); g.fillStyle = SUN; g.strokeStyle = '#12301f'; g.lineWidth = 2; g.beginPath(); g.arc(x(G.truck.s), y(G.truck.s), 6.5, 0, 7); g.fill(); g.stroke();
  }

  /** Bumper view: a slice of the road under the front axle, with both tyres on it, and the way the ground lies 1.5 m ahead. */
  private road(G: Game): void {
    if (!this.slice.w) return; const p = this.slice, g = p.clear(), t = G.truck, P = G.sp, gr = G.ground, s = t.s + P.LfS * Math.cos(t.pitch), z = p.w / 4.8, mid = (t.wheels[0].y + t.wheels[1].y) / 2 - P.R, X = (l: number) => p.w / 2 + l * z, Y = (y: number) => p.h * 0.66 - (y - mid) * z; g.save(); g.beginPath(); g.rect(2, 2, p.w - 4, p.h - 4); g.clip();
    const path = (at: number, up: number) => { g.beginPath(); for (let l = -2.5; l <= 2.5; l += 0.06) g[l > -2.5 ? 'lineTo' : 'moveTo'](X(l), Y(gr.height(at, l) - (gr.course.base(at) - gr.course.base(s)) + up)); }; path(s + 1.5, 0); g.strokeStyle = 'rgba(243,174,36,.75)'; g.lineWidth = 2; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]);
    path(s, 0); g.lineTo(X(2.6), p.h); g.lineTo(X(-2.6), p.h); g.closePath(); g.fillStyle = '#a2512f'; g.fill(); g.strokeStyle = '#e8b489'; g.lineWidth = 2; g.stroke(); const w = P.tyre.foot / 1000 * z;
    for (const i of [0, 1]) { const o = t.wheels[i], h = P.R * 2 * z; g.save(); g.translate(X(o.l), Y(o.y)); g.rotate(-(P.front.ifs ? t.roll : t.roll + t.axles[0].t)); g.fillStyle = '#241f1a'; g.strokeStyle = CREAM; g.lineWidth = 1.5; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h - Math.max(0, o.pen) * z, 5); g.fill(); g.stroke(); g.restore(); }
    g.strokeStyle = CREAM; g.lineWidth = 3; g.beginPath(); g.moveTo(X(t.wheels[0].l) + w / 2, Y(t.wheels[0].y)); g.lineTo(X(t.wheels[1].l) - w / 2, Y(t.wheels[1].y)); g.stroke(); g.restore();
  }
}
