import './rpsGame.css';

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

export function createRpsPanel(root: HTMLElement, send: (command: RpsCommand) => void) {
  const title = document.createElement('strong');
  title.textContent = '剪刀石头布';
  const info = document.createElement('div');
  info.className = 'rps-info';
  info.setAttribute('role', 'status');
  const timer = document.createElement('small');
  timer.className = 'rps-time';
  const actions = document.createElement('div');
  actions.className = 'rps-actions';
  const hand = document.createElement('div');
  hand.className = 'rps-hands';
  hand.hidden = true;
  root.append(title, info, timer, hand, actions);
  let signature = '';
  function add(text: string, command: RpsCommand, disabled = false) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = text;
    control.disabled = disabled;
    if (command.op === 'pick') control.dataset.rpsPick = '';
    control.onclick = () => {
      // Lock the UI immediately; the server also enforces one choice per round.
      if (command.op === 'pick') for (const item of actions.querySelectorAll<HTMLButtonElement>('[data-rps-pick]')) item.disabled = true;
      send(command);
    };
    actions.append(control);
  }
  return (game: RpsGame | null | undefined, now: number, notice = '') => {
    root.hidden = !game && !notice;
    if (!game) {
      if (signature !== notice) {
        signature = notice;
        info.textContent = notice;
        timer.textContent = '';
        actions.replaceChildren();
        hand.hidden = true;
      }
      return;
    }
    const remaining = Math.max(0, Math.ceil((game.deadline - now) / 1000));
    const time = game.phase === 'invite' || game.phase === 'pick' ? remaining + ' 秒' : game.phase === 'reveal' ? '下一回合马上开始' : '';
    if (timer.textContent !== time) timer.textContent = time;
    const next = JSON.stringify([game.id, game.round, game.phase, game.mine, game.peerReady]);
    if (signature === next) return;
    signature = next;
    actions.replaceChildren();
    const { id } = game;
    hand.hidden = !game.other || !game.mine;
    if (game.mine && game.other) {
      hand.textContent = rpsChoices[game.mine].icon + ' · ' + rpsChoices[game.other].icon;
      hand.setAttribute('aria-label', '你出' + rpsChoices[game.mine].label + '，伙伴出' + rpsChoices[game.other].label);
    }
    if (game.phase === 'invite') {
      info.textContent = game.incoming ? '伙伴邀请你玩一局' : '等待伙伴同意';
      if (game.incoming) {
        add('同意', { op: 'accept', id });
        add('暂不玩', { op: 'decline', id });
      } else add('取消', { op: 'leave', id });
    } else if (game.phase === 'pick') {
      info.textContent = game.score + ' : ' + game.peerScore + ' · ' + (game.mine ? '已出拳' : game.peerReady ? '对方已出' : '请选择');
      for (const choice of Object.keys(rpsChoices) as RpsChoice[]) {
        const { icon, label } = rpsChoices[choice];
        add(icon + ' ' + label, { op: 'pick', id, round: game.round, choice }, !!game.mine);
      }
      add('退出', { op: 'leave', id });
    } else {
      const verdict = game.winner === 'draw' ? '平局' : game.winner === 'me' ? '你赢了' : '伙伴赢了';
      info.textContent = game.score + ' : ' + game.peerScore + ' · ' + verdict;
      if (game.phase === 'done') add('再来一局', { op: 'invite' });
      add(game.phase === 'done' ? '关闭' : '退出', { op: 'leave', id });
    }
  };
}

export function showRpsHand(node: HTMLElement, choice?: RpsChoice): void {
  const hand = choice ? rpsChoices[choice] : undefined;
  node.hidden = !hand;
  if (!hand) return;
  if (node.textContent !== hand.icon) node.textContent = hand.icon;
  node.setAttribute('aria-label', hand.label);
}
