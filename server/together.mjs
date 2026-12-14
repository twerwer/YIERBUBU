import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';

const catalog=JSON.parse(readFileSync(new URL('../together.json',import.meta.url),'utf8'));
const inviteMs=60000;

export function createTogether({send,error,sceneActive}){
  function stop(room,reason,completed=false){
    const task=room?.together;
    if(!task)return;
    clearTimeout(task.timer);
    room.together=null;
    for(const player of room.members)send(player,{type:'togetherClosed',id:task.id,reason,completed});
  }
  function eligible(room){
    return room?.members.length===2 && room.members.every(p=>p.ws && p.togetherVersion===1 &&
      p.acceptInteractions && !p.state.mode);
  }
  function check(room){
    if(room?.together && !eligible(room))stop(room,'已结束共同活动');
  }
  function broadcast(room){
    const task=room.together;
    const {timer, ...data}=task;
    clearTimeout(timer);
    for(const player of room.members)send(player,{type:'together',...data});
    task.timer=setTimeout(()=>{
      if(room.together!==task)return;
      if(task.phase==='invite')stop(room,'邀请已过期');
      else stop(room,'',true);
    },Math.max(0,task.deadline-Date.now()));
    task.timer.unref();
  }
  function handle(player,m){
    const room=player.room,task=room?.together,now=Date.now();
    if(m.op==='invite'){
      if(!eligible(room))return error(player,'请双方更新客户端、开启互动并回到工作状态');
      if(task || room.rps || room.pool || sceneActive(room,now) || room.members.some(p=>p.cooldown>now))
        return error(player,'请先结束当前活动');
      if(typeof m.kind!=='string' || !Object.hasOwn(catalog,m.kind))return error(player,'不支持的共同活动');
      if(m.kind==='focus' && !catalog.focus.minutes.includes(m.minutes))return error(player,'不支持的专注时长');
      if(player.togetherAfter>now)return error(player,'刚发过邀请，请稍等几秒');
      player.togetherAfter=now+5000;
      room.together={id:randomBytes(12).toString('hex'),from:player.id,phase:'invite',kind:m.kind,
        minutes:m.kind==='focus'?m.minutes:0,deadline:now+inviteMs};
      broadcast(room);
      return;
    }
    if(!task || m.id!==task.id || task.deadline<=now)return;
    if(m.op==='cancel' && (task.from===player.id || task.phase==='active')){
      stop(room,task.phase==='invite'?'已撤回邀请':'已提前结束');return;
    }
    if(task.phase!=='invite' || player.id===task.from)return;
    if(m.op==='decline')return stop(room,'这次先不一起啦');
    if(m.op!=='accept' || !eligible(room))return;
    task.phase='active';
    task.startAt=Math.max(now+800,...room.members.map(p=>p.state.busyUntil));
    task.animationAt=task.startAt+task.minutes*60000;
    task.deadline=task.animationAt+catalog[task.kind].animationMs;
    broadcast(room);
  }
  return {handle,stop,check};
}
