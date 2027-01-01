// The phone around the game. In the app this talks to PhonePlugin.java; in a browser the little that a page can do is done, the rest is left out.
interface Native {
  pulse(o: { ms: number; strength: number }): Promise<void>; load(): Promise<{ text: string; buzzes: boolean; test: boolean }>; save(o: { text: string }): Promise<void>;
  awake(o: { on: boolean }): Promise<void>; leave(): Promise<void>; addListener(name: string, f: (o: { hot?: boolean }) => void): unknown;
}
const native = (window as { Capacitor?: { Plugins?: { Phone?: Native } } }).Capacitor?.Plugins?.Phone;

export const phone = {
  /** Can it shake at all, and is this a build for testing? */
  buzzes: !native && 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches, test: false,
  /** What the app kept from last time; empty in a browser, which has its own store. */
  async load(): Promise<string> { if (!native) return ''; const o = await native.load(); this.buzzes = o.buzzes; this.test = o.test; return o.text; },
  save(text: string): void { void native?.save({ text }); },
  /** ms long, strength 0 to 1. A browser only knows on and off, so there a weak push is a short one. */
  pulse(ms: number, strength: number): void { if (native) void native.pulse({ ms, strength }); else if (strength >= 0.35) navigator.vibrate(Math.max(10, Math.round(ms * strength))); },
  awake(on: boolean): void { void native?.awake({ on }); },
  leave(): void { void native?.leave(); },
  onBack(f: () => void): void { native?.addListener('back', f); },
  /** Something else came in front: a call, another app, the lock. */
  onAway(f: () => void): void { native?.addListener('away', f); },
  onHeat(f: (hot: boolean) => void): void { native?.addListener('heat', o => f(!!o.hot)); }
};
