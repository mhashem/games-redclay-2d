// Hands on the controls: keys and touch. Pedals are proportional: the higher the thumb, the harder the press.
import { clamp } from '../sim/course2d.js';
import type { Pedals } from '../sim/game';

export interface Actions { range(r: '2H' | '4H' | '4L'): void; locks(): void; tyres(): void; crawl(): void; gear(way: 1 | -1): void; auto(): void; view(): void; winch(): void; pause(): void; sound(): void; first(): void }
const $ = (id: string) => document.getElementById(id)!;

export class Controls {
  private readonly down = new Set<string>(); private readonly thumb = { gas: 0, brake: 0, steer: 0 };
  /** The latest press, kept until it was read once, so a tap shorter than one picture still counts. */
  private readonly tap = { gas: 0, brake: 0 }; private readonly tapped = new Set<string>();
  constructor(act: Actions, private readonly live: () => boolean) {
    const once: Record<string, () => void> = { Digit1: () => act.range('2H'), Digit2: () => act.range('4H'), Digit3: () => act.range('4L'), KeyL: act.locks, KeyT: act.tyres, KeyX: act.crawl, KeyQ: () => act.gear(-1), KeyE: () => act.gear(1), KeyG: act.auto, KeyC: act.view, KeyR: act.winch };
    addEventListener('keydown', e => {
      act.first(); if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'KeyP' || e.code === 'Escape') return act.pause(); if (e.code === 'KeyM') return act.sound();
      if (!live()) return; if (/^(Arrow|Space)/.test(e.code)) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); } this.down.add(e.code); this.tapped.add(e.code); once[e.code]?.();
    });
    addEventListener('keyup', e => this.down.delete(e.code)); addEventListener('blur', () => this.release());
    addEventListener('pointerdown', e => { act.first(); if (e.pointerType === 'touch') document.documentElement.classList.add('touch'); }, { capture: true });
    for (const n of ['pointerup', 'click']) addEventListener(n, () => act.first(), { capture: true }); // some phones only allow sound from these
    if (matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
    this.pedal('pg', 'gas'); this.pedal('pb', 'brake'); this.arrow('far', -1); this.arrow('nearer', 1);
    for (const b of document.querySelectorAll<HTMLElement>('#modes [data-m]')) this.button(b, () => act.range(b.dataset.m as '2H'));
    // Levers can also be pulled: the range lever goes to the stop where the thumb lets go, the gear lever flicks up or down
    this.lever('modes', (_, y) => { for (const b of document.querySelectorAll<HTMLElement>('#modes [data-m]:not([hidden])')) { const r = b.getBoundingClientRect(); if (y < r.bottom || b.dataset.m === '4L') { act.range(b.dataset.m as '2H'); return; } } });
    this.lever('gears', d => act.gear(d < 0 ? 1 : -1));
    for (const [id, f] of [['lock', act.locks], ['psi', act.tyres], ['crawl', act.crawl], ['auto', act.auto], ['gdn', () => act.gear(-1)], ['gup', () => act.gear(1)], ['cam', act.view], ['mute', act.sound], ['pause', act.pause], ['rescue', act.winch]] as [string, () => void][]) this.button($(id), f);
    addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());
  }
  /** A button. Browsers send no click for a second finger, so touch acts when the finger lifts, whatever the other thumb does. */
  private button(el: HTMLElement, f: () => void): void {
    let finger = -1, until = 0;
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') finger = e.pointerId; });
    el.addEventListener('pointerup', e => { if (e.pointerId !== finger) return; finger = -1; if (e.timeStamp < this.pulled) { until = this.pulled; return; } const r = el.getBoundingClientRect(); if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return; until = e.timeStamp + 700; f(); });
    el.addEventListener('pointercancel', () => { finger = -1; }); el.addEventListener('click', e => { if (e.timeStamp > until && e.timeStamp > this.pulled) f(); });
  }
  /** Pulling a lever by more than 14 pixels; anything shorter stays a tap on one of its stops. */
  private lever(id: string, drop: (moved: number, y: number) => void): void {
    const el = $(id); let finger = -1, from = 0, far = 0;
    el.addEventListener('pointerdown', e => { if (finger >= 0) return; finger = e.pointerId; from = e.clientY; far = 0; });
    addEventListener('pointermove', e => { if (e.pointerId !== finger) return; far = e.clientY - from; if (Math.abs(far) <= 14 && !el.classList.contains('held')) return; const r = el.getBoundingClientRect(), way = id === 'gears' ? clamp(far, -26, 26) : clamp(far, -r.height, r.height); el.classList.add('held'); el.style.setProperty('--drag', `${way}px`); });
    const end = (e: PointerEvent) => { if (e.pointerId !== finger) return; finger = -1; const held = el.classList.contains('held'); el.classList.remove('held'); el.style.setProperty('--drag', '0px'); if (held && e.type === 'pointerup') { this.pulled = e.timeStamp + 400; drop(far, e.clientY); } };
    addEventListener('pointerup', end, { capture: true }); addEventListener('pointercancel', end);
  }
  private pulled = 0;
  private hold(el: HTMLElement, move: (e: PointerEvent) => void, end: () => void): void {
    let id = -1; const stop = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; end(); } };
    el.addEventListener('pointerdown', e => { if (id >= 0) return; id = e.pointerId; try { el.setPointerCapture(id); } catch { /* the finger already left */ } e.preventDefault(); move(e); });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, stop);
  }
  private pedal(id: string, which: 'gas' | 'brake'): void { const el = $(id), set = (v: number) => { this.thumb[which] = v; if (v) this.tap[which] = v; el.style.setProperty('--p', v.toFixed(3)); }; this.hold(el, e => { const r = el.getBoundingClientRect(); set(clamp((r.bottom - e.clientY) / r.height * 1.18 - 0.04, 0.08, 1)); }, () => set(0)); }
  private arrow(id: string, way: number): void { const el = $(id); this.hold(el, () => { this.thumb.steer = way; el.classList.add('on'); }, () => { this.thumb.steer = 0; el.classList.remove('on'); }); }
  release(): void { this.down.clear(); this.tapped.clear(); this.tap.gas = this.tap.brake = 0; this.thumb.gas = this.thumb.brake = this.thumb.steer = 0; for (const p of ['pg', 'pb']) $(p).style.setProperty('--p', '0'); for (const p of ['far', 'nearer']) $(p).classList.remove('on'); }

  /** Without Shift the keyboard gives 70% gas in high range on the trail and 42% in low. In the race it gives everything. */
  read(trail: boolean, low: boolean): Pedals {
    const k = (...c: string[]) => c.some(c => this.down.has(c) || this.tapped.has(c)), full = !trail || k('ShiftLeft', 'ShiftRight'); if (!this.live()) return { gas: 0, brake: 0, steer: 0, hand: false };
    const gas = k('ArrowUp', 'KeyW') ? full ? 1 : low ? 0.42 : 0.70 : 0;
    const out = { gas: Math.max(gas, this.thumb.gas, this.tap.gas), brake: Math.max(k('ArrowDown', 'KeyS') ? 1 : 0, this.thumb.brake, this.tap.brake), steer: clamp((k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0) + this.thumb.steer, -1, 1), hand: k('Space') }; this.tapped.clear(); this.tap.gas = this.tap.brake = 0; return out;
  }
}
