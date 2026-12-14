import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createTogether} from '../server/together.mjs';

const bundle=await build({entryPoints:['src/together.ts'],platform:'node',bundle:true,write:false,format:'esm'});
const {activities,validActivity,togetherFrame,remaining}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
function setup(t){
  t.mock.timers.enable({apis:['Date','setTimeout'],now:500000});
  const room={members:[]},messages=[];
  for(const id of ['a','b'])room.members.push({id,room,ws:{},acceptInteractions:true,togetherVersion:1,state:{busyUntil:0}});
  const api=createTogether({send:(p,m)=>messages.push({...m,to:p.id}),error:(_,message)=>assert.fail(message),sceneActive:()=>false});
  return {messages,send:(i,m)=>api.handle(room.members[i],m)};
}
test('a timed-out invitation cannot start or change presence',t=>{
  const {send,messages}=setup(t);
  send(0,{op:'invite',kind:'night'});
  const invitation=messages[0];
  assert.equal(invitation.deadline-Date.now(),60000);
  t.mock.timers.tick(60000);
  send(1,{op:'accept',id:invitation.id});
  assert.equal(messages.length,4);
  assert.equal(messages.at(-1).completed,false);
  assert.match(messages.at(-1).reason,/过期/);
});
for(const kind of ['focus','off','night'])test(kind+' completes once, using one clock for both clients',t=>{
  const {send,messages}=setup(t);
  send(0,{op:'invite',kind,minutes:25});
  send(1,{op:'accept',id:messages[0].id});
  const active=messages[2];
  assert.ok(validActivity(active,'a','b'));
  assert.equal(active.phase,'active');
  assert.equal(togetherFrame(active,active.animationAt-1),undefined);
  assert.deepEqual(togetherFrame(active,active.animationAt),{kind,elapsed:0});
  assert.equal(active.deadline-active.animationAt,activities[kind].animationMs);
  assert.equal(togetherFrame(active,active.deadline),undefined);
  t.mock.timers.tick(active.deadline-Date.now()-1);
  assert.equal(messages.length,4);
  t.mock.timers.tick(1);
  assert.deepEqual(messages.slice(4).map(m=>[m.to,m.completed]),[['a',true],['b',true]]);
  assert.ok(!validActivity({...active,deadline:0},'a','b'));
});
test('countdown rounds up and never goes below zero',()=>{
  assert.equal(remaining(25*60000),'25:00');
  assert.equal(remaining(1),'00:01');
  assert.equal(remaining(-5),'00:00');
});
