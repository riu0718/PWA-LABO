// 音源ファイルを使わず、叩く音と沈む音をその場で合成する
let ctx, out, noise, on = true;
export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC(); out = ctx.createGain(); out.gain.value = on ? 1 : 0; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  ctx.resume?.().catch(() => {});
}
export function setSound(v) { on = v; if (out) out.gain.value = v ? 1 : 0; }
function tone(from, to, peak, len) {
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(1e-4, t); g.gain.linearRampToValueAtTime(peak, t + len * 0.06); g.gain.exponentialRampToValueAtTime(1e-4, t + len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
/** hard: 1 で固い「ペチッ」、0 で柔らかい「ぺた」 */
export function slap(hard) {
  if (ctx?.state !== 'running') return;
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), len = 0.05 + 0.05 * (1 - hard);
  s.buffer = noise; f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.value = 500 + 1300 * hard + Math.random() * 200;
  g.gain.setValueAtTime(0.25 + 0.45 * hard, t); g.gain.exponentialRampToValueAtTime(1e-4, t + len);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.08, len);
  tone(190 + 60 * hard, 85, 0.5, 0.11);
}
export function gulp() { if (ctx?.state === 'running') { tone(150, 300, 0.3, 0.22); tone(95, 55, 0.35, 0.3); } }
