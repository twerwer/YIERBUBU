// Only counts and timing cross the connection. These keys never describe what was typed.
const codes = [...'QWERTYUIOPASDFGHJKLZXCVBNM'].map(letter => `Key${letter}`);
export interface PairTyping { typingCount?: number; typingAt?: number; typingBurst?: number }

export function typingTaps(id: string, state: PairTyping, now: number): {code: string; depth: number; at: number}[] {
  if (!state.typingCount || state.typingAt === undefined) return [];
  const burst = Math.min(6, Math.max(0, state.typingBurst ?? 1));
  const elapsed = now - state.typingAt;
  let seed = 2166136261;
  for (const character of id) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  const taps = [];
  for (let index = 0; index < burst; index++) {
    const age = elapsed - index * 45;
    if (age < 0 || age >= 180) continue;
    const sequence = state.typingCount - burst + index;
    const slot = ((seed >>> 0) + (sequence % codes.length) * 17) % codes.length;
    taps.push({code: codes[slot], depth: Math.sin(Math.PI * age / 180), at: state.typingAt+index*45});
  }
  return taps;
}
