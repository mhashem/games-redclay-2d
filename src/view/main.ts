import 'pixi.js/unsafe-eval'; // despite its name: lets PixiJS run on pages that forbid eval
import { Application, Assets } from 'pixi.js';
import { better, CHECKPOINTS, Game, NAMES, type CourseName, type GameEvent } from '../sim/game';
import type { Ground } from '../sim/ground';
import { STEP } from '../sim/truck';
import { torqueAt, TRUCKS } from '../sim/trucks';
import { Feel } from './feel';
import { clock, Hud, percent } from './hud';
import { Controls, press } from './input';
import { Pace } from './pace';
import { phone } from './phone';
import { Scene, type View } from './scene';
import { Sound } from './sound';
import { bestOf, keep, read, write } from './store';

const $ = (id: string) => document.getElementById(id)!, VIEWS: View[] = ['side', 'close'];
let game: Game, scene: Scene, hud: Hud, course: CourseName = read<CourseName>('course', 'trail'), pick = read('truck', 0), screen: 'title' | 'play' | 'pause' | 'done' = 'title', ready = false, broken = false, owed = 0, last = 0, doneIn = 0, loading = 0;
if (!TRUCKS[pick]) pick = 0; // a damaged save
const saved = read<unknown>('paints', []), paints = TRUCKS.map((P, i) => { const c: unknown = Array.isArray(saved) ? saved[i] : 0; return P.paints?.[c as number] ? c as number : 0; }), sound = new Sound(), grounds: Partial<Record<CourseName, Ground>> = {}; if (!read('sound', true)) { sound.toggle(); $('mute').setAttribute('aria-pressed', 'false'); $('waves').style.display = 'none'; }

/** Dots per unit of the page at full sharpness. */
const FULL = Math.min(devicePixelRatio || 1, 2), pace = new Pace(read('sharp', 0)), feel = new Feel((ms, strength) => phone.pulse(ms, strength), phone.buzzes && read('feel', true));
const sharpen = (): void => { scene.app.renderer.resize(innerWidth, innerHeight, FULL * pace.sharp); };

const controls = new Controls({
  range: r => { if (!game.setRange(r)) { sound.refuse(); feel.refuse(); } }, locks: () => { if (!game.lockSteps()) return; game.stepLocks(); sound.clunk(); feel.clunk(); }, tyres: () => { const was = game.truck.psi; if (game.stepTyres()) sound.air(game.truck.psi < was); else sound.refuse(); }, crawl: () => { game.stepCrawl(); sound.gear(); },
  gear: w => game.askGear(w), auto: () => { game.setManual(!game.manual); sound.gear(); }, view: () => { scene.view = VIEWS[(VIEWS.indexOf(scene.view) + 1) % 2]; layout(); hud.toast({ side: 'Wide view', close: 'Close view' }[scene.view]); },
  winch: () => game.rescue(), pause: () => screen === 'play' ? pause() : screen === 'pause' ? resume() : undefined, first: () => sound.start(),
  sound: () => { const on = sound.toggle(); write('sound', on); $('mute').setAttribute('aria-pressed', String(on)); $('waves').style.display = on ? '' : 'none'; }
}, () => screen === 'play');

const PITCH: Record<CourseName, string> = {
  trail: 'Eleven jungle obstacles. No clock: pick the range, let air out of the tyres and crawl. Rush it and an axle breaks.', race: '2.4 km of red dirt against the clock: jumps, mud, ruts and two streams.',
  desert: 'Ten obstacles in the dunes: soft sand, whoops, rock shelves and two big climbs. Low pressure and momentum.', snow: 'Ten obstacles over a frozen pass: ice, drifts, a log road, a broken bridge and a cold stream. Little grip, gentle feet.', canyon: 'Ten obstacles on red rock: stairs, three gullies, a steep slab and a washed-out road. Slow and exact.'
};
function newGame(): void { const P = TRUCKS[pick]; game = new Game(course, P, bestOf(course, P.id), grounds[course]); grounds[course] = game.ground; scene.setGame(game, paints[pick]); sound.place(course); owed = 0; }
/** Tell the scene how much of the screen the gauges cover, so the truck stays in the clear. */
function layout(): void {
  // Only Safari on a phone or tablet knows `standalone`. Opened from the home screen or inside another page nothing floats over the game
  document.documentElement.classList.toggle('floating', (navigator as Navigator & { standalone?: boolean }).standalone === false && self === top);
  const H = innerHeight; hud?.resize(); if (!scene) return; const box = (id: string) => $(id).getBoundingClientRect(), upright = innerWidth < H && innerWidth <= 700;
  if (screen === 'title') scene.beside(innerWidth > H ? box('next').right + 8 : 0); /* the truck stands beside the words, or above them */
  scene.cover = screen === 'title' ? innerWidth > H ? [0.06, 0] : [Math.min(0.8, Math.max(0.5, (H - box('head').top + 6) / H)), 0] : [box('dash').height ? (H - box('dash').top) / H * (upright ? 1 : 0.85) : 0.2, upright ? 0.17 : 0.12];
}

// ---------- Title ----------
async function title(): Promise<void> {
  screen = 'title'; $('title').hidden = false; $('hud').hidden = true; $('panel').hidden = true; sound.silence(); const P = TRUCKS[pick], turn = ++loading; void (async () => { if (document.fullscreenElement) await document.exitFullscreen().catch(() => { }); })();
  for (const b of document.querySelectorAll<HTMLElement>('#events button')) b.setAttribute('aria-pressed', String(b.dataset.c === course));
  $('pitch').textContent = PITCH[course];
  const b = bestOf(course, P.id), m = P.medals2D ?? []; $('tname').textContent = P.name; $('tkind').textContent = P.kind ?? '';
  const power = Math.max(...Array.from({ length: 200 }, (_, i) => i * 50 * torqueAt(P.torque, i * 50) / 7120.9)), SPEC: [string, string][] = [['Power', `${Math.round(power)} hp`], ['Torque', `${Math.max(...P.torque.map(q => q[1]))} Nm`], ['Tyres', `${P.tyre.inch ?? Math.round(P.tyre.od / 25.4)} in`], ['Weight', `${(P.mass / 1000).toFixed(1)} t`]];
  $('specs').innerHTML = SPEC.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join(''); $('goal').textContent = course !== 'race' ? b ? `Best: ${b.stars} of 3 stars in ${clock(b.time)}, ${b.tows} tow${b.tows === 1 ? '' : 's'}` : 'Three stars: no winch, both axles at 75% or better' : b ? `Best: ${clock(b.time)}. Gold ${clock(m[0])}` : `Gold ${clock(m[0])}, silver ${clock(m[1])}, bronze ${clock(m[2])}`;
  $('paints').replaceChildren(...(P.paints ?? []).map((c, i) => { const q = document.createElement('button'); q.style.setProperty('--c', c); q.setAttribute('aria-label', `Paint ${i + 1}`); q.setAttribute('aria-pressed', String(i === paints[pick])); press(q, () => { paints[pick] = i; write('paints', paints); void title(); }); return q; }));
  if (!ready || broken) return; const go = $('go') as HTMLButtonElement; go.disabled = true; try { await Promise.all([scene.loadTruck(P.id, paints[pick]), scene.loadLand(course)]); } catch (e) { if (turn === loading) failed(e); return; } if (turn !== loading) return; newGame(); scene.showcase = true; go.disabled = false; go.textContent = 'Drive'; layout();
}
for (const b of document.querySelectorAll<HTMLElement>('#events button')) press(b, () => { course = b.dataset.c as CourseName; write('course', course); void title(); });
const flip = (d: number) => { pick = (pick + d + TRUCKS.length) % TRUCKS.length; write('truck', pick); void title(); }; press($('prev'), () => flip(-1)); press($('next'), () => flip(1)); press($('go'), () => { if (broken) location.reload(); else begin(); });

// ---------- Driving ----------
function begin(): void {
  loading++; // a truck still on its way must not replace the one that drives off
  if (screen !== 'title' || game.time > 0 || game.phase === 'done') newGame(); $('title').hidden = true; $('panel').hidden = true; $('hud').hidden = false; $('toast').hidden = true; $('big').textContent = ''; screen = 'play'; scene.showcase = false; scene.view = 'side'; doneIn = 0; last = 0; pace.start(); write('sharp', pace.level); feel.settle(); sharpen(); phone.awake(true); controls.release(); (document.activeElement as HTMLElement | null)?.blur();
  layout(); hud.update(game, 0, true); layout(); if (game.trail) hud.toast(game.course === 'snow' && game.sp.rearTyre?.tyre.chains ? 'Snow chains are on the rear wheels. Take a run-up' : 'Softer tyres grip better: tap Tyres before you go'); else { hud.big('3', 1); sound.count(false); }
}
function pause(): void { if (screen !== 'play' || game.phase === 'done') return; screen = 'pause'; controls.release(); sound.silence(); phone.awake(false); card('Paused', clock(game.time), game.trail ? `${game.passed} of ${game.ground.course.obs.length} obstacles, ${game.tows} tow${game.tows === 1 ? '' : 's'}` : `${Math.round(game.progress * 100)}% of the course`, phone.test ? [['This phone', pace.report()]] : [], 'Keep driving'); }
function resume(): void { $('panel').hidden = true; screen = 'play'; last = 0; owed = 0; phone.awake(true); controls.release(); }
function card(head: string, big: string, sub: string, rows: [string, string][], go: string): void { $('phead').textContent = head; $('ptime').innerHTML = big; $('psub').textContent = sub; $('ptable').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join(''); $('pgo').textContent = go; $('pagain').hidden = go !== 'Keep driving'; $('pfeel').hidden = go !== 'Keep driving' || !phone.buzzes; $('panel').hidden = false; }
press($('pgo'), () => screen === 'pause' ? resume() : begin()); press($('pagain'), begin); press($('phome'), () => void title());
const tellFeel = (): void => { $('pfeel').textContent = feel.on ? 'Vibration on' : 'Vibration off'; $('pfeel').setAttribute('aria-pressed', String(feel.on)); }; tellFeel();
press($('pfeel'), () => { feel.on = !feel.on; write('feel', feel.on); tellFeel(); feel.clunk(); });
phone.onBack(() => screen === 'play' ? pause() : screen === 'title' ? phone.leave() : void title()); phone.onAway(pause); phone.onHeat(hot => { pace.heat(hot); if (ready) sharpen(); });

function finished(): void {
  screen = 'done'; controls.release(); sound.silence(); phone.awake(false); const r = game.result(), id = game.sp.id, old = bestOf(game.course, id), record = better(game.course, r, old), count = (n: number, what: string) => n ? `${n} ${what}${n === 1 ? '' : 's'}` : '', rolls = count(game.rolls, 'rollover'); if (record) keep(game.course, id, r);
  if (game.trail) { const star = (on: boolean) => `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''}"><path d="M12 1.8l3.2 6.8 7.4.9-5.5 5.1 1.4 7.3L12 18.3 5.5 21.9l1.4-7.3L1.4 9.5l7.4-.9z"/></svg>`; card(['', 'Made it', 'Good driving', 'Clean run'][r.stars], `<span role="img" aria-label="${r.stars} of 3 stars">${star(true)}${star(r.stars > 1)}${star(r.stars > 2)}</span>`, `${clock(r.time)}, ${r.tows} tow${r.tows === 1 ? '' : 's'}${rolls ? ` (${rolls})` : ''}, axles ${game.truck.health.map(percent).join(' and ')}${record && old ? '. Your best yet' : ''}`, game.ground.course.obs.map((o, i) => [NAMES[o.kind][0], (game.costs[i] ?? 0) > 0.005 ? `-${Math.ceil(game.costs[i] * 100)}% axle` : 'clean']), 'Drive again'); }
  else { const gap = (i: number) => old && old.splits[i] !== undefined ? ` (${r.splits[i] < old.splits[i] ? '' : '+'}${(r.splits[i] - old.splits[i]).toFixed(1)})` : ''; card(['Finished', 'Bronze', 'Silver', 'Gold'][r.medal], clock(r.time), (record && old ? 'Your best yet' : old ? `Best ${clock(old.time)}` : 'First run on the board') + (game.fined ? `. ${[rolls, count(game.blows, 'hard blow')].filter(Boolean).join(', ')}: +${game.fined} s` : ''), r.splits.map((s, i) => [i < CHECKPOINTS.length ? `Checkpoint ${i + 1}` : 'Finish', clock(s) + gap(i)]), 'Race again'); }
}

function hear(e: GameEvent): void {
  switch (e.type) {
    case 'say': hud.toast(e.text, e.bad); break; case 'count': hud.big(String(e.left), 1); sound.count(false); break; case 'go': hud.big('Go', 0.6); sound.count(true); break;
    case 'up': case 'down': sound.gear(); feel.gear(); break; case 'refuse': sound.refuse(); feel.refuse(); hud.toast('Too fast for that gear', true); break; case 'range': sound.clunk(); feel.clunk(); break;
    case 'splash': sound.splash(); break; case 'hit': sound.hit(e.v); feel.hit(e.v); scene.hit(e.v * 0.012); break; case 'land': sound.land(); feel.land(); scene.hit(0.05); break;
    case 'break': sound.snap(); feel.snap(); scene.hit(0.1); hud.toast(`The ${e.axle ? 'rear' : 'front'} axle snapped: ${e.why === 'blow' ? 'too hard a hit' : 'too much gas'}`, true); break;
    case 'rolled': hud.toast(game.trail ? 'On the roof: that counts as a winch' : 'On the roof: the run is stopped', true); break; case 'righted': sound.clunk(); feel.settle(); hud.toast(`Back on the road. The rollover cost ${e.cost} s`, true, 3.4); break;
    case 'blow': hud.toast(`Hard blow: +${e.cost} s${game.blows === 1 ? '. Lift before jumps and dips' : ''}`, true); break;
    case 'cleared': sound.passed(); feel.passed(); hud.toast(e.cost > 0.005 ? `${e.name} cleared, it cost ${Math.ceil(e.cost * 100)}% of an axle` : `${e.name} cleared`, e.cost > 0.005); break;
    case 'checkpoint': sound.passed(); feel.passed(); hud.toast(e.gap === null ? `Checkpoint ${game.passed}: ${clock(game.time)}` : `${e.gap < 0 ? '−' : '+'}${Math.abs(e.gap).toFixed(1)} s`, e.gap !== null && e.gap > 0); break;
    case 'towed': sound.clunk(); feel.settle(); hud.toast(game.trail ? `Winched back. ${e.tip}` : 'Back on the road', false, 3.4); break; case 'done': sound.finish(); doneIn = 1.4; break;
  }
}
/** Milliseconds: physics for 1/60 s of game time, and laying out one picture. */
const cost = { sim: 0, draw: 0, frames: 0 };
/** Move the game on by whole steps of 1/120 s, whatever the screen does. */
function tick(seconds: number): void { owed = Math.min(owed + seconds, 0.12); let n = 0; const a = performance.now(); while (owed >= STEP) { owed -= STEP; n++; game.step(controls.read(game.trail, game.truck.low)); }
  if (n) cost.sim += ((performance.now() - a) / n * 2 - cost.sim) * 0.05; // for 1/60 s of game time, however many steps this picture needed
  for (const e of game.events.splice(0)) hear(e); }

function frame(now: number): void {
  requestAnimationFrame(frame); if (!game || !ready) return; const gap = last ? now - last : 0, dt = Math.min(gap / 1000, 0.1); last = now; 
  if (screen === 'play' && pace.frame(gap)) { write('sharp', pace.level); sharpen(); }
  if (screen === 'play' || screen === 'done') { tick(dt); feel.update(game.truck, screen === 'play' && game.phase === 'drive', dt); hud.update(game, dt); if (doneIn && (doneIn -= dt) <= 0) { doneIn = 0; finished(); } } const b = performance.now();
  sound.update(game.truck, screen === 'play' || screen === 'done', dt); scene.draw(screen === 'pause' ? 0 : dt, screen === 'play' ? owed : 0); const c = performance.now(); cost.draw += (c - b - cost.draw) * 0.05; cost.frames++;
}

function failed(e: unknown): void { broken = true; ready = false; console.warn(e); dispatchEvent(new Event('trouble')); /* see start.ts */ }

async function boot(): Promise<void> {
  void title(); document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); sound.sleep(true); } else sound.sleep(false); }); // from the start: a tap while it loads already wakes the sound
  try {
    Assets.setPreferences({ preferWorkers: false }); const app = new Application(); await app.init({ canvas: $('view') as HTMLCanvasElement, resizeTo: window, preference: 'webgl', antialias: true, autoDensity: true, resolution: FULL, background: 0x9fb49a, autoStart: false, sharedTicker: false, powerPreference: 'high-performance' });
    scene = new Scene(app); scene.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; hud = new Hud(); scene.load(); await document.fonts.load('700 20px "Saira Condensed"').catch(() => []);
    ready = true; await title(); const fit = () => { app.resize(); layout(); }; addEventListener('resize', fit); addEventListener('orientationchange', fit); addEventListener('pagehide', pause); requestAnimationFrame(frame);
  } catch (e) { failed(e); }
}
void boot();
// For the automated browser tests: read the state, and run the game faster than the clock
Object.assign(window, { redclay: { pace, feel, get game() { return game; }, get screen() { return screen; }, get scene() { return scene; }, cost, finished: () => { doneIn = 0; finished(); } } });
