import assert from 'node:assert/strict';
import {once} from 'node:events';
import {WebSocket} from 'ws';
const base=new URL(process.argv[2]||'http://101.201.237.12:9000');
const endpoint=new URL('/pair',base);endpoint.protocol=base.protocol==='https:'?'wss:':'ws:';
const clients=[];
async function connect(name){
  const ws=new WebSocket(endpoint,{origin:base.origin});clients.push(ws);
  const messages=[],waiting=[];
  ws.on('message',raw=>{const message=JSON.parse(raw);messages.push(message);for(const waiter of [...waiting])if(waiter.match(message)){waiting.splice(waiting.indexOf(waiter),1);clearTimeout(waiter.timer);waiter.resolve(message);}});
  const wait=match=>messages.find(match)?Promise.resolve(messages.find(match)):new Promise((resolve,reject)=>{const waiter={match,resolve,timer:setTimeout(()=>reject(new Error('pair verification timeout')),5000)};waiting.push(waiter);});
  await once(ws,'open');const send=data=>ws.send(JSON.stringify(data));send({type:'hello',name,character:'一二',interactionVersion:2});
  const welcome=await wait(m=>m.type==='welcome');return {send,wait,id:welcome.me.id};
}
let a;
try{
  a=await connect('同步验收A');const b=await connect('同步验收B');
  a.send({type:'create'});const room=await a.wait(m=>m.type==='room');b.send({type:'join',code:room.code});
  await a.wait(m=>m.type==='room'&&m.pending);a.send({type:'accept'});await b.wait(m=>m.type==='room'&&m.members.length===2);
  a.send({type:'state',activity:'typing',typingCount:4,code:'PRIVATE_KEY_SENTINEL',text:'PRIVATE_TEXT_SENTINEL'});
  const snapshot=await b.wait(m=>m.type==='room'&&m.members.some(x=>x.id===a.id&&x.state.typingCount===4));
  const state=snapshot.members.find(x=>x.id===a.id).state;
  assert.equal(state.typingBurst,4);assert.ok(Math.abs(state.typingAt-snapshot.serverTime)<100);
  assert.equal(JSON.stringify(snapshot).includes('PRIVATE_'),false);
  b.send({type:'state',activity:'typing',typingCount:2});
  await a.wait(m=>m.type==='room'&&m.members.some(x=>x.id===b.id&&x.state.typingCount===2));
  console.log('Public pairing, bidirectional anonymous typing and private-field filtering passed');
}finally{
  if(a && clients[0]?.readyState===WebSocket.OPEN){a.send({type:'leave'});await a.wait(m=>m.type==='unpaired');}
  for(const client of clients)client.close();
}
