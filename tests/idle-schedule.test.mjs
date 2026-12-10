import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/idleSchedule.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { chooseIdle, nextAmbientAt, sleepDue, ambientClipMs } = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`
);

test('one uninterrupted idle period schedules repeated clips with breathing room', () => {
  let ended = -Infinity;
  const starts = [];
  for (let i = 0; i < 6; i++) {
    const start = nextAmbientAt(0, ended, 10_000);
    assert.ok(start > ended);
    starts.push(start);
    ended = start + 4000;
  }
  assert.equal(starts[0], 10_000);
  assert.equal(starts.length, new Set(starts).size);
  assert.ok(starts.at(-1) >= 80_000);
});

test('new activity postpones the next automatic clip', () => {
  assert.equal(nextAmbientAt(90_000, 60_000, 15_000), 105_000);
  assert.equal(nextAmbientAt(0, 119_000, 15_000), 134_000);
});

test('every clip leaves a 10–15 second gap, even after extended idle', () => {
  for (const ended of [0, 30_000, 120_000, 360_000]) {
    for (const delay of [10_000, 12_500, 15_000]) {
      const next = nextAmbientAt(0, ended, delay);
      assert.equal(next - ended, delay);
    }
  }
  assert.equal(nextAmbientAt(0, 0, 500), 10_000);
  assert.equal(nextAmbientAt(0, 0, 30_000), 15_000);
});

test('selection respects eligibility and avoids the last two actions', () => {
  const candidates = [{kind:'wave',weight:1},{kind:'heart',weight:1},{kind:'tea',weight:2},{kind:'disabled',weight:0}];
  for (const random of [0, 0.2, 0.5, 0.9, 1]) {
    assert.equal(chooseIdle(candidates, ['wave', 'heart'], random), 'tea');
    assert.notEqual(chooseIdle(candidates, ['tea'], random), 'tea');
  }
  assert.equal(chooseIdle([], []), null);
  assert.equal(chooseIdle([{kind:'wave',weight:1}], ['wave']), 'wave');
  assert.equal(chooseIdle(candidates.slice(0, 2), ['wave','heart'], 0), 'wave');
});

test('awake clips end before sleep and deep sleep resets on activity', () => {
  assert.ok(ambientClipMs < 120_000);
  assert.equal(sleepDue(119_999, 0, true), false);
  assert.equal(sleepDue(120_000, 0, true), true);
  assert.equal(sleepDue(479_999, 0, false), false);
  assert.equal(sleepDue(480_000, 0, false), true);
  assert.equal(sleepDue(480_000, 479_000, false), false);
});
