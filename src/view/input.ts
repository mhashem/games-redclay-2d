// Hands on the controls: keys and touch. Pedals are proportional: the higher the thumb, the harder the press.
import { clamp } from '../sim/course2d.js';
import type { Pedals } from '../sim/game';

export interface Actions { range(r: '2H' | '4H' | '4L'): void; locks(): void; tyres(): void; crawl(): void; gear(way: 1 | -1): void; auto(): void; view(): void; winch(): void; pause(): void; sound(): void; first(): void }
const $ = (id: string) => document.getElementById(id)!;

/** The finger whose press was answered: the click that follows it, if one does, is not a second press, also not on what now lies under the finger. */
const answered = { finger: -1, until: 0 };
addEventListener('click', e => { if ((e as PointerEvent).pointerId === answered.finger && e.timeStamp <= answered.until) { e.stopPropagation(); e.preventDefault(); } }, { capture: true });
/** A button of a menu. It acts when the finger lifts: a phone that is busy, just after loading for example, sends no click at all. Mouse and keyboard click as ever. */
export function press(el: HTMLElement, f: () => void): void {
  let finger = -1; el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') finger = e.pointerId; }); el.addEventListener('pointercancel', () => { finger = -1; }); // it scrolls
  el.addEventListener('pointerup', e => { if (e.pointerId !== finger) return; finger = -1; const r = el.getBoundingClientRect(); if ((el as HTMLButtonElement).disabled || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return; answered.finger = e.pointerId; answered.until = e.timeStamp + 1000; f(); });
  el.addEventListener('click', f);
}

/** Which finger holds a pedal (-1: none) and whether it is one on the glass, how hard it presses, and the latest press, kept until it was read once, so a tap shorter than one picture still counts. */
interface Pedal { el: HTMLElement; finger: number; touch: boolean; press: number; tap: number }
const push = (p: Pedal, y: number): void => { const r = p.el.getBoundingClientRect(); p.press = p.tap = clamp((r.bottom - y) / r.height * 1.18 - 0.04, 0.08, 1); p.el.style.setProperty('--p', p.press.toFixed(3)); };
const letGo = (p: Pedal): void => { p.finger = -1; p.press = 0; p.el.style.setProperty('--p', '0'); };

export class Controls {
  private readonly down = new Set<string>(); private readonly tapped = new Set<string>(); private readonly pedals = {} as Record<'gas' | 'brake', Pedal>;
  constructor(act: Actions, private readonly live: () => boolean) {
    const once: Record<string, () => void> = { Digit1: () => act.range('2H'), Digit2: () => act.range('4H'), Digit3: () => act.range('4L'), KeyL: act.locks, KeyT: act.tyres, KeyX: act.crawl, KeyQ: () => act.gear(-1), KeyE: () => act.gear(1), KeyG: act.auto, KeyC: act.view, KeyR: act.winch };
    addEventListener('keydown', e => {
      act.first(); if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'KeyP' || e.code === 'Escape') return act.pause(); if (e.code === 'KeyM') return act.sound();
      if (!live()) return; if (/^(Arrow|Space)/.test(e.code)) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); } this.down.add(e.code); this.tapped.add(e.code); once[e.code]?.();
    });
    addEventListener('keyup', e => this.down.delete(e.code)); for (const n of ['blur', 'pagehide']) addEventListener(n, () => this.release()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });
    addEventListener('pointerdown', e => { act.first(); if (e.pointerType === 'touch') document.documentElement.classList.add('touch'); }, { capture: true });
    for (const n of ['pointerup', 'touchend', 'click']) addEventListener(n, () => act.first(), { capture: true }); // some phones only allow sound from these
    if (matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
    this.pedal('pg', 'gas'); this.pedal('pb', 'brake');
    for (const n of ['touchstart', 'touchend', 'touchcancel'] as const) addEventListener(n, e => this.count(e.touches), { capture: true, passive: true });
    for (const b of document.querySelectorAll<HTMLElement>('#modes [data-m]')) this.button(b, () => act.range(b.dataset.m as '2H'));
    // Levers can also be pulled: the range lever goes to the stop where the thumb lets go, the gear lever flicks up or down
    this.lever('modes', (_, y) => { for (const b of document.querySelectorAll<HTMLElement>('#modes [data-m]:not([hidden])')) { const r = b.getBoundingClientRect(); if (y < r.bottom || b.dataset.m === '4L') { act.range(b.dataset.m as '2H'); return; } } });
    this.lever('gears', d => { if (Math.abs(d) > 22) act.gear(d < 0 ? 1 : -1); });
    for (const [id, f] of [['lock', act.locks], ['psi', act.tyres], ['crawl', act.crawl], ['auto', act.auto], ['gdn', () => act.gear(-1)], ['gup', () => act.gear(1)], ['cam', act.view], ['mute', act.sound], ['pause', act.pause], ['rescue', act.winch]] as [string, () => void][]) this.button($(id), f);
    // Phones answer a long press, a double tap or a swipe from the edge with a menu, a magnifier or the page before; not on the controls of the game
    for (const b of document.querySelectorAll('#hud button')) b.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());
  }
  /** A button. Browsers send no click for a second finger, so a finger or a pen acts when it lifts, whatever the other thumb does. */
  private button(el: HTMLElement, f: () => void): void {
    let finger = -1, until = 0;
    el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') finger = e.pointerId; });
    el.addEventListener('pointerup', e => { if (e.pointerId !== finger) return; finger = -1; if (e.pointerId === this.pulled.id && e.timeStamp <= this.pulled.until && this.pulled.el?.contains(el)) { until = this.pulled.until; this.pulled.id = -1; return; } const r = el.getBoundingClientRect(); if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return; until = e.timeStamp + 700; f(); });
    el.addEventListener('pointercancel', () => { finger = -1; }); el.addEventListener('click', e => { const own = this.pulled; if (e.timeStamp > until && !(own.id === (e as PointerEvent).pointerId && e.timeStamp <= own.until && own.el?.contains(el))) f(); });
  }
  /** Pulling a lever by more than 14 pixels (22 for a gear, where a thumb rolls easily); anything shorter stays a tap on one of its stops. */
  private lever(id: string, drop: (moved: number, y: number) => void): void {
    const el = $(id); let finger = -1, from = 0, far = 0;
    el.addEventListener('pointerdown', e => { if (finger >= 0) return; finger = e.pointerId; from = e.clientY; far = 0; });
    addEventListener('pointermove', e => { if (e.pointerId !== finger) return; far = e.clientY - from; if (Math.abs(far) <= (id === 'gears' ? 22 : 14) && !el.classList.contains('held')) return; const r = el.getBoundingClientRect(), way = id === 'gears' ? clamp(far, -26, 26) : clamp(far, -r.height, r.height); el.classList.add('held'); el.style.setProperty('--drag', `${way}px`); });
    const end = (e: PointerEvent) => { if (e.pointerId !== finger) return; finger = -1; const held = el.classList.contains('held'); el.classList.remove('held'); el.style.setProperty('--drag', '0px'); if (held && e.type === 'pointerup') { this.pulled = { id: e.pointerId, until: e.timeStamp + 400, el }; if (this.live()) drop(far, e.clientY); } };
    this.levers.push(() => { finger = -1; el.classList.remove('held'); el.style.setProperty('--drag', '0px'); });
    addEventListener('pointerup', end, { capture: true }); addEventListener('pointercancel', end);
  }
  /** The finger that just pulled a lever: its own release is no tap on the button below it. Other fingers tap as usual. */
  private pulled: { id: number; until: number; el: HTMLElement | null } = { id: -1, until: 0, el: null }; private readonly levers: (() => void)[] = [];
  /** A thumb on a pedal: the higher on it, the harder the press. */
  private pedal(id: string, which: 'gas' | 'brake'): void {
    const el = $(id), pedal: Pedal = { el, finger: -1, touch: false, press: 0, tap: 0 }; this.pedals[which] = pedal;
    el.addEventListener('pointerdown', e => { try { el.setPointerCapture(e.pointerId); } catch { /* the finger already left */ } e.preventDefault(); pedal.finger = e.pointerId; pedal.touch = e.pointerType === 'touch'; push(pedal, e.clientY); });
    el.addEventListener('pointermove', e => {
      if (pedal.finger < 0 && this.live() && el.hasPointerCapture(e.pointerId)) { pedal.finger = e.pointerId; pedal.touch = e.pointerType === 'touch'; } // it went down here and never left
      if (e.pointerId === pedal.finger) push(pedal, e.clientY);
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, e => { if (e.pointerId === pedal.finger) letGo(pedal); });
  }
  /** The browser's list of fingers on the glass has the last word. Some phones swallow the end of a touch when one of their own gestures cuts in; and a thumb that stayed through a pause counts again. */
  private count(fingers: TouchList): void {
    for (const pedal of Object.values(this.pedals)) {
      const finger = [...fingers].filter(f => pedal.el.contains(f.target as Node)).pop();
      if (!finger) { if (pedal.touch) letGo(pedal); } else if (pedal.finger < 0 && this.live()) { pedal.touch = true; push(pedal, finger.clientY); }
    }
  }
  release(): void { for (const letGo of this.levers) letGo(); this.down.clear(); this.tapped.clear(); for (const p of Object.values(this.pedals)) { letGo(p); p.tap = 0; } }

  /** Without Shift the keyboard gives 70% gas in high range on the trail and 42% in low. In the race it gives everything. */
  read(trail: boolean, low: boolean): Pedals {
    const k = (...c: string[]) => c.some(c => this.down.has(c) || this.tapped.has(c)), full = !trail || k('ShiftLeft', 'ShiftRight'); if (!this.live()) return { gas: 0, brake: 0, hand: false };
    const gas = k('ArrowUp', 'KeyW') ? full ? 1 : low ? 0.42 : 0.70 : 0;
    const { gas: g, brake: b } = this.pedals, out = { gas: Math.max(gas, g.press, g.tap), brake: Math.max(k('ArrowDown', 'KeyS') ? 1 : 0, b.press, b.tap), hand: k('Space') }; this.tapped.clear(); g.tap = b.tap = 0; return out;
  }
}
