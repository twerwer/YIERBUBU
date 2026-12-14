import { drawBearScene, drawSceneChair, drawWorkstation, type Character, type Workstation } from './bearScene';
import { deskIdlePoseAt } from './idleActions';
import type { Presence } from './presence';

export function drawPresence(ctx: CanvasRenderingContext2D, mode: Exclude<Presence, 'work'>, elapsed: number, character: Character, workstation: Workstation): void {
  if (mode === 'away') {
    drawSceneChair(ctx, character);
    drawWorkstation(ctx, workstation, character);
    return;
  }
  // Sleep breathes indefinitely; noodlePoseAt keeps looping after the cup is lifted.
  const pose = deskIdlePoseAt(mode === 'rest' ? 'sleep' : 'noodle', Math.max(0, elapsed), character);
  if (pose?.kind !== 'sleep' && pose?.kind !== 'noodle') return;
  if (pose.kind==='sleep') pose.pose.nightCap=true;
  drawBearScene(ctx, null, null, workstation, character, 'left', { x: 0, y: 0, amount: 0 }, null, undefined, 1, pose);
}
