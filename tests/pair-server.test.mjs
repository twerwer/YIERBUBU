import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createPairServer} from '../server/pair-server.mjs';
import {mkdtemp,mkdir,writeFile,unlink,rmdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

async function client(url,options={}){
  const ws=new WebSocket(url),messages=[],waiters=[];
  ws.on('message',raw=>{
    const m=JSON.parse(raw);messages.push(m);
    for(const w of [...waiters])if(w.match(m)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(m);}
  });
  const wait=(match,timeout=2500)=>{
    const found=messages.find(match);if(found)return Promise.resolve(found);
    return new Promise((resolve,reject)=>{
      const w={match,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(new Error('message timeout'));},timeout)};waiters.push(w);
    });
  };
  await once(ws,'open');ws.send(JSON.stringify({type:'hello',name:'测试',...options}));
  const welcome=await wait(m=>m.type==='welcome');
  return {ws,wait,messages,welcome,send:m=>ws.send(JSON.stringify(m)),clear:()=>{messages.length=0;}};
}
async function fixture(t){
  const server=createPairServer({port:0}),address=await server.listen(),url=`ws://127.0.0.1:${address.port}/pair`;
  t.after(()=>server.close());return {url,a:await client(url,{name:'一二同学',character:'一二'}),b:await client(url,{name:'布布同学',character:'布布'})};
}
async function pair(a,b){
  a.send({type:'create'});const room=await a.wait(m=>m.type==='room');
  b.send({type:'join',code:room.code});await b.wait(m=>m.type==='waiting');
  await a.wait(m=>m.type==='room' && m.pending);
  assert.equal(b.messages.some(m=>m.type==='room'),false,'no partner state before approval');
  a.send({type:'accept'});
  await Promise.all([a.wait(m=>m.type==='room'&&m.members.length===2),b.wait(m=>m.type==='room'&&m.members.length===2)]);
}
test('reminder replies are paired, single-use and carry server-authorized kind and sender',async t=>{
  const server=createPairServer({port:0}),address=await server.listen(),url=`ws://127.0.0.1:${address.port}/pair`;
  t.after(()=>server.close());
  const options={reminderVersion:1,reminderReplyVersion:1};
  const a=await client(url,options),b=await client(url,options),outsider=await client(url,options);
  await pair(a,b);a.clear();b.clear();
  b.send({type:'state',activity:'idle',action:'water',busyFor:4000});
  await a.wait(m=>m.type==='room'&&m.members.some(x=>x.state.action==='water'));
  a.send({type:'remind',kind:'water'});
  const note=await b.wait(m=>m.type==='reminder');assert.equal(note.canReply,true);
  assert.equal((await a.wait(m=>m.type==='reminderSent')).id,note.id);
  outsider.send({type:'reminderReply',id:note.id,response:'done'});
  assert.match((await outsider.wait(m=>m.type==='error')).message,/过期|回应/);
  b.send({type:'reminderReply',id:note.id,response:'arbitrary'});
  assert.match((await b.wait(m=>m.type==='error')).message,/不支持/);b.clear();
  b.send({type:'reminderReply',id:note.id,response:'done',from:outsider.welcome.me.id,kind:'off'});
  const receipt=await a.wait(m=>m.type==='reminderReply');
  assert.equal(receipt.from,b.welcome.me.id);assert.equal(receipt.kind,'water');assert.equal(receipt.response,'done');
  assert.ok(receipt.playAt-receipt.serverTime>3000,'feedback waits for the current motion');
  assert.equal((await b.wait(m=>m.type==='reminderReply')).id,note.id);
  b.clear();b.send({type:'reminderReply',id:note.id,response:'later'});
  assert.match((await b.wait(m=>m.type==='error')).message,/过期|回应/);
  b.send({type:'ping',sentAt:123456});await b.wait(m=>m.type==='pong'&&m.sentAt===123456);
  assert.equal(a.messages.filter(m=>m.type==='reminderReply').length,1);
  assert.equal(outsider.messages.some(m=>m.type==='reminderReply'),false);
});

test('reminder replies expire and older partners retain acknowledgement-only reminders',async t=>{
  const server=createPairServer({port:0}),address=await server.listen(),url=`ws://127.0.0.1:${address.port}/pair`;
  t.after(()=>server.close());
  const a=await client(url,{reminderVersion:1,reminderReplyVersion:1}),b=await client(url,{reminderVersion:1,reminderReplyVersion:1});
  await pair(a,b);a.send({type:'remind',kind:'meal'});const note=await b.wait(m=>m.type==='reminder');
  const now=Date.now();t.mock.method(Date,'now',()=>now+300001);
  b.send({type:'reminderReply',id:note.id,response:'later'});assert.match((await b.wait(m=>m.type==='error')).message,/过期/);
  t.mock.restoreAll();
  a.send({type:'leave'});await b.wait(m=>m.type==='unpaired');
  const modern=await client(url,{reminderVersion:1,reminderReplyVersion:1}),legacy=await client(url,{reminderVersion:1});await pair(modern,legacy);
  modern.send({type:'remind',kind:'off'});const old=await legacy.wait(m=>m.type==='reminder');
  assert.equal(old.canReply,false);assert.ok(old.expiresAt-old.serverTime<=30000);
  legacy.send({type:'reminderReply',id:old.id,response:'done'});assert.match((await legacy.wait(m=>m.type==='error')).message,/过期|回应/);
});

async function scenePair(t,options={}){
  const server=createPairServer({port:0}),address=await server.listen(),url=`ws://127.0.0.1:${address.port}/pair`;
  t.after(()=>server.close());
  const modern={interactionVersion:2,sceneVersion:1,reminderVersion:1,rpsVersion:1,togetherVersion:1};
  const a=await client(url,modern),b=await client(url,{...modern,...options});
  await pair(a,b);a.clear();b.clear();
  return {a,b};
}
test('focus requires a valid duration and approval by the invited partner only',async t=>{
  const {a,b}=await scenePair(t);
  a.send({type:'together',op:'invite',kind:'focus',minutes:0});
  assert.match((await a.wait(m=>m.type==='error')).message,/时长/);a.clear();
  a.send({type:'together',op:'invite',kind:'focus',minutes:25,from:b.welcome.me.id});
  const invite=await b.wait(m=>m.type==='together');
  assert.equal(invite.from,a.welcome.me.id);assert.equal(invite.phase,'invite');
  a.send({type:'together',op:'accept',id:invite.id});
  a.send({type:'interact',kind:'duet'});
  assert.match((await a.wait(m=>m.type==='error')).message,/共同活动/);
  assert.ok(!a.messages.some(m=>m.phase==='active'));
  b.send({type:'together',op:'accept',id:invite.id,kind:'off',minutes:1});
  const started=await a.wait(m=>m.phase==='active');
  assert.equal(started.kind,'focus');assert.equal(started.animationAt-started.startAt,25*60000);
  assert.equal((await b.wait(m=>m.phase==='active')).deadline,started.deadline);
  b.send({type:'together',op:'accept',id:invite.id});
  b.send({type:'together',op:'cancel',id:invite.id});
  assert.equal((await a.wait(m=>m.type==='togetherClosed')).completed,false);
  assert.equal(a.messages.filter(m=>m.phase==='active').length,1);
});
test('night and off are cancelled on disconnect, presence change or do-not-disturb',async t=>{
  for(const cause of ['offline','presence','mute']){
    const {a,b}=await scenePair(t);
    b.send({type:'together',op:'invite',kind:cause==='mute'?'off':'night'});
    const invite=await a.wait(m=>m.type==='together');
    a.send({type:'together',op:'accept',id:invite.id});
    await b.wait(m=>m.phase==='active');
    if(cause==='offline')a.ws.close();
    else a.send(cause==='mute'?{type:'profile',acceptInteractions:false}:{type:'state',mode:'meal'});
    assert.equal((await b.wait(m=>m.type==='togetherClosed')).completed,false);
  }
});
test('earlier versions cannot receive an activity invitation',async t=>{
  const {a,b}=await scenePair(t,{togetherVersion:undefined});
  a.send({type:'together',op:'invite',kind:'night'});
  assert.match((await a.wait(m=>m.type==='error')).message,/更新/);
  assert.ok(!b.messages.some(m=>m.type==='together'));
});
test('dual scenes wait for both actors, agree on roles, and cancel on presence change',async t=>{
  const {a,b}=await scenePair(t);
  a.send({type:'state',action:'water',busyFor:5300});
  b.send({type:'state',action:'tea',busyFor:3400});
  await a.wait(m=>m.type==='room' && m.members.every(x=>x.state.action));
  a.send({type:'interact',kind:'kissPass',from:b.welcome.me.id,playAt:1,automatic:true});
  const lead=await a.wait(m=>m.type==='scene'),other=await b.wait(m=>m.type==='scene');
  assert.equal(lead.from,a.welcome.me.id);
  assert.equal(lead.automatic,false);assert.equal(lead.kind,'kissPass');
  assert.equal(lead.playAt,other.playAt);assert.equal(lead.id,other.id);
  assert.ok(lead.playAt-lead.serverTime>4500);
  b.send({type:'interact',kind:'pet'});
  assert.match((await b.wait(m=>m.type==='error')).message,/动作进行中/);
  b.send({type:'state',mode:'rest'});
  await a.wait(m=>m.type==='sceneEnd' && m.id===lead.id);
  a.send({type:'interact',kind:'milkPass'});
  assert.match((await a.wait(m=>m.type==='error')).message,/工作/);
});
test('legacy pairing rejects scenes while normal interactions still work',async t=>{
  const {a,b}=await scenePair(t,{sceneVersion:undefined});
  a.send({type:'interact',kind:'duet'});
  assert.match((await a.wait(m=>m.type==='error')).message,/更新/);
  a.send({type:'interact',kind:'wave'});
  assert.equal((await b.wait(m=>m.type==='interaction')).kind,'wave');
  assert.ok(!b.messages.some(m=>m.type==='scene'));
});
test('idle scenes require both opt-ins and fresh idle states, stop on input and avoid repeats',async t=>{
  const {a,b}=await scenePair(t);
  let time=Date.now();
  t.mock.method(Date,'now',()=>time);
  const beat=async(player,allowIdle=true,activity='idle')=>{
    player.clear();player.send({type:'state',activity,allowIdle});
    player.send({type:'ping',sentAt:time});await player.wait(m=>m.type==='pong');
  };
  await beat(a);await beat(b,false);
  time+=901000;await beat(a);await beat(b);
  assert.ok(!b.messages.some(m=>m.type==='scene'));
  time+=290000;await beat(a);await beat(b);
  assert.ok(!b.messages.some(m=>m.type==='scene'));
  time+=620000;await beat(a);
  assert.ok(!a.messages.some(m=>m.type==='scene'));
  await beat(b,true,'typing');
  assert.ok(!b.messages.some(m=>m.type==='scene'));
  await beat(b);
  const first=await a.wait(m=>m.type==='scene');
  assert.equal(first.automatic,true);
  assert.ok(['glance','chainYawn','duet','caught'].includes(first.kind));
  await beat(a,true,'mouse');
  await b.wait(m=>m.type==='sceneEnd' && m.id===first.id);
  time+=901000;await beat(a);await beat(b);
  const second=await a.wait(m=>m.type==='scene');
  assert.notEqual(first.kind,second.kind);
  b.ws.close();await a.wait(m=>m.type==='sceneEnd' && m.id===second.id);
});
test('scene playback honors do-not-disturb and game invitations',async t=>{
  const {a,b}=await scenePair(t);
  b.send({type:'profile',acceptInteractions:false});
  await a.wait(m=>m.type==='room' && m.members.some(x=>!x.acceptInteractions));
  a.send({type:'interact',kind:'snatch'});
  assert.match((await a.wait(m=>m.type==='error')).message,/免打扰/);
  a.clear();b.send({type:'profile',acceptInteractions:true});
  await a.wait(m=>m.type==='room' && m.members.every(x=>x.acceptInteractions));
  a.send({type:'interact',kind:'highFive'});
  const scene=await b.wait(m=>m.type==='scene');
  b.send({type:'game',game:'rps',op:'invite'});
  await a.wait(m=>m.type==='sceneEnd' && m.id===scene.id);
  a.send({type:'interact',kind:'snatch'});
  assert.match((await a.wait(m=>m.type==='error')).message,/小游戏/);
});
test('pairing requires host approval and rejects a third participant',async t=>{
  const {a,b,url}=await fixture(t);await pair(a,b);
  const c=await client(url);c.send({type:'join',code:a.messages.find(m=>m.type==='room').code});
  assert.match((await c.wait(m=>m.type==='error')).message,/邀请码/);
});
test('RPS requires acceptance, conceals picks, and awards the first two wins',async t=>{
  const {url}=await fixture(t);
  const a=await client(url,{rpsVersion:1}),b=await client(url,{rpsVersion:1}),c=await client(url,{rpsVersion:1});
  const play=(s,op,fields={})=>s.send({type:'game',game:'rps',op,...fields});
  assert.equal(a.welcome.rpsVersion,1);
  play(c,'invite');assert.match((await c.wait(m=>m.type==='error')).message,/配对/);
  await pair(a,b);play(a,'invite');
  const invite=await b.wait(m=>m.type==='rps'&&m.phase==='invite');
  assert.equal(invite.incoming,true);
  const {id}=invite;
  play(a,'pick',{id,round:0,choice:'rock'});
  play(a,'accept',{id});
  a.send({type:'ping',sentAt:9});await a.wait(m=>m.type==='pong'&&m.sentAt===9);
  assert.equal(a.messages.some(m=>m.type==='rps'&&m.phase==='pick'),false);
  play(b,'accept',{id});
  await a.wait(m=>m.type==='rps'&&m.phase==='pick'&&m.round===1);
  play(a,'pick',{id,round:1,choice:'rock'});
  const hidden=await b.wait(m=>m.type==='rps'&&m.phase==='pick'&&m.peerReady);
  assert.equal(hidden.other,undefined);assert.equal(hidden.mine,undefined);
  assert.equal(JSON.stringify(hidden).includes('rock'),false);
  play(a,'pick',{id,round:1,choice:'paper'});
  play(b,'pick',{id,round:1,choice:'scissors'});
  const first=await b.wait(m=>m.type==='rps'&&m.phase==='reveal');
  assert.equal(first.other,'rock');assert.equal(first.mine,'scissors');
  assert.equal(first.winner,'peer');assert.equal(first.peerScore,1);
  await a.wait(m=>m.type==='rps'&&m.phase==='pick'&&m.round===2,4000);
  play(a,'pick',{id,round:1,choice:'rock'});
  play(a,'pick',{id,round:2,choice:'paper'});
  play(b,'pick',{id,round:2,choice:'rock'});
  const done=await a.wait(m=>m.type==='rps'&&m.phase==='done');
  assert.equal(done.score,2);assert.equal(done.peerScore,0);assert.equal(done.winner,'me');
  assert.equal(c.messages.some(m=>m.type==='rps'),false);
  play(b,'leave',{id});await a.wait(m=>m.type==='rpsClosed');
});
test('RPS declines invitations under do-not-disturb, and an accepted game ends on disconnect',async t=>{
  const {url}=await fixture(t);
  const a=await client(url,{rpsVersion:1}),b=await client(url,{rpsVersion:1,acceptInteractions:false});
  await pair(a,b);
  a.send({type:'game',game:'rps',op:'invite'});
  assert.match((await a.wait(m=>m.type==='error')).message,/免打扰/);
  b.send({type:'profile',acceptInteractions:true});
  await a.wait(m=>m.type==='room'&&m.members.some(x=>x.id===b.welcome.me.id&&x.acceptInteractions));
  a.send({type:'game',game:'rps',op:'invite'});
  const invitation=await b.wait(m=>m.type==='rps'&&m.phase==='invite');
  b.send({type:'game',game:'rps',op:'accept',id:invitation.id});
  await a.wait(m=>m.type==='rps'&&m.phase==='pick');
  b.ws.close();
  assert.match((await a.wait(m=>m.type==='rpsClosed')).reason,/离线/);
});
test('supported partners share manual presence and receive only explicit reminders',async t=>{
  const {url}=await fixture(t);
  const a=await client(url,{reminderVersion:1}),b=await client(url,{reminderVersion:1});
  const outsider=await client(url,{reminderVersion:1});
  assert.equal(a.welcome.reminderVersion,1);
  outsider.send({type:'remind',kind:'meal'});
  assert.match((await outsider.wait(m=>m.type==='error')).message,/配对/);
  await pair(a,b);
  for(const mode of ['away','rest','meal']){
    b.clear();a.send({type:'state',mode,activity:'typing',typingCount:42,action:'wave',elapsed:5});
    const state=(await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).state;
    assert.equal(state.mode,mode);assert.equal(state.action,null);
    assert.equal(state.activity,'idle');assert.equal(state.typingCount,undefined);
    b.clear();a.send({type:'state',mode});
    assert.equal((await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).state.startedAt,state.startedAt);
  }
  b.send({type:'remind',kind:'water',from:outsider.welcome.me.id,text:'untrusted'});
  const prompt=await a.wait(m=>m.type==='reminder');
  assert.equal(prompt.kind,'water');assert.equal(prompt.from,b.welcome.me.id);assert.equal(prompt.text,undefined);
  assert.equal((await b.wait(m=>m.type==='reminderSent')).kind,'water');
  b.send({type:'remind',kind:'off'});
  assert.match((await b.wait(m=>m.type==='error')).message,/太快/);
  outsider.send({type:'ping',sentAt:1});await outsider.wait(m=>m.type==='pong');
  assert.equal(outsider.messages.some(m=>m.type==='reminder'),false);
  b.clear();a.send({type:'state',mode:'work',activity:'mouse'});
  assert.equal((await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).state.activity,'mouse');
  a.clear();b.send({type:'profile',acceptInteractions:false});
  await a.wait(m=>m.type==='room' && m.members.some(x=>x.id===b.welcome.me.id && !x.acceptInteractions));
  a.send({type:'remind',kind:'meal'});
  assert.match((await a.wait(m=>m.type==='error')).message,/免打扰/);
});
test('coarse state is sanitized and private key data never reaches partner',async t=>{
  const {a,b}=await fixture(t);await pair(a,b);b.clear();
  a.send({type:'state',activity:'typing',action:'water',elapsed:1800,busyFor:4000,key:'SecretPassword',text:'private',x:123});
  const snapshot=await b.wait(m=>m.type==='room');const state=snapshot.members.find(x=>x.id===a.welcome.me.id).state;
  assert.equal(state.activity,'typing');assert.equal(state.action,'water');assert.ok(Math.abs(snapshot.serverTime-state.startedAt-1800)<100);
  assert.deepEqual(Object.keys(state).sort(),['action','activity','busyUntil','startedAt']);assert.equal(JSON.stringify(snapshot).includes('SecretPassword'),false);
  b.clear();a.send({type:'state',activity:'invalid',action:'execute-code',elapsed:-1,busyFor:1e9});
  const clean=(await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).state;
  assert.equal(clean.activity,'idle');assert.equal(clean.action,null);assert.ok(clean.busyUntil-clean.startedAt<=15000);
});
test('typing counts batch presses without forwarding key values or trusting client timing',async t=>{
  const {a,b}=await fixture(t);await pair(a,b);b.clear();
  a.send({type:'state',activity:'typing',typingCount:3,typingAt:1,typingBurst:999,code:'KeyP',text:'secret'});
  const first=await b.wait(m=>m.type==='room');
  const state=first.members.find(x=>x.id===a.welcome.me.id).state;
  assert.equal(state.typingCount,3);assert.equal(state.typingBurst,3);
  assert.ok(Math.abs(state.typingAt-first.serverTime)<100);
  assert.equal(JSON.stringify(first).includes('KeyP'),false);assert.equal(JSON.stringify(first).includes('secret'),false);
  b.clear();a.send({type:'state',activity:'typing',typingCount:3});
  const repeat=(await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).state;
  assert.equal(repeat.typingAt,state.typingAt);
  b.clear();a.send({type:'state',activity:'typing',typingCount:1000});
  assert.equal((await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).state.typingBurst,6);
  b.clear();a.send({type:'state',activity:'idle',typingCount:-1});
  assert.equal((await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).state.typingCount,undefined);
});

test('pairing never relays the local projection setting',async t=>{
  const {a,b}=await fixture(t);await pair(a,b);b.clear();
  a.send({type:'state',activity:'typing',typingCount:8,keyProjection:true,code:'PRIVATE_KEY'});
  const state=(await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).state;
  assert.equal(state.typingCount,8);
  assert.equal(Object.hasOwn(state,'keyProjection'),false);
  assert.equal(Object.hasOwn(state,'code'),false);
});
test('chat is echoed to both partners with authoritative sender and expires after 12 seconds',async t=>{
  const {a,b,url}=await fixture(t);await pair(a,b);const outsider=await client(url);
  a.send({type:'chat',from:b.welcome.me.id,text:'  你好呀\n<script>alert(1)</script>\u0000  '});
  const [one,two]=await Promise.all([a.wait(m=>m.type==='chat'),b.wait(m=>m.type==='chat')]);
  assert.equal(one.id,two.id);assert.equal(one.from,a.welcome.me.id);assert.equal(one.text,'你好呀\n<script>alert(1)</script>');
  assert.ok(Math.abs(one.expiresAt-one.serverTime-12000)<100);
  outsider.send({type:'ping',sentAt:1});await outsider.wait(m=>m.type==='pong');assert.equal(outsider.messages.some(m=>m.type==='chat'),false);
  a.send({type:'chat',text:'too fast'});assert.match((await a.wait(m=>m.type==='error')).message,/发送太快/);
});
test('chat rejects unpaired, empty and overlong messages; emoji count as one character',async t=>{
  const {a,b}=await fixture(t);a.send({type:'chat',text:'未配对'});assert.match((await a.wait(m=>m.type==='error')).message,/配对/);a.clear();
  await pair(a,b);
  for(const text of ['  \n  ','你'.repeat(121),null]){
    a.clear();a.send({type:'chat',text});assert.match((await a.wait(m=>m.type==='error')).message,/1–120/);
  }
  a.send({type:'chat',text:'🐻'.repeat(120)});assert.equal([...(await b.wait(m=>m.type==='chat')).text].length,120);
});
test('interactions reach both clients, wait for current action, and enforce cooldown',async t=>{
  const {a,b}=await fixture(t);await pair(a,b);
  b.send({type:'state',activity:'idle',action:'water',elapsed:1000,busyFor:4000});
  await a.wait(m=>m.type==='room' && m.members.some(x=>x.state.action==='water'));
  a.send({type:'interact',kind:'pet'});
  const [one,two]=await Promise.all([a.wait(m=>m.type==='interaction'),b.wait(m=>m.type==='interaction')]);
  assert.equal(one.target,b.welcome.me.id);assert.equal(one.playAt,two.playAt);assert.ok(one.playAt-one.serverTime>3500);
  a.send({type:'interact',kind:'poke'});assert.match((await a.wait(m=>m.type==='error')).message,/稍后/);
});
test('do-not-disturb prevents incoming interactions',async t=>{
  const {a,b}=await fixture(t);await pair(a,b);
  b.send({type:'profile',name:'布布',character:'布布',acceptInteractions:false});
  await a.wait(m=>m.type==='room'&&m.members.some(x=>!x.acceptInteractions));
  a.send({type:'interact',kind:'heart'});assert.match((await a.wait(m=>m.type==='error')).message,/免打扰/);
  assert.equal(b.messages.some(m=>m.type==='interaction'),false);
});
test('extended interactions negotiate capability, role and whitelist',async t=>{
  const server=createPairServer({port:0}),address=await server.listen(),url=`ws://127.0.0.1:${address.port}/pair`;
  t.after(()=>server.close());
  const a=await client(url,{interactionVersion:2}),b=await client(url,{character:'布布',interactionVersion:2});
  assert.equal(a.welcome.interactionVersion,2);await pair(a,b);
  a.send({type:'interact',kind:'makeup'});
  assert.match((await a.wait(m=>m.type==='error')).message,/角色/);a.clear();
  a.send({type:'interact',kind:'constructor'});
  assert.match((await a.wait(m=>m.type==='error')).message,/不支持/);a.clear();
  a.send({type:'interact',kind:'stickerDuoBaobao'});
  const motion=await b.wait(m=>m.type==='interaction');
  assert.equal(motion.kind,'stickerDuoBaobao');assert.equal(motion.target,b.welcome.me.id);
});
test('an old partner receives only original interactions',async t=>{
  const server=createPairServer({port:0}),address=await server.listen(),url=`ws://127.0.0.1:${address.port}/pair`;
  t.after(()=>server.close());
  const a=await client(url,{interactionVersion:2}),b=await client(url);
  await pair(a,b);a.send({type:'interact',kind:'wave'});
  assert.match((await a.wait(m=>m.type==='error')).message,/更新/);
  a.send({type:'interact',kind:'pet'});
  assert.equal((await b.wait(m=>m.type==='interaction')).kind,'pet');
});
test('disconnect marks partner offline; secret token restores the same pairing',async t=>{
  const {a,b,url}=await fixture(t);await pair(a,b);a.clear();
  b.ws.close();await once(b.ws,'close');
  await a.wait(m=>m.type==='room'&&m.members.some(x=>x.id===b.welcome.me.id&&!x.online));
  const resumed=await client(url,{token:b.welcome.token});
  assert.equal(resumed.welcome.me.id,b.welcome.me.id);
  assert.equal((await resumed.wait(m=>m.type==='room')).members.length,2);
  resumed.send({type:'leave'});assert.match((await a.wait(m=>m.type==='unpaired')).reason,/解除/);
});
test('confirmed pairing survives server restart; explicit unpair persists while partner is offline',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'yierbubu-pairs-')),pairFile=join(folder,'private','pairs.json');
  let server;
  const start=async()=>{
    server=createPairServer({port:0,pairFile});const addr=await server.listen();
    return `ws://127.0.0.1:${addr.port}/pair`;
  };
  t.after(async()=>{await server?.close();await rm(folder,{recursive:true,force:true});});
  let url=await start();
  const a=await client(url,{name:'阿一'}),b=await client(url,{name:'小布',character:'布布'});
  await pair(a,b);
  const c=await client(url);
  c.send({type:'create'});await c.wait(m=>m.type==='room');
  a.send({type:'chat',text:'private-chat'});
  await b.wait(m=>m.type==='chat');
  assert.equal((await readFile(pairFile,'utf8')).includes('private-chat'),false);
  await server.close();

  url=await start();
  const first=await client(url,{token:a.welcome.token});
  const waiting=await first.wait(m=>m.type==='room');
  assert.equal(first.welcome.me.id,a.welcome.me.id);
  assert.equal(waiting.members.find(m=>m.id===b.welcome.me.id).online,false);
  const forgotten=await client(url,{token:c.welcome.token});
  assert.notEqual(forgotten.welcome.me.id,c.welcome.me.id);
  const second=await client(url,{token:b.welcome.token,acceptInteractions:false});
  const resumed=await first.wait(m=>m.type==='room' && m.members.every(x=>x.online));
  assert.equal(second.welcome.me.id,b.welcome.me.id);
  assert.equal(resumed.members.find(m=>m.id===b.welcome.me.id).acceptInteractions,false);
  second.ws.close();await once(second.ws,'close');
  first.clear();first.send({type:'leave'});await first.wait(m=>m.type==='unpaired');
  await server.close();

  url=await start();
  const former=await client(url,{token:b.welcome.token});
  assert.notEqual(former.welcome.me.id,b.welcome.me.id);
  former.send({type:'interact',kind:'pet'});
  assert.match((await former.wait(m=>m.type==='error')).message,/未在线/);
  assert.deepEqual(JSON.parse(await readFile(pairFile,'utf8')).pairs,[]);
});
test('refuses to put resume credentials under the public static root',()=>{
  const root=join(tmpdir(),'yierbubu-static');
  assert.throws(()=>createPairServer({staticRoot:root,pairFile:join(root,'pairs.json')}),/outside/);
});
test('host rejection releases applicant to create another room',async t=>{
  const {a,b}=await fixture(t);a.send({type:'create'});const room=await a.wait(m=>m.type==='room');
  b.send({type:'join',code:room.code});await a.wait(m=>m.type==='room'&&m.pending);
  a.send({type:'reject'});await b.wait(m=>m.type==='unpaired');b.send({type:'create'});
  assert.equal((await b.wait(m=>m.type==='room')).members.length,1);
});
test('upgrade origin allowlist is enforced',async t=>{
  const server=createPairServer({port:0,origins:['http://127.0.0.1:1420']});const address=await server.listen();t.after(()=>server.close());
  const ws=new WebSocket(`ws://127.0.0.1:${address.port}/pair`,{origin:'https://other.example'});
  const [error]=await once(ws,'error');assert.match(error.message,/403/);
});
test('oversized messages are rejected before reaching a partner',async t=>{
  const {a,b}=await fixture(t);await pair(a,b);b.clear();
  a.send({type:'state',text:'x'.repeat(5000)});
  const [code]=await once(a.ws,'close');assert.equal(code,1009);
  assert.equal(b.messages.some(m=>JSON.stringify(m).includes('xxxxx')),false);
});
test('production HTTP and WebSocket share one port without exposing server files',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'yierbubu-static-')),publicRoot=join(folder,'dist');
  await mkdir(publicRoot);await writeFile(join(publicRoot,'duo.html'),'<h1>双人陪伴</h1>');
  await writeFile(join(publicRoot,'app.js'),'console.log("ready")');await writeFile(join(folder,'private.json'),'private-marker');
  const server=createPairServer({port:0,staticRoot:publicRoot});const address=await server.listen();
  t.after(async()=>{await server.close();await unlink(join(publicRoot,'duo.html'));await unlink(join(publicRoot,'app.js'));await unlink(join(folder,'private.json'));await rmdir(publicRoot);await rmdir(folder);});
  const base=`http://127.0.0.1:${address.port}`;
  const page=await fetch(base+'/');assert.equal(page.status,200);assert.match(await page.text(),/双人陪伴/);
  const js=await fetch(base+'/app.js');assert.match(js.headers.get('Content-Type'),/javascript/);
  const head=await fetch(base+'/duo.html',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
  for(const path of ['/server/pair-server.mjs','/%2e%2e%2fprivate.json','/missing.html'])assert.equal((await fetch(base+path)).status,404);
  assert.equal((await fetch(base+'/',{method:'POST'})).status,405);
  assert.deepEqual(await (await fetch(base+'/health')).json(),{ok:true});
  const a=await client(base.replace('http:','ws:')+'/pair');assert.ok(a.welcome.token);
});

test('today input is private before pairing, contains totals only, and can be withdrawn',async t=>{
  const {a,b,url}=await fixture(t);
  const day=new Date().toISOString().slice(0,10), totals={day,keys:21,movement:456};
  assert.equal(a.welcome.dailyInputVersion,1);
  a.send({type:'dailyInput',totals});
  a.send({type:'ping',sentAt:501});await a.wait(m=>m.type==='pong'&&m.sentAt===501);
  a.clear();b.clear();
  await pair(a,b);
  assert.equal((await b.wait(m=>m.type==='room')).members.some(m=>m.dailyInput),false);
  b.clear();a.clear();
  const outsider=await client(url);
  a.send({type:'dailyInput',totals:{...totals,codes:['PRIVATE_KEY'],x:900,y:700}});
  const snapshot=await b.wait(m=>m.type==='room'&&m.members.some(x=>x.dailyInput));
  assert.deepEqual(snapshot.members.find(x=>x.id===a.welcome.me.id).dailyInput,totals);
  assert.equal(JSON.stringify(snapshot).includes('PRIVATE_KEY'),false);
  outsider.send({type:'ping',sentAt:502});await outsider.wait(m=>m.type==='pong');
  assert.equal(outsider.messages.some(m=>m.type==='room'),false);
  a.send({type:'dailyInput',totals:{...totals,keys:-1}});
  a.send({type:'dailyInput',totals:{...totals,day:'2026-02-30'}});
  a.send({type:'ping',sentAt:503});await a.wait(m=>m.type==='pong'&&m.sentAt===503);
  b.clear();
  a.send({type:'profile',name:'一二'});assert.deepEqual((await b.wait(m=>m.type==='room')).members.find(x=>x.id===a.welcome.me.id).dailyInput,totals);
  b.clear();
  a.send({type:'dailyInput',totals:null});
  assert.equal((await b.wait(m=>m.type==='room')).members.some(m=>m.dailyInput),false);
  b.clear();
  a.send({type:'dailyInput',totals});await b.wait(m=>m.type==='room'&&m.members.some(x=>x.dailyInput));
  a.ws.close();await once(a.ws,'close');
  const offline=await b.wait(m=>m.type==='room'&&m.members.some(x=>!x.online));
  assert.equal(offline.members.some(m=>m.dailyInput),false);
});
