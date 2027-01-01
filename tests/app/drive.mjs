// The real app on a (virtual) Android phone: installs it, plays it with taps on the glass, and uses the phone's own buttons.
//   node tests/app/drive.mjs path/to/app.apk        ends with 1 when the app fails a step, with 3 when the virtual phone itself died
// It reads the page inside a test build through adb and the web view's own debugging door. What a stand-in for the phone can show is tested in
// tests/ui; this is what only the app can. It says nothing about smoothness: a virtual phone paints without a graphics chip.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const PKG = 'com.rxstack.redclayrun', OUT = 'test-results/app', PORT = 9333; mkdirSync(OUT, { recursive: true });
const ADB = process.env.ANDROID_HOME ? `${process.env.ANDROID_HOME}/platform-tools/adb` : 'adb', run = a => execFileSync(ADB, a, { maxBuffer: 1 << 28, timeout: /install|start/.test(a.join(' ')) ? 120_000 : 40_000, stdio: ['ignore', 'pipe', 'pipe'] });
/** A virtual phone under load drops off the line now and then and comes back. */
const adb = (...a) => { for (let i = 0; ; i++) try { return run(a); } catch (e) { if (i > 2 || e.code !== 'ETIMEDOUT' && !/offline|closed|no devices|not found/.test(String(e.stderr))) throw e; console.log('  (the phone dropped off the line)'); execFileSync('sleep', ['3']); try { run(['wait-for-device']); } catch { /* once more */ } } }, sh = c => adb('shell', c).toString().trim();
const wait = ms => new Promise(r => setTimeout(r, ms)), shot = n => writeFileSync(`${OUT}/${n}.png`, adb('exec-out', 'screencap', '-p'));
const until = async (what, f, secs = 90) => { const end = Date.now() + secs * 1000; for (;;) { if (await f()) return; if (Date.now() > end) assert.fail(`waited in vain: ${what}`); await wait(500); } };
const step = async (name, f) => { const t = Date.now(); try { await f(); console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { bad++; if (e.code === 'ETIMEDOUT') { console.log(`      ${name}\nThe phone is gone: nothing said about the app.`); process.exit(3); } console.log(`FAIL  ${name}: ${e.message}`); try { shot('failed'); console.log(sh('dumpsys activity lastanr').split('\n').slice(0, 6).join('\n')); console.log(sh('logcat -d -t 400 *:W').split('\n').filter(l => /redclay|chromium|capacitor|AndroidRuntime|ANR/i.test(l)).slice(-40).join('\n')); } catch { console.log('The phone is gone: nothing said about the app.'); process.exit(3); } if (!door || bad > 3) process.exit(1); } };
let bad = 0; // the steps after a failure still run: each says something of its own

let door = null, game = ''; // the page's debugging door, and the number of the process it belongs to
const running = () => sh(`pidof ${PKG} || true`).split(' ')[0];
/** Opens the door to the page inside the app. */
const attach = async () => {
  door?.close(); let at;
  await until('the page inside the app', async () => { const pid = running(); if (!pid) return false; game = pid; try { adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`); at = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(p => p.type === 'page')?.webSocketDebuggerUrl; } catch { return false; } return !!at; });
  const d = new WebSocket(at); await new Promise((ok, no) => { d.onopen = ok; d.onerror = () => no(new Error('the page let nobody in')); }); door = d;
  d.onmessage = m => { const o = JSON.parse(m.data); page.open.get(o.id)?.ok(o); page.open.delete(o.id); }; d.onclose = () => { if (door === d) for (const [id, q] of page.open) { page.open.delete(id); q.no(new Error(SHUT)); } };
};
const SHUT = 'the line to the page broke';
/** Asks the page inside the app; `f` runs there. The line to a virtual phone breaks now and then: then it asks once more, but only the same running game. */
const page = async (f, ...args) => {
  for (let i = 0; ; i++) try {
    if (door.readyState !== 1) throw new Error(SHUT);
    const id = ++page.n, said = new Promise((ok, no) => { page.open.set(id, { ok, no }); setTimeout(() => no(new Error('the page does not answer')), 60_000); }); door.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true } }));
    const { result } = await said; if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'the page failed'); return result.result.value;
  } catch (e) { if (e.message !== SHUT || i > 2) throw e; console.log('  (the line to the page broke)'); const was = game; await attach(); assert.equal(game, was, 'the game itself went down'); }
};
page.n = 0; page.open = new Map();
const start = async () => { sh(`am start -W -n ${PKG}/.MainActivity`); await attach(); await until('the game is loaded', () => page(() => document.getElementById('go')?.textContent === 'Drive' && !document.getElementById('go').disabled || globalThis.redclay?.screen === 'pause'), 180); };
/** From wherever the step before left it, to the first screen. */
const home = async () => { await start(); if (await page(() => redclay.screen) !== 'title') await page(() => document.getElementById('phome').click()); await until('the first screen', () => page(() => redclay.screen === 'title' && !document.getElementById('go').disabled)); };
/** A finger on the glass, on the element, `high` from its top (0 to 1), for so many ms: a real one stays for a tenth of a second or two. */
const touch = async (q, ms = 150, high = 0.5) => { const [x, y] = await page((q, high) => { const r = document.querySelector(q).getBoundingClientRect(), k = devicePixelRatio; return [Math.round((r.left + r.width / 2) * k), Math.round((r.top + r.height * high) * k)]; }, q, high); sh(`input swipe ${x} ${y} ${x} ${y} ${ms}`); };
const on = (what, want) => until(`screen ${want} after ${what}`, () => page(w => redclay.screen === w, want)), front = () => sh('dumpsys window').split('\n').some(l => /mCurrentFocus/.test(l) && l.includes(PKG));
/** Does the app keep the screen on? An open debugging door does that by itself, so it is shut while we look. */
const awake = async () => { const was = door; door = null; was.close(); await wait(1200); const w = sh('dumpsys window windows').split(/(?=Window #\d)/).find(q => new RegExp(`^Window #\\d+ Window\\{[^}]*${PKG}/`).test(q)) ?? ''; await attach(); return /KEEP_SCREEN_ON/.test(w); };

sh('wm size 360x800'); sh('wm density 140'); // the same shape as ever, with a ninth of the dots: it paints without a graphics chip
sh('settings put global window_animation_scale 0'); sh('settings put secure immersive_mode_confirmations confirmed'); sh('svc wifi disable'); sh('svc data disable'); // no internet, from the first start
if (process.argv[2]) adb('install', '-r', process.argv[2]); sh(`logcat -c`);
await step('starts without internet, lying, over the whole screen, and the physics runs', async () => {
  await start(); await wait(3000); shot('title'); const s = await page(() => ({ w: innerWidth, h: innerHeight, wide: screen.width, tall: screen.height, dots: devicePixelRatio, app: !!Capacitor.Plugins.Phone, browser: navigator.userAgent.match(/Chrome\/\d+/)[0] })); console.log(JSON.stringify(s));
  assert(s.w > s.h, 'lying'); assert(Math.abs(s.w - s.wide) <= 1 && Math.abs(s.h - s.tall) <= 1, 'the whole screen'); assert(s.app, 'the app side answers'); assert(!sh(`dumpsys package ${PKG}`).includes('android.permission.INTERNET'), 'asks for no internet');
});
await step('drives with a thumb held on the gas, and the screen stays on', async () => {
  await page(() => { globalThis.got = []; for (const n of ['pointerdown', 'pointerup', 'pointercancel', 'click']) addEventListener(n, e => got.push(`${n} ${e.target.id || e.target.tagName} ${Math.round(e.clientX)},${Math.round(e.clientY)}`), { capture: true }); });
  await touch('#go'); await on('Drive', 'play').catch(async e => { throw new Error(`${e.message}. The page got: ${JSON.stringify(await page(() => [got, redclay.screen, document.getElementById('go').getBoundingClientRect(), document.elementFromPoint(95, 375)?.id]))}`); }); const at = await page(() => redclay.game.truck.s); for (let i = 0; i < 6 && await page(a => redclay.game.truck.s < a + 2, at); i++) await touch('#pg', 6000, 0.25);
  assert(await page(a => redclay.game.truck.s > a + 1, at), 'the truck moved'); shot('driving'); await until('the screen stays on', awake, 15); console.log(' ', await page(() => redclay.pace.report()));
});
await step('the phone is asked to shake', async () => { await page(() => { redclay.feel.on = true; redclay.feel.snap(); }); await until('the phone notes a push from the game', () => sh('dumpsys vibrator_manager').includes(PKG), 30); });
await step('the back button pauses, goes to the first screen, then leaves without closing the game', async () => {
  const back = () => sh('input keyevent 4'); back(); await on('back', 'pause'); await wait(2500); shot('paused'); console.log(' ', await page(() => document.getElementById('ptable').textContent));  back(); await on('back', 'title'); back(); await until('away', () => !front()); const pid = sh(`pidof ${PKG}`); await start(); assert.equal(sh(`pidof ${PKG}`), pid, 'the same game, not a new one'); await on('coming back', 'title');
});
await step('the screen may sleep in the pause and on the first screen', async () => {
  const flags = () => sh('dumpsys window windows').split('\n').filter(l => /Window #|fl=|KEEP_SCREEN_ON|mHoldScreen/.test(l)).map(l => l.trim().slice(0, 220)).join('\n    '); await home(); console.log('  on the first screen:', await awake()); await touch('#go'); await on('Drive', 'play'); await until('on while driving', awake, 15); await touch('#pause'); await on('pause', 'pause');
  await until('off in the pause', async () => !await awake(), 20).catch(async e => { console.log('  asked for:', await page(async () => { await Capacitor.Plugins.Phone.awake({ on: false }); return 'off, once more'; }), await awake(), '\n    ' + flags()); throw e; }); await touch('#phome'); await on('Trucks', 'title');
});
await step('a call in the middle of the drive pauses it', async () => { await home(); await touch('#go'); await on('Drive', 'play'); sh('input keyevent 3'); await until('away', () => !front()); await start(); await on('coming back', 'pause'); await touch('#phome'); await on('Trucks', 'title'); });
await step('a hot phone paints fewer dots until it has cooled down', async () => { const dots = () => page(() => document.getElementById('view').width); await until('ready', () => page(() => !document.getElementById('go').disabled)); const cool = await dots(); sh('cmd thermalservice override-status 3'); await until('fewer dots', async () => await dots() < cool, 30); sh('cmd thermalservice reset'); await until('as before', async () => await dots() === cool, 30); });
await step('results outlive the browser inside the app', async () => {
  await home(); await touch('[data-c=desert]'); await until('desert', () => page(() => document.querySelector('[data-c=desert]').getAttribute('aria-pressed') === 'true')); await wait(1500); sh(`am force-stop ${PKG}`); sh(`run-as ${PKG} rm -rf app_webview`); await start(); assert.equal(await page(() => document.querySelector('[data-c=desert]').getAttribute('aria-pressed')), 'true');
});
await step('nothing crashed', async () => { assert(!sh('logcat -d -b crash').includes(PKG)); });
door.close(); if (bad) { console.log(`${bad} steps failed.`); process.exit(1); } console.log('The app works.'); process.exit(0);
