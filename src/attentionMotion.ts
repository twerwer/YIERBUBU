import { bell, clamp } from './drawUtils';

export interface AttentionState {
  x: number; y: number; tilt: number; presence: number;
  nearAt: number | null; greeted: boolean; previousAt: number | null;
}
export const newAttention = (): AttentionState => ({ x: 0, y: 0, tilt: 0, presence: 0, nearAt: null, greeted: false, previousAt: null });

export function stepAttention(state: AttentionState, now: number, target: { x: number; y: number } | null) {
  const dt = state.previousAt === null ? 0 : clamp((now - state.previousAt) / 1000, 0, 0.1);
  state.previousAt = now;
  const distance = target ? Math.hypot(target.x, target.y) : Infinity;
  const near = distance < 115;
  if (!near) { state.nearAt = null; state.greeted = false; }
  else if (state.nearAt === null) state.nearAt = now;
  const held = state.nearAt === null ? 0 : now - state.nearAt;
  const response = near ? bell(held, 650, 1050, 1850) : 0;
  const follow = 1 - Math.exp(-dt * 10);
  const headFollow = 1 - Math.exp(-dt * 3.5);
  state.x += ((target ? clamp(target.x / 35, -5, 5) : 0) - state.x) * follow;
  state.y += ((target ? clamp(target.y / 55, -2.5, 2.5) : 0) - state.y) * follow;
  state.presence += ((target ? 1 : 0) - state.presence) * follow;
  state.tilt += ((near ? clamp((target?.x ?? 0) / 115, -1, 1) * 0.035 : 0) - state.tilt) * headFollow;
  const greetingStarted = held >= 650 && !state.greeted;
  if (greetingStarted) state.greeted = true;
  return { x: state.x, y: state.y, tilt: state.tilt, presence: state.presence, response, greetingStarted };
}
