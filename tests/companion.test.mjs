import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
const compiled = await build({ entryPoints: ['src/companion.ts'], bundle: true, write: false, platform:'node',format:'esm' });
const {advanceCompanion,deferCompanion,defaultCompanionSettings:newSettings,newCompanionState,localDay,normalizeCompanion,restoreCompanionState,localRequestId} = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const chatBundle=await build({entryPoints:['src/pairChat.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const chat=await import(`data:text/javascript;base64,${Buffer.from(chatBundle.outputFiles[0].text).toString('base64')}`);

test('unread tracks only incoming messages outside active chat and isolates conversations',()=>{
  let unread=chat.receiveUnread({},'alice',false,false);
  unread=chat.receiveUnread(unread,'alice',false,false);
  unread=chat.receiveUnread(unread,'bob',false,false);
  assert.deepEqual(unread,{alice:2,bob:1});
  assert.equal(chat.receiveUnread(unread,'alice',true,false),unread,'own echo is not unread');
  assert.deepEqual(chat.receiveUnread(unread,'alice',false,true),{alice:0,bob:1});
  assert.equal(chat.receiveUnread({alice:999},'alice',false,false).alice,999);
});
test('unread restores valid counts across restarts and ignores corrupt storage values',()=>{
  const saved=new Map();
  const restore=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}});
  try{
    chat.saveUnread({alice:3,bob:1});assert.deepEqual(chat.loadUnread(),{alice:3,bob:1});
    chat.saveUnread({alice:0,bob:-1,bad:'9',large:1001,fraction:1.5});
    assert.deepEqual(chat.loadUnread(),{large:999});
  }finally{if(restore)Object.defineProperty(globalThis,'localStorage',restore);else delete globalThis.localStorage;}
});
test('local chat history isolates peers, deduplicates, bounds and restores messages',()=>{
  const a=chat.chatThread('ws://local/pair','me','a'),b=chat.chatThread('ws://local/pair','me','b');
  const message={id:'1',from:'a',name:'伙伴甲',text:'你好',at:1};
  let history=chat.appendChat({},a,'甲',message);
  assert.equal(chat.appendChat(history,a,'甲',message),history);
  history=chat.appendChat(history,b,'乙',{...message,from:'b',text:'只有乙看到'});
  for(let i=2;i<=110;i++) history=chat.appendChat(history,a,'甲',{...message,id:String(i),at:i});
  assert.equal(history[a].messages.length,100);
  assert.equal(history[a].messages[0].id,'11');
  assert.equal(history[b].messages[0].text,'只有乙看到');
  const saved=new Map();
  const restore=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}});
  try{assert.equal(chat.saveChatHistory(history),true);assert.deepEqual(chat.loadChatHistory(),history);}
  finally{if(restore)Object.defineProperty(globalThis,'localStorage',restore);else delete globalThis.localStorage;}
});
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

test('snoozed reminders survive reload, wait until visible, and fire once', () => {
  const now = at(10, 18, 0), original = newCompanionState(now);
  original.lastOffDate = localDay(now);
  deferCompanion(original, 'water', now);
  deferCompanion(original, 'off', now);
  const state = restoreCompanionState(original, now);
  const settings = {...newSettings, waterMinutes: 1};
  state.waterMs = 60_000;
  assert.equal(advanceCompanion(state, settings, now + 599_999, 1000, true), null);
  assert.equal(advanceCompanion(state, settings, now + 600_000, 1, false), null);
  assert.equal(advanceCompanion(state, settings, now + 601_000, 1000, true), 'water');
  assert.equal(advanceCompanion(state, settings, now + 899_999, 1000, true), null);
  assert.equal(advanceCompanion(state, settings, now + 900_000, 1, true), 'off');
  assert.equal(advanceCompanion(state, settings, now + 901_000, 1000, true), null);
});

test('drinking acknowledgement and disabling off duty clear pending snoozes', () => {
  const now = at(10, 18, 0), state = newCompanionState(now);
  deferCompanion(state, 'water', now);
  deferCompanion(state, 'off', now);
  advanceCompanion(state, {...newSettings, offEnabled: false, waterAckAt: now + 1}, now + 1, 1, true);
  assert.equal(state.waterSnoozeAt, 0);
  assert.equal(state.offSnoozeAt, 0);
});

test('desktop request IDs work without randomUUID', () => {
  const randomUUID = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    const first = localRequestId();
    assert.match(first, /^\d+(?:-\d+){3}$/);
    assert.notEqual(localRequestId(), first);
  } finally {
    if (randomUUID) Object.defineProperty(globalThis.crypto, 'randomUUID', randomUUID);
    else delete globalThis.crypto.randomUUID;
  }
});
