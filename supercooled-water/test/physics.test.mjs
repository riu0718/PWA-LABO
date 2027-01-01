import test from 'node:test';
import assert from 'node:assert/strict';
import { ShockMeter, cool, shockThreshold, growthParams, flashFraction } from '../physics.js';

const feed = (m, n, f) => { let max = 0; for (let i = 0; i < n; i++) max = Math.max(max, m.push(...f(i), 1 / 60)); return max; };

test('静置は静止と判定し、衝撃にならない', () => {
  const m = new ShockMeter();
  assert.ok(feed(m, 120, i => [0.05 * (i % 2), 0, 9.81]) < 1);
  assert.ok(m.still);
});
test('ゆっくり傾けても凍らない', () => {
  const m = new ShockMeter();
  const max = feed(m, 180, i => { const a = i / 180 * Math.PI / 4; return [9.81 * Math.sin(a), 0, 9.81 * Math.cos(a)]; });
  assert.ok(max < shockThreshold(-12), String(max));
});
test('叩くと −12℃では凍り、0℃以上では凍らない', () => {
  const m = new ShockMeter();
  feed(m, 60, () => [0, 0, 9.81]);
  const a = m.push(0, 0, 9.81 + 5, 1 / 60);
  assert.ok(a > shockThreshold(-12));
  assert.ok(a < shockThreshold(-2));
  assert.equal(shockThreshold(0), Infinity);
});
test('冷却は下限で止まり、揺れている間は進まない', () => {
  assert.equal(cool(-11.9, 1, true), -12);
  assert.equal(cool(1, 1, false), 1);
});
test('冷えているほど速く育つ。−12℃の瞬間凍結は約15%', () => {
  assert.ok(growthParams(-12).stepsPerSec > growthParams(-3).stepsPerSec);
  assert.ok(Math.abs(flashFraction(-12) - 0.15) < 0.005);
});
