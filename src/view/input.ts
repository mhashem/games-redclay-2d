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

/** A finger or the mouse on a pedal, and how hard it presses there. `touch` is its name in the browser's list of touches, which is not its name as a pointer; the list gives it a moment after the finger went down. `mouse` is also a pen: not every browser lists that one. */
interface Finger { pointer: number; mouse: boolean; touch?: number | undefined; press: number }
/** `fingers`: oldest first. `tap`: the latest press, kept until it was read once, so a tap shorter than one picture still counts. */
interface PedalButton { el: HTMLElement; fingers: Finger[]; press: number; tap: number }
const show = (p: PedalButton): void => p.el.style.setProperty('--p', p.press.toFixed(3));

export class Controls {
  private readonly down = new Set<string>(); private readonly tapped = new Set<string>(); private readonly pedals = {} as Record<'gas' | 'brake', PedalButton>;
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
    for (const n of ['touchstart', 'touchend', 'touchcancel'] as const) addEventListener(n, e => this.count(e), { capture: true, passive: true });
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
  /** The one place that decides who holds a pedal: the newest finger that is still on it. During a pause nobody does. */
  private settle(p: PedalButton): void { p.press = this.live() ? p.fingers.at(-1)?.press ?? 0 : 0; p.tap = p.press || p.tap; show(p); }
  private pedal(id: string, which: 'gas' | 'brake'): void {
    const el = $(id), pedal: PedalButton = { el, fingers: [], press: 0, tap: 0 }; this.pedals[which] = pedal;
    const strength = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return clamp((r.bottom - e.clientY) / r.height * 1.18 - 0.04, 0.08, 1); };
    el.addEventListener('pointerdown', e => { try { el.setPointerCapture(e.pointerId); } catch { /* the finger already left */ } e.preventDefault(); const mouse = e.pointerType !== 'touch';
      if (mouse) pedal.fingers = pedal.fingers.filter(f => !f.mouse); // there is only one: its last press is over, reported or not
      pedal.fingers.push({ pointer: e.pointerId, mouse, press: strength(e) }); this.settle(pedal); });
    el.addEventListener('pointermove', e => { for (const f of pedal.fingers) if (f.pointer === e.pointerId) { f.press = strength(e); this.settle(pedal); } });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, e => { pedal.fingers = pedal.fingers.filter(f => f.pointer !== e.pointerId); this.forget(pedal); });
  }
  /** Some phones swallow the end of a touch when one of their own gestures cuts in, so the browser's list of touches has the last word on who is still there. */
  private count(e: TouchEvent): void {
    const begun = e.type === 'touchstart' ? [...e.changedTouches].map(t => t.identifier) : [];
    for (const pedal of Object.values(this.pedals)) {
      for (const f of pedal.fingers) if (begun.includes(f.touch!)) f.touch = undefined; // browsers use a name again: this finger has left
      const unclaimed = [...e.touches].filter(t => pedal.el.contains(t.target as Node)).map(t => t.identifier).filter(t => !pedal.fingers.some(f => f.touch === t));
      for (const f of [...pedal.fingers].reverse()) f.touch ??= unclaimed.pop();
      for (const f of pedal.fingers) if (![...e.touches].some(t => t.identifier === f.touch)) f.touch = undefined;
      this.forget(pedal);
    }
  }
  /** The one place that decides who is still on a pedal: whoever has a name in the list of touches, and the mouse, which needs none. */
  private forget(p: PedalButton): void { p.fingers = p.fingers.filter(f => f.mouse || f.touch !== undefined); this.settle(p); }
  /** Nothing presses any more. The fingers stay known: one that is still there after a pause counts again at the next touch or move. */
  release(): void { for (const letGo of this.levers) letGo(); this.down.clear(); this.tapped.clear(); for (const p of Object.values(this.pedals)) { p.press = p.tap = 0; show(p); } }

  /** Without Shift the keyboard gives 70% gas in high range on the trail and 42% in low. In the race it gives everything. */
  read(trail: boolean, low: boolean): Pedals {
    const k = (...c: string[]) => c.some(c => this.down.has(c) || this.tapped.has(c)), full = !trail || k('ShiftLeft', 'ShiftRight'); if (!this.live()) return { gas: 0, brake: 0, hand: false };
    const gas = k('ArrowUp', 'KeyW') ? full ? 1 : low ? 0.42 : 0.70 : 0;
    const { gas: g, brake: b } = this.pedals, out = { gas: Math.max(gas, g.press, g.tap), brake: Math.max(k('ArrowDown', 'KeyS') ? 1 : 0, b.press, b.tap), hand: k('Space') }; this.tapped.clear(); g.tap = b.tap = 0; return out;
  }
}
