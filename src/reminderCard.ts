import { reminderDelayMinutes, type ReminderKind } from './companion';
import { partnerReminderLabels, type PartnerReminderKind, type PartnerReminder, type ReminderResponse } from './presence';

const reminderCardMs = 12_000;
type Card = { kind: PartnerReminderKind; icon: string; title: string; done: string; dot: HTMLButtonElement; local?: ReminderKind; note?:PartnerReminder;awaiting?:boolean;expiryTimer?:number;retryTimer?:number };
const copy = {
  water: { icon: '💧', title: '喝口水吧', done: '喝过了' },
  off: { icon: '🌙', title: '该下班啦', done: '收工' },
} as const;

export function createReminderCard(root: HTMLElement, respond: (kind: ReminderKind, later: boolean) => void, changed: () => void, reply:(id:string,response:ReminderResponse)=>boolean=()=>false) {
  const panel = document.createElement('section');
  panel.className = 'pet-speech pet-reminder';
  panel.hidden = true;
  panel.innerHTML = '<strong></strong><div class="pet-reminder-actions"><button type="button"></button><button type="button"></button></div>';
  const title = panel.querySelector('strong')!;
  const [done, later] = panel.querySelectorAll('button');
  const feedback=document.createElement('small');feedback.setAttribute('role','status');panel.append(feedback);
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
    done.disabled=later.disabled=!!item.awaiting;
    if(item.awaiting)done.textContent='发送中…';
    feedback.textContent='';
    later.hidden = !item.local && !item.note?.canReply;
    later.textContent = item.local ? reminderDelayMinutes[item.local] + ' 分钟后' : '等会儿';
    panel.hidden = false;
    window.clearTimeout(timer);
    timer = window.setTimeout(collapse, reminderCardMs);
    changed();
  }
  function finish(snoozed: boolean) {
    if (!current) return;
    const key = current;
    const card = pending.get(key)!;
    if(card.note?.canReply){
      if(card.awaiting)return;
      if(card.note.expiresAt<=Date.now()){removeCard(key);return;}
      if(!reply(card.note.id,snoozed?'later':'done')){feedback.textContent='暂时无法回应，请确认伙伴在线。';return;}
      card.awaiting=true;done.disabled=later.disabled=true;done.textContent='发送中…';
      card.retryTimer=window.setTimeout(()=>{
        card.awaiting=false;
        if(current===key){done.disabled=later.disabled=false;done.textContent=card.done;feedback.textContent='暂未收到确认，可以重试。';}
      },5000);
      return;
    }
    removeCard(key);
    if (card.local) respond(card.local, snoozed);
  }
  function removeCard(key:string){
    const card=pending.get(key);if(!card)return;
    window.clearTimeout(card.expiryTimer);window.clearTimeout(card.retryTimer);
    if(current===key){window.clearTimeout(timer);current=undefined;panel.hidden=true;}
    card.dot.remove();pending.delete(key);changed();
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
    const previous=pending.get(key);window.clearTimeout(previous?.expiryTimer);window.clearTimeout(previous?.retryTimer);
    const dot = pending.get(key)?.dot ?? document.createElement('button');
    dot.type = 'button';
    dot.className = 'pet-reminder-dot';
    dot.textContent = card.icon;
    dot.setAttribute('aria-label', '打开' + (card.local ? '' : '伙伴的') + partnerReminderLabels[card.kind] + '提醒');
    dot.onclick = () => expand(key);
    if (!dot.isConnected) dots.append(dot);
    const entry={ ...card, dot };
    if(card.note)entry.expiryTimer=window.setTimeout(()=>removeCard(key),Math.max(0,card.note.expiresAt-Date.now()));
    pending.set(key, entry);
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
    acknowledge(id:string){for(const [key,card] of pending)if(card.note?.id===id)removeCard(key);},
    clearPartners(){for(const key of [...pending.keys()])if(key.startsWith('peer:'))removeCard(key);},
    showPartner(note: PartnerReminder) {
      const {kind,name}=note;
      const icon = kind === 'meal' ? '🍜' : copy[kind].icon;
      const done=note.canReply?({water:'喝过了',meal:'吃过了',off:'收工啦'} as const)[kind]:'知道了';
      return showCard('peer:' + kind, { kind, icon, title: name + '提醒你' + partnerReminderLabels[kind], done, note });
    },
  };
}
