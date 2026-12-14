import './rpsGame.css';
import { rpsResultDelayMs } from './rpsMotion';

export const rpsChoices = {
  scissors: { icon: '✌️', label: '剪刀' },
  rock: { icon: '✊', label: '石头' },
  paper: { icon: '✋', label: '布' },
} as const;
export type RpsChoice = keyof typeof rpsChoices;
export type RpsCommand =
  | { op: 'invite' }
  | { op: 'accept' | 'decline' | 'leave'; id: string }
  | { op: 'pick'; id: string; round: number; choice: RpsChoice };
export interface RpsGame {
  id: string;
  phase: 'invite' | 'pick' | 'reveal' | 'done';
  incoming: boolean;
  round: number;
  deadline: number;
  mine?: RpsChoice;
  peerReady: boolean;
  other?: RpsChoice;
  score: number;
  peerScore: number;
  winner?: 'draw' | 'me' | 'peer';
  revealedAt?: number;
}

export function createRpsPanel(root: HTMLElement, send: (command: RpsCommand) => boolean | void) {
  const info = document.createElement('span');
  info.className = 'rps-info';
  info.setAttribute('role', 'status');
  const actions = document.createElement('div');
  actions.className = 'rps-actions';
  root.append(info, actions);

  let signature = '', roundKey = '';
  let choice: RpsChoice | undefined, submitted = false;
  function add(icon: string, label: string, click: () => void) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = icon;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.onclick = click;
    actions.append(button);
    return button;
  }
  return (game: RpsGame | null | undefined, now: number, notice = '') => {
    root.hidden = !game && !notice;
    root.dataset.phase = game?.phase ?? '';
    const nextRound = game ? game.id + ':' + game.round : '';
    if (roundKey !== nextRound) {
      roundKey = nextRound;
      choice = undefined;
      submitted = false;
    }
    const locked = !!game?.mine || submitted;
    const windingUp = game?.revealedAt !== undefined && now < game.revealedAt + rpsResultDelayMs;
    const next = JSON.stringify([game?.id, game?.round, game?.phase, game?.mine, game?.other, game?.winner, locked, windingUp, notice]);
    if (signature === next) return;
    signature = next;
    actions.replaceChildren();
    root.onkeydown = null;
    if (!game) { info.textContent = notice; return; }
    const { id, round } = game;
    const leave = () => send({ op: 'leave', id });
    root.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); leave(); } };
    const score = game.score + ':' + game.peerScore;
    if (game.phase === 'invite') {
      info.textContent = game.incoming ? '猜拳邀请' : '待同意';
      if (game.incoming) add('✓', '同意', () => send({ op: 'accept', id }));
      add('×', game.incoming ? '拒绝' : '取消', () => game.incoming ? send({ op: 'decline', id }) : leave());
    } else if (game.phase === 'pick' && !locked) {
      info.textContent = '';
      const buttons = new Map<RpsChoice, HTMLButtonElement>();
      for (const hand of Object.keys(rpsChoices) as RpsChoice[]) {
        const { icon, label } = rpsChoices[hand];
        const button = add(icon, label, () => {
          choice = hand;
          for (const [key, control] of buttons) control.setAttribute('aria-pressed', String(key === choice));
          confirm.disabled = false;
        });
        button.setAttribute('aria-pressed', String(hand === choice));
        buttons.set(hand, button);
      }
      const confirm = add('✓', '确认出拳', () => {
        if (!choice || submitted) return;
        if (send({ op: 'pick', id, round, choice }) === false) {
          info.textContent = '未发送';
          return;
        }
        submitted = true;
        actions.replaceChildren();
        info.textContent = '已出';
        add('×', '退出', leave);
      });
      confirm.disabled = !choice;
    } else {
      info.textContent = game.phase === 'pick' ? '已出' : windingUp ? '…'
        : score + (game.winner === 'draw' ? ' 平' : game.winner === 'me' ? ' 胜' : ' 负');
      if (game.phase === 'done') add('↻', '再来一局', () => send({ op: 'invite' }));
      add('×', game.phase === 'done' ? '关闭' : '退出', leave);
    }
  };
}
