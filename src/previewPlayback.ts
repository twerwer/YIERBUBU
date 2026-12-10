export function seekTime(time: number, duration: number): number {
  return Math.max(0, Math.min(duration, Number.isFinite(time) ? time : 0));
}
export function advancePreview(time: number, elapsed: number, duration: number, speed: number, loop: boolean) {
  if (duration <= 0) return { time: 0, ended: true };
  const next = seekTime(time, duration) + Math.max(0, elapsed) * Math.max(0, speed);
  if (next < duration) return { time: next, ended: false };
  return loop ? { time: next % duration, ended: false } : { time: duration, ended: true };
}
