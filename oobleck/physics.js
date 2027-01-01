// 画面に依存しない計算だけを置く(node --test で確認できる)
// 粒子どうしの摩擦で粘度が跳ね上がる Wyart–Cates モデルを、薄い液の2次元の流れに当てはめて簡略化したもの
export const PHI_MIN = 0.46, PHI_MAX = 0.58, PHI_START = 0.57;
const PHI_0 = 0.64;         // 粒子が滑り合うときに詰まる割合
const PHI_M = 0.56;         // 粒子がこすれ合うときに詰まる割合
const RELAX = 0.25;         // 秒。力が抜けて液体に戻る速さ
const IMPACT = 6;           // 叩いた瞬間の力(摩擦が始まる力を1とする)
const FRONT_TIME = 0.09;    // 秒。固まる範囲が外へ広がりきる時間
const SINK = 100, LEVEL = 0.5, MAX_MOBILITY = 0.012;
export const FINGER_R = 0.075, SUNK = 0.4;

/** こすれ合っている粒子の割合。stress は摩擦が始まる力を1とする */
export const friction = stress => stress > 0.01 ? Math.exp(-1 / stress) : 0;

/** 流れやすさ(粘度の逆数)。0 なら固まっている */
export function fluidity(stress, phi) {
  const f = friction(stress), jam = f * PHI_M + (1 - f) * PHI_0;
  return phi >= jam ? 0 : (1 - phi / jam) ** 2;
}

/** 幅1の容器。h は液面の高さ、s は力。(x, y) は左上原点で、どちらも幅を1とする */
export class Fluid {
  constructor(w, ht) {
    this.w = w; this.ht = ht; this.phi = PHI_START;
    const n = w * ht;
    this.h = new Float32Array(n); this.s = new Float32Array(n);
    this.m = new Float32Array(n); this.d = new Float32Array(n);
    this.fingers = new Map(); this.calm = true;
  }
  press(id, x, y) { this.fingers.set(id, { x, y, px: x, py: y, z: 0.03, age: 0, speed: 0, travel: 0, sunk: false }); }
  move(id, x, y) { const f = this.fingers.get(id); if (f) { f.x = x; f.y = y; } }
  /** 指を離す。深く沈んでいるほど、引き抜く力でまわりが固まる */
  release(id) {
    const f = this.fingers.get(id); if (!f) return null;
    this.fingers.delete(id);
    if (f.z > 0.15) this.#stress(f.x, f.y, FINGER_R * 1.5, IMPACT * Math.min(1, f.z));
    return f;
  }
  #cells(x, y, r, fn) {
    const { w, ht } = this, cx = x * w - 0.5, cy = y * w - 0.5, R = r * w;
    for (let j = Math.max(0, Math.ceil(cy - R)); j <= Math.min(ht - 1, cy + R); j++)
      for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(w - 1, cx + R); i++) {
        const q = Math.hypot(i - cx, j - cy) / R;
        if (q < 1) fn(j * w + i, q);
      }
  }
  #stress(x, y, r, amount) {
    this.#cells(x, y, r, (k, q) => { this.s[k] = Math.max(this.s[k], amount * (1 - q * q * q)); });
  }
  stressAt(x, y) {
    const i = Math.min(this.w - 1, Math.max(0, Math.floor(x * this.w))), j = Math.min(this.ht - 1, Math.max(0, Math.floor(y * this.w)));
    return this.s[j * this.w + i];
  }
  /** 指の形にへこませ、押しのけた分をまわりへ盛る(液の量は変わらない) */
  #dent(x, y, z) {
    const { h } = this; let moved = 0, sum = 0;
    this.#cells(x, y, FINGER_R, (k, q) => {
      const t = -z * Math.sqrt(1 - q * q);
      if (h[k] > t) { moved += h[k] - t; h[k] = t; }
    });
    if (!moved) return;
    const ring = q => { const u = q * 2; return u < 1 ? 0 : (u - 1) * (2 - u); };
    this.#cells(x, y, FINGER_R * 2, (k, q) => { sum += ring(q); });
    if (sum) this.#cells(x, y, FINGER_R * 2, (k, q) => { h[k] += moved * ring(q) / sum; });
  }
  #finger(f, dt) {
    const dist = Math.hypot(f.x - f.px, f.y - f.py);
    f.speed += (dist / dt - f.speed) * Math.min(1, dt * 20);
    f.travel += dist;
    if (f.age < FRONT_TIME) {
      const reach = 1 + 2 * (f.age + dt) / FRONT_TIME * Math.min(1, Math.max(0.2, (this.phi - 0.5) / 0.06));
      this.#stress(f.x, f.y, FINGER_R * reach, IMPACT);
    }
    f.age += dt;
    // 速く動かすほど強くこすれ、固まる
    const n = Math.min(12, Math.ceil(dist / (FINGER_R * 0.5)) || 1);
    for (let i = 1; i <= n; i++) {
      const x = f.px + (f.x - f.px) * i / n, y = f.py + (f.y - f.py) * i / n;
      if (dist) this.#stress(x, y, FINGER_R * 1.6, Math.min(IMPACT, f.speed * 2.5));
      this.#dent(x, y, f.z);
    }
    f.px = f.x; f.py = f.y;
    f.flow = fluidity(this.stressAt(f.x, f.y), this.phi);
    f.z = Math.min(1, f.z + SINK * f.flow * dt * (1 - f.z * 0.7));
    if (f.speed > 1 && f.flow < 0.002) f.z = Math.max(0.08, f.z - dt * 2);   // 固まった面に乗り上げる
  }
  step(dt) {
    if (this.calm && !this.fingers.size) return;
    const { w, ht, h, s, m, d } = this;
    for (const f of this.fingers.values()) this.#finger(f, dt);
    const keep = Math.exp(-dt / RELAX); let top = 0, peak = 0;
    for (let k = 0; k < h.length; k++) {
      s[k] *= keep;
      m[k] = Math.min(MAX_MOBILITY, LEVEL * fluidity(s[k], this.phi));
      if (m[k] > top) top = m[k];
      if (s[k] > peak) peak = s[k];
    }
    // 液面の高低差をならす。固まった所は流れないので、へこみが残る
    const n = Math.max(1, Math.ceil(top * dt * w * w / 0.2)), c = dt / n * w * w / 2;
    for (let it = 0; it < n; it++) {
      d.fill(0);
      for (let j = 0, k = 0; j < ht; j++) for (let i = 0; i < w; i++, k++) {
        if (i + 1 < w) { const q = c * (m[k] + m[k + 1]) * (h[k + 1] - h[k]); d[k] += q; d[k + 1] -= q; }
        if (j + 1 < ht) { const q = c * (m[k] + m[k + w]) * (h[k + w] - h[k]); d[k] += q; d[k + w] -= q; }
      }
      for (let k = 0; k < h.length; k++) h[k] += d[k];
    }
    let rough = 0; for (let k = 0; k < h.length; k++) rough = Math.max(rough, Math.abs(h[k]));
    this.calm = rough < 0.002 && peak < 0.02;
  }
}

/** 歩数。沈む前に足を離せば1歩。沈むか、しばらく止まると終わり */
export class Run {
  constructor() { this.steps = 0; this.idle = 0; }
  lift(f) { if (f.sunk || f.z >= SUNK || f.travel > 0.3) return false; this.steps++; this.idle = 0; return true; }
  /** 走り終えたら歩数を返す。続いていれば null */
  tick(dt, touching, sank) {
    this.idle = touching ? 0 : this.idle + dt;
    if (!this.steps || !(sank || this.idle > 1.2)) return null;
    const n = this.steps; this.steps = 0; this.idle = 0; return n;
  }
}
