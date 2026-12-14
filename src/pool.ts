import './pool.css';
import {poolRequest,subscribePool,type PoolBall,type PoolGame,type PoolView} from './poolState';

const canvas=document.querySelector<HTMLCanvasElement>('#pool-table')!,ctx=canvas.getContext('2d')!;
const status=document.querySelector<HTMLElement>('#pool-turn')!;
const score=document.querySelector<HTMLElement>('#pool-score strong')!;
const other=document.querySelector<HTMLElement>('#pool-score span:last-child')!;
const leave=document.querySelector<HTMLButtonElement>('#pool-leave')!;
const W=900,H=450,border=42,R=12;
const pockets=[[0,0],[450,0],[900,0],[0,450],[450,450],[900,450]];
const colors=['#fbf3df','#e5ac2e','#487ac9','#c94448','#805a9a','#ef8935','#368992','#a44a5b'];
type Point={x:number;y:number};
let view:PoolView={game:null,offset:0,connected:false};
let drag:{pointer:number;start:Point;tip:Point}|null=null;
let queuedUntil=0,angle=0,power=.55,keyboardAim=false,dirty=true;

function text(el:HTMLElement,value:string){if(el.textContent!==value)el.textContent=value;}
function updateStatus(){
  const {game:g,connected,notice}=view;
  leave.disabled=!g||!connected;
  text(score,g?.score?(g.score[g.me]??0)+' : '+(g.score[g.other]??0):'0 : 0');
  text(other,g?.name||'伙伴');
  const label=!g?notice||'等待双方同意邀请…':!connected?'正在重连，球局暂停':g.paused?'伙伴离线，球局暂停'
    :g.phase==='invite'?'等待双方同意邀请…':g.phase==='done'?(g.winner===g.me?'你赢了！':'伙伴赢了！'):g.shot?'球在滚动…'
    :g.turn===g.me?(g.place?'白球落袋：点左侧开球区，或按 Enter 摆白球':'轮到你击球')
    :(g.place?'等伙伴摆好白球':'等伙伴击球');
  text(status,label);
}
subscribePool(next=>{
  if(next.game?.rev!==view.game?.rev||next.game?.id!==view.game?.id){queuedUntil=0;drag=null;}
  view=next;dirty=true;updateStatus();
});
function ready(g:PoolGame|null):g is PoolGame & {rev:number} {
  return !!g&&g.phase==='play'&&g.turn===g.me&&!g.paused&&view.connected&&!g.shot&&Date.now()>=queuedUntil;
}
function point(e:MouseEvent):Point {
  const rect=canvas.getBoundingClientRect();
  return {x:(e.clientX-rect.left)*canvas.width/rect.width-border,y:(e.clientY-rect.top)*canvas.height/rect.height-border};
}
function cue(g:PoolGame|null){return g?.balls?.find(b=>b.id===0);}
function submit(command:Parameters<typeof poolRequest>[0]){
  if(poolRequest(command))queuedUntil=Date.now()+1800;
  else text(status,'球桌与陪伴窗口通信失败，请重新打开球桌');
  dirty=true;
}
function fire(g:PoolGame&{rev:number},a:number,p:number){submit({op:'shoot',id:g.id,rev:g.rev,angle:a,power:p});}
function startDrag(e:MouseEvent,pointer:number){
  const g=view.game;if(e.button!==0||!ready(g)||drag)return;
  canvas.focus({preventScroll:true});
  e.preventDefault();
  const p=point(e);
  if(g.place){
    if(p.x<24||p.x>W*.34||p.y<24||p.y>H-24||g.balls?.some(b=>b.id!==0&&Math.hypot(b.x-p.x,b.y-p.y)<25)){
      text(status,'请在左侧开球区的空位摆球');return;
    }
    submit({op:'place',id:g.id,rev:g.rev,x:p.x,y:p.y});return;
  }
  const b=cue(g);
  if(!b||Math.hypot(b.x-p.x,b.y-p.y)>52){text(status,'按住白球附近，向后拖动球杆');return;}
  keyboardAim=false;drag={pointer,start:p,tip:p};dirty=true;
}
function moveDrag(e:MouseEvent,pointer:number){if(drag?.pointer===pointer){drag.tip=point(e);dirty=true;}}
function endDrag(e:MouseEvent,pointer:number){
  if(drag?.pointer!==pointer||e.button!==0)return;
  const initial=drag.start,p=point(e);drag=null;dirty=true;
  const g=view.game,dx=initial.x-p.x,dy=initial.y-p.y;
  const strength=Math.min(1,Math.hypot(dx,dy)/155);
  if(ready(g)&&!g.place&&strength>=.055)fire(g,Math.atan2(dy,dx),strength);
}
function cancelDrag(){if(drag){drag=null;dirty=true;}}
/* Mouse and trackpad releases do not depend on WebKit pointer capture. */
canvas.addEventListener('mousedown',e=>startDrag(e,-1));
window.addEventListener('mousemove',e=>moveDrag(e,-1));
window.addEventListener('mouseup',e=>endDrag(e,-1));
canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='mouse')startDrag(e,e.pointerId);
});
window.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')moveDrag(e,e.pointerId);});
window.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')endDrag(e,e.pointerId);});
window.addEventListener('pointercancel',e=>{if(drag?.pointer===e.pointerId)cancelDrag();});
window.addEventListener('blur',cancelDrag);
canvas.addEventListener('keydown',e=>{
  const g=view.game;if(!ready(g))return;
  if(g.place&&e.code==='Enter'){e.preventDefault();
    for(const y of [225,130,320])for(const x of [220,158,98,280])if(!g.balls?.some(b=>Math.hypot(b.x-x,b.y-y)<25)){
      submit({op:'place',id:g.id,rev:g.rev,x,y});return;
    }
    return;
  }
  if(g.place||!['KeyA','KeyD','ArrowUp','ArrowDown','Space'].includes(e.code))return;
  e.preventDefault();
  if(e.code==='KeyA')angle-=.045;
  if(e.code==='KeyD')angle+=.045;
  if(e.code==='ArrowUp')power=Math.min(1,power+.05);
  if(e.code==='ArrowDown')power=Math.max(.055,power-.05);
  if(e.code==='Space'&&!e.repeat)fire(g,Math.atan2(Math.sin(angle),Math.cos(angle)),power);
  keyboardAim=true;dirty=true;
});
leave.onclick=()=>{if(view.game)submit({op:'leave',id:view.game.id});};

function circle(x:number,y:number,r:number,fill:string){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();}
function rail(){
  ctx.fillStyle='#182b22';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.beginPath();ctx.roundRect(4,4,canvas.width-8,canvas.height-8,26);
  const wood=ctx.createLinearGradient(0,0,0,canvas.height);wood.addColorStop(0,'#98683e');wood.addColorStop(.55,'#573522');wood.addColorStop(1,'#402b21');
  ctx.fillStyle=wood;ctx.fill();ctx.strokeStyle='#c49458';ctx.lineWidth=2;ctx.stroke();
  ctx.translate(border,border);
  ctx.fillStyle='#1b664b';ctx.fillRect(-12,-12,W+24,H+24);
  const felt=ctx.createLinearGradient(0,0,W,H);felt.addColorStop(0,'#317c58');felt.addColorStop(1,'#235a46');
  ctx.fillStyle=felt;ctx.fillRect(0,0,W,H);
  ctx.strokeStyle='#57937466';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(W*.34,0);ctx.lineTo(W*.34,H);ctx.stroke();
  for(const x of [W/4,W*.75])circle(x,H/2,2,'#acc9a480');
  for(const [x,y] of pockets){circle(x,y,24,'#144030');circle(x,y,20,'#101d19');}
  for(let i=1;i<8;i++)if(i!==4)for(const y of [-29,H+29])circle(W*i/8,y,2,'#ddbf91');
}
function ball(b:PoolBall){
  circle(b.x+1,b.y+2,R+1.4,'#12312888');
  circle(b.x,b.y,R,colors[b.id]||colors[0]);
  circle(b.x-3.7,b.y-4.8,2.5,'#ffffff85');
  if(b.id){
    circle(b.x+1,b.y+1,6,'#fff8e8');
    ctx.fillStyle='#312820';ctx.font='700 8px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(String(b.id),b.x+1,b.y+1.2);
  }
}
function ballsAt(g:PoolGame|null):PoolBall[]{
  const s=g?.shot;if(!s)return g?.balls??[];
  const t=Math.max(0,Date.now()+view.offset-s.at)/s.step;
  const i=Math.min(s.frames.length-1,Math.floor(t)),a=s.frames[i],b=s.frames[i+1]??a;
  return a.flatMap((pos,k)=>{
    if(!pos)return [];
    const next=b[k]??pos,f=Math.min(1,t-i);
    return [{id:s.ids[k],x:pos[0]+(next[0]-pos[0])*f,y:pos[1]+(next[1]-pos[1])*f}];
  });
}
function render(){
  dirty=false;
  ctx.save();rail();
  const g=view.game;
  if(g&&ready(g)&&g.place){
    ctx.fillStyle='#e4ecae22';ctx.fillRect(0,0,W*.34,H);
    ctx.strokeStyle='#e4ecae';ctx.setLineDash([6,7]);ctx.strokeRect(24,24,W*.34-24,H-48);ctx.setLineDash([]);
  }
  const b=cue(g);
  if(b&&ready(g)&&!g.place&&(drag||keyboardAim)){
    const dx=drag?drag.start.x-drag.tip.x:Math.cos(angle)*power*155;
    const dy=drag?drag.start.y-drag.tip.y:Math.sin(angle)*power*155;
    const strength=Math.min(1,Math.hypot(dx,dy)/155),a=Math.atan2(dy,dx);
    if(strength>.025){
      ctx.save();ctx.translate(b.x,b.y);ctx.rotate(a);
      ctx.beginPath();ctx.moveTo(17,0);ctx.lineTo(140,0);ctx.strokeStyle='#fff7dbb5';ctx.setLineDash([5,7]);ctx.lineWidth=1.5;ctx.stroke();ctx.setLineDash([]);
      const start=-18-strength*38;
      ctx.beginPath();ctx.moveTo(start,0);ctx.lineTo(start-135,0);ctx.lineWidth=6;ctx.lineCap='round';ctx.strokeStyle='#e2b37e';ctx.stroke();ctx.restore();
    }
  }
  for(const b of ballsAt(g))ball(b);
  ctx.restore();
}
function frame(){
  requestAnimationFrame(frame);
  if(!document.hidden&&(dirty||view.game?.shot))render();
}
requestAnimationFrame(frame);
