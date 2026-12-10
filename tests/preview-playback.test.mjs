import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
const result=await build({entryPoints:['src/previewPlayback.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {advancePreview,seekTime}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
test('scrubbing and frame stepping clamp to the action bounds',()=>{
  assert.equal(seekTime(-33,5200),0);
  assert.equal(seekTime(6000,5200),5200);
  assert.equal(seekTime(NaN,5200),0);
  assert.equal(seekTime(1800,5200),1800);
});
test('slow motion accumulates elapsed time without dependence on frame rate',()=>{
  let time=0;
  for(let i=0;i<100;i++) time=advancePreview(time,10,5000,0.25,false).time;
  assert.equal(time,advancePreview(0,1000,5000,0.25,false).time);
  assert.equal(time,250);
});
test('non-looping playback holds the final frame; loop preserves overshoot',()=>{
  assert.deepEqual(advancePreview(4900,250,5000,1,false),{time:5000,ended:true});
  assert.deepEqual(advancePreview(4900,250,5000,1,true),{time:150,ended:false});
  assert.deepEqual(advancePreview(4900,10250,5000,1,true),{time:150,ended:false});
  assert.deepEqual(advancePreview(0,1000,0,1,true),{time:0,ended:true});
});
