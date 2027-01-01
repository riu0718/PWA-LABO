// 音源ファイルを使わず、氷のきしみをその場で合成する
let ctx, out, noise, on = true;
export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC(); out = ctx.createGain(); out.gain.value = on ? 1 : 0; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  ctx.resume?.().catch(() => {});
}
export function setSound(v) { on = v; if (out) out.gain.value = v ? 1 : 0; }
function env(peak, len, at = ctx.currentTime) {
  const g = ctx.createGain(); g.gain.setValueAtTime(peak, at); g.gain.exponentialRampToValueAtTime(1e-4, at + len); g.connect(out); return g;
}
export function strike() {
  if (ctx?.state !== 'running') return;
  for (const [f, v, l] of [[1870, .12, .9], [3140, .07, .6], [5230, .04, .35]]) {
    const o = ctx.createOscillator(); o.frequency.value = f; o.connect(env(v, l)); o.start(); o.stop(ctx.currentTime + l);
  }
}
export function crackle(count) {
  if (ctx?.state !== 'running') return;
  for (let i = 0; i < count; i++) {
    const at = ctx.currentTime + Math.random() * 0.05, len = 0.008 + Math.random() * 0.03;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise; f.type = 'bandpass'; f.frequency.value = 2200 + Math.random() * 6500; f.Q.value = 7;
    s.connect(f); f.connect(env(0.15 + Math.random() * 0.35, len, at)); s.start(at, Math.random() * 0.05, len);
  }
}
