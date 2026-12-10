import { bell, clamp, mix, smoothStep } from './drawUtils';

export type GestureKind = 'wave' | 'heart' | 'dance' | 'yawn' | 'water' | 'think';
export const gestureEnterMs = 450;
export const gestureExitMs = 360;
export const gestureDurations: Record<GestureKind, number> = { wave: 3400, heart: 4200, dance: 4800, yawn: 4200, water: 5200, think: 6400 };

export interface GesturePose {
  kind: GestureKind;
  amount: number;
  beat: number;
  headDx: number;
  headDy: number;
  headRot: number;
  bodyRot: number;
  eyeSmile: number;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  effect: number;
  progress: number;
}

export function isGestureKind(kind: string): kind is GestureKind {
  return kind === 'wave' || kind === 'heart' || kind === 'dance' || kind === 'yawn' || kind === 'water' || kind === 'think';
}

export function gesturePoseAt(kind: GestureKind, elapsedMs: number, durationMs = gestureDurations[kind]): GesturePose {
  const time = clamp(elapsedMs, 0, durationMs);
  const amount = smoothStep(time / gestureEnterMs)
    * (1 - smoothStep((time - durationMs + 500) / 500));
  const activeTime = Math.max(0, time - gestureEnterMs);
  const beat = Math.sin(activeTime * Math.PI * 2 / (kind === 'dance' ? 1200 : 580));
  const progress = clamp(activeTime / (durationMs - gestureEnterMs));
  const pose: GesturePose = {
    kind, amount, beat, progress,
    headDx: 0, headDy: -2 * amount, headRot: 0, bodyRot: 0,
    eyeSmile: amount, leftX: 74, leftY: 178, rightX: 163, rightY: 176,
    effect: amount * smoothStep(activeTime / 350),
  };
  if (kind === 'wave') {
    pose.rightX = mix(163, 192 + 9 * beat, amount);
    pose.rightY = mix(176, 84 - 3 * Math.cos(activeTime * Math.PI * 2 / 580), amount);
    pose.headRot = (-0.035 + 0.018 * beat) * amount;
    pose.headDx = -2 * amount;
  } else if (kind === 'heart') {
    const pulse = bell(progress, 0.15, 0.3, 0.5) + bell(progress, 0.55, 0.7, 0.9);
    pose.leftX = mix(74, 103, amount);
    pose.rightX = mix(163, 125, amount);
    pose.leftY = mix(178, 163 - pulse, amount);
    pose.rightY = mix(176, 163 - pulse, amount);
    pose.headRot = -0.018 * amount;
    pose.headDy = (-1 - pulse) * amount;
    pose.beat = pulse;
  } else if (kind === 'think') {
    pose.leftX = mix(74, 103, amount);
    pose.leftY = mix(178, 177, amount);
    pose.rightX = mix(163, 155, amount);
    pose.rightY = mix(176, 143, amount);
    pose.headDx = 3 * amount;
    pose.headDy = 5 * amount;
    pose.headRot = 0.035 * amount;
    pose.eyeSmile = 0;
    pose.effect = 0;
  } else if (kind === 'yawn') {
    const open = bell(progress, 0.04, 0.38, 0.88) * amount;
    pose.beat = open;
    pose.rightX = mix(163, 127, open);
    pose.rightY = mix(176, 128, open);
    pose.headDy = -open * 2;
    pose.headRot = -open * 0.025;
  } else if (kind === 'water') {
    const sip = bell(progress, 0.15, 0.42, 0.8) * amount;
    pose.beat = sip;
    pose.leftX = mix(74, 91, amount);
    pose.rightX = mix(163, 137, amount);
    pose.leftY = mix(178, 151 - sip * 17, amount);
    pose.rightY = mix(176, 151 - sip * 17, amount);
    pose.headDy = -sip;
    pose.headRot = sip * 0.025;
  } else {
    // Hands stay in body-local space: the shared torso transform supplies the sway.
    // Only a small trailing wrist motion is added, rather than another full swing.
    const follow = Math.sin(activeTime * Math.PI * 2 / 1200 - 0.25) - Math.sin(-0.25);
    pose.bodyRot = beat * 4 * amount;
    pose.headRot = beat * 0.008 * amount;
    pose.headDy = -beat * beat * 1.2 * amount;
    pose.leftX = mix(74, 61 + follow * 2, amount);
    pose.rightX = mix(163, 176 + follow * 2, amount);
    pose.leftY = mix(178, 151 + follow * 3, amount);
    pose.rightY = mix(176, 151 - follow * 3, amount);
  }
  return pose;
}

// Capture the current pose when interrupted; never jump to an unrelated animation frame.
export function gestureExitPoseAt(from: GesturePose, elapsedMs: number): GesturePose | null {
  if (elapsedMs >= gestureExitMs) return null;
  const keep = 1 - smoothStep(elapsedMs / gestureExitMs);
  return {
    ...from, amount: from.amount * keep, effect: from.effect * keep,
    beat: from.kind === 'yawn' || from.kind === 'water' ? from.beat * keep : from.beat,
    headDx: from.headDx * keep, headDy: from.headDy * keep,
    headRot: from.headRot * keep, bodyRot: from.bodyRot * keep,
    eyeSmile: from.eyeSmile * keep,
    leftX: mix(74, from.leftX, keep), leftY: mix(178, from.leftY, keep),
    rightX: mix(163, from.rightX, keep), rightY: mix(176, from.rightY, keep),
  };
}
