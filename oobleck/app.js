import { Fluid, Run, PHI_START, SUNK, fluidity } from './physics.js';
import { View } from './view.js';
import * as sound from './sound.js';

const $ = id => document.getElementById(id);
const canvas = $('view'), W = 96;
let view, fluid, phi = PHI_START, run = new Run(), started = false;
let message = '指で触れてみてください', until = 0, best = 0;
try { best = +localStorage.getItem('oobleck-best') || 0; } catch { /* 保存できなくても動く */ }

function setPhi(v) {
  phi = fluid.phi = v;
  // 薄い液は叩いても詰まらないので、乾いた質感も出さない
  fluid.dryness = Math.min(1, Math.max(0, 1 - fluidity(6, v) / 0.006));
}
function makeFluid() {
  const ht = Math.max(8, Math.round(W * canvas.clientHeight / canvas.clientWidth));
  if (fluid?.ht === ht) return;
  fluid = new Fluid(W, ht); setPhi(phi);
}
function say(t, ms = 1600) { message = t; until = performance.now() + ms; }
function text(el, v) { if (el.textContent !== v) el.textContent = v; }

const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width]; };
canvas.addEventListener('pointerdown', e => {
  if (!started) return;
  e.preventDefault(); sound.unlock();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* 合成イベント */ }
  fluid.press(e.pointerId, ...pos(e));
  sound.slap(fluid.dryness);
  if (fluid.dryness > 0.5) navigator.vibrate?.(12);
});
canvas.addEventListener('pointermove', e => fluid.move(e.pointerId, ...pos(e)));
canvas.addEventListener('pointerup', e => { const f = fluid.release(e.pointerId); if (f) run.lift(f); });
canvas.addEventListener('pointercancel', e => fluid.release(e.pointerId));
canvas.addEventListener('contextmenu', e => e.preventDefault());

function status(now) {
  const fs = [...fluid.fingers.values()];
  if (now < until) return message;
  if (fs.some(f => f.z >= SUNK)) return '沈みました。指を離してください';
  if (fs.some(f => f.age > 0.25 && f.flow > 0.002)) return '力が抜けて、沈んでいきます';
  if (fs.length) return fluid.dryness > 0.5 ? '固まって支えています' : '薄いので支えきれません';
  if (run.steps) return 'そのまま交互に叩いてください';
  return fluid.dryness > 0.5 ? '指2本で交互に叩くと、液の上を走れます' : '片栗粉が少なく、叩いても固まりません';
}
function play(dt, now) {
  let sank = false;
  for (const f of fluid.fingers.values()) if (!f.sunk && f.z >= SUNK) { f.sunk = sank = true; sound.gulp(); }
  const done = run.tick(dt, fluid.fingers.size > 0, sank);
  if (done > 1) {
    const record = done > best;
    if (record) { best = done; try { localStorage.setItem('oobleck-best', best); } catch { /* 同上 */ } }
    say(`${done}歩で${sank ? '沈みました' : '止まりました'}${record ? '。最高記録です' : ''}`, 2200);
  }
  text($('steps'), String(run.steps)); text($('best'), best ? `最高 ${best}歩` : ''); text($('status'), status(now));
}

// 開始前の見本: 叩く指と、ゆっくり沈む指を交互に見せる
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let demoT = 0.9;
function demo(dt) {
  if (still) return;
  const a = fluid.ht / W, t0 = demoT % 4.5; demoT += dt; const t = demoT % 4.5;
  const on = s => t0 < s && t >= s;
  for (const [i, s] of [1, 1.3, 1.6, 1.9].entries()) {
    if (on(s)) fluid.press('d' + i, i % 2 ? 0.66 : 0.36, a * (0.42 - i * 0.085));
    if (on(s + 0.12)) fluid.release('d' + i);
  }
  if (on(2.6)) fluid.press('hold', 0.5, a * 0.3);
  if (on(4)) fluid.release('hold');
}

$('start').onclick = () => {
  sound.unlock(); started = true; fluid.fingers.clear();
  $('intro').hidden = true; for (const el of document.querySelectorAll('.readout,.controls')) el.hidden = false;
};
$('phi').oninput = e => {
  setPhi(e.target.value / 100); text($('phiText'), e.target.value + '%'); fluid.calm = false;
};
$('sound').onclick = e => {
  const on = e.target.getAttribute('aria-pressed') !== 'true';
  e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? '音 オン' : '音 オフ'; sound.setSound(on);
};
$('about').onclick = () => $('aboutDialog').showModal();

let prev = performance.now(), slow = 0;
function loop(now) {
  const real = (now - prev) / 1000; prev = now;
  // 描画が遅い端末でも時間の進みが変わらないよう、計算を分けて追いつかせる
  const span = Math.min(0.12, Math.max(0.001, real)), n = Math.ceil(span * 30), dt = span / n;
  slow = Math.max(0, slow + (real > 0.03 && real < 0.5 ? 1 : -1));
  if (slow > 40) { view.coarser(); slow = 0; }
  for (let i = 0; i < n; i++) {
    if (!started) demo(dt);
    fluid.step(dt);
    if (started) play(dt, now);
  }
  view.render(fluid, now / 1000);
  requestAnimationFrame(loop);
}
try {
  view = new View(canvas); makeFluid();
  addEventListener('resize', () => { view.resize(); makeFluid(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
  requestAnimationFrame(loop);
} catch (e) {
  console.error(e); $('start').hidden = true;
  $('startNote').textContent = 'このブラウザでは描画に必要なWebGL2が使えません。iOS 15以降のSafariか、最近のChromeで開いてください。';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
