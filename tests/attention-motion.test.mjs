import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
const compiled = await build({ entryPoints: ['src/attentionMotion.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { newAttention, stepAttention } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('eyes lead head, remain bounded, and return smoothly after departure', () => {
  const state = newAttention();
  stepAttention(state, 0, { x: 100, y: -30 });
  const first = stepAttention(state, 50, { x: 100, y: -30 });
  assert.ok(first.x / (100 / 35) > first.tilt / (100 / 115 * 0.035));
  for (let t = 100; t <= 1000; t += 50) stepAttention(state, t, { x: 10000, y: -10000 });
  assert.ok(state.x <= 5 && state.y >= -2.5 && Math.abs(state.tilt) <= 0.035);
  const before = state.x;
  const after = stepAttention(state, 1050, null);
  assert.ok(after.x > 0 && after.x < before);
  for (let t = 1100; t <= 3500; t += 50) stepAttention(state, t, null);
  assert.ok(Math.abs(state.x) < 0.001 && Math.abs(state.tilt) < 0.001);
});

test('brief pass gives no greeting; sustained proximity greets once until departure', () => {
  const state = newAttention();
  const point = {x: 35, y: 0};
  let greetings = 0;
  for (let t = 0; t < 500; t += 50) greetings += Number(stepAttention(state, t, point).greetingStarted);
  assert.equal(greetings, 0);
  stepAttention(state, 500, null);
  for (let t = 550; t < 9000; t += 50) greetings += Number(stepAttention(state, t, point).greetingStarted);
  assert.equal(greetings, 1);
  stepAttention(state, 9000, null);
  for (let t = 9050; t < 11000; t += 50) greetings += Number(stepAttention(state, t, point).greetingStarted);
  assert.equal(greetings, 2);
});

test('resuming after a long gap does not snap the pose', () => {
  const state = newAttention();
  stepAttention(state, 0, null);
  const p = stepAttention(state, 100000, {x: 100, y: 10});
  assert.ok(p.x > 0 && p.x < 100 / 35);
  assert.ok(p.tilt > 0 && p.tilt < 100 / 115 * 0.035);
  assert.equal(p.greetingStarted, false);
});
