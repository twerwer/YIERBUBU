export const ambientClipMs = 20_000;
export const ambientMinMs = 10_000;
export const ambientMaxMs = 15_000;

export function nextAmbientAt(activityAt: number, endedAt: number, delayMs: number): number {
  return Math.max(activityAt, endedAt) + Math.max(ambientMinMs, Math.min(ambientMaxMs, delayMs));
}

export function sleepDue(now: number, activityAt: number, night: boolean): boolean {
  return now - activityAt >= (night ? 120_000 : 480_000);
}

export function chooseIdle<Kind extends string>(
  candidates: readonly { kind: Kind; weight: number }[], recent: readonly Kind[], random = Math.random(),
): Kind | null {
  const available = candidates.filter(item => item.weight > 0);
  const fresh = available.filter(item => !recent.includes(item.kind));
  const pool = fresh.length ? fresh : available.filter(item => item.kind !== recent.at(-1));
  const choices = pool.length ? pool : available;
  let draw = Math.max(0, Math.min(1 - Number.EPSILON, random)) * choices.reduce((sum, item) => sum + item.weight, 0);
  for (const item of choices) {
    draw -= item.weight;
    if (draw < 0) return item.kind;
  }
  return null;
}
