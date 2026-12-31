// With COVER=1 the browser tests also note which lines of the drawing, the controls and the sound really ran. See `npm run cover:ui`.
import type { Page } from '@playwright/test';
import { CoverageReport } from 'monocart-coverage-reports';

export const COVER = process.env.COVER === '1';
export const lines = (): CoverageReport => new CoverageReport({ name: 'Lines run by the browser tests', outputDir: 'coverage/ui', reports: [['console-details', {}], ['v8-json', {}], ['json-summary', {}]], cleanCache: false, entryFilter: { '**/assets/index-*.js': true, '**/assets/main-*.js': true, '**/assets/preload-helper-*.js': true, '**/*': false }, sourceFilter: { '**/src/view/*.ts': true, '**/*': false } });
const begin = (page: Page): Promise<void> => page.coverage.startJSCoverage({ resetOnNavigation: false });
export const stop = async (page: Page): Promise<void> => { for (const e of await page.coverage.stopJSCoverage()) if (/assets\/(index|main|preload-helper)-/.test(e.url)) await lines().add([e]); };
/** The browser forgets what a page ran once it is left, so the notes are taken before every reload. */
export const note = async (page: Page): Promise<void> => { if (!COVER) return; await stop(page); await begin(page); };
export const start = async (page: Page): Promise<void> => {
  await begin(page); const reload = page.reload.bind(page), goto = page.goto.bind(page);
  page.reload = async o => { await note(page); return reload(o); }; page.goto = async (u, o) => { await note(page); return goto(u, o); };
};
