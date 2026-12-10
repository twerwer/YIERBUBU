import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
const compiled = await build({ entryPoints: ['src/chatter.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { newChatter, sayChatter, speechRows } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('speech wrapping preserves emoji and intentional line breaks',()=>{
  assert.deepEqual(speechRows('你好🐻\n下班啦',text=>[...text].length,3),['你好🐻','下班啦']);
  const text='想起一起休息的日子🐻'.repeat(6);
  const rows=speechRows(text,s=>[...s].length,12);
  assert.equal(rows.join(''),text);
  assert.ok(rows.every(row=>[...row].length<=12));
});

test('automatic speech does not overwrite a bubble or bypass the global cooldown', () => {
  const state = newChatter(0);
  assert.equal(sayChatter(state, '一二', 'hello', 1000, false, 0), true);
  const text = state.text;
  assert.equal(sayChatter(state, '一二', 'rub', 2000), false);
  assert.equal(sayChatter(state, '一二', 'idle', 19000), false);
  assert.equal(state.text, text);
  assert.equal(sayChatter(state, '一二', 'rub', 21000), true);
});
test('idle speech is scheduled later and character lines are distinct', () => {
  const a = newChatter(0), b = newChatter(0);
  sayChatter(a, '一二', 'idle', 20000, false, 0.5);
  sayChatter(b, '布布', 'idle', 20000, false, 0.5);
  assert.notEqual(a.text, b.text);
  assert.ok(a.nextIdleAt >= 80000 && a.nextIdleAt <= 110000);
  assert.equal(a.until, 25200);
});
test('recent lines do not repeat even with the same random sample', () => {
  const state = newChatter(0);
  const seen = [];
  for (let i = 0; i < 4; i++) {
    sayChatter(state, '一二', 'idle', i * 21000, false, 0);
    seen.push(state.text);
  }
  assert.equal(new Set(seen).size, 4);
  assert.equal(state.recent.length, 3);
});
