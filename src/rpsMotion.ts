import { bell, clamp, mix, smoothStep } from './drawUtils';
import type { GesturePose } from './gestureMotion';
import type { RpsChoice, RpsGame } from './rpsGame';

// Use the same server timestamp on both windows. The brief lead gives the
// desktop bridge time to deliver the round before either pet starts moving.
export const rpsLeadMs = 320;
export const rpsRevealMs = 760;
export const rpsMotionMs = 2200;
export const rpsResultDelayMs = rpsLeadMs + rpsRevealMs;

export interface RpsPose extends Omit<GesturePose, 'kind'> {
  kind: 'rps';
  choice: RpsChoice;
  open: number;
  tilt: number;
}

export function rpsFrame(game: RpsGame | null | undefined, now: number, side: 'mine' | 'other'): RpsPose | null {
  const choice = game?.[side];
  return choice && game.revealedAt !== undefined
    ? rpsPoseAt(choice, now - game.revealedAt - rpsLeadMs)
    : null;
}

export function rpsPoseAt(choice: RpsChoice, time: number): RpsPose | null {
  if (!(time >= 0 && time < rpsMotionMs)) return null;
  const lift = smoothStep(time / 285);
  const release = smoothStep((time - 1660) / (rpsMotionMs - 1660));
  const amount = lift * (1 - release);
  const tap = bell(time, 295, 400, 500) + bell(time, 525, 630, 725);
  const strike = smoothStep((time - rpsRevealMs) / 120);
  const rebound = bell(time, 825, 895, 1020);
  const open = strike * (1 - smoothStep((time - 1640) / 280));
  return {
    kind: 'rps', choice, open, amount,
    leftX: mix(75, 81, amount), leftY: mix(178, 174, amount),
    // The hips stay at the existing seat anchor; only the arm and upper body react.
    // Push the reveal past the cheek so the entire paw remains readable at desktop scale.
    rightX: mix(163, 172 + 38 * strike, amount),
    rightY: mix(176, 116 + 15 * tap - 6 * strike - 5 * rebound, amount),
    tilt: mix(0, -0.12 + 0.28 * strike, amount),
    headDx: amount * (2 - 3 * strike), headDy: 3.6 * tap - 3.5 * open,
    headRot: amount * (0.025 * tap - 0.022 * strike),
    bodyRot: -0.5 * tap + 0.6 * open,
    eyeSmile: 0.14 * open, beat: 0,
    effect: bell(time, rpsRevealMs, 850, 1110),
    progress: clamp(time / rpsMotionMs, 0, 1),
  };
}
