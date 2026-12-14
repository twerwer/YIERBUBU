import {drawBearScene,type Character,type Workstation} from './bearScene';
import {gesturePoseAt} from './gestureMotion';
import {drawExit} from './exit';
import type {TogetherKind} from './together';

export function drawTogether(ctx:CanvasRenderingContext2D,work:Workstation,character:Character,kind:TogetherKind,t:number){
  if(kind==='off' && t>=2400){
    drawExit(ctx,t-2400,character,work);
    return;
  }
  const gesture=kind==='focus'?'dance':kind==='off'?'wave':'heart';
  const pose=gesturePoseAt(gesture,t,kind==='off'?2400:kind==='night'?3300:4800);
  drawBearScene(ctx,null,null,work,character,'left',{x:0,y:0,amount:0},null,undefined,1,{kind:gesture,pose});
}
