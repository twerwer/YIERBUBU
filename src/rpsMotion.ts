import { bell, clamp, mix, smoothStep } from './drawUtils';
import type { GesturePose } from './gestureMotion';
import type { RpsChoice, RpsGame } from './rpsGame';

// Use the same server timestamp on both windows. The brief lead gives the
// desktop bridge time to deliver the round before either pet starts moving.
export const rpsLeadMs = 320;
export const rpsRevealMs = 760;
export const rpsOpenMs = 120;
export const rpsMotionMs = 2200;
export const rpsResultDelayMs = rpsLeadMs + rpsRevealMs + rpsOpenMs;
export type RpsOutcome='win'|'lose'|'draw';

export interface RpsPose extends Omit<GesturePose, 'kind'> {
  kind: 'rps';
  choice: RpsChoice;
  open: number;
  tilt: number;
  punch: number;
  reaction: number;
  outcome?: RpsOutcome;
}

export function rpsFrame(game: RpsGame | null | undefined, now: number, side: 'mine' | 'other'): RpsPose | null {
  const choice = game?.[side];
  const outcome: RpsOutcome|undefined=game?.winner===undefined?undefined:game.winner==='draw'?'draw'
    :(game.winner==='me')===(side==='mine')?'win':'lose';
  return choice && game.revealedAt !== undefined
    ? rpsPoseAt(choice, now - game.revealedAt - rpsLeadMs, outcome)
    : null;
}

export function rpsPoseAt(choice: RpsChoice, time: number, outcome?: RpsOutcome): RpsPose | null {
  if (!(time >= 0 && time < rpsMotionMs)) return null;
  const lift = smoothStep(time / 230);
  const release = smoothStep((time - 1700) / (rpsMotionMs - 1700));
  const amount = lift * (1 - release);
  const tap = bell(time, 220, 285, 365) + bell(time, 400, 465, 545) + bell(time, 580, 645, 725);
  const anticipate = bell(time, 685, 735, 805);
  const strike = smoothStep((time - rpsRevealMs) / rpsOpenMs);
  const punch = bell(time, 810, 880, 1020);
  const open = strike * (1 - smoothStep((time - 1640) / 200));
  const reaction = outcome ? bell(time, 1000, 1250, 1820) : 0;
  const win=outcome==='win'?reaction:0,lose=outcome==='lose'?reaction:0;
  const draw=outcome==='draw'?reaction:0;
  return {
    kind: 'rps', choice, open, amount, punch, reaction, outcome:reaction>0?outcome:undefined,
    leftX: mix(75, 81-39*win, amount), leftY: mix(178, 174-44*win, amount),
    // The hips stay at the existing seat anchor; only the arm and upper body react.
    // Push the reveal past the cheek so the entire paw remains readable at desktop scale.
    rightX: mix(163, 180 + 31 * strike - 5 * anticipate - 2 * punch, amount),
    rightY: mix(176, 116 + 11 * tap + 3 * anticipate - 8 * strike - 3 * punch, amount),
    tilt: mix(0, -0.12 + 0.28 * strike, amount),
    headDx: amount * (2 - 3 * strike), headDy: 2.6 * tap - 3.5 * open - 4 * win + 4 * lose,
    headRot: amount * (0.018 * tap - 0.022 * strike + 0.028 * lose + 0.018 * draw),
    bodyRot: -0.4 * tap + 0.5 * open - 1.3 * win + 0.6 * lose,
    eyeSmile: Math.min(1,0.14 * open + 0.72 * win + 0.2 * draw), beat: 0.28 * win,
    effect: bell(time, rpsRevealMs, 850, 1110),
    progress: clamp(time / rpsMotionMs, 0, 1),
  };
}
