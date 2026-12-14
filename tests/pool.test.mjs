import assert from 'node:assert/strict';
import {once} from 'node:events';
import {test} from 'node:test';
import {WebSocket} from 'ws';
import {createPairServer} from '../server/pair-server.mjs';
import {rackPool,placeCue,simulatePool} from '../server/pool-physics.mjs';

test('pool simulation is deterministic and bounds movement, pockets and cue placement',()=>{
  const balls=rackPool(), first=simulatePool(balls,0,1);
  assert.deepEqual(first,simulatePool(balls,0,1));
  assert.equal(first.ids.length,8);assert.ok(first.frames.length>5&&first.frames.length<=226);
  assert.notDeepEqual(first.frames.at(-1)[1],[balls[1].x,balls[1].y]);
  for(const f of first.frames)for(const p of f)if(p)assert.ok(p[0]>=0&&p[0]<=900&&p[1]>=0&&p[1]<=450);
  assert.equal(simulatePool(balls,Infinity,1),null);
  assert.equal(simulatePool(balls,0,1.01),null);
  assert.equal(placeCue(balls,350,225),null);
  assert.equal(placeCue([{id:1,x:100,y:225}],105,225),null);
  assert.deepEqual(placeCue([],220,225),[{id:0,x:220,y:225}]);
  assert.equal(simulatePool([{id:0,x:450,y:140}],-Math.PI/2,.7).scratch,true);
  const hit=simulatePool([{id:0,x:450,y:200},{id:3,x:450,y:90}],-Math.PI/2,.8);
  assert.deepEqual(hit.pocketed,[3]);assert.equal(hit.scratch,false);
});

async function client(t,url,token,options={}){
  const ws=new WebSocket(url),messages=[];
  t.after(()=>ws.terminate());
  ws.on('message',raw=>messages.push(JSON.parse(raw)));
  await once(ws,'open');
  const send=m=>ws.send(JSON.stringify(m));
  const take=async (spec,ms=2300)=>{
    for(let i=0;i<ms/15;i++){
      const n=messages.findIndex(spec);
      if(n>=0)return messages.splice(n,1)[0];
      await new Promise(r=>setTimeout(r,15));
    }
    throw Error('Missing event. Received: '+messages.map(m=>m.type+':'+(m.phase??m.message??'')).join(', '));
  };
  send({type:'hello',poolVersion:1,token,...options});
  const welcome=await take(m=>m.type==='welcome');
  return {ws,send,take,welcome};
}

test('pool requires acceptance; both clients share one shot, and a reconnect retains the table',async t=>{
  const server=createPairServer({port:0}),addr=await server.listen();t.after(()=>server.close());
  const url='ws://127.0.0.1:'+addr.port+'/pair';
  const a=await client(t,url),b=await client(t,url,null,{acceptInteractions:false}),c=await client(t,url);
  const play=(s,op,fields={})=>s.send({type:'game',game:'pool',op,...fields});
  assert.equal(a.welcome.poolVersion,1);
  play(c,'invite');await c.take(m=>m.type==='error');
  a.send({type:'create'});const {code}=await a.take(m=>m.type==='room');
  b.send({type:'join',code});await a.take(m=>m.type==='room'&&m.pending);
  a.send({type:'accept'});
  await b.take(m=>m.type==='room'&&m.members.length===2);
  play(a,'invite');assert.match((await a.take(m=>m.type==='error')).message,/免打扰/);
  b.send({type:'profile',acceptInteractions:true});
  await a.take(m=>m.type==='room'&&m.members.some(p=>p.id===b.welcome.me.id&&p.acceptInteractions));
  play(a,'invite');const invite=await b.take(m=>m.type==='pool'&&m.phase==='invite');
  const {id}=invite;assert.equal(invite.incoming,true);assert.equal(invite.balls,undefined);
  play(a,'accept',{id});play(b,'accept',{id});
  const initial=await a.take(m=>m.type==='pool'&&m.phase==='play');
  assert.equal(initial.turn,a.welcome.me.id);assert.equal(initial.balls.length,8);
  play(b,'shoot',{id,rev:initial.rev,angle:0,power:1});
  play(a,'shoot',{id,rev:initial.rev,angle:Math.PI/2,power:.08});
  const sa=await a.take(m=>m.type==='pool'&&m.shot),sb=await b.take(m=>m.type==='pool'&&m.shot);
  assert.deepEqual(sa.shot,sb.shot);assert.equal(sa.rev,1);
  play(a,'shoot',{id,rev:initial.rev,angle:0,power:1});
  const closed=once(b.ws,'close');b.ws.close();await closed;
  const pause=await a.take(m=>m.type==='pool'&&m.paused);
  assert.equal(pause.id,id);
  const back=await client(t,url,b.welcome.token);
  const restore=await back.take(m=>m.type==='pool'&&m.id===id&&!m.paused);
  assert.deepEqual(restore.shot,sa.shot);
  const settled=await a.take(m=>m.type==='pool'&&m.rev===2&&!m.shot,11500);
  assert.equal(settled.turn,b.welcome.me.id);assert.equal(settled.score[a.welcome.me.id],0);
  const both=await back.take(m=>m.type==='pool'&&m.rev===2);
  assert.deepEqual(both.balls,settled.balls);
  play(back,'leave',{id});await a.take(m=>m.type==='poolClosed'&&m.id===id);
});
