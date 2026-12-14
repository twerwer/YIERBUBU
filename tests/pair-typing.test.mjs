import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
const result=await build({entryPoints:['src/pairTyping.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {typingTaps}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
test('typing chooses varied anonymous letters, consistent across both views',()=>{
  const keys=new Set();
  for(let count=1;count<=26;count++){
    const state={typingCount:count,typingAt:1000,typingBurst:1};
    const taps=typingTaps('partner',state,1090);
    assert.deepEqual(taps,typingTaps('partner',state,1090));
    assert.equal(taps[0].at,1000);assert.match(taps[0].code,/^Key[A-Z]$/);assert.equal(taps[0].depth,1);keys.add(taps[0].code);
  }
  assert.equal(keys.size,26);
});
test('batched input animates briefly and stale snapshots never keep typing',()=>{
  const state={typingCount:100,typingAt:1000,typingBurst:6};
  assert.deepEqual(typingTaps('peer',state,999),[]);
  assert.ok(typingTaps('peer',state,1150).length>1);
  assert.deepEqual(typingTaps('peer',state,1405),[]);
  assert.deepEqual(typingTaps('peer',{},1090),[]);
  assert.deepEqual(typingTaps('peer',{typingCount:0,typingAt:1000},1090),[]);
});
