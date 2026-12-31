// The real app on a (virtual) Android phone: installs it, plays it through the page inside, and uses the phone's own buttons.
//   node tests/app/drive.mjs path/to/app.apk
// Playwright talks to the web view of a test build over adb. What a stand-in can show is tested in tests/ui; this is what only the app can.
import { _android as android } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const PKG = 'com.rxstack.redclayrun', OUT = 'test-results/app'; mkdirSync(OUT, { recursive: true });
const [phone] = await android.devices(); assert(phone, 'no phone connected'); phone.setDefaultTimeout(120_000);
const sh = async c => (await phone.shell(c)).toString().trim(), wait = ms => new Promise(r => setTimeout(r, ms)), shot = async n => writeFileSync(`${OUT}/${n}.png`, await phone.screenshot());
const until = async (what, f, secs = 60) => { for (let i = 0; i < secs * 2; i++) { if (await f()) return; await wait(500); } assert.fail(`waited in vain: ${what}`); };
const step = async (name, f) => { const t = Date.now(); try { await f(); console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { console.log(`FAIL  ${name}`); await shot('failed').catch(() => { }); console.log(await sh(`logcat -d -t 200 *:W | grep -iE "redclay|chromium|capacitor|AndroidRuntime" | tail -40`)); throw e; } };
const start = async () => { await sh(`am start -W -n ${PKG}/.MainActivity`); const p = await (await phone.webView({ pkg: PKG })).page(); await p.waitForFunction(() => document.getElementById('go')?.textContent === 'Drive', null, { timeout: 180_000 }); return p; };
const front = async () => /redclayrun/.test(await sh('dumpsys activity activities | grep -E "ResumedActivity" | head -1'));

if (process.argv[2]) await phone.installApk(process.argv[2]);
await sh('settings put global window_animation_scale 0'); await sh('svc wifi disable'); await sh('svc data disable'); // no internet, from the first start
let page;
await step('starts without internet, lying, over the whole screen, and the physics runs', async () => {
  page = await start(); await shot('title'); const s = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, wide: screen.width, tall: screen.height, wasm: typeof WebAssembly, app: !!window.Capacitor?.Plugins?.Phone })); console.log(JSON.stringify(s));
  assert(s.w > s.h, 'lying'); assert(Math.abs(s.w - s.wide) <= 1 && Math.abs(s.h - s.tall) <= 1, 'the whole screen'); assert(s.app, 'the app side answers');
  assert.doesNotMatch(await sh(`dumpsys package ${PKG}`), /android\.permission\.INTERNET: granted/, 'asks for no internet');
});
await step('drives under a real thumb on the gas', async () => {
  await page.click('#go'); const at = await page.evaluate(() => redclay.game.truck.s), b = await page.evaluate(() => { const r = document.getElementById('pg').getBoundingClientRect(), k = devicePixelRatio; return [(r.left + r.width / 2) * k, (r.top + r.height * 0.3) * k].map(Math.round); });
  await sh(`input swipe ${b[0]} ${b[1]} ${b[0]} ${b[1]} 9000`); await until('the truck moved', () => page.evaluate(a => redclay.game.truck.s > a + 1, at)); await shot('driving'); assert.match(await sh('dumpsys window | grep -iE "KEEP_SCREEN_ON" | head -3'), /KEEP_SCREEN_ON/i, 'the screen stays on');
});
await step('the motor of the phone is asked to shake', async () => {
  await page.evaluate(() => { redclay.feel.on = true; redclay.feel.settle(); redclay.feel.snap(); }); await wait(500); assert.match(await sh('dumpsys vibrator_manager 2>/dev/null || dumpsys vibrator'), new RegExp(PKG), 'the phone noted a push from the game');
});
await step('the back button pauses, goes to the first screen, then leaves without closing the game', async () => {
  const back = () => sh('input keyevent 4'); await back(); await page.waitForFunction(() => redclay.screen === 'pause'); await shot('paused'); console.log('  ', await page.evaluate(() => document.getElementById('ptable').textContent)); await back(); await page.waitForFunction(() => redclay.screen === 'title'); await back(); await until('away', async () => !await front()); page = await start(); assert.equal(await page.evaluate(() => redclay.screen), 'title');
});
await step('a call in the middle of the drive pauses it', async () => { await page.click('#go'); await sh('input keyevent 3'); await until('away', async () => !await front()); page = await start().catch(() => null) ?? page; await page.waitForFunction(() => redclay.screen === 'pause'); await page.click('#phome'); });
await step('a hot phone gets fewer dots', async () => { const dots = () => page.evaluate(() => document.getElementById('view').width), cool = await dots(); await sh('cmd thermalservice override-status 3'); await until('fewer dots', async () => await dots() < cool * 0.75, 15); await sh('cmd thermalservice reset'); await until('sharp again', async () => await dots() === cool, 15); });
await step('results outlive the browser inside the app', async () => {
  await page.click('[data-c=desert]'); await page.waitForFunction(() => document.getElementById('go').textContent === 'Drive' && !document.getElementById('go').disabled); await wait(500); await sh(`am force-stop ${PKG}`); await sh(`run-as ${PKG} rm -rf app_webview`); page = await start(); assert.equal(await page.evaluate(() => document.querySelector('[data-c=desert]').getAttribute('aria-pressed')), 'true');
});
await step('nothing crashed', async () => { assert.equal(await sh(`logcat -d -b crash | grep -c ${PKG} || true`), '0'); });
await phone.close(); console.log('The app works.');
