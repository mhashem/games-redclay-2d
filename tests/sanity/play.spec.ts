// The sanity check before a release: whole games, from the title screen to the result card, played with the same keys, pedals and buttons as
// anyone. It takes minutes, so it is no part of the checks of a pull request. Flags choose what is played, see docs/SANITY.md.
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { player } from '../player';
import { driveOn, report, sitDown, type Report, type Style } from './drivers';

const OUT = 'test-results/sanity'; mkdirSync(OUT, { recursive: true });
const pick = (flag: string, all: string[]): string[] => { const asked = (process.env[flag] ?? '').split(/[\s,]+/).filter(Boolean); for (const a of asked) if (!all.includes(a)) throw new Error(`${flag} does not know "${a}". Choose from: ${all.join(', ')}`); return asked.length ? asked : all; };
const TRUCKS = ['ridge', 'atlas', 'mesa', 'clay', 'clash', 'clashcage', 'rockspider', 'gravelfox', 'sandhopper', 'ranchhand', 'bigrumble', 'dustchaser', 'irongoat'], COURSES = ['trail', 'desert', 'snow', 'canyon', 'race'], STYLES: Style[] = ['careful', 'learner', 'rush', 'fiddler'], SCREENS = { phone: [844, 390, true], 'in-app-phone': [750, 312, true], upright: [390, 844, true], tablet: [768, 1024, true], laptop: [1366, 768, false], desktop: [1920, 1080, false] } as const;
type Screen = keyof typeof SCREENS;
const courses = pick('SANITY_COURSES', COURSES), trucks = pick('SANITY_TRUCKS', TRUCKS), styles = pick('SANITY_STYLES', STYLES) as Style[], screens = pick('SANITY_SCREENS', Object.keys(SCREENS)) as Screen[];

const TAKES: Record<Style, string> = { careful: 'a careful player', learner: 'a first-time player who follows the signs and the advice', rush: 'a player who never lifts the foot', fiddler: 'a player who presses every button on the way' };
/** Without flags every truck drives every course, the styles and screens take turns, so all of them are used. With SANITY_FULL=1 all styles drive everything. */
const games: { course: string; truck: string; style: Style; screen: Screen }[] = [];
for (const course of courses) for (const truck of trucks) { const n = COURSES.indexOf(course) + TRUCKS.indexOf(truck), turn = process.env.SANITY_FULL === '1' || process.env.SANITY_STYLES ? styles : [styles[n % 2], ...n % 4 === 0 ? [styles[2]] : [], ...n % 4 === 3 ? [styles[3]] : []]; for (const style of turn) games.push({ course, truck, style, screen: screens[games.length % screens.length] }); }

async function play(page: Page, course: string, truck: string, style: Style, touch: boolean): Promise<Report> {
  await page.addInitScript(() => { const w = window as any, real = window.requestAnimationFrame.bind(window); w.__queue = []; w.__manual = false; window.requestAnimationFrame = f => { if (w.__manual) return w.__queue.push(f); return real(t => { if (w.__manual) w.__queue.push(f); else f(t); }); }; });
  const press = (s: string) => touch ? page.tap(s) : page.click(s); await page.goto('/'); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 });
  await press(`[data-c=${course}]`); for (let i = 0; i < TRUCKS.indexOf(truck); i++) await press('#next'); await page.waitForFunction(([c, t]) => { const r = (window as any).redclay; return r.game?.course === c && r.game.sp.id === t && !(document.getElementById('go') as HTMLButtonElement).disabled; }, [course, truck]); await press('#go'); await expect(page.locator('#hud')).toBeVisible();
  await page.evaluate(sitDown, player.toString()); const limit = course === 'race' ? 420 : 1200; let part = 0; while (!await page.evaluate(driveOn, { style, touch, frames: 900, limit })) { if (part++ === 1) await page.screenshot({ path: `${OUT}/${course}-${truck}-${style}-drive.png` }); } return page.evaluate(report);
}

for (const { course, truck, style, screen } of games) {
  const [width, height, touch] = SCREENS[screen];
  test.describe(`${course}, ${truck}, ${screen}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    test(`${TAKES[style]} plays from the title to the result`, async ({ page }) => {
      const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      const r = await play(page, course, truck, style, touch), name = `${course}-${truck}-${style}-${screen}`; await page.screenshot({ path: `${OUT}/${name}.png` });
      console.log(name, `${r.end} at ${r.at.toFixed(0)} m, ${r.seconds.toFixed(0)} s, ${r.stars} stars, medal ${r.medal}, ${r.tows} tows, axles ${r.health.map(h => Math.round(h * 100)).join('/')}, longest without help ${r.longestStuck.toFixed(0)} s`, r.where.length ? `\n    winch: ${r.where.join('; ')}\n    said: ${r.said.slice(-14).join(' / ')}` : '');
      expect(r.faults).toEqual([]); expect(errors).toEqual([]); expect(r.end).toBe('done'); await expect(page.locator('#panel')).toBeVisible();
      expect(r.longestStuck, 'seconds stuck before the winch was offered').toBeLessThan(25);
      if (course !== 'race') { expect(r.passed).toBe(course === 'trail' ? 11 : 10); }
      if (style === 'careful') { if (course === 'race') expect(r.medal).toBeGreaterThan(0); else { expect(r.tows).toBe(0); expect(r.stars).toBe(3); } }
      if (style === 'learner') expect(r.tows, 'the advice should get a beginner through').toBeLessThanOrEqual(8);
      // the result is still there tomorrow
      const shown = course === 'race' ? /Best: \d:\d\d/ : /Best: \d of 3 stars/; await page.reload(); await expect(page.locator('#go')).toHaveText('Drive', { timeout: 60_000 }); await expect(page.locator('#goal')).toContainText(shown);
    });
  });
}
