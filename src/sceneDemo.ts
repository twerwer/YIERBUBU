import {drawSceneRole} from './sceneRenderer';
import {isScene,partnerActions} from './duoTypes';
import {mouseHomeFor} from './mouse';
import {activities,type TogetherKind} from './together';
import {drawTogether} from './togetherRenderer';
import {drawPresence} from './drawPresence';
import {drawBearScene} from './bearScene';

const scenes=[...Object.keys(activities) as TogetherKind[],...Object.keys(partnerActions).filter(isScene)];
function details(kind:typeof scenes[number]){
  if(isScene(kind))return partnerActions[kind];
  const extra={focus:3000,night:3700,off:1600};
  return {label:activities[kind].label,ms:activities[kind].animationMs+extra[kind]};
}
const contexts=Array.from(document.querySelectorAll('canvas'),c=>c.getContext('2d')!);
const work={mouse:mouseHomeFor('87'),pressDepths:new Map(),devicesFacePet:false,keyboardLayout:'87' as const};
const play=document.querySelector<HTMLButtonElement>('#play')!;
const swap=document.querySelector<HTMLButtonElement>('#swap')!;
const progress=document.querySelector<HTMLInputElement>('#time')!;
const label=document.querySelector('output')!;
const current=document.querySelector('h2')!;
let index=0, elapsed=0, playing=true, reverse=false, last=0;
const buttons=scenes.map((kind,i)=>{
  const button=document.createElement('button');
  button.textContent=details(kind).label;
  button.onclick=()=>{index=i;elapsed=0;playing=true;paint();};
  document.querySelector('nav')!.append(button);
  return button;
});
function paint(){
  const kind=scenes[index],item=details(kind);
  swap.hidden=!isScene(kind);
  current.textContent=kind==='focus'?(elapsed<3000?'专注倒计时 · 演示 '+Math.ceil((3000-elapsed)/1000)+' 秒':'专注完成！'):item.label;
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  play.textContent=playing?'暂停':'播放';
  swap.textContent=reverse?'布布发起 ⇄':'一二发起 ⇄';
  progress.max=String(item.ms);progress.value=String(elapsed);
  label.textContent=(elapsed/1000).toFixed(1)+' / '+(item.ms/1000).toFixed(1)+' 秒';
  contexts.forEach((ctx,i)=>{
    ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,600,500);
    const character=i===0?'一二':'布布';
    if(isScene(kind))drawSceneRole(ctx,work,character,kind,elapsed,(i===0)!==reverse,i===0?1:-1);
    else if(kind==='focus' && elapsed<3000)drawBearScene(ctx,null,null,work,character,'left',{x:0,y:0,amount:0},null);
    else if(kind!=='focus' && elapsed>=activities[kind].animationMs)
      drawPresence(ctx,kind==='off'?'away':'rest',elapsed-activities[kind].animationMs,character,work);
    else drawTogether(ctx,work,character,kind,elapsed-(kind==='focus'?3000:0));
  });
}
function tick(now:number){
  requestAnimationFrame(tick);
  if(now-last<32)return;
  const delta=Math.min(80,now-last);last=now;
  if(!playing)return;
  elapsed+=delta;
  if(elapsed>details(scenes[index]).ms){
    elapsed=0;
    if(document.querySelector<HTMLInputElement>('#cycle')!.checked)index=(index+1)%scenes.length;
  }
  paint();
}
play.onclick=()=>{playing=!playing;paint();};
swap.onclick=()=>{reverse=!reverse;elapsed=0;playing=true;paint();};
progress.oninput=()=>{elapsed=progress.valueAsNumber;playing=false;paint();};
paint();requestAnimationFrame(tick);
