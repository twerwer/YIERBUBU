import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
const compiled = await build({ entryPoints: ['src/companion.ts'], bundle: true, write: false, platform:'node',format:'esm' });
const {advanceCompanion,defaultCompanionSettings:newSettings,newCompanionState,localDay,normalizeCompanion,restoreCompanionState} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const at = (day,h,m,s=0) => new Date(2026,11,day,h,m,s).getTime();

test('water timer excludes suspension and clock rollback', () => {
  const now=at(10,10,0), state=newCompanionState(now);
  advanceCompanion(state,newSettings,now+1000,1000,true);
  advanceCompanion(state,newSettings,now+3601000,3600000,true);
  advanceCompanion(state,newSettings,now+3600000,1000,true);
  assert.equal(state.waterMs,1000);
});
test('legacy mode statistics are discarded while reminder state is preserved', () => {
  const now=at(10,10,0);
  const settings=normalizeCompanion({...newSettings,mode:'rest',tracking:true});
  assert.equal('mode' in settings,false);
  assert.equal('tracking' in settings,false);
  const state=restoreCompanionState({days:{example:{work:5000}},waterMs:12000,lastOffDate:'2026-12-09'},now);
  assert.equal('days' in state,false);
  assert.equal(state.waterMs,12000);
  assert.equal(state.lastOffDate,'2026-12-09');
});
test('water reminder queues while hidden, resets after delivery and acknowledges drinking', () => {
  const now=at(10,10,0), state=newCompanionState(now), settings={...newSettings,waterMinutes:1};
  state.waterMs=59000;
  assert.equal(advanceCompanion(state,settings,now+1000,1000,false),null);
  assert.equal(advanceCompanion(state,settings,now+2000,1000,true),'water');
  assert.equal(advanceCompanion(state,settings,now+3000,1000,true),null);
  advanceCompanion(state,{...settings,waterAckAt:now+3500},now+4000,1000,true);
  assert.equal(state.waterMs,1000);
  advanceCompanion(state,{...settings,waterEnabled:false},now+5000,1000,true);
  assert.equal(state.waterMs,0);
});
test('off-duty reminder fires once per local date and defers until visible', () => {
  const now=at(10,17,59,59), state=newCompanionState(now);
  assert.equal(advanceCompanion(state,newSettings,now+1000,1000,false),null);
  assert.equal(advanceCompanion(state,newSettings,now+2000,1000,true),'off');
  assert.equal(advanceCompanion(state,newSettings,now+3000,1000,true),null);
  state.previousWall=at(11,17,59,59);
  assert.equal(advanceCompanion(state,newSettings,at(11,18,0),1000,true),'off');
});
test('late startup does not replay missed deadline; stale overnight reminder is discarded', () => {
  const now=at(10,19,0), state=newCompanionState(now);
  assert.equal(advanceCompanion(state,newSettings,now+1000,1000,true),null);
  state.pendingOff=localDay(now);
  assert.equal(advanceCompanion(state,newSettings,at(11,8,0),3600000,true),null);
});
test('reminder settings clamp invalid inputs', () => {
  assert.equal(normalizeCompanion({offTime:'25:90',waterMinutes:-1}).offTime,'18:00');
  assert.equal(normalizeCompanion({waterMinutes:-1}).waterMinutes,1);
  assert.equal(normalizeCompanion({waterMinutes:999}).waterMinutes,180);
});
