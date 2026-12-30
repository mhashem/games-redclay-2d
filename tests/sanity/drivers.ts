// The players of the sanity check. They run inside the page and have what a person has: the picture's clock, the keys or the pedals, the
// buttons, and the words on the screen. They never touch the simulation, only read the speed, the gauges and the signs.
export type Style = 'careful' | 'learner' | 'rush' | 'fiddler';
export interface Report { end: string; seconds: number; at: number; stars: number; medal: number; tows: number; passed: number; health: number[]; faults: string[]; said: string[]; longestStuck: number; where: string[] }

/** Set up the page's clock, the hands and the notebook. Runs once after the player pressed Drive. */
export function sitDown(playerSource: string): void {
  const w = window as any, game = () => w.redclay.game; w.__manual = true;
  const S: any = w.S = { now: performance.now() + 50, keys: new Set<string>(), faults: [] as string[], where: [] as string[], said: [] as string[], toast: '', memory: { gas: 0, still: 0, back: 0 }, player: new Function(`return ${playerSource}`)(), wait: 0, seen: [] as number[], press: false, winch: 0, advice: '', at: -1, back: 0, stuck: 0, longestStuck: 0, last: 0, lost: 0, off: 0, soft: false, duty: 0, on: false, frames: 0, todo: 0 };
  S.fault = (text: string) => { if (S.faults.length < 20) S.faults.push(`${game().time.toFixed(1)} s, ${game().truck.s.toFixed(0)} m: ${text}`); };
  S.key = (code: string, on: boolean) => { if (on === S.keys.has(code)) return; if (on) S.keys.add(code); else S.keys.delete(code); dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true })); };
  /** What a finger or the mouse meets at that place. Something in front of the button, or a button that lets the finger through, is a fault. */
  S.under = (el: HTMLElement, x: number, y: number) => { const hit = document.elementFromPoint(x, y); if (hit && el.contains(hit)) return hit; S.fault(`#${el.id || el.textContent} cannot be pressed`); return null; };
  S.thumb = (id: string, v: number) => { const el = document.getElementById(id)!, r = el.getBoundingClientRect(), down = S.keys.has(id), X = r.left + r.width / 2, Y = r.bottom - (v + 0.04) / 1.18 * r.height, send = (type: string) => (type === 'pointerdown' ? S.under(el, X, Y) : el)?.dispatchEvent(new PointerEvent(type, { pointerId: id === 'pg' ? 11 : 12, clientX: X, clientY: Y, bubbles: true, pointerType: 'mouse' })); if (v > 0.02) { if (down) send('pointermove'); else { S.keys.add(id); send('pointerdown'); } } else if (down) { S.keys.delete(id); send('pointerup'); } };
  S.tap = (selector: string) => { const e = document.querySelector<HTMLElement>(selector); const r = e?.getBoundingClientRect(); if (e && r?.width && S.under(e, r.left + r.width / 2, r.top + r.height / 2)) e.click(); };
}

/** Drive for `frames` pictures of 1/60 s. Returns true once the result card is up, or when there is no point in going on. */
export function driveOn({ style, touch, frames, limit }: { style: Style; touch: boolean; frames: number; limit: number }): boolean {
  const w = window as any, S = w.S, scene = w.redclay.scene, paint = scene.app.render; scene.app.render = () => { }; let over = false;
  for (let i = 0; i < frames && !over; i++) {
    const g = w.redclay.game, t = g.truck, o = g.trail ? g.ground.course.obs[g.passed] : null, sign = g.sign, near = !!o && t.s > o.s - o.half - 14; S.wait -= 1 / 60; S.frames++;
    /** Gas 0 to 1 and brake. The keyboard knows 42% in 4L, 70% in high range and, with Shift, all of it. */
    const feet = (gas: number, brake: number) => { if (touch) { S.thumb('pg', gas); S.thumb('pb', brake); return; } const step = t.low ? 0.42 : g.trail ? 0.70 : 1; S.duty = Math.max(-1, Math.min(1, S.duty + gas - (S.on ? gas > step + 0.05 ? 1 : step : 0))); S.on = gas > 0.02 && (gas > 0.95 || (S.duty > 0.3 ? true : S.duty < -0.3 ? false : S.on)); S.key('ArrowUp', S.on); S.key('ShiftLeft', S.on && gas > step + 0.05); S.key('ArrowDown', brake > 0.15); };
    const lever = (r: string) => { if (S.wait <= 0 && (t.nextRange ?? t.range) !== r) { S.wait = 1; S.tap(`#modes [data-m="${r}"]`); } };
    if (w.redclay.screen === 'play' && g.phase === 'drive') {
      if (g.help) { S.winch += 1 / 60; if (S.winch > (style === 'rush' ? 0.6 : 2)) { S.where.push(`${o?.kind ?? 'race'} ${t.s.toFixed(0)} m in ${t.range} at ${t.psi.toFixed(0)} psi after ${S.stuck.toFixed(0)} s`); S.tap('#rescue'); S.winch = 0; } } else S.winch = 0;
      if (style === 'rush') feet(1, 0);
      else if (style === 'careful') {
        if (g.trail && !S.soft && g.time > 0.5) { S.soft = true; S.tap('#psi'); S.tap('#psi'); }
        // the careful player of the unit tests decides; its hand on the lever becomes a press of the button
        let wish = ''; g.setRange = (r: string) => { wish = r; return true; }; const p = S.player(g, S.memory); delete g.setRange; if (wish) lever(wish); feet(p.gas, p.brake);
      } else { // a learner: reacts late, changes range when the sign turns red, follows the advice after a winch until the obstacle is behind
        if (S.at !== g.passed) { S.at = g.passed; S.advice = ''; } const brave = /run-up|harder|faster/.test(S.advice), want = !g.trail ? 17 : near ? brave ? 7 : 3 : 9; S.seen.push(t.v); const v = S.seen.length > 15 ? S.seen.shift() : t.v; S.press = v < want * 0.9 ? true : v > want * 1.05 ? false : S.press; let brake = v > want * 1.6 ? 0.6 : 0;
        if (sign && !sign.enough && sign.distance < 25) { if (sign.need === '4L' && Math.abs(t.v) > 2.2) brake = sign.distance < 16 ? 0.7 : brake; else lever(sign.need); }
        if (S.back > 0) { S.back -= 1 / 60; feet(0, S.back > 0.2 ? 0.5 : 0); }
        else { S.dig = S.press && t.v < 0.4 ? (S.dig ?? 0) + 1 / 60 : 0; const gas = brake ? 0 : !S.press ? 0 : brave && near || S.dig > 1.5 ? 1 : near ? 0.5 : 0.6; if (touch) feet(gas, brake); else { S.key('ArrowUp', gas > 0); S.key('ShiftLeft', gas === 1); S.key('ArrowDown', brake > 0.15); } } // whoever does not move presses harder
        if (style === 'fiddler' && S.frames % 420 === 0) { const all = ['#cam', '#mute', '#auto', '#gup', '#gdn', '#auto', '#psi', '#pause', '#crawl', '#cam', '#mute']; S.tap(all[S.todo++ % all.length]); }
      }
    } else if (w.redclay.screen === 'pause') { S.keys.clear(); /* the game lets go of every pedal, and so does the player */ if (S.wait <= 0) { S.wait = 1; S.tap('#pgo'); } }

    // The page draws and moves on by 1/60 s
    S.now += 1000 / 60; const queue = w.__queue.splice(0); for (const f of queue) f(S.now);

    // What anybody would notice
    if (w.redclay.game.help && !S.offered) { const g = w.redclay.game; S.where.push(`offered at ${g.truck.s.toFixed(1)} m, pitch ${(g.truck.pitch * 57.3).toFixed(0)}, ${g.truck.range}, stuck ${S.stuck.toFixed(1)} s [${g.stuck.toFixed(1)} ${g.idle.toFixed(1)} ${g.barren.toFixed(1)}] gas ${g.truck.gas.toFixed(2)} brake ${g.truck.stop.toFixed(2)}`); } S.offered = w.redclay.game.help;
    const G = w.redclay.game, T = G.truck, L = scene.lens, x = ((T.s - L.s) * L.zoom + L.cx) / innerWidth, y = (L.cy - (T.y - L.h) * L.zoom) / innerHeight;
    if (![T.s, T.y, T.pitch, T.eng, L.zoom, L.h].every(Number.isFinite)) { S.fault('a number is broken'); over = true; }
    if (T.roll !== 0) { S.fault('leans sideways'); over = true; }
    if (w.redclay.screen === 'play') {
      if (x < 0.05 || x > 0.95 || y < 0 || y > 0.95) { if (++S.off === 3) S.fault(`the truck is off the screen (${x.toFixed(2)}, ${y.toFixed(2)})`); } else S.off = 0;
      if (T.y < G.ground.height(T.s, 0) - 0.5) { S.fault('under the ground'); over = true; }
      if (T.s > S.last + 1 || G.help) { S.last = G.help ? T.s : Math.max(S.last, T.s); S.stuck = 0; } else if (G.phase === 'drive') S.stuck += 1 / 60; if (S.stuck > 20 && S.stuck < 20.02) S.where.push(`waiting at ${T.s.toFixed(1)} m, ${(T.v * 3.6).toFixed(1)} km/h, gas ${T.gas.toFixed(2)}, ${T.range}`); S.longestStuck = Math.max(S.longestStuck, S.stuck);
    }
    const toast = document.getElementById('toast')!, text = toast.hidden ? '' : toast.textContent!; if (text !== S.toast) { S.toast = text; if (text) S.said.push(text); const tip = /^Winched back\. (.+)$/.exec(text)?.[1]; if (tip) { S.advice = tip; S.last = T.s; if (/Let air out/.test(tip)) { S.tap('#psi'); S.tap('#psi'); } if (/Back up/.test(tip)) S.back = 2; const r = /^Try (\w+)/.exec(tip)?.[1]; if (r) { S.wait = 0; lever(r); } } }
    if (w.redclay.screen === 'done') over = true; if (G.time > limit) { S.fault(`still not there after ${limit} s`); over = true; }
  }
  // Drawing every picture would take hours here, so one in 900 is really drawn, and it has to show something
  scene.app.render = paint; scene.app.render(); const c = document.createElement('canvas'); c.width = 64; c.height = 36; const pen = c.getContext('2d', { willReadFrequently: true })!; pen.drawImage(scene.app.canvas, 0, 0, 64, 36); const dots = new Uint32Array(pen.getImageData(0, 0, 64, 36).data.buffer), colours = new Set(dots).size;
  if (colours < 60) S.fault(`the picture is empty (${colours} colours)`); return over;
}

export function report(): Report { const w = window as any, S = w.S, g = w.redclay.game; return { end: w.redclay.screen, seconds: g.time, at: g.truck.s, stars: g.stars, medal: g.medal, tows: g.tows, passed: g.passed, health: g.truck.health, faults: S.faults, said: S.said, longestStuck: S.longestStuck, where: S.where }; }
