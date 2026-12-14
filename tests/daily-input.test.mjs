import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
const result=await build({entryPoints:['src/dailyInput.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {todayInput,recordDailyInput}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
test('input totals persist locally, roll at local midnight and reject invalid packets',()=>{
  const pairs=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>pairs.get(key)??null,setItem:(key,value)=>pairs.set(key,value),
  }});
  const mon=+new Date(2026,11,7,23,59,59);
  assert.equal(todayInput(mon),null);
  recordDailyInput({keys:2,movement:6.25,code:'private'},mon);
  recordDailyInput({keys:1,movement:3.25},mon);
  recordDailyInput({keys:-1,movement:8},mon);
  assert.deepEqual(todayInput(mon),{day:'2026-12-07',keys:3,movement:9.5});
  assert.equal([...pairs.values()].join('').includes('private'),false);
  const tue=mon+2000;
  assert.equal(todayInput(tue),null);
  recordDailyInput({keys:0,movement:0},tue);
  assert.deepEqual(todayInput(tue),{day:'2026-12-08',keys:0,movement:0});
  assert.equal(pairs.size,1);
});
