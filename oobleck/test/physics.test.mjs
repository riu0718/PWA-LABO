import test from 'node:test';
import assert from 'node:assert/strict';
import { Fluid, Run, fluidity, SUNK } from '../physics.js';

const make = phi => { const f = new Fluid(96, 200); if (phi) f.phi = phi; return f; };
const go = (f, sec, each) => { for (let i = 0; i < sec * 60; i++) { each?.(i / 60); f.step(1 / 60); } };
const hold = (phi, sec) => { const f = make(phi); f.press(1, 0.5, 1); go(f, sec); return f.release(1).z; };

test('濃い液は強い力で流れなくなり、薄い液は流れ続ける', () => {
  assert.equal(fluidity(20, 0.57), 0);
  assert.ok(fluidity(0, 0.57) > 0);
  assert.ok(fluidity(20, 0.48) > 0);
});
test('短く叩けば沈まず、触れ続けると沈む', () => {
  assert.ok(hold(0.57, 0.2) < 0.1, String(hold(0.57, 0.2)));
  assert.ok(hold(0.57, 1.5) > SUNK);
});
test('薄い液では、濃い液より早く沈む', () => assert.ok(hold(0.48, 0.35) > SUNK));
test('速くなぞると浅く、ゆっくりなぞると深く沈む', () => {
  const drag = speed => {
    const f = make(); f.press(1, 0.5, 1); let x = 0.5, dir = 1;
    go(f, 1.5, () => { x += dir * speed / 60; if (x > 0.8 || x < 0.2) dir *= -1; f.move(1, x, 1); });
    return f.release(1).z;
  };
  assert.ok(drag(2.5) < 0.2, String(drag(2.5))); assert.ok(drag(0.15) > SUNK);
});
test('へこみは時間がたつと戻り、液の量は変わらない', () => {
  const f = make(); f.press(1, 0.5, 1); go(f, 1.5); f.release(1);
  const sum = () => f.h.reduce((a, b) => a + b, 0), low = () => Math.min(...f.h);
  const before = low(); go(f, 4);
  assert.ok(before < -SUNK); assert.ok(low() > -0.1, String(low()));
  assert.ok(Math.abs(sum()) < 0.05, String(sum()));
  assert.ok(f.h.every(Number.isFinite));
});
test('歩数は、沈む前に離した分だけ数える', () => {
  const r = new Run(), step = { z: 0.05, travel: 0, sunk: false };
  assert.ok(r.lift(step)); assert.ok(r.lift(step)); assert.ok(!r.lift({ ...step, sunk: true }));
  assert.equal(r.tick(0.1, false, false), null);
  assert.equal(r.tick(0.1, true, true), 2);
  assert.equal(r.steps, 0);
});
