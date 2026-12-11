export const presenceKey = 'yierbubu.pet.presence';
export const presenceLabels = { work: '工作', away: '离开', rest: '休息', meal: '吃饭' } as const;
export type Presence = keyof typeof presenceLabels;
export function normalizePresence(value: unknown): Presence {
  return typeof value === 'string' && Object.hasOwn(presenceLabels, value) ? value as Presence : 'work';
}

export const partnerReminderLabels = { water: '喝水', meal: '吃饭', off: '下班' } as const;
export type PartnerReminderKind = keyof typeof partnerReminderLabels;
export function isPartnerReminder(value: unknown): value is PartnerReminderKind {
  return typeof value === 'string' && Object.hasOwn(partnerReminderLabels, value);
}
export interface PartnerReminder {
  id: string;
  kind: PartnerReminderKind;
  name: string;
  expiresAt: number;
}
