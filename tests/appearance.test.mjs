import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
const memory=new Map();
globalThis.localStorage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value)};
globalThis.window=new EventTarget();
const result=await build({entryPoints:['src/appearance.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const api=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
test('invalid or older appearance settings preserve the original look',()=>{
  for(const value of [null,42,[],{keyboardTheme:'constructor',decoration:'prototype'}])assert.deepEqual(api.normalizeAppearance(value),api.defaultAppearance);
  assert.deepEqual(api.normalizeAppearance({keyboardTheme:'mint',decoration:'plant',extra:'discard'}),{keyboardTheme:'mint',decoration:'plant'});
});
test('appearance persists, propagates across windows, resets, and rolls back on storage failure',()=>{
  let changes=0;window.addEventListener('pet-appearance',()=>changes++);
  assert.equal(api.saveAppearance({keyboardTheme:'lavender',decoration:'star'}),true);
  assert.equal(JSON.parse(memory.get(api.appearanceKey)).keyboardTheme,'lavender');assert.equal(changes,1);
  const event=new Event('storage');Object.defineProperty(event,'key',{value:api.appearanceKey});
  memory.set(api.appearanceKey,JSON.stringify({keyboardTheme:'mocha',decoration:'plant'}));window.dispatchEvent(event);
  assert.equal(api.getAppearance().keyboardTheme,'mocha');assert.equal(changes,2);
  assert.equal(api.saveAppearance(api.defaultAppearance),true);assert.deepEqual(api.getAppearance(),api.defaultAppearance);
  const setter=localStorage.setItem;localStorage.setItem=()=>{throw new Error('storage blocked');};
  assert.equal(api.saveAppearance({keyboardTheme:'mint',decoration:'star'}),false);assert.deepEqual(api.getAppearance(),api.defaultAppearance);
  localStorage.setItem=setter;
});
