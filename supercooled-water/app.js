import { Ice } from './ice.js';
import { ShockMeter, START_C, FLOOR_C, NUCLEATE_C, cool, shockThreshold, growthParams } from './physics.js';
import * as sound from './sound.js';

const $ = id => document.getElementById(id);
const canvas = $('view'), readout = document.querySelector('.readout'), controls = document.querySelector('.controls');

let ice;
let state = 'intro';               // intro → cooling → freezing → frozen → melting → cooling
let temp = START_C, fromTemp = START_C, hint = '', hintUntil = 0;
let meter = new ShockMeter(), sensing = false, lastMotion = 0;
let tilt = [0, 0], tiltTo = [0, 0], ring = [0.5, 0.5, 9, 0];
let params, budget = 30, debt = 0, frame = 0, solid = 0, stalled = 0, meltFor = 0;

function setState(s) {
  state = s; document.body.dataset.state = s;
  $('melt').hidden = s !== 'frozen';
}
function say(text, ms = 1800) { hint = text; hintUntil = performance.now() + ms; }

function statusText() {
  if (performance.now() < hintUntil) return hint;
  if (state === 'freezing') return '凍っています。熱が出て温度が上がります';
  if (state === 'frozen') return `${fromTemp.toFixed(1).replace('-', '−')}℃の水が凍りました`;
  if (state === 'melting') return '溶かしています';
  if (sensing && !meter.still) return '揺れています。そっと置いてください';
  if (temp > 0) return '冷やしています';
  if (temp > NUCLEATE_C) return '0℃を下回りました。まだ水のままです';
  const act = sensing ? '叩くと凍ります' : '画面に触れると凍ります';
  return temp > FLOOR_C ? act + '。待つとさらに冷えます' : act;
}
function text(el, v) { if (el.textContent !== v) el.textContent = v; }
function updateReadout() {
  text($('temp'), (Math.abs(temp) < 0.05 ? 0 : temp).toFixed(1).replace('-', '−'));
  $('needle').style.left = (START_C - temp) / (START_C - FLOOR_C) * 100 + '%';
  text($('status'), statusText());
}

/** 衝撃を受けた。points は核ができる位置(左下原点 0..1) */
function hit(points, strength) {
  if (state !== 'cooling') return;
  ring = [...points[0], 0, Math.min(1, strength)];
  if (temp > NUCLEATE_C) {
    say(temp > 0 ? 'まだ0℃より上なので凍りません' : 'まだ冷え方が足りません');
    return;
  }
  fromTemp = temp; params = growthParams(temp); solid = stalled = debt = 0; hintUntil = 0;
  points.forEach(p => ice.nucleate(...p));
  setState('freezing');
  sound.strike(); navigator.vibrate?.(20);
}

function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x === null) return;
  const now = performance.now(), dt = Math.min(0.1, (now - lastMotion) / 1000 || 0.016);
  lastMotion = now; sensing = true;
  const shock = meter.push(a.x, a.y, a.z, dt);
  tiltTo = [a.x / 9.81, a.y / 9.81].map(v => Math.max(-0.7, Math.min(0.7, v)));
  const need = shockThreshold(temp);
  if (shock > need) {
    // 実物の核も不純物などから偶然できるので、位置は乱数で決める
    const n = Math.min(4, 1 + Math.floor((shock - need) / 6));
    hit(Array.from({ length: n }, () => [0.15 + Math.random() * 0.7, 0.15 + Math.random() * 0.6]), shock / 8);
  }
}

let wake;
async function keepAwake() {
  try { if (document.visibilityState === 'visible') wake = await navigator.wakeLock?.request('screen'); } catch { /* 省電力モードなど。なくても動く */ }
}

$('start').onclick = async () => {
  sound.unlock();
  let denied = false;
  const M = window.DeviceMotionEvent;
  // iOS はタップ直後に許可を求める必要があるので、他の await より先に呼ぶ
  if (M?.requestPermission) { try { denied = await M.requestPermission() !== 'granted'; } catch { denied = true; } }
  if (M && !denied) addEventListener('devicemotion', onMotion);
  $('intro').hidden = true; readout.hidden = controls.hidden = false;
  setState('cooling');
  if (denied) say('センサーなしで動かします。画面に触れて凍らせてください', 4000);
  keepAwake();
};
canvas.addEventListener('pointerdown', e => {
  sound.unlock();
  const r = canvas.getBoundingClientRect();
  hit([[(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height]], 0.7);
});
$('melt').onclick = () => { meltFor = 0; setState('melting'); };
$('sound').onclick = e => {
  const on = e.target.getAttribute('aria-pressed') !== 'true';
  e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? '音 オン' : '音 オフ'; sound.setSound(on);
};
$('about').onclick = () => $('aboutDialog').showModal();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state !== 'intro') { sound.unlock(); keepAwake(); }
});

function grow(dt) {
  // 端末が遅ければ1フレームの計算量を減らす(氷の伸びが遅くなるだけで結果は同じ)
  budget = Math.max(4, Math.min(40, budget + (dt > 0.03 ? -2 : 0.5)));
  debt = Math.min(budget, debt + params.stepsPerSec * dt);
  const n = Math.floor(debt); debt -= n;
  ice.step(n, params.latent);
  if (++frame % 6) return;
  const m = ice.measure(), gained = m.solid - solid;
  solid = m.solid; temp = fromTemp * (1 - m.heat);
  sound.crackle(Math.min(7, Math.ceil(Math.max(0, gained) * 250)));
  stalled = gained < 0.0015 && solid > 0.1 ? stalled + 1 : 0;
  if (stalled > 8 || m.heat > 0.985) { temp = 0; setState('frozen'); }
}

let prev = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  for (const i of [0, 1]) tilt[i] += (tiltTo[i] - tilt[i]) * Math.min(1, dt * 6);
  ring[2] += dt;
  if (state === 'cooling') temp = cool(temp, dt, !sensing || meter.still);
  else if (state === 'freezing') grow(dt);
  else if (state === 'melting') {
    meltFor += dt; ice.melt(dt * 0.6); temp = Math.min(START_C, meltFor * 2);
    if (meltFor > 2) { ice.clear(); temp = START_C; setState('cooling'); }
  }
  if (state !== 'intro') updateReadout();
  ice.render(now / 1000, tilt, ring);
  requestAnimationFrame(loop);
}

function fail() {
  $('start').disabled = true; $('start').hidden = true;
  $('startNote').textContent = 'このブラウザでは氷の計算に必要なWebGL2が使えません。iOS 15以降のSafariか、最近のChromeで開いてください。';
}
try {
  ice = new Ice(canvas);
  addEventListener('resize', () => {
    if (ice.resize() && ['freezing', 'frozen', 'melting'].includes(state)) { temp = START_C; setState('cooling'); }
  });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
  requestAnimationFrame(loop);
} catch (e) { console.error(e); fail(); }

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
