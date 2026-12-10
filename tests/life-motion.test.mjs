import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
const compiled = await build({ entryPoints: ['src/lifeMotion.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { lifePoseAt } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('active input yields neutral seated pose', () => {
  for (let t = 0; t < 36000; t += 37) {
    const pose = lifePoseAt(t, 0);
    for (const [key, value] of Object.entries(pose)) assert.ok(value === (key === 'eyeOpen' || key === 'bodyScaleY' ? 1 : 0));
  }
});
test('resting movements stay small, blink and look both ways', () => {
  let closes = false, left = false, right = false;
  for (let t = 0; t < 72000; t += 25) {
    const p = lifePoseAt(t, 5000);
    assert.ok(Object.values(p).every(Number.isFinite));
    assert.ok(p.eyeOpen >= 0 && p.eyeOpen <= 1);
    assert.ok(Math.abs(p.bodyY) <= 0.65 && Math.abs(p.bodyScaleY - 1) < 0.008);
    assert.ok(Math.abs(p.headRot) < 0.06 && Math.abs(p.headY) <= 2.5);
    closes ||= p.eyeOpen < 0.1;
    left ||= p.gazeX < -3;
    right ||= p.gazeX > 3;
  }
  assert.ok(closes && left && right);
});
test('cycle seam is continuous and absolute-time sampling is stable', () => {
  const a = lifePoseAt(35999, 5000), b = lifePoseAt(36000, 5000);
  for (const key of Object.keys(a)) assert.ok(Math.abs(a[key] - b[key]) < 0.01);
  assert.deepEqual(lifePoseAt(17700, 5000), lifePoseAt(17700, 5000));
});
