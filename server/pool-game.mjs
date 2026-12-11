import {randomBytes} from 'node:crypto';
import {placeCue,poolFrameMs,rackPool,simulatePool} from './pool-physics.mjs';

export function createPool({send,error}){
  const ready=(room)=>room.members.every(p=>p.ws&&p.poolVersion===1);
  function publish(room){
    const g=room?.pool;if(!g)return;
    for(const p of room.members){
      const other=room.members.find(u=>u!==p);
      send(p,{type:'pool',id:g.id,phase:g.phase,incoming:g.from!==p.id,deadline:g.deadline,
        me:p.id,other:other.id,name:other.name,paused:!ready(room),turn:g.turn,score:g.score,
        rev:g.rev,balls:g.balls,place:g.place,shot:g.shot,winner:g.winner,note:g.note});
    }
  }
  function close(room,reason){
    const g=room?.pool;if(!g)return;
    clearTimeout(g.timer);clearTimeout(g.offlineTimer);room.pool=null;
    for(const p of room.members)send(p,{type:'poolClosed',id:g.id,reason});
  }
  function timeout(room,g,ms,action){
    clearTimeout(g.timer);
    g.timer=setTimeout(()=>{if(room.pool===g)action();},ms);g.timer.unref();
  }
  function connection(room){
    const g=room?.pool;if(!g)return;
    if(g.phase==='invite'&&!ready(room)){close(room,'伙伴暂时离线，球局邀请已取消');return;}
    if(ready(room)){clearTimeout(g.offlineTimer);g.offlineTimer=null;}
    else if(!g.offlineTimer){
      g.offlineTimer=setTimeout(()=>{if(room.pool===g&&!ready(room))close(room,'伙伴离线太久，球局已结束');},180_000);
      g.offlineTimer.unref();
    }
    publish(room);
  }
  function handle(s,m){
    const room=s.room,peer=room?.members.length===2?room.members.find(p=>p!==s):null;
    if(!peer||s.poolVersion!==1){error(s,'请先配对并更新客户端');return;}
    const g=room.pool;
    if(m.op==='leave'&&g?.id===m.id){close(room,'球局已退出');return;}
    if(!ready(room)){error(s,peer.ws?'双方更新后才能玩台球':'伙伴离线，球局已暂停');return;}
    if(m.op==='invite'){
      if(!peer.acceptInteractions){error(s,'伙伴开启了免打扰');return;}
      if(g&&g.phase!=='done'){publish(room);return;}
      if(room.rps&&room.rps.phase!=='done'){error(s,'先结束当前小游戏');return;}
      const now=Date.now();
      if(s.poolAfter>now){error(s,'邀请太快，请稍等几秒');return;}
      if(g)close(room,'');
      s.poolAfter=now+5000;
      const next=room.pool={id:randomBytes(12).toString('hex'),from:s.id,phase:'invite',deadline:now+30_000};
      timeout(room,next,30_000,()=>close(room,'台球邀请已过期'));publish(room);return;
    }
    if(!g||g.id!==m.id)return;
    if(g.phase==='invite'){
      if(g.from===s.id||Date.now()>=g.deadline)return;
      if(m.op==='decline'){close(room,'台球邀请已谢绝');return;}
      if(m.op==='accept'){
        clearTimeout(g.timer);Object.assign(g,{phase:'play',turn:g.from,score:{[s.id]:0,[peer.id]:0},balls:rackPool(),rev:0,place:false,note:'邀请方开球'});
        publish(room);
      }
      return;
    }
    // Same revision means one authoritative action, never a duplicate or a shot from the other player.
    if(g.phase!=='play'||g.turn!==s.id||m.rev!==g.rev||g.shot)return;
    if(m.op==='place'&&g.place){
      const balls=placeCue(g.balls,m.x,m.y);if(!balls){error(s,'请把白球放在开球区空位');return;}
      g.balls=balls;g.place=false;g.note='白球已摆好';g.rev++;publish(room);return;
    }
    if(m.op!=='shoot'||g.place||!Number.isFinite(m.angle)||Math.abs(m.angle)>Math.PI)return;
    const result=simulatePool(g.balls,m.angle,m.power);
    if(!result)return;
    g.rev++;
    const at=Date.now()+250,ms=(result.frames.length-1)*poolFrameMs;
    g.shot={at,ms,step:poolFrameMs,ids:result.ids,frames:result.frames};
    publish(room);
    timeout(room,g,ms+Math.max(0,at-Date.now()),()=>{
      g.balls=result.balls;delete g.shot;
      // A scratch gives ball in hand to the opponent. Colored balls still count.
      g.score[s.id]+=result.pocketed.length;g.place=result.scratch;
      g.note=result.scratch?'白球落袋，伙伴可摆球':result.pocketed.length?'打进 '+result.pocketed.length+' 球，继续击球':'未进球，交换回合';
      if(g.score[s.id]>=4){g.phase='done';g.winner=s.id;g.place=false;g.note='率先打进四颗彩球';}
      else g.turn=result.scratch||!result.pocketed.length?peer.id:s.id;
      g.rev++;
      publish(room);
      if(g.phase==='done')timeout(room,g,120_000,()=>close(room,'本局已结束'));
    });
  }
  return {handle,connection,close};
}
