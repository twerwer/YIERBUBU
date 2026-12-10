import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// 直接打包生产用的时序模块，不另写一份公式。
const result = await build({ entryPoints: ['src/stickerMotion.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const {
  stickerSpecs, stickerEnterMs, stickerExitMs, stickerDurationMs, stickerFrameAt, stickerNextFrameIn,
  stickerPoseAt, stickerExitPoseAt, stickerSpec, isStickerId,
} = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`
);

test('目录：id 唯一、帧数为正、owner 合法', () => {
  const ids = stickerSpecs.map(spec => spec.id);
  assert.equal(new Set(ids).size, ids.length, '贴纸 id 必须唯一');
  for (const spec of stickerSpecs) {
    assert.ok(spec.frames > 0, `${spec.id} 帧数必须为正`);
    assert.ok(spec.frameMs > 0, `${spec.id} 帧时长必须为正`);
    assert.ok(['一二', '布布', 'duo'].includes(spec.owner), `${spec.id} owner 非法`);
    assert.ok(spec.label.length > 0, `${spec.id} 缺少中文标签`);
    assert.equal(stickerSpec(spec.id), spec);
    assert.ok(isStickerId(spec.id));
  }
  assert.equal(isStickerId('noodle'), false, '矢量动作不应被当成贴纸');
  assert.equal(stickerSpec('noodle'), null);
});

for (const spec of stickerSpecs) {
  test(`${spec.id}: 帧序单调不越界，整段有界`, () => {
    const duration = stickerDurationMs(spec);
    assert.equal(duration, stickerEnterMs + spec.frames * spec.frameMs);

    let previous = -1;
    for (let time = -100; time <= duration + 100; time += 7) {
      const frame = stickerFrameAt(spec, time);
      assert.ok(Number.isInteger(frame), `${spec.id} 帧号必须是整数 @${time}ms`);
      assert.ok(frame >= 0 && frame <= spec.frames - 1, `${spec.id} 帧号越界 @${time}ms`);
      assert.ok(frame >= previous, `${spec.id} 帧序倒退 @${time}ms`);
      previous = frame;
    }
    // 淡入期间停在首帧，播完停在末帧。
    assert.equal(stickerFrameAt(spec, 0), 0);
    assert.equal(stickerFrameAt(spec, stickerEnterMs), 0);
    assert.equal(stickerFrameAt(spec, duration - 1), spec.frames - 1);
    assert.equal(stickerFrameAt(spec, duration + 500), spec.frames - 1);
  });

  test(`${spec.id}: 姿态透明度有界，播完返回 null`, () => {
    const duration = stickerDurationMs(spec);
    for (let time = 0; time < duration; time += 11) {
      const pose = stickerPoseAt(spec, time);
      assert.ok(pose, `${spec.id} 播放中不应返回 null @${time}ms`);
      assert.ok(pose.opacity >= 0 && pose.opacity <= 1);
      assert.ok(pose.elapsedMs >= 0);
    }
    assert.equal(stickerPoseAt(spec, duration), null);
    assert.equal(stickerPoseAt(spec, duration + 1), null);
    // 负时间按 0 处理，不产生负帧。
    const early = stickerPoseAt(spec, -50);
    assert.equal(early.frame, 0);
    assert.equal(early.opacity, 0);
  });

  test(`${spec.id}: 打断时原地淡出，不跳帧`, () => {
    const duration = stickerDurationMs(spec);
    for (const time of [0, 100, stickerEnterMs, stickerEnterMs + spec.frameMs * 2.5, duration - 1]) {
      const from = stickerPoseAt(spec, time);
      assert.deepEqual(stickerExitPoseAt(from, 0), from, '打断起点应与当前姿态一致');
      let last = from;
      for (let exit = 1; exit < stickerExitMs; exit += 9) {
        const pose = stickerExitPoseAt(from, exit);
        assert.ok(pose, `${spec.id} 淡出中不应返回 null`);
        assert.equal(pose.frame, from.frame, `${spec.id} 淡出期间不应换帧`);
        assert.ok(pose.opacity <= last.opacity, `${spec.id} 淡出透明度应单调下降`);
        last = pose;
      }
      assert.equal(stickerExitPoseAt(from, stickerExitMs), null);
      assert.equal(stickerExitPoseAt(from, stickerExitMs + 100), null);
    }
  });

  test(`${spec.id}: 下一帧定时器始终为正且不越过整段`, () => {
    const duration = stickerDurationMs(spec);
    for (let time = 0; time < duration; time += 13) {
      const wait = stickerNextFrameIn(spec, time);
      assert.ok(wait > 0, `${spec.id} 定时器必须为正 @${time}ms`);
      assert.ok(time + wait <= duration, `${spec.id} 定时器越过整段 @${time}ms`);
    }
  });
}

test('故意改坏：越界帧号必须被边界断言拦住', () => {
  // 正向对照：同一套边界断言对正常帧号放行、对越界帧号必须抛错，否则上面的断言网等于没写。
  const spec = stickerSpecs[0];
  const assertInRange = frame => assert.ok(
    Number.isInteger(frame) && frame >= 0 && frame <= spec.frames - 1,
    `帧号越界：${frame}`,
  );

  assertInRange(stickerFrameAt(spec, 0));
  assertInRange(stickerFrameAt(spec, stickerDurationMs(spec) - 1));
  assert.throws(() => assertInRange(spec.frames), /帧号越界/);
  assert.throws(() => assertInRange(-1), /帧号越界/);
  assert.throws(() => assertInRange(1.5), /帧号越界/);
});
