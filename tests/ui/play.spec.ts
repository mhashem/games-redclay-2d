import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import type { Game, Pedals } from '../../src/sim/game';
import type { Dust } from '../../src/view/dust';
import type { Lens } from '../../src/view/lens';
import type { Mud } from '../../src/view/mud';
import type { Splash } from '../../src/view/splash';
import { player } from '../player';
import { COVER, note, start, stop } from './lines';

interface Clouds { children: { visible: boolean; alpha: number; x: number; width: number; height: number }[] }
interface Scene { draw: unknown; still?: unknown; thrown: number; bits: { on: boolean; kind: string; s: number; y: number; vy: number; life: number; max: number; sprite: { visible: boolean; width: number; alpha: number } }[]; splash: Splash; view: string; app: { render: () => void }; dust: Dust; behind: Clouds; air: Clouds; rig: { mud: Mud; body: { rotation: number }; wheels: { children: unknown[] }; box: number[] }; lens: Lens }
declare global { interface Window { redclay: { game: Game; screen: string; scene: Scene; cost: { sim: number; draw: number; frames: number } } } }

const OUT = 'test-results'; mkdirSync(OUT, { recursive: true });
const state = (p: Page) => p.evaluate(() => { const g = window.redclay.game, t = g.truck; return { id: g.sp.id, course: g.course, screen: window.redclay.screen, phase: g.phase, s: t.s, v: t.v, roll: t.roll, range: t.range, low: t.low, locks: g.locks, psi: t.psi, crawl: g.crawl, manual: g.manual, gear: t.gear, time: g.time, stars: g.stars, medal: g.medal, tows: g.tows, passed: g.passed }; });
const until = async (p: Page, f: (g: Game) => boolean, timeout = 40_000) => { await p.waitForFunction(`(${f.toString()})(window.redclay.game)`, null, { timeout }); };
/** Every button big enough, every word readable, nothing outside the screen or on top of something else. */
const layout = (p: Page) => p.evaluate(() => {
  const bad: string[] = [], seen = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; }, name = (e: Element) => e.id || e.textContent!.trim().slice(0, 20);
  const buttons = [...document.querySelectorAll('button')].filter(seen), rects = (list: Element[]) => list.map(e => ({ e, r: e.getBoundingClientRect() }));
  for (const { e, r } of rects(buttons)) { if (r.width < 43.5 || r.height < 43.5) bad.push(`${name(e)} is ${r.width.toFixed(0)}x${r.height.toFixed(0)}`); if (!e.closest('#title,#panel') && (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)) bad.push(`${name(e)} is off the screen`); }
  for (const e of document.querySelectorAll('body *')) if (seen(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13) bad.push(`${name(e)} has small text`);
  const boxes = rects([...buttons, ...[...document.querySelectorAll('#clock,#strip,#sign,#dash,#toast,.dial')].filter(seen)].filter(e => !e.closest('#panel') && !e.closest('#title')));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue; if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1) bad.push(`${name(a.e)} lies over ${name(b.e)}`); }
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('the page scrolls sideways'); return bad;
});
/** Drawing without a graphics card is slow, so the tests only draw while they look. */
const drawing = (p: Page, on: boolean) => p.evaluate(on => { const s = window.redclay.scene; s.still ??= s.draw; s.draw = on ? s.still : () => { }; }, on);
/** Is there a real picture on the canvas: many colours, not black. */
/** A picture with the camera at rest: the first drawing gives it four seconds, however fast the computer is. */
const picture = async (p: Page, file: string) => { await p.waitForTimeout(600); await p.evaluate(() => { const s = window.redclay.scene as { draw: unknown; still?: unknown; drawn?: number }, real = s.still as (...a: unknown[]) => void; s.drawn = 0; s.draw = (...a: unknown[]) => { if (s.drawn! < 4) { real.apply(s, s.drawn === 0 ? [4, 0] : a); s.drawn!++; } }; }); await p.waitForFunction(() => (window.redclay.scene as { drawn?: number }).drawn === 4, null, { timeout: 60_000 }); const shot = await p.screenshot({ path: `${OUT}/${file}.png` }); return p.evaluate(async url => { const i = new Image(); i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d')!; g.drawImage(i, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data, set = new Set<number>(); let green = 0, red = 0; for (let k = 0; k < d.length; k += 4) { set.add((d[k] >> 4) << 8 | (d[k + 1] >> 4) << 4 | d[k + 2] >> 4); if (d[k + 1] > d[k] + 8 && d[k + 1] > d[k + 2] + 8) green++; if (d[k] > d[k + 1] + 22) red++; } return { colours: set.size, green: green / 2304, red: red / 2304 }; }, 'data:image/png;base64,' + shot.toString('base64')).finally(() => drawing(p, false)); };
/** A careful player takes over, with the same gas, brake and range lever as anyone, and drives to the end, faster than the clock. */
const autodrive = async (p: Page) => { await p.evaluate(`(() => { const g = window.redclay.game, m = { gas: 0, still: 0, back: 0 }, player = ${player.toString()}; if (g.trail) while (g.truck.psi > g.sp.tyre.trail) g.stepTyres(); let n = 0;
  while (g.phase !== 'done' && n++ < 120 * 900) { g.step(player(g, m)); g.events.splice(0, g.events.length, ...g.events.filter(e => e.type === 'done')); } })()`); };

if (COVER) { test.beforeEach(({ page }) => start(page)); test.afterEach(({ page }) => stop(page)); }
let errors: string[] = [];
test.beforeEach(async ({ page }) => { errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); });
const open = async (page: Page, save?: object) => { if (save) await page.addInitScript(o => { if (!localStorage.getItem('red-clay-run-2d')) localStorage.setItem('red-clay-run-2d', JSON.stringify(o)); }, save); await page.goto('/'); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await drawing(page, false); };

test('a player starts, drives, uses every control, pauses, resumes and finishes the race; the result is kept', async ({ page, isMobile }, info) => {
  await open(page, { course: 'race', truck: 12 }); expect(await layout(page)).toEqual([]); const tap = (s: string) => isMobile ? page.tap(s) : page.click(s), press = async (key: string, button: string) => { if (isMobile) await page.tap(button); else await page.keyboard.press(key); };
  await tap('[data-c=trail]'); await tap('#next'); await expect(page.locator('#tname')).toHaveText('Ridge 2.4T'); await tap('#next'); await tap('#next'); await expect(page.locator('#tname')).toHaveText('Mesa 4.0 Crawler'); await expect(page.locator('#go')).toHaveText('Drive'); await page.waitForFunction(() => window.redclay.game.sp.id === 'mesa');
  const title = await picture(page, `${info.project.name}-title`); expect(title.colours).toBeGreaterThan(60); expect(title.green).toBeGreaterThan(0.08);
  await tap('#go'); await expect(page.locator('#hud')).toBeVisible(); expect((await state(page)).phase).toBe('drive'); await page.waitForTimeout(500); expect(await layout(page)).toEqual([]);

  await test.step('lets air out of the tyres standing still', async () => { const was = (await state(page)).psi; await press('KeyT', '#psi'); await expect.poll(async () => (await state(page)).psi).toBeLessThan(was); await expect(page.locator('#psiv')).toHaveText('21'); });
  await test.step('selects 4L; there is no switch for axle locks in a 2D game', async () => { await press('Digit3', '#modes [data-m="4L"]'); await until(page, g => g.truck.low); await expect(page.locator('#modes [data-m="4L"]')).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('#lock')).toBeHidden(); });
  await test.step('crawls without a pedal, the brake ends it', async () => { await press('KeyX', '#crawl'); await until(page, g => g.crawl === 1 && g.truck.v > 0.3); if (isMobile) await page.tap('#pb'); else await page.keyboard.press('ArrowDown', { delay: 400 }); await until(page, g => g.crawl === 0); });
  await test.step('goes back to 4H and drives with a half pressed pedal', async () => {
    await until(page, g => Math.abs(g.truck.v) < 1.5); await press('Digit2', '#modes [data-m="4H"]'); await until(page, g => !g.truck.low && g.truck.range === '4H'); const from = await state(page);
    if (isMobile) {
      const cdp = await page.context().newCDPSession(page), box = async (s: string) => (await page.locator(s).boundingBox())!, g = await box('#pg'), at = (b: { x: number; y: number; width: number; height: number }, up: number, id: number) => ({ x: b.x + b.width / 2, y: b.y + b.height * (1 - up), id });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(g, 0.5, 1)] }); await until(page, g => g.truck.gas > 0.4 && g.truck.gas < 0.7);
      await until(page, g => g.truck.v > 1.5); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(g, 0.98, 1)] }); await until(page, g => g.truck.gas > 0.9); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else { await page.keyboard.down('ArrowUp'); await until(page, g => g.truck.gas > 0.6 && g.truck.gas < 0.72); await until(page, g => g.truck.v > 1.5); await page.keyboard.down('Shift'); await until(page, g => g.truck.gas > 0.9); for (const k of ['ArrowUp', 'Shift']) await page.keyboard.up(k); }
    expect((await state(page)).s).toBeGreaterThan(from.s); await until(page, g => g.truck.gas < 0.05);
  });
  await test.step('4L is refused at speed, and the game says why', async () => { await page.evaluate(() => { window.redclay.game.truck.vs = 8; window.redclay.game.truck.v = 8; for (const w of window.redclay.game.truck.wheels) w.om = 8 / window.redclay.game.sp.R; }); await press('Digit3', '#modes [data-m="4L"]'); await expect(page.locator('#toast')).toContainText('Slow down'); });
  await test.step('changes gear by hand and back to automatic', async () => { await press('KeyG', '#auto'); await expect(page.locator('#gmode')).toHaveText('hand'); await press('KeyE', '#gup'); await press('KeyG', '#auto'); await expect(page.locator('#gmode')).toHaveText('auto'); });
  await test.step('looks from close by and from further away', async () => { await press('KeyC', '#cam'); await expect(page.locator('#toast')).toHaveText('Close view'); await page.waitForTimeout(300); expect(await layout(page)).toEqual([]); await press('KeyC', '#cam'); await expect(page.locator('#toast')).toHaveText('Wide view'); });
  await test.step('pauses: the clock stops; resumes: it runs on', async () => { await press('KeyP', '#pause'); await expect(page.locator('#phead')).toHaveText('Paused'); expect(await layout(page)).toEqual([]); const a = (await state(page)).time; await page.waitForTimeout(500); expect((await state(page)).time).toBe(a); if (isMobile) await page.tap('#pgo'); else await page.keyboard.press('KeyP'); await until(page, g => g.phase === 'drive'); await expect.poll(async () => (await state(page)).time).toBeGreaterThan(a); });
  // Always photographed at the same place: how far the truck got by now depends on how fast the computer is, and the share of clay in the picture on the place
  await page.evaluate(() => { const g = window.redclay.game; g.truck.place(80); g.step({ gas: 0, brake: 0, hand: true }); });
  const drive = await picture(page, `${info.project.name}-drive`); expect(drive.colours).toBeGreaterThan(60); console.log(info.project.name, 'clay in the picture', drive.red.toFixed(3)); expect(drive.red).toBeGreaterThan(0.05); const cost = await page.evaluate(() => window.redclay.cost); console.log(info.project.name, 'physics', cost.sim.toFixed(2), 'ms for 1/60 s of game, laying out the picture', cost.draw.toFixed(2), 'ms (software drawing)'); expect(cost.sim).toBeLessThan(3);

  await test.step('stuck: the winch appears and pulls the truck back', async () => { await page.evaluate(() => { const g = window.redclay.game; g.help = true; g.truck.broken[0] = true; }); await expect(page.locator('#rescue')).toHaveText('Winch'); expect(await layout(page)).toEqual([]); await press('KeyR', '#rescue'); await until(page, g => g.tows === 1 && !g.truck.broken[0]); await expect(page.locator('#rescue')).toBeHidden(); });
  await test.step('races in Clay to the end and gets a result that is still there tomorrow', async () => {
    await press('KeyP', '#pause'); await tap('#phome'); await tap('[data-c=race]'); await tap('#next'); await expect(page.locator('#tname')).toHaveText('Clay Classic'); await expect(page.locator('#go')).toHaveText('Drive'); await page.waitForFunction(() => window.redclay.game.sp.id === 'clay' && window.redclay.game.course === 'race'); await tap('#go'); expect((await state(page)).phase).toBe('count');
    await until(page, g => g.phase === 'drive'); await autodrive(page); await expect(page.locator('#panel')).toBeVisible(); expect(await layout(page)).toEqual([]); await page.screenshot({ path: `${OUT}/${info.project.name}-result.png` }); const r = await state(page); expect(r.medal).toBeGreaterThan(0); await expect(page.locator('#ptime')).toContainText(':'); await page.reload(); await expect(page.locator('#goal')).toContainText('Best:');
  });
  expect(errors).toEqual([]);
});

test('a careful player finishes the trail in the browser with three stars', async ({ page }, info) => {
  test.skip(!['phone', 'desktop'].includes(info.project.name), 'once by touch size, once on a desktop'); await open(page, { course: 'trail', truck: 0 }); await page.click('#go'); await drawing(page, false); await autodrive(page); await expect(page.locator('#phead')).toHaveText('Clean run'); expect(await state(page)).toMatchObject({ stars: 3, tows: 0, passed: 11 }); expect(await page.locator('#ptime svg.on').count()).toBe(3); await page.screenshot({ path: `${OUT}/${info.project.name}-stars.png` }); expect(await layout(page)).toEqual([]); expect(errors).toEqual([]);
});

test('a player changes range, gears and view with one hand while the other thumb holds the gas', async ({ page, isMobile }, info) => {
  test.skip(!isMobile || info.project.name === 'tablet'); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); const cdp = await page.context().newCDPSession(page), mid = async (s: string, up = 0.5) => { const b = (await page.locator(s).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height * (1 - up) }; };
  const gas = { ...await mid('#pg', 0.3), id: 1 }; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas] }); await until(page, g => g.truck.gas > 0.2);
  const second = async (s: string) => { const p = { ...await mid(s), id: 2 }; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas, p] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [p] }); }; // lifts the second finger only
  await second('#crawl'); await expect(page.locator('#toast')).toContainText('Crawl control'); await second('#auto'); await expect(page.locator('#gmode')).toHaveText('hand'); await second('#modes [data-m="2H"]'); await until(page, g => g.truck.range === '2H'); await second('#cam'); await expect(page.locator('#toast')).toHaveText('Close view'); expect((await page.evaluate(() => window.redclay.game.truck.gas))).toBeGreaterThan(0.2);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await until(page, g => g.truck.gas < 0.05); await page.tap('#auto'); await expect(page.locator('#gmode')).toHaveText('auto');
});

/** Fingers on a phone, by the browser's own touches. `deaf` keeps the ends of touches from the page, as a phone does when one of its own gestures cuts in. */
const fingers = async (page: Page) => {
  await page.addInitScript(() => { for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'touchend', 'touchcancel']) addEventListener(n, e => { if ((window as unknown as { deaf?: boolean }).deaf) e.stopImmediatePropagation(); }, { capture: true }); });
  const cdp = await page.context().newCDPSession(page), send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Finger[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    at: async (s: string, id: number, up = 0.5): Promise<Finger> => { const b = (await page.locator(s).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height * (1 - up), id }; },
    /** All fingers that are on the glass now. */
    down: (...all: Finger[]) => send('touchStart', all), move: (...all: Finger[]) => send('touchMove', all), lift: (...those: Finger[]) => send('touchEnd', those),
    lose: async (...those: Finger[]) => { const deaf = (on: boolean) => page.evaluate(on => { (window as unknown as { deaf: boolean }).deaf = on; }, on); await deaf(true); await send('touchEnd', those); await deaf(false); }
  };
};
interface Finger { x: number; y: number; id: number }
const PEDALS = [['#pg', 'gas'], ['#pb', 'brake']] as const;
/** What the truck is told by the pedals, 120 times a second. Not its own gas and brake: backwards these two change places. */
const listen = (page: Page) => page.evaluate(() => { const g = window.redclay.game as Game & { pedals: Pedals }, was = g.step.bind(g); g.step = p => { g.pedals = { ...p }; was(p); }; });
const pressed = (page: Page, which: 'gas' | 'brake') => expect.poll(() => page.evaluate(w => (window.redclay.game as Game & { pedals?: Pedals }).pedals?.[w], which));
const notPhone = (isMobile: boolean, screen: string) => !isMobile || screen === 'tablet';

test('a player whose phone swallows the lift of a thumb gets the pedal back at the next touch anywhere', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  for (const [pedal, which] of PEDALS) await test.step(which, async () => {
    const thumb = await f.at(pedal, 1); await f.down(thumb); await pressed(page, which).toBeGreaterThan(0.4); await f.lose(thumb); await page.waitForTimeout(300); await pressed(page, which).toBeGreaterThan(0.4);
    const other = await f.at('#view', 2); await f.down(other); await pressed(page, which).toBe(0); await f.lift(other);
  });
});

test('a player with two fingers on one pedal, whose phone swallows the lift of the upper one, presses with the thumb that is still there', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  for (const [pedal, which] of PEDALS) for (const landing of ['one after the other', 'together']) await test.step(`${which}, ${landing}`, async () => {
    const thumb = await f.at(pedal, 1, 0.2), second = await f.at(pedal, 2, 0.95), other = await f.at('#view', 2), moved = await f.at(pedal, 1, 0.4); // the phone uses the name of the lost finger again
    if (landing !== 'together') { await f.down(thumb); await pressed(page, which).toBeCloseTo(0.20, 1); await f.down(second, thumb); } else await f.down(thumb, second); // the list of fingers is in no order of time
    await pressed(page, which).toBe(1); await f.lose(second); await page.waitForTimeout(300); await pressed(page, which).toBe(1);
    await f.down(thumb, other); await pressed(page, which).toBeCloseTo(0.20, 1); await f.move(moved, other); await pressed(page, which).toBeCloseTo(0.43, 1); await f.lift(other); await pressed(page, which).toBeCloseTo(0.43, 1); await f.lift(moved); await pressed(page, which).toBe(0);
  });
});

test('a player whose phone swallows the lift of a thumb frees the pedal by pressing it once more, with a thumb or with a pen', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  // Here the phone says nothing at all about fingers on the glass: only the new press itself can free the pedal
  const send = (pointerType: string, s: string, type: string, pointerId: number, up: number) => page.evaluate(([pointerType, s, type, pointerId, up]) => { const el = document.querySelector(s)!, r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, pointerType, clientX: r.left + r.width / 2, clientY: r.bottom - r.height * up })); }, [pointerType, s, type, pointerId, up] as const);
  for (const [pedal, which] of PEDALS) for (const by of ['touch', 'pen']) await test.step(`${which}, ${by}`, async () => {
    await send(by, pedal, 'pointerdown', 41, 0.4); await pressed(page, which).toBeCloseTo(0.43, 1); await send(by, pedal, 'pointerdown', 42, 0.8); await pressed(page, which).toBeCloseTo(0.90, 1); await send(by, pedal, 'pointerup', 42, 0.8); await pressed(page, which).toBe(0);
  });
});

test('a player whose phone swallows the lift of a thumb has the same pedal under the next thumb at once, wherever that one presses and moves', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  for (const [pedal, which] of PEDALS) await test.step(which, async () => {
    const lost = await f.at(pedal, 1, 0.2), next = await f.at(pedal, 1, 0.8), moved = await f.at(pedal, 1, 0.4); await f.down(lost); await pressed(page, which).toBeCloseTo(0.20, 1); await f.lose(lost);
    await f.down(next); await pressed(page, which).toBeCloseTo(0.90, 1); await f.move(moved); await pressed(page, which).toBeCloseTo(0.48, 1); await f.lift(moved); await pressed(page, which).toBe(0);
  });
});

test('a player who holds a pedal with the mouse keeps it while a finger touches the screen elsewhere, and has it back when a finger on the same pedal lifts', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  for (const [pedal, which] of PEDALS) await test.step(which, async () => {
    const at = await f.at(pedal, 1), other = await f.at('#view', 2); await page.mouse.move(at.x, at.y); await page.mouse.down(); await pressed(page, which).toBeCloseTo(0.55, 1);
    await f.down(other); await page.waitForTimeout(300); await pressed(page, which).toBeCloseTo(0.55, 1); await f.lift(other); await page.waitForTimeout(300); await pressed(page, which).toBeCloseTo(0.55, 1);
    const finger = await f.at(pedal, 2, 0.8), moved = await f.at(pedal, 1, 0.3); await f.down(finger); await pressed(page, which).toBeCloseTo(0.90, 1); await f.lift(finger); await pressed(page, which).toBeCloseTo(0.55, 1);
    await page.mouse.move(moved.x, moved.y); await pressed(page, which).toBeCloseTo(0.32, 1); await page.mouse.up(); await pressed(page, which).toBe(0);
  });
});

test('a player pauses with a thumb on a pedal and drives on: a thumb that stayed counts at once, and one that left and comes back counts from its first press', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  for (const [pedal, which] of PEDALS) await test.step(which, async () => {
    const thumb = await f.at(pedal, 1), tap = async (s: string) => { const other = await f.at(s, 2); await f.down(thumb, other); await f.lift(other); }, pause = async () => { await tap('#pause'); await expect(page.locator('#phead')).toHaveText('Paused'); await page.waitForTimeout(200); expect(await page.locator(pedal).evaluate(e => Number(e.style.getPropertyValue('--p'))), 'no pedal is pressed during a pause').toBe(0); await page.evaluate(() => { delete (window.redclay.game as Partial<{ pedals: Pedals }>).pedals; }); };
    await f.down(thumb); await pressed(page, which).toBeCloseTo(0.55); await pause(); await tap('#pgo'); await expect(page.locator('#panel')).toBeHidden(); await pressed(page, which).toBeCloseTo(0.55);
    const higher = await f.at(pedal, 1, 0.8); await f.move(higher); await pressed(page, which).toBeCloseTo(0.90, 1); await f.lift(higher); await pressed(page, which).toBe(0);
    await f.down(thumb); await pressed(page, which).toBeCloseTo(0.55); await pause(); await f.lose(thumb); await page.tap('#pgo'); await expect(page.locator('#panel')).toBeHidden(); await page.waitForTimeout(300); await pressed(page, which).toBe(0);
    await f.down(thumb); await pressed(page, which).toBeCloseTo(0.55); await f.lift(thumb); await pressed(page, which).toBe(0);
  });
});

test('a player pauses with two fingers on one pedal and drives on: the newest still has it, also when the older one moves', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  for (const [pedal, which] of PEDALS) await test.step(which, async () => {
    const thumb = await f.at(pedal, 1, 0.2), newest = await f.at(pedal, 2, 0.8), moved = await f.at(pedal, 1, 0.5), tap = async (s: string) => { const other = await f.at(s, 3); await f.down(thumb, newest, other); await f.lift(other); };
    await f.down(thumb); await f.down(thumb, newest); await pressed(page, which).toBeCloseTo(0.90, 1); await tap('#pause'); await expect(page.locator('#phead')).toHaveText('Paused'); await tap('#pgo'); await expect(page.locator('#panel')).toBeHidden(); await pressed(page, which).toBeCloseTo(0.90, 1);
    await f.move(moved, newest); await page.waitForTimeout(300); await pressed(page, which).toBeCloseTo(0.90, 1); await f.lift(newest); await pressed(page, which).toBeCloseTo(0.60, 1); await f.lift(moved); await pressed(page, which).toBe(0);
  });
});

test('a player with a thumb on each pedal: each presses for itself, a finger on Tyres disturbs neither, and a second finger that brushes a pedal has it only until it lifts', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  for (const [pedal, which, other, second] of [['#pg', 'gas', '#pb', 'brake'], ['#pb', 'brake', '#pg', 'gas']] as const) await test.step(which, async () => {
    const thumb = await f.at(pedal, 1), left = await f.at(other, 2, 0.8), tyres = await f.at('#psi', 3), brush = await f.at(pedal, 4, 0.8), both = async (a: number, b: number) => { for (const [w, v] of [[which, a], [second, b]] as const) { await pressed(page, w).toBeGreaterThanOrEqual(v); await pressed(page, w).toBeLessThanOrEqual(v && v + 0.1); } }; // a pressed pedal tilts, so the same place on it counts a little more
    await f.down(thumb); await f.down(thumb, left); await both(0.54, 0.89); await f.down(thumb, left, tyres); await both(0.54, 0.89); await page.evaluate(() => { document.getElementById('toast')!.textContent = ''; }); await f.lift(tyres); await expect(page.locator('#toast'), 'Tyres answers; a truck that still rolls is told to stop').toContainText(/ psi|tyre pressure/); await both(0.54, 0.89);
    await f.lift(left); await both(0.54, 0); await f.down(thumb, brush); await both(0.89, 0); await f.lift(brush); await both(0.54, 0); await f.lift(thumb); await both(0, 0);
  });
});

test('a player who leaves the page with a thumb on a pedal, also while the truck rolls out behind the finish, leaves no pedal pressed', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'trail', truck: 2 }); await page.tap('#go'); await listen(page);
  await page.evaluate(() => { window.redclay.game.phase = 'done'; }); // behind the finish there is nothing to pause
  for (const [pedal, which] of PEDALS) for (const leave of ['pagehide', 'hidden']) await test.step(`${which}, ${leave}`, async () => {
    const thumb = await f.at(pedal, 1); await f.down(thumb); await pressed(page, which).toBeCloseTo(0.55); await f.lose(thumb);
    await page.evaluate(leave => { if (leave === 'pagehide') dispatchEvent(new Event('pagehide')); else { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } }, leave); await pressed(page, which).toBe(0);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  });
});

test('a player who holds the brake at a standstill reads on the pedals what they do now: Reverse and Brake, and Brake and Gas again once the truck is in a forward gear', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'canyon', truck: 0 }); await page.tap('#go'); const left = page.locator('#pb span'), right = page.locator('#pg span'); await expect(left).toHaveText('Brake'); await expect(right).toHaveText('Gas');
  const thumb = await f.at('#pb', 1, 0.95); await f.down(thumb); await until(page, g => g.truck.v < -2); await expect(left).toHaveText('Reverse'); await expect(right).toHaveText('Brake'); expect(await layout(page)).toEqual([]); await picture(page, `${info.project.name}-reverse`); await f.lift(thumb);
  const other = await f.at('#pg', 1, 0.95); await f.down(other); await until(page, g => g.truck.v > 0.5); await f.lift(other); await expect(left).toHaveText('Brake'); await expect(right).toHaveText('Gas'); expect(errors).toEqual([]);
});

test('a player sees both pedals light up for a moment when their names change, there and back, and not when a new game starts', async ({ page, isMobile }, info) => {
  test.skip(notPhone(isMobile, info.project.name)); const f = await fingers(page); await open(page, { course: 'canyon', truck: 0 }); await page.tap('#go');
  const plates = () => page.evaluate(() => ['pb', 'pg'].map(id => getComputedStyle(document.getElementById(id)!).backgroundImage + getComputedStyle(document.getElementById(id)!).backgroundColor)), steel = await plates();
  const turns = async (on: boolean) => { await page.waitForFunction(([steel, on]) => ['pb', 'pg'].every((id, i) => { const s = getComputedStyle(document.getElementById(id)!); return (s.backgroundImage + s.backgroundColor !== steel[i]) === on; }), [steel, on] as const, { polling: 'raf', timeout: 20_000 }); };
  for (const [pedal, way] of [['#pb', -1], ['#pg', 1], ['#pb', -1]] as const) { const thumb = await f.at(pedal, 1, 0.95), lit = turns(true); await f.down(thumb); await lit; if (way < 0) await page.screenshot({ path: `${OUT}/${info.project.name}-reverse-lit.png` }); await turns(false); await page.waitForFunction(way => window.redclay.game.truck.v * way > 1, way); await f.lift(thumb); }
  await page.tap('#pause'); await page.tap('#pagain'); await expect(page.locator('#pb')).toHaveText('Brake'); expect(await plates()).toEqual(steel);
});

/** How often the game has said that it drives backwards now. */
const heardReverse = (page: Page) => page.evaluate(() => { const w = window as unknown as { heard?: number }; if (w.heard === undefined) { w.heard = 0; new MutationObserver(() => { if (document.getElementById('toast')!.textContent === 'Reverse. Gas brakes now.') w.heard!++; }).observe(document.getElementById('toast')!, { childList: true }); } return w.heard; });
test('a player who backs up for the first time is told once that gas brakes now, not at the second time, and once more in the next game', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name), 'nothing in here depends on the screen'); await open(page, { course: 'canyon', truck: 0 }); await page.click('#go'); expect(await heardReverse(page)).toBe(0);
  const back = async () => { await page.keyboard.down('ArrowDown'); await until(page, g => g.truck.v < -2); await page.waitForTimeout(300); await page.keyboard.up('ArrowDown'); }, forth = async () => { await page.keyboard.down('ArrowUp'); await until(page, g => g.truck.v > 1); await page.keyboard.up('ArrowUp'); };
  await back(); await expect(page.locator('#toast')).toBeVisible(); expect(await layout(page)).toEqual([]); await page.screenshot({ path: `${OUT}/${info.project.name}-reverse-said.png` }); expect(await heardReverse(page)).toBe(1); await forth(); await back(); expect(await heardReverse(page)).toBe(1);
  await page.keyboard.press('KeyP'); await page.click('#pagain'); await back(); expect(await heardReverse(page)).toBe(2); expect(errors).toEqual([]);
});

for (const [name, truck, long] of [['Ridge 2.4T', 0, 120], ['Big Rumble, which backs up faster than any other,', 10, 180]] as const) test(`a player who brakes to a stop in the ${name} and lets go within 0.4 s is not told about reverse; one who holds on is`, async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name), 'nothing in here depends on the screen'); await open(page, { course: 'canyon', truck }); await page.click('#go'); await heardReverse(page); expect(name).toContain(await page.evaluate(() => window.redclay.game.sp.name));
  /** Gas up to 18 km/h, then this much brake until the truck stands and for so many steps of 1/120 s after that, then two seconds without a pedal. */
  const stop = async (brake: number, hold: number) => { await page.evaluate(([brake, hold]) => { const g = window.redclay.game, own = Object.getPrototypeOf(g).step as Game['step'], w = window as unknown as { over: boolean }; let fast = false, still = false, left = hold, after = 240; w.over = false; g.truck.place(1); g.step = () => { fast ||= g.truck.v > 5; still ||= fast && g.truck.v < 0.02; own.call(g, { gas: fast ? 0 : 0.6, brake: fast && (!still || left-- > 0) ? brake : 0, hand: false }); if (left < 0 && after-- < 0) w.over = true; }; }, [brake, hold] as const); await page.waitForFunction(() => (window as unknown as { over: boolean }).over); return heardReverse(page); };
  for (const brake of [1, 0.3]) expect(await stop(brake, 46), `0.38 s at ${brake} brake`).toBe(0); expect(await stop(1, long)).toBe(1);
});

test('a player pulls the levers: the range lever to 4L, the gear lever up', async ({ page }, info) => {
  test.skip(!['in-app-phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'trail', truck: 0 }); await page.click('#go'); const mid = async (s: string) => { const b = (await page.locator(s).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  const [x, y] = await mid('#modes [data-m="4H"]'), [, low] = await mid('#modes [data-m="4L"]'); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, (y + low) / 2); await page.mouse.move(x, low); await page.mouse.up(); await until(page, g => g.truck.range === '4L');
  const [gx, gy] = await mid('#auto'); await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move(gx, gy - 12); await page.evaluate(() => { const g = window.redclay.game as Game & { asked: number[] }, was = g.askGear.bind(g); g.asked = []; g.askGear = w => { g.asked.push(w); was(w); }; });
  await page.mouse.move(gx, gy - 30); await page.mouse.up(); await expect(page.locator('#gmode')).toHaveText('hand'); const asked = () => page.evaluate(() => (window.redclay.game as Game & { asked: number[] }).asked); expect(await asked()).toEqual([1]); await page.click('#psi'); await expect(page.locator('#psiv')).toHaveText('28');
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move(gx, gy + 30); await page.mouse.move(gx, gy + 3); await page.mouse.up(); expect(await asked(), 'a pull taken back changes nothing').toEqual([1]);
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move(gx, gy + 40); await page.mouse.up(); expect(await asked()).toEqual([1, -1]);
});

test('the middle of the screen belongs to the truck: no control or gauge covers it', async ({ page }) => {
  await open(page, { course: 'trail', truck: 1 }); await page.click('#go'); await page.waitForTimeout(300);
  const over = await page.evaluate(() => { const w = innerWidth, h = innerHeight, a = { l: w * 0.26, r: w * 0.67, t: h * 0.30, b: h * 0.66 }; return [...document.querySelectorAll('#hud button, #dash, #sign, #mid, #clock')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < a.r && r.right > a.l && r.top < a.b && r.bottom > a.t; }).map(e => e.id || e.textContent); }); expect(over).toEqual([]);
});

/** Every colour can be reached: inside the screen, not on top of another button or of the truck. Lying, the two arrows stay clear of the truck too. */
const free = (page: Page): Promise<string[]> => page.evaluate(() => { const all = [...document.querySelectorAll('#title button')].map(e => ({ e, r: e.getBoundingClientRect() })), bad: string[] = []; for (const a of all) { if (!a.e.closest('#paints') && !(innerWidth > innerHeight && a.e.closest('#pick'))) continue; if (a.r.left < 0 || a.r.right > innerWidth || a.r.top < 0 || a.r.bottom > innerHeight) bad.push(`${a.e.ariaLabel} is off the screen`); for (const b of all) if (a !== b && Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1) bad.push(`${a.e.ariaLabel} lies over ${b.e.ariaLabel || b.e.id}`); const L = window.redclay.scene.lens as unknown as Record<'s' | 'h' | 'zoom' | 'cx' | 'cy', number>, g = window.redclay.game.truck, B = window.redclay.scene.rig.box, x = (s: number) => (s - L.s) * L.zoom + L.cx, y = (h: number) => L.cy - (h - L.h) * L.zoom; if (a.r.right - 6 > x(g.s + B[0]) && a.r.left + 6 < x(g.s + B[0] + B[2]) && a.r.bottom - 6 > y(g.y + B[1]) && a.r.top + 6 < y(g.wheels[1].y - g.sp.R)) bad.push(`${a.e.ariaLabel} lies over the truck`); } return bad; });
test('a player who saved a game before Clash Monster came keeps truck and colours, picks the new one with roof or cage, and its colour is still there tomorrow', async ({ page, isMobile }, info) => {
  await open(page, { course: 'canyon', truck: 3, paints: [1, 2, 3, 2] }); const tap = (s: string) => isMobile ? page.tap(s) : page.click(s), ready = async (id: string) => { await expect(page.locator('#go')).toHaveText('Drive'); await expect(page.locator('#go')).toBeEnabled(); await page.waitForFunction(id => window.redclay.game.sp.id === id, id); }, chosen = () => page.locator('#paints [aria-pressed=true]').getAttribute('aria-label');
  await expect(page.locator('#tname')).toHaveText('Clay Classic'); expect(await chosen()).toBe('Paint 3'); await tap('#next'); await expect(page.locator('#tname')).toHaveText('Clash Monster'); await ready('clash'); expect(await chosen()).toBe('Paint 1'); expect(await page.locator('#paints button').count()).toBe(8); expect(await layout(page)).toEqual([]); await drawing(page, true); await expect.poll(() => free(page)).toEqual([]); await drawing(page, false); await expect(page.locator('#specs')).toContainText('270 hp'); await expect(page.locator('#specs')).toContainText('35 in');
  const pale = await picture(page, `${info.project.name}-clash`); expect(pale.colours).toBeGreaterThan(60); await tap('#paints button:nth-child(7)'); await ready('clash'); await expect(page.locator('#paints button:nth-child(7)')).toHaveAttribute('aria-pressed', 'true'); await tap('#next'); await expect(page.locator('#tname')).toHaveText('Clash Monster Caged'); await ready('clashcage'); await expect(page.locator('#specs')).toContainText('40 in'); expect(await layout(page)).toEqual([]); await drawing(page, true); await expect.poll(() => free(page)).toEqual([]); await drawing(page, false); await picture(page, `${info.project.name}-clashcage`);
  await page.reload(); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await expect(page.locator('#tname')).toHaveText('Clash Monster Caged'); await tap('#prev'); await expect(page.locator('#tname')).toHaveText('Clash Monster'); expect(await chosen()).toBe('Paint 7'); await tap('#prev'); await expect(page.locator('#tname')).toHaveText('Clay Classic'); expect(await chosen()).toBe('Paint 3'); await tap('#next'); await ready('clash'); await drawing(page, false);
  if (['phone', 'laptop'].includes(info.project.name)) { await tap('#go'); await page.evaluate(() => { const g = window.redclay.game; g.truck.place(g.ground.course.obs[1].s - 3); g.truck.setRange('4L'); }); await until(page, g => g.truck.low); expect(await layout(page)).toEqual([]); await picture(page, `${info.project.name}-clash-canyon`); }
  expect(errors).toEqual([]);
});

test('a player leafs through all thirteen vehicles: each card fits the screen, each is loaded and drawn, and after the last comes the first', async ({ page, isMobile }) => {
  await open(page, { course: 'desert', truck: 0 }); await drawing(page, true); const seen: string[] = []; for (let i = 0; i < 13; i++) {
    await expect(page.locator('#go')).toHaveText('Drive'); await expect(page.locator('#go')).toBeEnabled(); expect(await layout(page), (await state(page)).id).toEqual([]); await expect.poll(() => free(page)).toEqual([]); seen.push((await state(page)).id); const was = seen[i]; if (isMobile) await page.tap('#next'); else await page.click('#next'); await page.waitForFunction(was => window.redclay.game.sp.id !== was, was);
  } expect(new Set(seen).size).toBe(13); expect((await state(page)).id).toBe('ridge'); expect(errors).toEqual([]);
});

/** What the boards beside the road say, from the first to the last. */
const boards = (p: Page) => p.evaluate(() => { interface Thing { text?: string; at?: [number, number]; children: Thing[] } const found: [number, string][] = [], look = (o: Thing, s: number) => { if (o.text) found.push([s, o.text]); for (const q of o.children) look(q, o.at?.[0] ?? s); }; look((window.redclay.scene as unknown as { app: { stage: Thing } }).app.stage, 0); return found.sort((a, b) => a[0] - b[0]).map(f => f[1]); });
test('a player leafs through the vehicles in every land: each board beside the road says what the sign at the top will say to that vehicle', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop'); await open(page, { course: 'trail', truck: 0 });
  for (const land of ['trail', 'desert', 'snow', 'canyon']) { await page.click(`[data-c=${land}]`); for (let i = 0; i < 13; i++) {
    await page.waitForFunction(land => window.redclay.game.course === land, land); const { id, signs } = await page.evaluate(() => { const g = window.redclay.game, signs = g.ground.course.obs.map((_, i) => { g.passed = i; return g.sign!.need; }); g.passed = 0; return { id: g.sp.id, signs }; });
    expect(await boards(page), `${id} in ${land}`).toEqual(signs); await page.click('#next'); await page.waitForFunction(id => window.redclay.game.sp.id !== id, id);
  } } expect(errors).toEqual([]);
});
test('a player without a low range reads the same word on the board and on the sign: Slow at the deep holes, RWD at the ice', async ({ page }, info) => {
  test.skip(!['laptop', 'phone'].includes(info.project.name)); await open(page, { course: 'desert', truck: 8 });
  for (const [land, id, kind, word] of [['desert', 'sandhopper', 'twist', 'Slow'], ['snow', 'dustchaser', 'ice', 'RWD']]) {
    if (land === 'snow') { await page.keyboard.press('Escape'); await page.click('#phome'); await page.click('[data-c=snow]'); } while ((await state(page)).id !== id) { const was = (await state(page)).id; await page.click('#next'); await page.waitForFunction(was => window.redclay.game.sp.id !== was, was); }
    await page.waitForFunction(l => window.redclay.game.course === l, land); await expect(page.locator('#go')).toBeEnabled(); await page.click('#go');
    const at = await page.evaluate(kind => { const g = window.redclay.game, i = g.ground.course.obs.findIndex(o => o.kind === kind), o = g.ground.course.obs[i]; g.passed = i; g.truck.place(o.s - o.half - 7); return i; }, kind); await expect(page.locator('#toast')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('#need')).toHaveText(word); expect((await boards(page))[at]).toBe(word); await picture(page, `${info.project.name}-sign-${id}`); expect(await layout(page)).toEqual([]);
  } expect(errors).toEqual([]);
});

test('a damaged save does no harm: a colour or a truck that does not exist becomes the first one', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop'); await open(page, { course: 'trail', truck: 4, paints: [0, -1, 'red', null, 77] }); await expect(page.locator('#paints [aria-pressed=true]')).toHaveAttribute('aria-label', 'Paint 1'); await page.evaluate(() => localStorage.setItem('red-clay-run-2d', JSON.stringify({ course: 'trail', truck: 5, paints: 7 }))); await page.reload(); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await expect(page.locator('#tname')).toHaveText('Clash Monster Caged'); await expect(page.locator('#paints [aria-pressed=true]')).toHaveAttribute('aria-label', 'Paint 1');
  for (const truck of ['x', -1, 99, 1.5, null]) { await page.evaluate(truck => localStorage.setItem('red-clay-run-2d', JSON.stringify({ course: 'trail', truck })), truck); await page.reload(); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await expect(page.locator('#tname')).toHaveText('Ridge 2.4T'); } expect(errors).toEqual([]);
});

test('what a player picks is what they get: each colour of Clash Monster is that of its picture, and in every vehicle the body that hits is the body that is drawn', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop'); let was = 'clay'; for (let truck = 4; truck < 13; truck++) {
    if (truck === 4) await open(page, { course: 'trail', truck }); else { await page.click('#next'); await page.waitForFunction(was => window.redclay.game.sp.id !== was, was); } was = (await state(page)).id;
    const got = await page.evaluate(async () => {
      const P = window.redclay.game.sp, B = window.redclay.scene.rig.box, load = async (n: string) => { const i = new Image(); i.src = `art/${n}.webp`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height); }, bad: string[] = [], paints = P.paints!.map(p => [1, 3, 5].map(k => (parseInt(p.slice(k, k + 2), 16) / 255) ** 2.2)); let shape!: ImageData; const seen: number[][] = [];
      // bare paint on the rear door, 45 cm behind the middle between the axles and 48 cm above the wheel centres
      shape = await load(`${P.id}-body0`); if (P.id.startsWith('clash')) { for (let i = 0; i < 8; i++) { const d = await load(`${P.id}-body${i}`), u = Math.round(((P.LfS - P.LrS) / 2 - 0.45 - B[0]) / B[2] * d.width), v = Math.round((B[1] - (0.48 + P.axleY - P.cgS)) / B[3] * d.height), s = [0, 0, 0]; for (let y = v - 5; y < v + 5; y++) for (let x = u - 5; x < u + 5; x++) for (let k = 0; k < 3; k++) s[k] += (d.data[(y * d.width + x) * 4 + k] / 255) ** 2.2 / 100; seen.push(s); }
      const mean = (l: number[][], k: number) => l.reduce((a, c) => a + c[k], 0) / l.length, fit = [0, 1, 2].map(k => { const a = mean(paints, k), b = mean(seen, k), m = paints.reduce((q, p, i) => q + (p[k] - a) * (seen[i][k] - b), 0) / paints.reduce((q, p) => q + (p[k] - a) ** 2, 0); return [m, b - m * a]; }); /* paint times light, plus what the lacquer mirrors */ seen.forEach((s, i) => { const off = paints.map(p => Math.hypot(...p.map((c, k) => Math.sqrt(c) - Math.sqrt(Math.max(0, (s[k] - fit[k][1]) / fit[k][0]))))), best = off.indexOf(Math.min(...off)); if (best !== i) bad.push(`paint ${i + 1} looks like paint ${best + 1}`); }); }
      // the upper outline: every corner of the hull above the belt has bodywork close to it
      const solid = (x: number, y: number) => { const u = Math.round((x - B[0]) / B[2] * shape.width), v = Math.round((B[1] - y) / B[3] * shape.height); return u >= 0 && v >= 0 && u < shape.width && v < shape.height && shape.data[(v * shape.width + u) * 4 + 3] > 120; }; for (const [x, y] of P.hull!) { if (y < 0.5) continue; let near = 9; for (let a = -0.12; a <= 0.12; a += 0.01) for (let b = -0.12; b <= 0.12; b += 0.01) if (solid(x + P.back + a, y - P.cgS + b)) near = Math.min(near, Math.hypot(a, b)); if (near > 0.06) bad.push(`nothing is drawn within 6 cm of the corner ${x}, ${y}`); } return bad;
    }); expect(got).toEqual([]);
  }
});

test('a real 2D truck: two wheels, no sideways lean, and the bodywork turns with the nose only', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'trail', truck: 1 }); await page.click('#go');
  const seen = await page.evaluate(() => { const g = window.redclay.game, s = window.redclay.scene, t = g.truck, paint = s.app.render; s.app.render = () => { }; g.truck.place(g.ground.course.obs[1].s - 16); const bad: string[] = []; let nose = 0; for (let i = 0; i < 240; i++) { for (let k = 0; k < 6; k++) g.step({ gas: 1, brake: 0, hand: false }); (s.still as (dt: number) => void).call(s, 0.05); if (t.roll !== 0) bad.push(`leans at ${t.s}`); if (Math.abs(s.rig.body.rotation + t.pitch) > 1e-9) bad.push(`drawn askew at ${t.s}`); nose = Math.max(nose, Math.abs(t.pitch)); } s.app.render = paint; return { bad, nose, wheels: s.rig.wheels.children.length }; });
  expect(seen.bad).toEqual([]); expect(seen.wheels).toBe(2); expect(seen.nose).toBeGreaterThan(0.1); expect(await page.locator('#rear, #slice').count()).toBe(0); expect(errors).toEqual([]);
});

test('a player drives through the bog and gets a muddy truck; the ford washes only what the water reaches', async ({ page }, info) => {
  test.skip(!['in-app-phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'trail', truck: 1, paints: [0, 0, 0, 0] }); await page.click('#go');
  const r = await page.evaluate(() => {
    const g = window.redclay.game, s = window.redclay.scene, t = g.truck, paint = s.app.render, still = s.still as (dt: number) => void; g.step = g.step.bind(g); const go = (n: number, gas: number) => { for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) g.step({ gas, brake: 0, hand: false }); still.call(s, 1 / 30); } }; s.app.render = () => { };
    const sum = () => ({ body: s.rig.mud.amount(-9, 9), low: s.rig.mud.amount(-9, 9, -9, under), high: s.rig.mud.amount(-9, 9, under + 0.15, 9), tyres: Math.max(...s.rig.mud.tread.map(q => Math.max(...q.mud))) }); let under = -0.35;
    const bog = g.ground.course.obs.find(o => o.kind === 'bog')!, ford = g.ground.course.fords[0]; t.place(bog.s - bog.half - 4); go(10, 0); const clean = sum(), before = s.thrown; let air = 0; for (let i = 0; i < 40; i++) { go(5, 0.7); air = Math.max(air, s.bits.filter(b => b.on && b.kind === 'mud').length); } const muddy = sum(), clods = s.thrown - before; s.view = 'close'; still.call(s, 0.5); s.app.render = paint; still.call(s, 0.01); s.app.render = () => { };
    t.place(ford.s - 6); t.setRange('4L'); go(150, 0); let drops = 0; for (let i = 0; i < 52; i++) { go(5, 0.35); drops = Math.max(drops, s.bits.filter(b => b.on && b.kind === 'drop').length); } const washed = sum(); return { clods, air, drops, clean, muddy, washed, at: t.s, ford: ford.s };
  });
  console.log(JSON.stringify(r)); expect(r.clods).toBeGreaterThan(20); expect(r.air, 'clods in the air at once').toBeGreaterThan(12); expect(r.drops).toBeGreaterThan(8); expect(r.clean.body).toBe(0); expect(r.muddy.tyres).toBeGreaterThan(0.5); expect(r.muddy.body).toBeGreaterThan(0.02); expect(r.muddy.low).toBeGreaterThan(r.muddy.high); expect(r.washed.tyres).toBeLessThan(0.2); expect(r.washed.low).toBeLessThan(r.muddy.low * 0.6); expect(r.washed.high).toBeGreaterThan(r.muddy.high * 0.5); expect(errors).toEqual([]);
});

test('a player who jumps the stream sees no drop fly until a tyre touches the water, and then at once', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name));
  await open(page, { course: 'race', truck: 0 }); await page.click('#go'); await until(page, g => g.phase === 'drive');
  await page.evaluate(() => { const g = window.redclay.game; (g as unknown as { real: unknown }).real = g.step.bind(g); g.step = () => { }; });
  const fly = (until: 'over' | 'wet') => page.evaluate(until => {
    const g = window.redclay.game, step = (g as unknown as { real: Game['step'] }).real, t = g.truck, s = window.redclay.scene, draw = s.still ?? s.draw, f = g.ground.course.fords[0]; s.still = draw; s.draw = () => { }; const look = () => (draw as (dt: number) => void).call(s, 1 / 60);
    t.place(g.ground.course.START); step({ gas: 0, brake: 0, hand: false }); const lift = f.level + 0.5 - (t.wheels[0].y - g.sp.R); t.s = f.s - 6; t.y += lift; t.v = t.vs = 20; t.vy = 0.5; for (const w of t.wheels) { w.y += lift; w.om = 20 / g.sp.R; }
    look(); for (const b of s.bits) b.on = false; const from = s.thrown; let air = 0, frames = 0; const wet = () => t.wheels.some(w => w.water);
    while (until === 'over' ? t.s < f.s - 1 : !wet()) { air = Math.max(air, s.thrown - from, s.bits.filter(b => b.on).length); for (let k = 0; k < 2; k++) step({ gas: 0, brake: 0, hand: false }); look(); frames++; }
    return { air, frames, thrown: s.thrown - from, wet: wet(), aground: t.wheels.some(w => w.on) };
  }, until);
  const over = await fly('over'); await page.screenshot({ path: `${OUT}/${info.project.name}-stream-over.png` }); const into = await fly('wet'); await page.screenshot({ path: `${OUT}/${info.project.name}-stream-into.png` }); console.log(info.project.name, 'over the stream', over, 'into it', into);
  expect(over).toMatchObject({ air: 0, thrown: 0, wet: false }); expect(over.frames).toBeGreaterThan(10); expect(into).toMatchObject({ air: 0, wet: true, aground: false }); expect(into.thrown).toBeGreaterThan(20);
  await page.evaluate(() => { const s = window.redclay.scene, paint = s.still as (dt: number) => void, g = window.redclay.game; for (let i = 0; i < 12; i++) { for (let k = 0; k < 1; k++) (g as unknown as { real: Game['step'] }).real({ gas: 0, brake: 0, hand: false }); paint.call(s, 1 / 120); } }); await page.screenshot({ path: `${OUT}/${info.project.name}-stream-after.png` }); expect(errors).toEqual([]);
});
/** Drives through the first water of the course with the camera on, held at `v` m/s or with the gas on the floor, and watches what goes up. Everything in metres and seconds. */
const wade = (page: Page, before: number, v: number, seconds: number, gas: number, over = 0) => page.evaluate(([before, v, seconds, gas, over]) => {
  const g = window.redclay.game, t = g.truck, s = window.redclay.scene, f = g.ground.course.fords[0], paint = s.app.render, draw = s.still as (dt: number) => void, step = ((g as unknown as { real?: Game['step'] }).real ??= g.step.bind(g)), dt = 1 / 60; g.step = () => { }; s.app.render = () => { }; g.phase = 'drive'; t.place(f.s - before); t.setRange(v < 3 ? '4L' : '4H'); t.y += over; for (const w of t.wheels) { w.y += over; w.om = v / g.sp.R; } t.v = t.vs = v;
  const from = s.thrown, out = { thrown: 0, drops: 0, sheets: 0, ripples: 0, fast: 0, wet: 0, vanished: 0, longest: 0, at: 0 }, was = new Map<object, { y: number; vy: number }>();
  for (let k = 0; k < 60 * seconds; k++) {
    for (let q = 0; q < 2; q++) step({ gas: gas || (t.v < v ? 0.4 : 0), brake: !gas && t.v > v + 0.1 ? 0.3 : 0, hand: false }); draw.call(s, dt); out.fast = Math.max(out.fast, t.v); out.wet += Number(t.wheels[1].water); let drops = 0;
    for (const b of s.bits) { const old = was.get(b), floor = Math.max(g.ground.height(b.s), g.ground.water(b.s)); was.delete(b); if (b.on && b.kind !== 'mud') { drops++; was.set(b, { y: b.y, vy: b.vy }); out.longest = Math.max(out.longest, b.max - b.life); } else if (old && !b.on && old.y > floor + 0.12 + 1.5 * Math.abs(old.vy) * dt) out.vanished++; }
    out.drops = Math.max(out.drops, drops); out.sheets = Math.max(out.sheets, s.splash.sheets.filter(p => p.on).length); out.ripples = Math.max(out.ripples, s.splash.rings.filter(r => r.on).length);
  }
  s.app.render = paint; draw.call(s, 0); out.thrown = s.thrown - from; out.at = t.s; return out;
}, [before, v, seconds, gas, over] as const);
test('a player who crosses the ford at the walking pace its board asks for sees ripples and no splash', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'trail', truck: 0 }); await page.click('#go');
  const walk = await wade(page, 16, 2.3, 7, 0); console.log(info.project.name, 'walking through the ford', walk); expect(walk.fast).toBeGreaterThan(2); expect(walk.fast).toBeLessThan(2.9); expect(walk.wet).toBeGreaterThan(100); expect(walk).toMatchObject({ thrown: 0, drops: 0, sheets: 0 }); expect(walk.ripples).toBeGreaterThan(1);
  const rings = await splashed(page, `${info.project.name}-ford-walk`, 'rings'); console.log(info.project.name, 'the ripples in the picture', rings.dots); expect(rings.dots, 'dots of the ripples').toBeGreaterThan(50); expect(errors).toEqual([]);
});

test('a player who races into the stream sees a white sheet and drops go up, and everything is down again within 1.2 s', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'race', truck: 0 }); await page.click('#go');
  const flat = await wade(page, 8, 18, 3, 1), steep = await wade(page, 8, 18, 3, 1, 1.5), fast = await wade(page, 14, 40, 3, 1, 0.5); console.log(info.project.name, 'into the stream at 65 km/h', flat, 'from a jump', steep, 'and at 144', fast);
  for (const o of [flat, steep, fast]) { expect(o.drops).toBeGreaterThan(50); expect(o.sheets).toBeGreaterThan(1); expect(o.longest).toBeLessThanOrEqual(1.2); expect(o.vanished, 'drops that are gone before they have fallen').toBe(0); }
  expect(errors).toEqual([]);
});
/** What the splash, or only one `part` of it, adds to the picture: each dot that looks different without it. `solid`: share of them that are white or the light colour of the water, `grey`: share that is a mix although all dots around it belong to the splash too, so that it is no edge. `high`: how far up it reaches, m above the water. `dry`: dots over the land beside the water. */
const splashed = async (page: Page, file: string, part: 'all' | 'sheets' | 'rings' = 'all') => {
  const show = (on: boolean) => page.evaluate(([on, part]) => {
    const s = window.redclay.scene as unknown as { air: { visible: boolean }; splash: Splash; still: (dt: number) => void; shake: number; hidden?: { on: boolean }[] }; s.shake = 0; /* the camera holds still */ if (part === 'all') s.air.visible = on;
    if (on) for (const o of s.hidden ?? []) o.on = true; else for (const o of s.hidden = [...part === 'rings' ? [] : s.splash.sheets, ...part === 'sheets' ? [] : s.splash.rings].filter(o => o.on)) o.on = false; s.still(0);
  }, [on, part] as const), shots: string[] = [];
  for (const on of [false, true]) { await show(on); const shot = await page.screenshot({ style: 'body *:not(#view, :has(#view)) { visibility: hidden !important }' /* the signs come and go by themselves */, ...on && { path: `${OUT}/${file}.png` } }); shots.push(`data:image/png;base64,${shot.toString('base64')}`); }
  return page.evaluate(async ([shots, part]) => {
    const [a, b] = await Promise.all(shots.map(async url => { const i = new Image(); i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height); }));
    const w = a.width, ground = window.redclay.game.ground, f = ground.course.fords[0], c = window.redclay.scene.lens, line = (up: number) => Math.floor(c.cy - (f.level + up - c.h) * c.zoom), to = Math.min(a.height - 2, line(part === 'rings' ? -0.3 : 0.12)), other = (k: number) => Math.abs(a.data[k] - b.data[k]) + Math.abs(a.data[k + 1] - b.data[k + 1]) + Math.abs(a.data[k + 2] - b.data[k + 2]) > 12;
    const clear = (k: number) => [[255, 255, 255], [0xe4, 0xf3, 0xdf]].some(q => q.every((v, i) => Math.abs(v - b.data[k + i]) < 6)), land = Array.from({ length: w }, (_, x) => ground.height(c.s + (x - c.cx) / c.zoom) > f.level); let dots = 0, solid = 0, grey = 0, dry = 0, top = line(0);
    for (let y = 2; y < to; y++) for (let x = 2; x < w - 2; x++) { const k = (y * w + x) * 4; if (!other(k)) continue; dots++; top = Math.min(top, y); if (land[x - 1] && land[x + 1]) dry++; if (clear(k)) solid++; else { let inside = true; for (let j = -1; j < 2 && inside; j++) for (let i = -1; i < 2; i++) if (!other(k + (j * w + i) * 4) || clear(k + (j * w + i) * 4)) { inside = false; break; } if (inside) grey++; } }
    return { dots, solid: solid / dots, grey: grey / dots, dry, high: (line(0) - top) / c.zoom };
  }, [shots, part] as const);
};
test('a player who lands in the stream sees water in flat, clear colours and no grey smoke', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'race', truck: 0 }); await page.click('#go');
  for (const [when, seconds] of [['early', 0.25], ['full', 0.5]] as const) { await wade(page, 6, 18, seconds, 1); const o = await splashed(page, `${info.project.name}-splash-${when}`); console.log(info.project.name, when, o); expect(o.dots).toBeGreaterThan(300); expect(o.solid).toBeGreaterThan(0.5); expect(o.grey).toBeLessThan(0.02);
    const sheets = await splashed(page, `${info.project.name}-sheet-${when}`, 'sheets'), foam = await splashed(page, `${info.project.name}-foam-${when}`, 'rings'); console.log(info.project.name, when, 'sheets', sheets.dots, 'foam', foam.dots); if (when === 'early') expect(sheets.dots, 'dots of the sheets').toBeGreaterThan(300); /* later they sink back, each at its own time */ expect(foam.dots, 'dots of the foam').toBeGreaterThan(50); }
  expect(await page.evaluate(() => window.redclay.scene.bits.filter(b => b.on && b.sprite.alpha < 1).length)).toBe(0); expect(errors).toEqual([]);
});
test('a player hears the water in the ford also in a truck whose hull stays above it', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await page.addInitScript(() => { const real = AudioContext.prototype.createBiquadFilter; AudioContext.prototype.createBiquadFilter = function () { const f = real.call(this); ((window as unknown as { filters: BiquadFilterNode[] }).filters ??= []).push(f); return f; }; });
  await open(page, { course: 'trail', truck: 10 }); await page.click('#go'); await until(page, g => g.phase === 'drive'); expect((await state(page)).id).toBe('bigrumble');
  /** The sound of the ground goes through a filter that no other sound moves: 520 Hz on dry land, 1500 in water. */
  const pitch = () => page.evaluate(() => Math.max(...(window as unknown as { filters: BiquadFilterNode[] }).filters.filter(f => f.type === 'bandpass' && Math.abs(f.Q.value - 0.6) < 0.01 && Math.abs(f.frequency.value - 850) > 1).map(f => f.frequency.value)));
  await expect.poll(pitch).toBeLessThan(700); await page.evaluate(() => { const g = window.redclay.game; g.truck.place(g.ground.course.fords[0].s); }); await expect.poll(pitch).toBeGreaterThan(1400); expect(await page.evaluate(() => window.redclay.game.truck.wading)).toBe(0); expect(errors).toEqual([]);
});

test('a player crosses each new land in the browser', async ({ page }, info) => {
  const mine = { 'in-app-phone': ['desert', 'snow', 'canyon'], 'phone-upright': ['snow'], tablet: ['canyon'], laptop: ['desert', 'snow', 'canyon'], desktop: ['desert'] }[info.project.name] ?? []; test.skip(!mine.length);
  for (const [i, land] of mine.entries()) {
    if (!i) await open(page, { course: 'trail', truck: 1 }); else { await page.click('#phome'); } await page.click(`[data-c=${land}]`); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await expect(page.locator('#go')).toBeEnabled({ timeout: 60_000 }); await page.waitForFunction(l => window.redclay.game.course === l, land); expect(await layout(page)).toEqual([]);
    await page.click('#go'); await page.evaluate(() => { const g = window.redclay.game; g.truck.place(g.ground.course.obs[2].s - 6); }); const p = await picture(page, `${info.project.name}-${land}`); expect(p.colours).toBeGreaterThan(60); expect(await layout(page)).toEqual([]);
    await page.evaluate(() => { const g = window.redclay.game; g.passed = 0; g.truck.place(g.ground.course.START); }); await autodrive(page); await expect(page.locator('#phead')).toHaveText('Clean run'); expect(await state(page)).toMatchObject({ course: land, stars: 3, passed: 10 });
  }
  expect(errors).toEqual([]);
});

test('a player who changes the truck cannot start the old one by accident', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop'); await page.route('**/art/atlas-body0.webp', async r => { await new Promise(f => setTimeout(f, 1500)); await r.continue(); }); await open(page, { course: 'trail', truck: 0 }); await page.click('#next'); await expect(page.locator('#go')).toBeDisabled(); await expect(page.locator('#go')).toBeEnabled({ timeout: 20_000 }); await page.click('#go'); expect((await state(page)).id).toBe('atlas');
});

test('a land that fails to load after the player chose another one does not disturb the drive', async ({ page }, info) => {
  test.skip(info.project.name !== 'in-app-phone'); await page.route('**/art/desert-road.webp', async r => { await new Promise(f => setTimeout(f, 1500)); await r.abort(); }); await open(page, { course: 'trail', truck: 0 }); await page.click('[data-c=desert]'); await page.click('[data-c=trail]'); await expect(page.locator('#go')).toBeEnabled(); await page.click('#go'); await page.waitForTimeout(2200); const a = (await state(page)).time; await expect.poll(async () => (await state(page)).time).toBeGreaterThan(a + 0.5); expect((await state(page)).course).toBe('trail');
});

test('a player who holds full gas through the stream sees the white sheets stand on the water, never on the dry bank', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'race', truck: 0 }); await page.click('#go');
  await page.evaluate(() => { const g = window.redclay.game, s = window.redclay.scene, paint = s.app.render, step = (g as unknown as { real: Game['step'] }).real = g.step.bind(g), gas = { gas: 1, brake: 0, hand: false }; g.step = () => { }; s.app.render = () => { }; while (g.phase !== 'drive' || g.truck.s < g.ground.course.fords[0].s - 130) step(gas); /* the camera needs some seconds to settle */ while (!g.truck.wheels[1].water) { step(gas); step(gas); (s.still as (dt: number) => void).call(s, 1 / 60); } s.app.render = paint; });
  const v = (await state(page)).v, seen: { high: number; dots: number; dry: number }[] = [];
  for (let i = 1; i <= 10; i++) { await page.evaluate(() => { const g = window.redclay.game, s = window.redclay.scene, paint = s.app.render, step = (g as unknown as { real: Game['step'] }).real; s.app.render = () => { }; for (let k = 0; k < 6; k++) { for (let q = 0; q < 2; q++) step({ gas: 1, brake: 0, hand: false }); (s.still as (dt: number) => void).call(s, 1 / 60); } s.app.render = paint; }); seen.push(await splashed(page, `${info.project.name}-full-gas-${i}`, 'sheets')); }
  console.log(info.project.name, `at ${(v * 3.6).toFixed(0)} km/h, every 0.1 s:`, seen.map(o => `${o.high.toFixed(2)} m high, ${o.dots} dots, ${o.dry} on land`).join('; ')); expect(v).toBeGreaterThan(40); expect(Math.max(...seen.map(o => o.dots)), 'dots of the sheets').toBeGreaterThan(200); expect(Math.max(...seen.map(o => o.dry)), 'dots of them over dry land').toBe(0); expect(errors).toEqual([]);
});

test('the game tells a player what happened: a snapped axle, a checkpoint with the gap to the best run, sound off and on', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'trail', truck: 0, 'race:ridge': { time: 190, stars: 0, tows: 0, medal: 2, splits: [30, 70, 110, 150, 190] } }); await page.click('#go'); await page.click('#mute'); await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'false'); await page.click('#mute'); await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => { const g = window.redclay.game, o = g.ground.course.obs.find(o => o.kind === 'side')!; g.passed = g.ground.course.obs.indexOf(o); for (let run = 0; run < 12 && !g.truck.broken.includes(true); run++) { g.truck.place(o.s - o.half - 14 - run); for (let i = 0; i < 120 * 15 && g.truck.s < o.s + o.half - 3 && !g.truck.broken.includes(true); i++) g.step({ gas: 1, brake: 0, hand: false }); } g.events.splice(0, g.events.length, ...g.events.filter(e => e.type === 'break').slice(0, 1)); });
  await expect(page.locator('#toast')).toHaveText(/The (front|rear) axle snapped: too (hard a hit|much gas)/); await expect(page.locator('#verdict')).toHaveText('Snapped'); await page.click('#rescue'); await expect(page.locator('#toast')).toHaveText(/^Winched back\. \w/); await until(page, g => !g.truck.broken.includes(true));
  await page.click('#pause'); await page.click('#phome'); await page.click('[data-c=race]'); await expect(page.locator('#go')).toHaveText('Drive'); await page.waitForFunction(() => window.redclay.game.course === 'race'); await page.click('#go'); await until(page, g => g.phase === 'drive'); await page.evaluate(() => { const g = window.redclay.game; g.time = 33; g.truck.place(502); }); await expect(page.locator('#toast')).toHaveText(/^\+3\.\d s$/); await page.evaluate(() => { const g = window.redclay.game; g.time = 65; g.truck.place(979); }); await expect(page.locator('#toast')).toHaveText(/^−[45]\.\d s$/); expect(errors).toEqual([]);
});

test('a player who ends up on the roof is told what it costs, at once and on the card at the end', async ({ page }, info) => {
  test.skip(!['phone-upright', 'phone', 'small-phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'race', truck: 0 });
  /** Lands on the roof, and plays on without the page until the game has something to tell about it. */
  const roll = () => page.evaluate(() => { const g = window.redclay.game, t = g.truck; t.place(g.trail ? 60 : 620); t.pitch = Math.PI; t.y += 1; t.vs = 15; g.events.length = 0; for (let i = 0; i < 600 && !g.events.some(e => e.type === 'rolled'); i++) { g.events.length = 0; g.step({ gas: 1, brake: 0, hand: false }); } });
  const look = (name: string) => picture(page, `${info.project.name}-roof-${name}`), card = async (name: string) => { await autodrive(page); await expect(page.locator('#panel')).toBeVisible(); expect(await layout(page)).toEqual([]); await page.screenshot({ path: `${OUT}/${info.project.name}-roof-${name}-card.png` }); };
  await page.click('#go'); await drawing(page, false); await until(page, g => g.phase === 'drive'); await roll(); await expect(page.locator('#toast')).toHaveText('On the roof: the run is stopped'); await expect(page.locator('#toast')).toHaveText('Back on the road. The rollover cost 5 s'); await expect(page.locator('#toast')).toHaveClass('bad'); await look('race');
  await card('race'); await expect(page.locator('#psub')).toHaveText('First run on the board. 1 rollover: +5 s');
  await page.click('#phome'); await page.click('[data-c=trail]'); await expect(page.locator('#go')).toHaveText('Drive'); await page.waitForFunction(() => window.redclay.game.course === 'trail'); await page.click('#go'); await drawing(page, false); await roll(); await expect(page.locator('#toast')).toHaveText('On the roof: that counts as a winch'); await look('trail');
  await until(page, g => g.help); await page.click('#rescue'); await expect(page.locator('#toast')).toHaveText(/^Winched back\. \w/); await card('trail'); await expect(page.locator('#phead')).toHaveText('Good driving'); await expect(page.locator('#psub')).toContainText('1 tow (1 rollover), axles'); expect(await state(page)).toMatchObject({ stars: 2, tows: 1 }); expect(errors).toEqual([]);
});

test('a player finds the game by its own icon, in the browser tab and on the home screen of a phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await open(page); for (const [rel, size] of [['icon', 64], ['apple-touch-icon', 180]] as const) expect(await page.evaluate(async rel => { const i = new Image(); i.src = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)!.href; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, rel)).toEqual([size, size]);
});

test('leaving the page pauses the drive', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await open(page, { course: 'trail', truck: 0 }); await page.click('#go'); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await expect(page.locator('#phead')).toHaveText('Paused');
});

test('a player whose connection drops sees a message and a retry button that works', async ({ page }, info) => {
  test.skip(!['small-phone', 'laptop'].includes(info.project.name)); let down = true; await page.route('**/art/jungle-road.webp', r => down ? r.abort() : r.continue()); await page.goto('/'); await expect(page.locator('#go')).toHaveText('Retry', { timeout: 60_000 }); await expect(page.locator('#goal')).toContainText('did not load'); await note(page); down = false; await page.click('#go'); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 });
});

/** Stands in for PhonePlugin.java: the same calls, and a note of each. */
const inApp = (page: Page, saved: object | null, buzzes = true) => page.addInitScript(([saved, buzzes]) => {
  const w = window as unknown as { Capacitor: unknown; app: { calls: [string, unknown][]; back?: () => void; away?: () => void; heat?: (o: { hot: boolean }) => void } }, calls: [string, unknown][] = [], note = (name: string) => (o: unknown) => { calls.push([name, o]); return Promise.resolve(); }; w.app = { calls };
  w.Capacitor = { Plugins: { Phone: { pulse: note('pulse'), save: note('save'), awake: note('awake'), leave: note('leave'), load: () => Promise.resolve({ text: saved ? JSON.stringify(saved) : '', buzzes, test: true }), addListener: (name: 'back' | 'away' | 'heat', f: () => void) => { w.app[name] = f; } } } };
}, [saved, buzzes] as const);
const app = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(app => ${f})(window.app)`);

test('a busy phone that sends no click still starts the drive; a phone that sends one starts it once; a finger that slides away starts nothing', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await open(page, { course: 'trail', truck: 0 });
  const finger = (q: string, ends: [string, number][], id = 7) => page.evaluate(([q, ends, id]) => { const el = document.querySelector(q)!, r = el.getBoundingClientRect(); let at: Element = el; for (const [type, dx] of ends) { const x = r.left + r.width / 2 + dx, y = r.top + r.height / 2; if (type === 'click') at = document.elementFromPoint(x, y)!; at.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y })); } return window.redclay.screen; }, [q, ends, id] as const);
  expect(await finger('#go', [['pointerdown', 0], ['pointerup', 400]]), 'slid away').toBe('title'); expect(await finger('#go', [['pointerdown', 0], ['pointercancel', 0], ['pointerup', 0]]), 'the page scrolled').toBe('title'); expect(await finger('#go', [['pointerdown', 0], ['pointerup', 0]])).toBe('play');
  await page.evaluate(() => { window.redclay.game.phase = 'drive'; }); await page.click('#pause'); const truck = await page.evaluate(() => JSON.parse(localStorage.getItem('red-clay-run-2d')!).truck as number); expect(await finger('#phome', [['pointerdown', 0], ['pointerup', 0], ['click', 0]]), 'the late click hits nothing on the screen that came').toBe('title'); await expect(page.locator('#go')).toHaveText('Drive'); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('red-clay-run-2d')!).truck as number)).toBe(truck);
  await expect(page.locator('#go')).toBeEnabled(); await page.focus('#go'); await page.keyboard.press('Enter'); expect((await state(page)).screen).toBe('play');
});

test('on a screen that shows 30 pictures a second whatever the game does, the picture ends the drive as sharp as it began', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await open(page, { course: 'trail', truck: 0 }); await page.click('#go');
  expect(await page.evaluate(() => { const { pace } = window.redclay as unknown as { pace: { frame(ms: number): boolean; level: number } }; const seen: number[] = []; for (let i = 0; i < 1500; i++) if (pace.frame(33.3)) seen.push(pace.level); return seen; })).toEqual([1, 2, 3, 0]);
});

test('in the app a player keeps the results, feels the truck, leaves with the back button, and the screen stays on only while driving', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await inApp(page, { course: 'canyon', truck: 1, 'canyon:atlas': { stars: 2, time: 300, tows: 1, splits: [] } }); await page.goto('/'); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await drawing(page, false);
  await expect(page.locator('[data-c=canyon]')).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('#goal')).toContainText('2 of 3 stars'); await page.click('#go'); expect(await app(page, "app.calls.filter(c => c[0] === 'awake').at(-1)")).toEqual(['awake', { on: true }]);
  // A knock, a landing and an axle that snaps: each is felt
  await page.evaluate(() => { const g = window.redclay.game; g.phase = 'drive'; g.events.push({ type: 'hit', v: 3 } as never); }); await expect.poll(() => app(page, "app.calls.filter(c => c[0] === 'pulse').length")).toBeGreaterThan(0);
  for (const e of [{ type: 'land', v: 3 }, { type: 'break', axle: 1, why: 'blow' }]) { await page.waitForTimeout(350); const n = await app<number>(page, "app.calls.filter(c => c[0] === 'pulse').length"); await page.evaluate(e => { window.redclay.game.events.push(e as never); }, e); await expect.poll(() => app(page, "app.calls.filter(c => c[0] === 'pulse').length"), { message: e.type }).toBeGreaterThan(n); }
  // A call comes in: paused, and it waits for the player
  await app(page, 'app.away()'); await expect(page.locator('#phead')).toHaveText('Paused'); await page.click('#pgo'); await expect(page.locator('#panel')).toBeHidden();
  // Back: pause, then the first screen, then away
  await app(page, 'app.back()'); await expect(page.locator('#phead')).toHaveText('Paused'); expect(await app(page, "app.calls.filter(c => c[0] === 'awake').at(-1)")).toEqual(['awake', { on: false }]); expect(await layout(page)).toEqual([]); await expect(page.locator('#ptable')).toContainText('This phone');
  await page.click('#pfeel'); await expect(page.locator('#pfeel')).toHaveText('Vibration off'); expect(JSON.parse(await app(page, "app.calls.filter(c => c[0] === 'save').at(-1)[1].text"))).toMatchObject({ feel: false, course: 'canyon', 'canyon:atlas': { stars: 2 } }); expect(await app(page, "app.calls.some(c => c[0] === 'awake' && !c[1].on)")).toBe(true); const quiet = await app<number>(page, "app.calls.filter(c => c[0] === 'pulse').length"); await page.click('#pgo'); expect(await app(page, "app.calls.filter(c => c[0] === 'awake').at(-1)"), 'on again after the pause').toEqual(['awake', { on: true }]); await page.evaluate(() => { window.redclay.game.events.push({ type: 'hit', v: 3 } as never); }); await page.waitForTimeout(500); expect(await app(page, "app.calls.filter(c => c[0] === 'pulse').length")).toBe(quiet);
  await app(page, 'app.back()'); await app(page, 'app.back()'); await expect(page.locator('#title')).toBeVisible(); expect(await app(page, "app.calls.some(c => c[0] === 'leave')")).toBe(false); await app(page, 'app.back()'); expect(await app(page, "app.calls.some(c => c[0] === 'leave')")).toBe(true); expect(errors).toEqual([]);
});

test('in the app the finish lets the screen sleep, and back on the result card goes to the first screen, not away', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await inApp(page, { course: 'trail', truck: 0, sharp: 1 }); await page.goto('/'); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await drawing(page, false); await page.click('#go');
  expect(await page.evaluate(() => { const c = document.getElementById('view') as HTMLCanvasElement; return c.width / c.clientWidth; }), 'the sharpness of last time').toBeCloseTo(0.85, 1); await page.evaluate(() => { const r = window.redclay as unknown as { finished(): void }; r.finished(); });
  expect(await app(page, "app.calls.filter(c => c[0] === 'awake').at(-1)")).toEqual(['awake', { on: false }]); await app(page, 'app.back()'); await expect(page.locator('#title')).toBeVisible(); expect(await app(page, "app.calls.some(c => c[0] === 'leave')")).toBe(false);
});

test('in the app the results survive a browser that refuses to store, a damaged text and an app side that does not answer', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await inApp(page, { course: 'desert', truck: 0 }); await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await page.goto('/'); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await expect(page.locator('[data-c=desert]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#next'); await expect.poll(() => app<string>(page, "app.calls.filter(c => c[0] === 'save').at(-1)?.[1].text ?? '{}'")).toContain('"truck":1'); expect(JSON.parse(await app(page, "app.calls.filter(c => c[0] === 'save').at(-1)[1].text")).course).toBe('desert');
  for (const load of ["Promise.resolve({ text: '{broken', buzzes: true, test: true })", "Promise.resolve({ text: '7', buzzes: true, test: true })", "Promise.reject(new Error('no answer'))"]) {
    const p = await page.context().newPage(); await p.addInitScript(load => { localStorage.setItem('red-clay-run-2d', JSON.stringify({ course: 'snow' })); (window as unknown as { Capacitor: unknown }).Capacitor = { Plugins: { Phone: { load: () => (0, eval)(load) as unknown, save: () => { }, pulse: () => { }, awake: () => { }, leave: () => { }, addListener: () => { } } } }; }, load);
    await p.goto('/'); await expect(p.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await expect(p.locator('[data-c=snow]'), 'what the browser had is still there').toHaveAttribute('aria-pressed', 'true'); if (COVER) await note(p); await p.close();
  }
});

test('a phone without a motor shows no switch for it; one that gets hot paints fewer dots until it has cooled down', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await inApp(page, null, false); await page.goto('/'); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await drawing(page, false); await page.click('#go'); await page.click('#pause'); await expect(page.locator('#pfeel')).toBeHidden();
  const dots = () => page.evaluate(() => { const c = document.getElementById('view') as HTMLCanvasElement; return [c.width, c.clientWidth]; }); const [cool, wide] = await dots(); await app(page, 'app.heat({ hot: true })'); const [hot, same] = await dots(); expect(hot / cool).toBeCloseTo(0.7, 1); expect(same, 'the picture still fills the screen').toBe(wide); await app(page, 'app.heat({ hot: false })'); expect((await dots())[0]).toBe(cool);
});

test('a phone that cannot keep up gets a picture with fewer dots during the drive, and the game remembers it', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await open(page, { course: 'trail', truck: 0 }); await page.click('#go'); const before = await page.evaluate(() => (document.getElementById('view') as HTMLCanvasElement).width);
  await page.evaluate(() => { const p = (window.redclay as unknown as { pace: { frame(ms: number): boolean } }).pace, real = p.frame.bind(p); let n = 0; p.frame = () => real(n++ % 3 ? 16 : 40); }); await expect.poll(() => page.evaluate(() => (document.getElementById('view') as HTMLCanvasElement).width), { timeout: 60_000 }).toBeLessThan(before * 0.9);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('red-clay-run-2d')!).sharp)).toBeGreaterThan(0); expect(await layout(page)).toEqual([]);
});

test('a player whose browser has WebAssembly off, or runs out of memory for it, is told so and is not left waiting', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop'); await page.addInitScript(() => { Object.defineProperty(window, 'WebAssembly', { value: undefined }); }); await page.goto('/'); await expect(page.locator('#go')).toHaveText('Retry', { timeout: 60_000 }); await expect(page.locator('#go')).toBeEnabled(); await expect(page.locator('#goal')).toContainText('WebAssembly');
  const other = await page.context().newPage(); await other.addInitScript(() => { WebAssembly.instantiate = (() => Promise.reject(new RangeError('out of memory'))) as unknown as typeof WebAssembly.instantiate; }); await other.goto('/'); await expect(other.locator('#go')).toHaveText('Retry', { timeout: 60_000 }); await expect(other.locator('#goal')).toContainText('did not load'); await note(page); await note(other); await other.close();
});

test('the game works when the browser blocks storage', async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop'); await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); }); await open(page); await page.click('#next'); await expect(page.locator('#go')).toHaveText('Drive'); await page.click('#go'); await page.keyboard.down('ArrowUp'); await until(page, g => g.truck.v > 1); expect(errors).toEqual([]);
});

test('a player on an iPhone in Safari: nothing hides under the floating address, the notch or the home bar, and a thumb that rolls still presses', async ({ page }, info) => {
  test.skip(!['phone', 'small-phone', 'in-app-phone'].includes(info.project.name)); await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: false, configurable: true })); const cdp = await page.context().newCDPSession(page), notch = info.project.name === 'phone' ? 47 : 0;
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as 'Emulation.clearDeviceMetricsOverride', { insets: { left: notch, right: notch, bottom: notch ? 21 : 0 } } as never); await open(page, { course: 'trail', truck: 5 }); expect(await layout(page)).toEqual([]);
  expect(await page.evaluate(n => [...document.querySelectorAll('#title *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < n - 1 || r.right > innerWidth - n + 1); }).map(e => e.id || e.textContent), notch)).toEqual([]);
  await page.tap('#go'); const hidden = () => page.evaluate(n => { const c = innerWidth / 2, bad: string[] = [], v = document.getElementById('view')!.getBoundingClientRect(); if (v.left > 0 || v.right < innerWidth || v.bottom < innerHeight) bad.push('the picture leaves a border');
    for (const e of document.querySelectorAll('#hud button, #strip, #sign, #toast, #clock')) { const r = e.getBoundingClientRect(); if (!r.width) continue; const who = e.id || e.textContent; if (r.left < c + 94 && r.right > c - 94 && r.top < 55) bad.push(`${who} is under the address`); if (r.left < n - 0.5 || r.right > innerWidth - n + 0.5) bad.push(`${who} is under the notch`); if (n && r.bottom > innerHeight - 20) bad.push(`${who} is under the home bar`); } return bad; }, notch);
  await expect(page.locator('#toast')).toBeVisible(); expect(await hidden()).toEqual([]); expect(await layout(page)).toEqual([]); await expect(page.locator('#toast')).toBeHidden({ timeout: 15_000 }); await expect(page.locator('#sign')).toBeVisible(); expect(await hidden()).toEqual([]); expect(await layout(page)).toEqual([]); if (notch) await picture(page, 'iphone-safari');
  const b = (await page.locator('#psi').boundingBox())!, was = (await state(page)).psi, at = (d: number) => ({ touchPoints: [{ x: b.x + 25 + d, y: b.y + 34 - d, id: 1 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(0) }); for (const d of [6, 12, 18]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(d) }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await expect.poll(async () => (await state(page)).psi).toBeLessThan(was);
  await page.evaluate(() => { const g = window.redclay.game; g.truck.place(g.ground.course.obs[0].s); g.help = true; g.truck.broken[0] = true; }); await expect(page.locator('#rescue')).toBeVisible(); expect(await hidden()).toEqual([]);
  // From the home screen nothing floats, and the course line is back in the middle
  await page.evaluate(() => { Object.defineProperty(navigator, 'standalone', { value: true }); dispatchEvent(new Event('resize')); }); expect(await page.locator('#strip').evaluate(e => { const r = e.getBoundingClientRect(); return Math.abs((r.left + r.right - innerWidth) / 2); })).toBeLessThan(2); expect(errors).toEqual([]);
});

test('the sound is really there: the engine is heard and grows with the gas, also with the silent switch of an iPhone, after a phone call and after muting', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await page.addInitScript(() => {
    const w = window as unknown as { ear: AnalyserNode }, join = AudioNode.prototype.connect as (...a: unknown[]) => AudioNode; Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } });
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) { if (a[0] instanceof AudioDestinationNode) { w.ear = this.context.createAnalyser(); w.ear.fftSize = 32768; join.call(this, w.ear); } return join.apply(this, a); } as typeof AudioNode.prototype.connect;
  });
  /** How loud it is, and how much of that lies between 400 and 4000 Hz, which the loudspeaker of a phone can play. The parts of an engine's sound drift against each other, so one look says little: the mean of eight. */
  const loud = () => page.evaluate(async () => {
    const { ear } = window as unknown as { ear: AnalyserNode }, d = new Float32Array(ear.fftSize), f = new Float32Array(ear.frequencyBinCount), hz = ear.context.sampleRate / ear.fftSize; ear.smoothingTimeConstant = 0; let all = 0, phone = 0; await new Promise(f => setTimeout(f, 800));
    for (let k = 0; k < 8; k++) { await new Promise(f => setTimeout(f, 250)); ear.getFloatTimeDomainData(d); ear.getFloatFrequencyData(f); const power = d.reduce((a, v) => a + v * v, 0) / d.length; let whole = 0, part = 0; f.forEach((v, i) => { const e = 10 ** (v / 10); whole += e; if (i * hz > 400 && i * hz < 4000) part += e; }); all += power / 8; if (whole) phone += power * part / whole / 8; }
    return { all: Math.sqrt(all), phone: Math.sqrt(phone) };
  });
  const session = () => page.evaluate(() => (navigator as unknown as { audioSession: { type: string } }).audioSession.type), context = () => page.evaluate(() => (window as unknown as { ear: AnalyserNode }).ear.context.state);
  await open(page, { course: 'snow', truck: 0 }); await page.click('#go'); await page.waitForTimeout(1000); const idle = await loud(); expect(await session()).toBe('playback'); expect(idle.phone).toBeGreaterThan(0.012);
  await page.keyboard.down('Shift'); await page.keyboard.down('ArrowUp'); const full = await loud(); await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift'); console.log(info.project.name, 'sound at idle', idle, 'on the gas', full); expect(full.phone).toBeGreaterThan(idle.phone * 1.3);
  await page.click('#mute'); expect((await loud()).all).toBeLessThan(idle.all * 0.05); expect(await session()).toBe('ambient'); await page.click('#mute'); expect((await loud()).phone).toBeGreaterThan(0.012); expect(await session()).toBe('playback');
  // A phone call: the browser calls the sound interrupted and leaves it off until the next touch
  await page.evaluate(async () => { const c = (window as unknown as { ear: AnalyserNode }).ear.context as AudioContext; await c.suspend(); Object.defineProperty(c, 'state', { get: () => 'interrupted', configurable: true }); }); await page.click('#cam'); await page.evaluate(() => { delete ((window as unknown as { ear: AnalyserNode }).ear.context as unknown as { state?: string }).state; }); await expect.poll(context).toBe('running'); expect((await loud()).phone).toBeGreaterThan(0.012);
  await page.click('#pause'); expect((await loud()).phone).toBeLessThan(0.01); expect(errors).toEqual([]);
});

test('opened from the home screen of a phone or tablet held upright, no control lies under the clock of the phone or the home bar', async ({ page }, info) => {
  test.skip(!['phone-upright', 'tablet'].includes(info.project.name)); const [top, bottom] = info.project.name === 'tablet' ? [24, 20] : [47, 34]; await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true })); const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as 'Emulation.clearDeviceMetricsOverride', { insets: { top, bottom } } as never); await open(page, { course: 'trail', truck: 5 }); expect(await layout(page)).toEqual([]); const go = (await page.locator('#go').boundingBox())!; expect(go.y + go.height).toBeLessThan(page.viewportSize()!.height - bottom + 1);
  await page.tap('#go'); await expect(page.locator('#toast')).toBeVisible(); expect(await layout(page)).toEqual([]); expect(await page.evaluate(([t, b]) => [...document.querySelectorAll('#hud button, #strip, #toast, #clock')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.top < t - 2.5 || r.bottom > innerHeight - b + 0.5); }).map(e => e.id || e.textContent), [top, bottom])).toEqual([]); expect(errors).toEqual([]);
});

test('a pen presses the buttons too, once per tap, although a phone sends no click for it here', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await open(page, { course: 'trail', truck: 0 }); await page.tap('#go'); const was = await page.evaluate(() => window.redclay.scene.view);
  const pen = () => page.evaluate(() => { const b = document.getElementById('cam')!, r = b.getBoundingClientRect(), o = { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'pen', clientX: r.left + 20, clientY: r.top + 20 }; b.dispatchEvent(new PointerEvent('pointerdown', o)); b.dispatchEvent(new PointerEvent('pointerup', o)); return window.redclay.scene.view; }); expect(await pen()).not.toBe(was); expect(await pen()).toBe(was);
  // The long press menu, the magnifier and the swipe back belong to touches the page did not take
  expect(await page.evaluate(() => [...document.querySelectorAll('#hud button')].filter(b => { const e = new Event('touchstart', { bubbles: true, cancelable: true }); b.dispatchEvent(e); return !e.defaultPrevented; }).map(b => b.id))).toEqual([]);
});

test('a player who taps while the game loads and then leaves hears nothing', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone'); await page.addInitScript(() => { const w = window as unknown as { heard: AudioContext }, Real = AudioContext; window.AudioContext = class extends Real { constructor() { super(); w.heard = this; } }; }); let go = () => { }; const wait = new Promise<void>(f => { go = f; }); await page.route('**/art/jungle-road.webp', async r => { await wait; await r.continue(); });
  const now = () => page.evaluate(() => (window as unknown as { heard: AudioContext }).heard.state), hide = (on: boolean) => page.evaluate(on => { Object.defineProperty(document, 'hidden', { value: on, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  await page.goto('/'); await page.tap('[data-c=trail]'); await expect.poll(now).toBe('running'); await hide(true); await expect.poll(now).toBe('suspended'); await hide(false); await expect.poll(now).toBe('running'); go(); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); expect(errors).toEqual([]); await note(page);
});

/** Drives with the camera on, at a steady speed or as the careful player does, and looks at the clouds. `drawn`: how often all of them together cover the screen, at most; `most`: how many hung in the air at once. */
const cruise = (page: Page, at: number, v: number, seconds: number) => page.evaluate(`(([at, v, seconds]) => {
  const g = window.redclay.game, t = g.truck, s = window.redclay.scene, paint = s.app.render, draw = s.still, m = { gas: 0, still: 0, back: 0 }, player = ${player.toString()}; s.app.render = () => { }; s.dust.clear(); g.phase = 'drive'; t.place(at); if (v) { t.range = '4H'; t.v = t.vs = v; for (const w of t.wheels) w.om = v / t.sp.R; } let drawn = 0, front = 0, most = 0;
  const lie = c => { const l = Math.max(0, c.x - c.width / 2), r = Math.min(innerWidth, c.x + c.width / 2); return c.visible ? Math.max(0, r - l) * c.height / innerWidth / innerHeight : 0; }, clouds = () => [...s.behind.children, ...s.air.children.filter(c => c.width > 30 && s.dust.puffs.length && s.clouds.includes(c))];
  for (let k = 0; k < 60 * seconds; k++) { for (let q = 0; q < 2; q++) g.step(v ? { gas: t.v < v ? 0.6 : 0, brake: 0, hand: false } : player(g, m)); draw.call(s, 1 / 60); drawn = Math.max(drawn, clouds().reduce((a, c) => a + lie(c), 0)); most = Math.max(most, s.dust.puffs.filter(p => p.on).length); front += s.air.children.some(c => c.visible && s.clouds.includes(c)); } s.app.render = paint;
  const on = s.dust.puffs.filter(p => p.on); return { clouds: on.length, behind: on.filter(p => p.s < t.s).length, ink: clouds().reduce((a, c) => a + (c.visible ? c.alpha * c.width ** 2 : 0), 0) / s.lens.zoom ** 2, drawn, front, most };
})([${at}, ${v}, ${seconds}])`) as Promise<{ clouds: number; behind: number; ink: number; drawn: number; front: number; most: number }>;
test('a player sees dust hang behind the truck: more at speed, none out of the ford, and little enough for a phone to draw', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'desert', truck: 0 });
  const drive = (at: number, v: number, seconds: number) => cruise(page, at, v, seconds);
  const slow = await drive(60, 1.5, 3), quick = await drive(60, 7, 3); console.log(info.project.name, 'dust', slow, quick); expect(quick.clouds).toBeGreaterThan(20); expect(quick.behind).toBeGreaterThan(quick.clouds * 0.7); expect(quick.ink).toBeGreaterThan(slow.ink * 2); expect(quick.front).toBeGreaterThan(0); const seen = await picture(page, `${info.project.name}-dust`); expect(seen.colours).toBeGreaterThan(60);
  const calm = await drive(24, 0, 100); console.log(info.project.name, 'a careful player for 100 s', calm); for (const d of [slow, quick, calm]) expect(d.drawn).toBeLessThan(3);
  // Another drive starts with clean air
  await page.click('#go'); await page.click('#pause'); await page.click('#phome'); await page.click('[data-c=race]'); await page.waitForFunction(() => window.redclay.game.course === 'race' && document.getElementById('go')!.textContent === 'Drive'); expect(await page.evaluate(() => window.redclay.scene.dust.puffs.filter(p => p.on).length)).toBe(0);
  const race = await drive(130, 22, 3); console.log(info.project.name, 'race', race); expect(race.ink).toBeGreaterThan(slow.ink * 2); /* most of the plume is already off the screen; tests/dust.test.ts compares the whole of it */ expect(race.drawn).toBeLessThan(3);
  const wet = await page.evaluate(() => { const g = window.redclay.game, t = g.truck, s = window.redclay.scene, f = g.ground.course.fords[0], paint = s.app.render, draw = s.still as (dt: number) => void; s.app.render = () => { }; t.place(f.s); s.dust.clear(); t.range = '4H'; t.v = t.vs = 3; for (const w of t.wheels) w.om = 3 / t.sp.R; let k = 0, wade = 0; for (; k < 900 && (k < 40 || t.wheels[3].water); k++) { g.step({ gas: 0.5, brake: 0, hand: false }); wade += Number(t.wheels[3].water); if (k % 2) draw.call(s, 1 / 60); } s.app.render = paint; return { waded: wade > 60, out: !t.wheels[3].water, clouds: s.dust.puffs.filter(p => p.on && p.s > f.s - 2).length }; });
  expect(wet).toEqual({ waded: true, out: true, clouds: 0 }); expect(errors).toEqual([]);
});

test('a player on the frozen pass sees no dust: nothing at a walking pace or on the log road, a low veil of powder at speed, and never more than a phone can draw', async ({ page }, info) => {
  await open(page, { course: 'snow', truck: 11 }); const slow = await cruise(page, 100, 3.3, 3), logs = await cruise(page, 305, 4, 3); expect(slow.most).toBe(0); expect(logs.most).toBe(0);
  const drift = await cruise(page, 92, 8.3, 2.5), quick = await cruise(page, 40, 11.1, 3); console.log(info.project.name, 'powder', drift, quick); for (const o of [drift, quick]) { expect(o.most).toBeGreaterThan(10); expect(o.most).toBeLessThanOrEqual(80); expect(o.drawn).toBeLessThan(3); }
  expect(await page.evaluate(() => { const s = window.redclay.scene, seen = [...s.behind.children, ...s.air.children.filter(c => (s as unknown as { clouds: unknown[] }).clouds.includes(c))].filter(c => c.visible); return seen.length > 3 && seen.every(c => c.height < 0.5 * c.width); })).toBe(true); // flat, not round
  expect((await picture(page, `${info.project.name}-powder`)).colours).toBeGreaterThan(60); expect(errors).toEqual([]);
});

/** A new drive over the frozen pass with the camera on, at a steady speed or with the gas on the floor when `v` is 0, and a look at what flies. Everything in metres.
 * It starts and runs in one go: ruts of an earlier drive, or steps the game takes by itself in between, would change how much flies. */
const plough = (page: Page, at: number, v: number, seconds: number) => page.evaluate(([at, v, seconds]) => {
  document.getElementById('pagain')!.click(); const g = window.redclay.game, t = g.truck, s = window.redclay.scene, paint = s.app.render, draw = s.still as (dt: number) => void, before = s.thrown; s.app.render = () => { }; g.phase = 'drive'; t.place(at); t.setRange('4H'); t.v = t.vs = v; for (const w of t.wheels) w.om = v / t.sp.R;
  const out = { thrown: 0, most: 0, clouds: 0, ahead: 0, behind: 0, high: 0, widest: 0, crumbs: 0, slip: 0, kinds: [] as string[] }, kinds = new Set<string>();
  for (let k = 0; k < 60 * seconds; k++) { for (let q = 0; q < 2; q++) g.step(v ? { gas: t.v < v ? 0.6 : 0, brake: 0, hand: false } : { gas: 1, brake: 0, hand: false }); draw.call(s, 1 / 60); const on = s.bits.filter(b => b.on && b.sprite.visible), front = t.wheels[1].s, rear = t.wheels[3].s;
    out.most = Math.max(out.most, on.length); out.clouds = Math.max(out.clouds, s.dust.puffs.filter(p => p.on).length); out.slip = Math.max(out.slip, t.slip); for (const b of on) { kinds.add(b.kind); out.high = Math.max(out.high, b.y - g.ground.height(b.s)); out.widest = Math.max(out.widest, b.sprite.width / s.lens.zoom); } out.crumbs = Math.max(out.crumbs, on.filter(b => b.kind === 'lump' && b.sprite.width < 0.028 * s.lens.zoom).length); out.ahead = Math.max(out.ahead, on.filter(b => b.s > front + 0.3).length); out.behind = Math.max(out.behind, on.filter(b => b.s < rear - 0.3).length); }
  s.app.render = paint; out.thrown = s.thrown - before; out.kinds = [...kinds].sort(); return out;
}, [at, v, seconds] as const);
test('a player on the frozen pass sees snow fly: a wave in front of a truck that drives into a drift, lumps behind wheels that dig in one and break up as they land, chips and no cloud on the ice', async ({ page }, info) => {
  test.skip(!['phone-upright', 'phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'snow', truck: 0 }); await page.click('#go'); const what = info.project.name;
  const wave = await plough(page, 92, 5.6, 1.7); console.log(what, 'into the drift at 20 km/h', wave); expect(wave.ahead).toBeGreaterThan(20); expect(wave.high).toBeGreaterThan(0.5); expect(wave.widest).toBeGreaterThan(0.08);
  const dig = await plough(page, 108, 0, 1.5); console.log(what, 'digging in a drift', dig); expect(dig.thrown).toBeGreaterThan(30); expect(dig.behind).toBeGreaterThan(20); expect(dig.crumbs, 'pieces of lumps that have landed').toBeGreaterThan(3);
  const ice = await plough(page, 202, 0, 1.2); console.log(what, 'spinning on the ice', ice); expect(ice.slip).toBeGreaterThan(2.5); expect(ice.kinds).toEqual(['chip']); expect(ice.thrown).toBeGreaterThan(20); expect(ice.behind).toBeGreaterThan(3); expect(ice.clouds).toBe(0); expect(ice.high).toBeLessThan(0.6);
  const run = await plough(page, 85, 8.3, 7); console.log(what, 'through the drifts', run); expect(run.thrown).toBeGreaterThan(100); expect(run.most).toBeLessThan(400); expect(run.widest, 'none is drawn in the size and place of an older one').toBeLessThan(0.13); expect(errors).toEqual([]);
});
/** Share of the picture's dots at these places of the truck (metres from its balance point) that are white as snow, and that are dark as mud. */
const colours = async (page: Page, file: string, at: [number, number][]) => {
  const dots = await page.evaluate(at => { const s = window.redclay.scene, t = window.redclay.game.truck, c = s.lens, cos = Math.cos(t.pitch), sin = Math.sin(t.pitch); document.getElementById('hud')!.style.visibility = 'hidden'; (s.still as (dt: number) => void).call(s, 0); return at.map(([x, y]) => [c.cx + (t.s + x * cos - y * sin - c.s) * c.zoom, c.cy - (t.y + x * sin + y * cos - c.h) * c.zoom]); }, at), shot = await page.screenshot({ path: `${OUT}/${file}.png` });
  return page.evaluate(async ([url, dots]) => {
    document.getElementById('hud')!.style.visibility = ''; const i = new Image(); i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); let white = 0, dark = 0;
    for (const [x, y] of dots) { const [r, gr, b] = g.getImageData(Math.round(x), Math.round(y), 1, 1).data; if (Math.min(r, gr, b) > 170) white++; if (Math.max(r, gr, b) < 150 && b > r + 8) dark++; } return { white: white / dots.length, dark: dark / dots.length };
  }, [`data:image/png;base64,${shot.toString('base64')}`, dots] as const);
};
/** Drives on through the snow at `v` m/s from `at` to `to`, seen from close by, and tells what the truck carries. Nothing is put in order between two drives: the snow stays on. */
const carry = (page: Page, at: number, to: number, v: number) => page.evaluate(([at, to, v]) => {
  const g = window.redclay.game, t = g.truck, s = window.redclay.scene, paint = s.app.render, draw = s.still as (dt: number) => void, P = g.sp, hub = P.axleY - P.cgS, roof = Math.max(...P.hull!.map(p => p[1])) - P.cgS; s.view = 'close'; s.app.render = () => { }; g.phase = 'drive'; t.place(at); t.setRange('4H'); t.v = t.vs = v; for (const w of t.wheels) w.om = v / P.R;
  for (let k = 0; k < 60 * 20 && t.s < to; k++) { for (let q = 0; q < 2; q++) g.step({ gas: t.v < v ? 0.6 : 0, brake: t.v > v + 1 ? 0.3 : 0, hand: false }); draw.call(s, 1 / 60); } s.app.render = paint;
  const m = s.rig.mud, arch = (x: number) => m.amount(x - P.R * 1.5, x + P.R * 1.5, hub, hub + P.R * 1.6, 'snow'); return { at: t.s, body: m.amount(-9, 9), snow: m.amount(-9, 9, -9, 9, 'snow'), arches: [arch(P.LfS), arch(-P.LrS)], sides: m.amount(-P.LrS + P.R * 1.7, P.LfS - P.R * 1.7, hub + P.R * 1.2, hub + 0.55 * (roof - hub), 'snow'), cab: m.amount(-9, P.LfS - P.R, hub + 0.68 * (roof - hub), 9), low: m.amount(-9, 9, -9, hub + 0.1, 'snow'), high: m.amount(-9, 9, hub + P.R * 1.1, 9, 'snow'), tread: m.tread.map(q => Math.min(...q.snow)) };
}, [at, to, v] as const);
test('a player who drives through the first drift sees white tyres and snow in the arches; the driver stays to be seen, the ford takes off what it reaches, and mud and snow show side by side', async ({ page }, info) => {
  test.skip(!['phone-upright', 'phone', 'laptop'].includes(info.project.name)); await open(page, { course: 'snow', truck: 0 }); await page.click('#go'); const what = info.project.name;
  const P = await page.evaluate(() => { const { LfS, LrS, axleY, cgS, R } = window.redclay.game.sp; return { LfS, LrS, hub: axleY - cgS, R }; }), treads = [P.LfS, -P.LrS].flatMap(x => Array.from({ length: 60 }, (_, i): [number, number] => { const a = Math.PI * (0.05 + 0.9 * i / 59); return [x + Math.cos(a) * P.R * 0.86, P.hub + Math.sin(a) * P.R * 0.86]; }));
  const clean = await carry(page, 88, 92, 7), black = await colours(page, `${what}-before-drift`, treads); expect(clean.body).toBeLessThan(0.01); expect(black.white).toBeLessThan(0.1);
  const drift = await carry(page, 92, 134, 7), white = await colours(page, `${what}-after-drift`, treads); console.log(what, 'after the drift', drift, white); for (const t of drift.tread) expect(t).toBeGreaterThan(0.8); expect(white.white, 'the tread on the screen').toBeGreaterThan(0.6);
  for (const a of drift.arches) expect(a).toBeGreaterThan(0.2); expect(drift.sides, 'less on the doors than round the wheels').toBeLessThan(0.6 * Math.min(...drift.arches)); expect(drift.cab).toBeLessThan(0.1);
  const ford = await carry(page, 614, 634, 3); await colours(page, `${what}-snow-ford`, treads); console.log(what, 'in the ford', ford); expect(ford.low).toBeLessThan(0.25 * drift.low); expect(ford.high, 'above the water it stays, but for a piece that falls off').toBeGreaterThan(0.6 * drift.high);
  // A door with mud on its left half and snow on its right one
  const half = (from: number): [number, number][] => Array.from({ length: 40 }, (_, i) => [from + (i % 8) * 0.05, P.hub + 0.25 + Math.floor(i / 8) * 0.05]); await page.evaluate(hub => { const s = window.redclay.scene, m = s.rig.mud; window.redclay.game.truck.place(60); m.data.fill(0); for (let i = 0; i < 3; i++) for (let x = 0; x < 0.5; x += 0.1) for (let y = 0.2; y < 0.55; y += 0.1) { m.splat(-0.85 + x, hub + y, 0.15, 0.9); m.splat(-0.15 + x, hub + y, 0.15, 0.9, true); } }, P.hub);
  const mud = await colours(page, `${what}-mud-and-snow`, half(-0.8)), snow = await colours(page, `${what}-mud-and-snow`, half(-0.1)); console.log(what, 'mud and snow', mud, snow); expect(mud.dark).toBeGreaterThan(0.7); expect(mud.white).toBeLessThan(0.1); expect(snow.white).toBeGreaterThan(0.7); expect(errors).toEqual([]);
});
/** A truck that is white all over is driven five times over the same stretch, at 15 km/h, too slow to throw new snow: how much of the snow is gone after that. */
const shaken = (page: Page, at: number) => page.evaluate(at => {
  const g = window.redclay.game, t = g.truck, s = window.redclay.scene, m = s.rig.mud, paint = s.app.render, draw = s.still as (dt: number) => void, v = 4.2, thrown = s.thrown, all = () => m.amount(-9, 9, -9, 9, 'snow'); s.app.render = () => { }; g.phase = 'drive'; t.place(at); t.setRange('4H');
  m.data.fill(0); for (let k = 0; k < 20; k++) for (let x = -3; x < 3; x += 0.15) for (let y = -1.5; y < 1.6; y += 0.15) m.splat(x, y, 0.2, 0.3, true); const was = all();
  for (let n = 0; n < 5; n++) { t.place(at); t.v = t.vs = v; for (const w of t.wheels) w.om = v / g.sp.R; for (let k = 0; k < 60 * 4; k++) { for (let q = 0; q < 2; q++) g.step({ gas: t.v < v ? 0.5 : 0, brake: t.v > v + 0.5 ? 0.3 : 0, hand: false }); draw.call(s, 1 / 60); } }
  s.app.render = paint; return { gone: 1 - all() / was, to: t.s, thrown: s.thrown - thrown };
}, at);
/** 200 lumps of snow fly at a clean truck that stands still, in front of its bodywork round the place `x`, `y`: how many are still in the air a tenth of a second later, and how much lies there. */
const pelted = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => {
  const g = window.redclay.game, t = g.truck, s = window.redclay.scene, m = s.rig.mud, paint = s.app.render, draw = s.still as (dt: number) => void, cos = Math.cos(t.pitch), sin = Math.sin(t.pitch); s.app.render = () => { }; g.phase = 'drive'; t.place(60); m.data.fill(0); let hits = 0;
  s.bits.forEach((b, i) => { b.on = i < 200; if (!b.on) return; const a = x - 0.2 + 0.2 * i / 200; if (m.hits(a, y) && m.hits(a + 0.15, y - 0.03)) hits++; Object.assign(b, { kind: 'lump', s: t.s + a * cos - y * sin, y: t.y + a * sin + y * cos, vs: 2, vy: 0, reach: 0.1, size: 0.03, grow: 0, life: 1.4, max: 1.4, a: 1, drag: 0, g: 9.8 }); });
  for (let k = 0; k < 6; k++) draw.call(s, 1 / 60); s.app.render = paint; return { hits, flying: s.bits.filter(b => b.on).length, lies: m.amount(x - 0.1, x + 0.1, y - 0.1, y + 0.1, 'snow') };
}, [x, y] as const);
test('a player with snow on the truck loses it sooner on the log road than on a smooth one; lumps that hit the cab bounce off, those that hit an arch stay there', async ({ page }, info) => {
  test.skip(!['phone', 'laptop'].includes(info.project.name), 'nothing in here depends on the screen'); await open(page, { course: 'snow', truck: 0 }); await page.click('#go'); const what = info.project.name;
  const smooth = await shaken(page, 40), logs = await shaken(page, 302); console.log(what, 'snow shaken off on a smooth road', smooth, 'and on logs', logs); expect(smooth.thrown + logs.thrown, 'nothing new comes on').toBe(0); expect(smooth.gone).toBeLessThan(0.3); expect(logs.gone, 'by chance alone it is never more than a fifth').toBeGreaterThan(0.38);
  const P = await page.evaluate(() => { const { LrS, axleY, cgS, R } = window.redclay.game.sp; return { LrS, hub: axleY - cgS, R }; }), cab = await pelted(page, -0.3, 0.8), arch = await pelted(page, -P.LrS, P.hub + P.R * 1.4); console.log(what, 'lumps at the cab', cab, 'and at the arch', arch);
  for (const o of [cab, arch]) expect(o.hits, 'all of them fly in front of bodywork').toBe(200); expect(cab.flying).toBeGreaterThan(150); expect(arch.flying, 'they stay, and do not break up as on the ground').toBe(0); expect(arch.lies).toBeGreaterThan(0.5); expect(cab.lies).toBeLessThan(0.15); expect(errors).toEqual([]);
});
