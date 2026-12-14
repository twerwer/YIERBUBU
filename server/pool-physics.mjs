// Units are table pixels; a replay is sampled from one fixed-step simulation.
export const poolTable = { width: 900, height: 450, radius: 12, pocket: 25 };
const {width:W,height:H,radius:R,pocket:P}=poolTable;
export const poolPockets=[[0,0],[W/2,0],[W,0],[0,H],[W/2,H],[W,H]];
export const poolFrameMs=40;
const dt=1/150, sampleEvery=Math.round(poolFrameMs/1000/dt), maxSteps=150*9;
const stopSpeed=6;
export function rackPool(){
  const balls=[{id:0,x:220,y:H/2}];
  let id=1;
  for(let row=0;row<4;row++)for(let k=0;k<=row&&id<=7;k++)balls.push({id:id++,x:620+row*22.5,y:H/2+(k-row/2)*26});
  return balls;
}
export function placeCue(balls,x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<2*R||x>W*.34||y<2*R||y>H-2*R)return null;
  if(balls.some(b=>b.id!==0&&Math.hypot(b.x-x,b.y-y)<2*R+1))return null;
  return [{id:0,x,y},...balls.filter(b=>b.id!==0)];
}

function collide(a,b){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
  if(d>=2*R||d<1e-7)return;
  const nx=dx/d,ny=dy/d,push=(2*R-d)/2;
  a.x-=nx*push;a.y-=ny*push;b.x+=nx*push;b.y+=ny*push;
  const speed=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
  if(speed<=0)return;
  const impulse=speed*.98;
  a.vx-=impulse*nx;a.vy-=impulse*ny;b.vx+=impulse*nx;b.vy+=impulse*ny;
}
function tick(ball){
  ball.x+=ball.vx*dt;ball.y+=ball.vy*dt;
  if(poolPockets.some(([x,y])=>Math.hypot(ball.x-x,ball.y-y)<=P)){ball.in=true;return;}
  if(ball.x<R||ball.x>W-R){ball.x=Math.max(R,Math.min(W-R,ball.x));ball.vx*=-.86;}
  if(ball.y<R||ball.y>H-R){ball.y=Math.max(R,Math.min(H-R,ball.y));ball.vy*=-.86;}
  const drag=Math.exp(-1.06*dt);
  ball.vx*=drag;ball.vy*=drag;
  if(Math.hypot(ball.vx,ball.vy)<stopSpeed)ball.vx=ball.vy=0;
}
export function simulatePool(balls,angle,power){
  const moving=balls.map(b=>({...b,vx:0,vy:0,in:false})),cue=moving.find(b=>b.id===0);
  if(!cue||!Number.isFinite(angle)||!Number.isFinite(power)||power<.055||power>1)return null;
  const speed=105+power*1100;
  cue.vx=Math.cos(angle)*speed;cue.vy=Math.sin(angle)*speed;
  const frames=[];
  const save=()=>frames.push(moving.map(b=>b.in?null:[Math.round(b.x*10)/10,Math.round(b.y*10)/10]));
  save();
  for(let step=1;step<=maxSteps;step++){
    for(const b of moving)if(!b.in)tick(b);
    for(let j=0;j<moving.length;j++)for(let k=j+1;k<moving.length;k++){
      if(!moving[j].in&&!moving[k].in)collide(moving[j],moving[k]);
    }
    if(step%sampleEvery===0)save();
    if(moving.every(b=>b.in||!b.vx&&!b.vy)||step===maxSteps){
      if(step%sampleEvery!==0)save();
      break;
    }
  }
  const last=frames.at(-1);
  return {frames,ids:moving.map(b=>b.id),balls:moving.flatMap((b,i)=>b.in?[]:[{id:b.id,x:last[i][0],y:last[i][1]}]),
    pocketed:moving.filter(b=>b.in&&b.id!==0).map(b=>b.id),scratch:cue.in};
}
