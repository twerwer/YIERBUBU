import { reminderDelayMinutes, type ReminderKind } from './companion';
import { partnerReminderLabels, type PartnerReminderKind } from './presence';

const reminderCardMs = 12_000;
type Card = { kind: PartnerReminderKind; icon: string; title: string; done: string; dot: HTMLButtonElement; local?: ReminderKind };
const copy = {
  water: { icon: '💧', title: '喝口水吧', done: '喝过了' },
  off: { icon: '🌙', title: '该下班啦', done: '收工' },
} as const;

export function createReminderCard(root: HTMLElement, respond: (kind: ReminderKind, later: boolean) => void, changed: () => void) {
  const panel = document.createElement('section');
  panel.className = 'pet-speech pet-reminder';
  panel.hidden = true;
  panel.innerHTML = '<strong></strong><div class="pet-reminder-actions"><button type="button"></button><button type="button"></button></div>';
  const title = panel.querySelector('strong')!;
  const [done, later] = panel.querySelectorAll('button');
  const dots = document.createElement('div');
  dots.className = 'pet-reminder-dots';
  root.append(panel, dots);

  const pending = new Map<string, Card>();
  let current: string | undefined;
  let timer: number | undefined;

  function collapse() {
    window.clearTimeout(timer);
    if (current) pending.get(current)!.dot.hidden = false;
    current = undefined;
    panel.hidden = true;
    changed();
  }
  function expand(kind: string) {
    if (current && current !== kind) pending.get(current)!.dot.hidden = false;
    current = kind;
    const item = pending.get(kind)!;
    item.dot.hidden = true;
    panel.dataset.kind = item.kind;
    title.textContent = item.icon + ' ' + item.title;
    done.textContent = item.done;
    later.hidden = !item.local;
    later.textContent = item.local ? reminderDelayMinutes[item.local] + ' 分钟后' : '';
    panel.hidden = false;
    window.clearTimeout(timer);
    timer = window.setTimeout(collapse, reminderCardMs);
    changed();
  }
  function finish(snoozed: boolean) {
    if (!current) return;
    const key = current;
    const card = pending.get(key)!;
    collapse();
    card.dot.remove();
    pending.delete(key);
    if (card.local) respond(card.local, snoozed);
  }
  done.onclick = () => finish(false);
  later.onclick = () => finish(true);
  // Keep a card available while the user is reading it or tabbing to its controls.
  panel.addEventListener('pointerenter', () => window.clearTimeout(timer));
  panel.addEventListener('pointerleave', () => {
    if (!panel.matches(':focus-within')) { window.clearTimeout(timer); timer = window.setTimeout(collapse, reminderCardMs); }
  });
  panel.addEventListener('focusin', () => window.clearTimeout(timer));
  panel.addEventListener('focusout', event => {
    if (!panel.contains(event.relatedTarget as Node | null) && !panel.matches(':hover')) {
      window.clearTimeout(timer); timer = window.setTimeout(collapse, reminderCardMs);
    }
  });

  function showCard(key: string, card: Omit<Card, 'dot'>) {
    const dot = pending.get(key)?.dot ?? document.createElement('button');
    dot.type = 'button';
    dot.className = 'pet-reminder-dot';
    dot.textContent = card.icon;
    dot.setAttribute('aria-label', '打开' + (card.local ? '' : '伙伴的') + partnerReminderLabels[card.kind] + '提醒');
    dot.onclick = () => expand(key);
    if (!dot.isConnected) dots.append(dot);
    pending.set(key, { ...card, dot });
    expand(key);
    return title.textContent || '';
  }

  return {
    get expanded() { return current !== undefined; },
    get caption() { return current ? title.textContent || '' : ''; },
    show(kind: ReminderKind, time: string) {
      const words = copy[kind];
      return showCard(kind, { ...words, kind, local: kind, title: kind === 'off' ? time + ' · ' + words.title : words.title });
    },
    showPartner(kind: PartnerReminderKind, name: string) {
      const icon = kind === 'meal' ? '🍜' : copy[kind].icon;
      return showCard('peer:' + kind, { kind, icon, title: name + '提醒你' + partnerReminderLabels[kind], done: '知道了' });
    },
  };
}
