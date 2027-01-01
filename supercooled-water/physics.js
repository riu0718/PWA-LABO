// 画面に依存しない計算だけを置く(node --test で確認できる)
export const START_C = 4, FLOOR_C = -12, NUCLEATE_C = -2;
const COOL_RATE = 1.6;      // ℃/秒。実際より大幅に速い
const STILL = 0.8;          // m/s²。これより揺れている間は冷えない

/** 重力をローパスで追い、残りの加速度の大きさを返す */
export class ShockMeter {
  constructor() { this.g = null; this.level = 0; }
  push(x, y, z, dt) {
    if (!this.g) { this.g = [x, y, z]; return 0; }
    const k = 1 - Math.exp(-dt / 0.25);
    const d = [x - this.g[0], y - this.g[1], z - this.g[2]];
    this.g = this.g.map((v, i) => v + d[i] * k);
    const a = Math.hypot(...d);
    this.level += (a - this.level) * (1 - Math.exp(-dt / 0.3));
    return a;
  }
  get still() { return this.level < STILL; }
}

export function cool(temp, dt, still) {
  return still ? Math.max(FLOOR_C, temp - COOL_RATE * dt) : temp;
}

/** 凍るのに必要な衝撃(m/s²)。冷えているほど小さい。凍らない温度なら Infinity */
export function shockThreshold(temp) {
  if (temp > NUCLEATE_C) return Infinity;
  const t = (NUCLEATE_C - temp) / (NUCLEATE_C - FLOOR_C);
  return 9 - 6 * t;
}

/** 過冷却度からシミュレーションの係数へ。latent は無次元の潜熱 */
export function growthParams(temp) {
  const t = Math.min(1, Math.max(0, (NUCLEATE_C - temp) / (NUCLEATE_C - FLOOR_C)));
  return { latent: 1.8 - 0.6 * t, stepsPerSec: 900 + 900 * t };
}

/** 断熱で一気に凍る質量の割合 c·ΔT / L */
export const flashFraction = temp => Math.max(0, -temp) * 4.18 / 334;
