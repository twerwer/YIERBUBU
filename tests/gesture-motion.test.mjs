import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// Exercise the production sampler without a DOM or a second set of timing formulas.
const result = await build({ entryPoints: ['src/gestureMotion.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { gesturePoseAt, gestureExitPoseAt, gestureDurations, gestureExitMs } = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`
);

for (const [kind, duration] of Object.entries(gestureDurations)) {
  test(`${kind}: bounded poses and a neutral start/end`, () => {
    for (let time = -100; time <= duration + 100; time += 16) {
      const pose = gesturePoseAt(kind, time);
      for (const value of Object.values(pose)) if (typeof value === 'number') assert.ok(Number.isFinite(value));
      assert.ok(pose.amount >= 0 && pose.amount <= 1);
      assert.ok(pose.effect >= 0 && pose.effect <= 1);
      assert.ok(pose.leftX >= 35 && pose.rightX <= 215);
      assert.ok(pose.leftY >= 65 && pose.rightY >= 65);
    }
    for (const time of [0, duration, duration + 100]) {
      const pose = gesturePoseAt(kind, time);
      assert.equal(pose.amount, 0);
      assert.ok(pose.headRot === 0);
      assert.ok(pose.bodyRot === 0);
      assert.deepEqual([pose.leftX, pose.leftY, pose.rightX, pose.rightY], [74, 178, 163, 176]);
    }
  });

  test(`${kind}: interruption preserves the current pose and settles`, () => {
    for (const time of [150, 850, 1750, duration - 200]) {
      const from = gesturePoseAt(kind, time);
      assert.deepEqual(gestureExitPoseAt(from, 0), from);
      const mid = gestureExitPoseAt(from, gestureExitMs / 2);
      assert.ok(mid.amount <= from.amount);
      assert.ok(mid.effect <= from.effect);
      assert.equal(gestureExitPoseAt(from, gestureExitMs), null);
      assert.equal(gestureExitPoseAt(from, gestureExitMs + 100), null);
    }
  });

  test(`${kind}: adjacent frames have no pose jumps`, () => {
    for (let time = 1; time <= duration; time += 8) {
      const a = gesturePoseAt(kind, time - 1);
      const b = gesturePoseAt(kind, time);
      for (const key of ['leftX', 'leftY', 'rightX', 'rightY', 'headDx', 'headDy']) {
        assert.ok(Math.abs(a[key] - b[key]) < 1, `${key} jumps at ${time}ms`);
      }
    }
  });
}

test('heart keeps the paws together below the chin', () => {
  for (let time = 500; time < 3600; time += 16) {
    const pose = gesturePoseAt('heart', time);
    assert.ok(Math.abs(pose.leftY - pose.rightY) < 1);
    assert.ok(pose.leftY >= 158 && pose.rightY >= 158);
    assert.ok(pose.rightX - pose.leftX <= 23);
  }
});

test('thinking rests a paw against the cheek and suppresses decorative gesture effects',()=>{
  const pose=gesturePoseAt('think',1800);
  assert.ok(pose.rightY<150 && pose.rightY>135);
  assert.ok(pose.rightX>145 && pose.rightX<165);
  assert.ok(pose.leftY>165);
  assert.equal(pose.effect,0);
  assert.equal(pose.eyeSmile,0);
});

test('dance keeps wrist motion small relative to the shared body sway', () => {
  for (let time = 500; time < 4200; time += 16) {
    const pose = gesturePoseAt('dance', time);
    assert.ok(Math.abs(pose.leftY - pose.rightY) <= 8);
    assert.ok(Math.abs(pose.headRot) <= 0.009);
    assert.ok(Math.abs(pose.bodyRot) <= 4);
    assert.ok(Math.hypot(pose.leftX - 79, pose.leftY - 149) < 25);
    assert.ok(Math.hypot(pose.rightX - 157, pose.rightY - 149) < 25);
  }
});
