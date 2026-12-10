export const companionKeys = { settings: 'yierbubu.companion.settings', state: 'yierbubu.companion.state', command: 'yierbubu.companion.command', lease: 'yierbubu.companion.lease' };
export interface CompanionSettings { waterEnabled: boolean; waterMinutes: number; offEnabled: boolean; offTime: string; waterAckAt: number }
export const defaultCompanionSettings: CompanionSettings = { waterEnabled: true, waterMinutes: 30, offEnabled: true, offTime: '18:00', waterAckAt: 0 };
export interface CompanionState { waterMs: number; waterAckAt: number; lastOffDate: string; previousWall: number; pendingOff: string }
export const localDay = (now: number) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
export function normalizeCompanion(value: Partial<CompanionSettings> = {}): CompanionSettings {
  return {
    waterEnabled: value.waterEnabled !== false, offEnabled: value.offEnabled !== false,
    waterMinutes: Number.isFinite(value.waterMinutes) ? Math.round(Math.max(1, Math.min(180, value.waterMinutes!))) : 30,
    offTime: typeof value.offTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.offTime) ? value.offTime : '18:00',
    waterAckAt: Number.isFinite(value.waterAckAt) ? value.waterAckAt! : 0,
  };
}
export function newCompanionState(now: number): CompanionState {
  return { waterMs: 0, waterAckAt: 0, lastOffDate: '', previousWall: now, pendingOff: '' };
}
export function advanceCompanion(state: CompanionState, settings: CompanionSettings, now: number, elapsedMs: number, canNotify: boolean): 'water' | 'off' | null {
  // Do not advance the drinking timer during suspension or clock rollback.
  const elapsed = elapsedMs >= 0 && elapsedMs <= 5000 && now >= state.previousWall ? elapsedMs : 0;
  if (settings.waterAckAt !== state.waterAckAt) { state.waterMs = 0; state.waterAckAt = settings.waterAckAt; }
  if (settings.waterEnabled) state.waterMs += elapsed;
  else state.waterMs = 0;
  const today = localDay(now), deadline = new Date(now);
  const [hours,minutes] = settings.offTime.split(':').map(Number);
  deadline.setHours(hours,minutes,0,0);
  if (!settings.offEnabled || state.pendingOff !== today) state.pendingOff = '';
  if (settings.offEnabled && state.previousWall < deadline.getTime() && now >= deadline.getTime() && state.lastOffDate !== today) state.pendingOff = today;
  state.previousWall = now;
  if (!canNotify) return null;
  if (state.pendingOff) { state.pendingOff = ''; state.lastOffDate = today; return 'off'; }
  if (settings.waterEnabled && state.waterMs >= settings.waterMinutes * 60_000) { state.waterMs = 0; return 'water'; }
  return null;
}
export function readLocal<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}
export function writeLocal(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
export function restoreCompanionState(saved: Partial<CompanionState>, now: number): CompanionState {
  const state = newCompanionState(now);
  state.waterMs = Number.isFinite(saved.waterMs) ? Math.max(0, saved.waterMs!) : 0;
  state.waterAckAt = Number.isFinite(saved.waterAckAt) ? saved.waterAckAt! : 0;
  state.lastOffDate = typeof saved.lastOffDate === 'string' ? saved.lastOffDate : '';
  state.pendingOff = typeof saved.pendingOff === 'string' ? saved.pendingOff : '';
  return state;
}
