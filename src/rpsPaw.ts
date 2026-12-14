import { drawChubbyBearArm, mix, oval } from './drawUtils';
import type { RpsPose } from './rpsMotion';

type Curve = readonly [number, number, number, number, number, number];
const fist: readonly Curve[] = [
  [-14, 7, -16, 0, -12, -6], [-14, -11, -10, -15, -5, -13],
  [-3, -17, 3, -17, 6, -13], [10, -15, 15, -11, 14, -7],
  [18, -5, 17, 1, 14, 4], [13, 8, 10, 10, 8, 9],
];
const scissors: readonly Curve[] = [
  [-15, 7, -16, 0, -12, -6], [-14, -13, -21, -28, -16, -33],
  [-12, -38, -7, -34, -1, -14], [4, -23, 7, -36, 13, -33],
  [20, -30, 15, -16, 12, -10], [21, -7, 20, 5, 8, 9],
];
const paper: readonly Curve[] = [
  [-16, 7, -25, -3, -20, -10], [-17, -14, -13, -11, -10, -7],
  [-17, -29, -8, -31, -5, -17], [-8, -40, 4, -41, 5, -19],
  [9, -37, 19, -30, 14, -14], [28, -29, 28, -2, 8, 9],
];
const tips = { rock: fist, scissors, paper };

export function drawRpsArms(ctx: CanvasRenderingContext2D, fur: string, pose: RpsPose): void {
  ctx.save();
  drawChubbyBearArm(ctx, fur, 79, 149, pose.leftX, pose.leftY, 11, -5, 6);
  const { rightX: x, rightY: y, tilt, open, choice } = pose;
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const fromScene = (px: number, py: number) => [(px - x) * c + (py - y) * s, (py - y) * c - (px - x) * s] as const;
  const [inX, inY] = fromScene(146, 147);
  const [outX, outY] = fromScene(164, 152);
  const sx=1+0.07*pose.punch,sy=1-0.05*pose.punch;
  // One outline connects shoulder, wrist and changing digits: no seam or floating hand.
  ctx.beginPath();
  ctx.moveTo(inX, inY);
  ctx.quadraticCurveTo(inX * 0.56 - 4, inY * 0.63 + 4, -8, 9);
  for (let i = 0; i < fist.length; i++) {
    const a = fist[i], b = tips[choice][i];
    ctx.bezierCurveTo(mix(a[0],b[0],open)*sx,mix(a[1],b[1],open)*sy,mix(a[2],b[2],open)*sx,mix(a[3],b[3],open)*sy,mix(a[4],b[4],open)*sx,mix(a[5],b[5],open)*sy);
  }
  ctx.quadraticCurveTo(outX * 0.43 + 8, outY * 0.6 + 3, outX, outY);
  ctx.fillStyle = fur;
  ctx.fill();
  ctx.stroke();

  if (choice === 'paper' && open > 0) {
    ctx.globalAlpha *= open;
    ctx.fillStyle = '#ed9e97';
    oval(ctx, 2, -3, 6.1, 4.9);
    for (const [px,py] of [[-10,-17],[0,-25],[10,-21]]) oval(ctx, px, py, 1.9, 2.6);
  }
  // All three choices have identical knuckles until the reveal; no visual tell.
  const knuckles=1-open+(choice==='rock'?open:0);
  if(knuckles>0){
    ctx.globalAlpha *= pose.amount * knuckles * 0.7;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-6,-5); ctx.quadraticCurveTo(-2,-8,1,-6);
    ctx.moveTo(3,-6); ctx.quadraticCurveTo(6,-8,9,-5);
    ctx.stroke();
  }
  ctx.restore();
}
