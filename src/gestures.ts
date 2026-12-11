import { drawChubbyBearArm, mix, oval } from './drawUtils';
import type { GesturePose } from './gestureMotion';
import type { RpsPose } from './rpsMotion';

const torso = new Path2D('M 78 145 C 66 159 70 185 80 201 L 148 201 C 164 189 173 162 157 145 C 137 137 99 137 78 145 Z');
const heart = new Path2D('M 0 7 C -3 3 -11 -2 -9 -7 C -7 -12 -1 -10 0 -6 C 2 -11 8 -11 10 -7 C 13 -1 4 4 0 7 Z');

export function drawGestureTorso(ctx: CanvasRenderingContext2D): Path2D {
  ctx.fill(torso);
  ctx.stroke(torso);
  return torso;
}

export function drawGestureEye(ctx: CanvasRenderingContext2D, x: number, y: number, pose: GesturePose | RpsPose): void {
  if(pose.kind==='rps' && pose.outcome==='lose'){oval(ctx,x,y,7,mix(7.2,4.5,pose.reaction));return;}
  if (pose.kind === 'think') { oval(ctx,x,y,7,mix(7.2,3.6,pose.amount)); return; }
  if (pose.kind === 'yawn') {
    oval(ctx, x, y, 7, mix(7.2, 0.9, pose.beat));
    return;
  }
  ctx.save();
  ctx.globalAlpha *= 1 - pose.eyeSmile;
  oval(ctx, x, y, 7, 7.2);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha *= pose.eyeSmile;
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 6, y + 2);
  ctx.quadraticCurveTo(x, y - 7, x + 6, y + 2);
  ctx.stroke();
  ctx.restore();
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, opacity: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.globalAlpha *= opacity;
  ctx.fillStyle = '#f28ba6';
  ctx.strokeStyle = '#b65770';
  ctx.lineWidth = 1.2;
  ctx.fill(heart);
  ctx.stroke(heart);
  ctx.restore();
}

// All positions are in the same bear-local coordinates as the head and torso.
export function drawGestureArms(ctx: CanvasRenderingContext2D, fur: string, pose: GesturePose, front = false): void {
  if (front && pose.kind !== 'water' && pose.kind !== 'yawn' && pose.kind !== 'think') return;
  ctx.save();
  // Position interpolation handles entry/exit. Fading these arms against resting
  // arms produced a second pair of translucent limbs during every transition.
  // Full forearms belong behind the head. Only the two gripping palms may
  // overlap the face, otherwise the shoulder edges draw across both cheeks.
  if (!front) {
    drawChubbyBearArm(ctx, fur, 79, 149, pose.leftX, pose.leftY, 11, -5, 6);
    if (pose.kind !== 'yawn') drawChubbyBearArm(ctx, fur, mix(157,163,pose.kind==='think'?pose.amount:0), mix(149,173,pose.kind==='think'?pose.amount:0), pose.rightX, pose.rightY, 11, 5, 6);
  } else if (pose.kind === 'yawn') {
    drawChubbyBearArm(ctx, fur, 157, 149, pose.rightX, pose.rightY, 11, 5, 6);
  }
  if (pose.kind === 'think' && front) {
    ctx.globalAlpha *= pose.amount;
    ctx.fillStyle=fur;ctx.strokeStyle='#48241c';ctx.lineWidth=3.5;
    oval(ctx,pose.rightX,pose.rightY,9,7);ctx.stroke();
  }
  if (pose.kind === 'water' && front) {
    ctx.fillStyle = fur; ctx.strokeStyle = '#48241c'; ctx.lineWidth = 3.5;
    // Reveal the palms as the grip closes; do not leave a second resting pair.
    ctx.save(); ctx.globalAlpha *= pose.amount;
    oval(ctx, pose.leftX, pose.leftY, 9.5, 8); ctx.stroke();
    oval(ctx, pose.rightX, pose.rightY, 9.5, 8); ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha *= pose.amount;
    ctx.translate(114, mix(187, 147 - pose.beat * 17, pose.amount));
    ctx.rotate(pose.beat * 0.12);
    ctx.fillStyle = '#e1f6fc'; ctx.strokeStyle = '#598292'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(-18, -18, 36, 38, [3, 3, 8, 8]); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#93d7ed';
    ctx.beginPath(); ctx.roundRect(-14, -4 + pose.beat * 4, 28, 19 - pose.beat * 4, 4); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-10, -11); ctx.lineTo(-10, 7); ctx.stroke();
    ctx.restore();
  }
  if (pose.kind === 'heart') {
    drawHeart(ctx, 114, mix(176, 160, pose.amount), 0.75 + pose.beat * 0.09, pose.effect);
  } else if (pose.kind === 'wave') {
    // Palm pads make the raised paw read as an open-handed greeting.
    ctx.fillStyle = '#e99e9a';
    oval(ctx, pose.rightX, pose.rightY + 1, 4.2, 3.5);
    for (const x of [-4, 0, 4]) oval(ctx, pose.rightX + x, pose.rightY - 5, 1.6, 1.8);
  }
  ctx.restore();
}

export function drawGestureEffects(ctx: CanvasRenderingContext2D, pose: GesturePose | RpsPose): void {
  if (pose.kind === 'water' || pose.kind === 'yawn' || pose.kind === 'think') return;
  ctx.save();
  const baseAlpha=ctx.globalAlpha;
  ctx.globalAlpha *= pose.effect;
  if (pose.kind === 'rps') {
    ctx.strokeStyle = '#b9824d';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    const x = pose.rightX, y = pose.rightY;
    ctx.moveTo(x + 23, y - 24); ctx.lineTo(x + 29, y - 30);
    ctx.moveTo(x + 26, y - 11); ctx.lineTo(x + 35, y - 12);
    ctx.stroke();
    if(pose.outcome==='win'){
      ctx.globalAlpha=baseAlpha*pose.reaction*0.8;
      for(const [sx,sy] of [[pose.leftX-20,pose.leftY-16],[pose.leftX-10,pose.leftY-34]]){
        ctx.beginPath();ctx.moveTo(sx-4,sy);ctx.lineTo(sx+4,sy);ctx.moveTo(sx,sy-4);ctx.lineTo(sx,sy+4);ctx.stroke();
      }
    }
  } else if (pose.kind === 'heart') {
    for (let i = 0; i < 3; i++) {
      const age = (pose.progress * 1.65 - i * 0.24);
      if (age <= 0 || age >= 1) continue;
      drawHeart(ctx, 155 + i * 14 - age * 8, 69 - age * 32, 0.45 + age * 0.2, Math.sin(age * Math.PI));
    }
  } else {
    ctx.strokeStyle = pose.kind === 'wave' ? '#be8960' : '#e9ab45';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    const x = pose.kind === 'wave' ? 207 : 39;
    const y = pose.kind === 'wave' ? 65 : 84;
    const size = 4 + Math.abs(pose.beat) * 2;
    ctx.beginPath();
    ctx.moveTo(x - size, y); ctx.lineTo(x + size, y);
    ctx.moveTo(x, y - size); ctx.lineTo(x, y + size);
    if (pose.kind === 'dance') {
      ctx.moveTo(192 - size, 70); ctx.lineTo(192 + size, 70);
      ctx.moveTo(192, 70 - size); ctx.lineTo(192, 70 + size);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function drawGestureMouth(ctx: CanvasRenderingContext2D, pose: GesturePose | RpsPose, smile: Path2D): void {
  if(pose.kind==='rps' && pose.outcome==='lose'){
    ctx.save();ctx.globalAlpha*=1-pose.reaction;ctx.stroke(smile);ctx.restore();
    ctx.save();ctx.globalAlpha*=pose.reaction;ctx.beginPath();ctx.moveTo(105,118);ctx.quadraticCurveTo(111,113,118,118);ctx.stroke();ctx.restore();return;
  }
  ctx.save(); ctx.globalAlpha *= 1 - pose.beat; ctx.stroke(smile); ctx.restore();
  ctx.save(); ctx.globalAlpha *= pose.beat;
  ctx.fillStyle = '#673b38'; oval(ctx, 111, 117, 5 + pose.beat * 2, 3 + pose.beat * 7);
  ctx.fillStyle = '#e6a2a1'; oval(ctx, 111, 121, 3.5, 2);
  ctx.restore();
}
