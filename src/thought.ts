import {drawBearScene,type Character,type Workstation,type HeadHitArea} from './bearScene';
import {gesturePoseAt,gestureDurations} from './gestureMotion';
import {drawStickerFrame} from './stickerPlayer';
import {stickerDurationMs,type StickerPose,type StickerSpec} from './stickerMotion';
import {smoothStep} from './drawUtils';
import type {Facing} from './keyboard';

/** Keep the pet present: the animation is a memory floating above its head. */
export function drawThoughtScene(ctx:CanvasRenderingContext2D,workstation:Workstation,character:Character,spec:StickerSpec,sticker:StickerPose,showBubble=true,facing:Facing='left'):HeadHitArea {
  const amount=sticker.opacity;
  const pose=gesturePoseAt('think',gestureDurations.think*0.35);
  const neutral=gesturePoseAt('think',0);
  for(const key of ['leftX','leftY','rightX','rightY','headDx','headDy','headRot','eyeSmile'] as const)pose[key]=neutral[key]+(pose[key]-neutral[key])*amount;
  pose.amount=amount;pose.effect=0;
  // Make a little room for the thought cloud without resizing the OS window.
  const scale=1-0.16*amount;
  ctx.save();ctx.translate(600*(1-scale)/2,500*(1-scale));ctx.scale(scale,scale);
  const hit=drawBearScene(ctx,null,null,workstation,character,facing,{x:0,y:0,amount:0},null,undefined,1,{kind:'think',pose});
  ctx.restore();
  if(!showBubble || amount<=0)return hit;
  ctx.save();ctx.globalAlpha*=amount;
  const x=318,y=5,w=260,h=126;
  const tint=ctx.createLinearGradient(x,y,x+w,y+h);tint.addColorStop(0,'#fffefb');tint.addColorStop(1,'#f1eafa');
  ctx.fillStyle=tint;ctx.strokeStyle='#c2acc9';ctx.lineWidth=1.6;
  ctx.shadowColor='#87649125';ctx.shadowBlur=12;ctx.shadowOffsetY=4;
  ctx.beginPath();
  ctx.moveTo(x+25,y+27);ctx.bezierCurveTo(x+15,y+4,x+57,y-5,x+76,y+10);
  ctx.bezierCurveTo(x+100,y-2,x+132,y-1,x+146,y+10);ctx.bezierCurveTo(x+180,y-2,x+218,y+5,x+223,y+25);
  ctx.bezierCurveTo(x+w+7,y+32,x+w+6,y+74,x+w-9,y+83);ctx.bezierCurveTo(x+w+3,y+111,x+w-25,y+h+3,x+w-49,y+h-7);
  ctx.bezierCurveTo(x+165,y+h+6,x+125,y+h+5,x+107,y+h-4);ctx.bezierCurveTo(x+78,y+h+8,x+42,y+h,x+38,y+h-14);
  ctx.bezierCurveTo(x+6,y+h-10,x-5,y+92,x+7,y+76);ctx.bezierCurveTo(x-10,y+55,x-4,y+35,x+25,y+27);ctx.closePath();
  ctx.fill();ctx.stroke();ctx.shadowColor='transparent';
  ctx.save();ctx.clip();
  ctx.font='500 12px system-ui,sans-serif';ctx.fillStyle='#9d83a9';ctx.textAlign='center';ctx.fillText('回忆里的小片段',x+w/2,y+20);
  drawStickerFrame(ctx,spec,{...sticker,opacity:1},{centerX:x+w/2,baselineY:y+113,maxWidth:205,maxHeight:86});
  ctx.restore();
  for(const [cx,cy,r] of [[328,143,7],[311,158,4]] as const){ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fill();ctx.stroke();}
  const sparkle=(sticker.elapsedMs/stickerDurationMs(spec));
  ctx.globalAlpha*=smoothStep(amount);ctx.fillStyle='#c6a4d4';ctx.font='15px system-ui';ctx.fillText('✦',x+w-17,y+35+Math.sin(sparkle*Math.PI*2)*2);
  ctx.restore();return hit;
}
