import { advanceCompanion, companionKeys, defaultCompanionSettings, newCompanionState, normalizeCompanion, restoreCompanionState, readLocal, writeLocal, deferCompanion, type CompanionSettings, type ReminderKind } from './companion';

export function startCompanion(canNotify: () => boolean, notify: (kind: ReminderKind, settings: CompanionSettings, test: boolean) => void): (kind: ReminderKind) => void {
  const owner = crypto.randomUUID();
  let settings = normalizeCompanion(readLocal(companionKeys.settings, defaultCompanionSettings));
  let state = restoreCompanionState(readLocal(companionKeys.state, newCompanionState(Date.now())), Date.now());
  writeLocal(companionKeys.settings, settings);
  // Reopening never charges closed time or replays an old deadline.
  state.previousWall = Date.now();
  let previousPerf = performance.now(), leader = false, seenCommand = readLocal(companionKeys.command, {at:0}).at;
  function tick() {
    const now = Date.now(), perf = performance.now();
    const elapsed = perf - previousPerf; previousPerf = perf;
    const lease = readLocal(companionKeys.lease, {owner:'',until:0});
    if (lease.owner !== owner && lease.until > now) { leader = false; return; }
    if (!leader) {
      state = restoreCompanionState(readLocal(companionKeys.state, newCompanionState(now)), now);
      state.previousWall = now;
    }
    leader = true;
    writeLocal(companionKeys.lease, {owner,until:now+5000});
    settings = normalizeCompanion(readLocal(companionKeys.settings, defaultCompanionSettings));
    const event = advanceCompanion(state, settings, now, elapsed, canNotify());
    writeLocal(companionKeys.state, state);
    if (event) notify(event, settings, false);
    const command = readLocal(companionKeys.command, {at:0,kind:''});
    if (command.at !== seenCommand && canNotify()) {
      seenCommand = command.at;
      if (now - command.at < 30_000 && (command.kind === 'water' || command.kind === 'off')) notify(command.kind, settings, true);
    }
  }
  window.addEventListener('companion-settings', tick);
  window.addEventListener('companion-command', tick);
  window.addEventListener('storage', e => { if (e.key === companionKeys.settings || e.key === companionKeys.command) tick(); });
  window.addEventListener('pagehide', () => {
    tick();
    if (readLocal(companionKeys.lease, {owner:''}).owner === owner) writeLocal(companionKeys.lease, {owner,until:0});
  });
  tick();
  window.setInterval(tick, 1000);
  return kind => {
    deferCompanion(state, kind, Date.now());
    writeLocal(companionKeys.state, state);
  };
}
