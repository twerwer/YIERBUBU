import type { Character } from './bearScene';

export type ChatterContext = 'idle' | 'hello' | 'rub' | 'action' | 'night';
const lines: Record<Character, Record<ChatterContext, readonly string[]>> = {
  一二: {
    idle: ['我在这里陪你呀。', '今天也慢慢来，好不好？', '刚刚想到一件事……又忘啦。', '偷偷伸个懒腰，再继续。', '水杯是不是在等你？', '认真发呆，也是需要天分的。'],
    hello: ['你来看我啦？', '被你发现我在偷看了。', '靠近一点，给你一个小小的心。'],
    rub: ['嗯……再摸一下嘛。', '头发都要被揉乱啦。', '好啦，充好电了！'],
    action: ['休息一小会儿，马上回来。', '给你表演个小节目！', '工作间隙，也要可爱一下。'],
    night: ['这么晚啦，眼睛也想休息了。', '今天辛苦啦，早点睡呀。', '我先小声一点，陪着你。'],
  },
  布布: {
    idle: ['我没摸鱼，我在酝酿。', '事情一件一件来嘛。', '奶茶没有了，精神还在。', '要不……先喝口水？', '坐久了，起来晃晃吧。', '这个工位，舒服得刚刚好。'],
    hello: ['嗯？找我呀。', '我醒着呢，真的。', '你忙，我负责陪着。'],
    rub: ['手法不错，再来一下。', '舒服……差点睡着。', '揉完这下，就开工。'],
    action: ['小小休息，不算偷懒。', '看好了，我要开始啦。', '活动一下，精神一下。'],
    night: ['夜深啦，明天再努力也行。', '困了就休息，我帮你守工位。', '打个哈欠……你也早点睡。'],
  },
};

export interface ChatterState { text: string; startedAt: number; until: number; lastAt: number; nextIdleAt: number; recent: string[] }
export const newChatter = (now: number): ChatterState => ({ text: '', startedAt: now, until: 0, lastAt: -Infinity, nextIdleAt: now + 15_000, recent: [] });
export function sayChatter(state: ChatterState, character: Character, context: ChatterContext, now: number, force = false, random = Math.random()): boolean {
  if (!force && (now < state.until || now - state.lastAt < 20_000)) return false;
  const pool = lines[character][context];
  const fresh = pool.filter(line => !state.recent.includes(line));
  const available = fresh.length ? fresh : pool.filter(line => line !== state.recent.at(-1));
  const text = available[Math.min(available.length - 1, Math.max(0, Math.floor(random * available.length)))];
  state.text = text;
  state.startedAt = now;
  state.until = now + 5200;
  state.lastAt = now;
  state.nextIdleAt = now + 60_000 + Math.max(0, Math.min(1, random)) * 30_000;
  state.recent.push(text);
  if (state.recent.length > 3) state.recent.shift();
  return true;
}

export function drawChatter(ctx: CanvasRenderingContext2D, state: ChatterState, character: Character, now: number): void {
  if (now >= state.until || !state.text) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (now - state.startedAt) / 180, (state.until - now) / 350);
  ctx.font = '500 20px "Microsoft YaHei", system-ui, sans-serif';
  const text = `${character}：${state.text}`;
  const rows: string[] = [''];
  for (const char of text) {
    if (ctx.measureText(rows.at(-1)! + char).width > 366) rows.push('');
    rows[rows.length - 1] += char;
  }
  const width = Math.max(...rows.map(row => ctx.measureText(row).width)) + 30;
  const height = rows.length * 25 + 18;
  const x = (600 - width) / 2, y = 8;
  ctx.fillStyle = character === '一二' ? '#fff4f3' : '#fff6e9';
  ctx.strokeStyle = '#b58b7d';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, width, height, 14); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(301, y + height - 1); ctx.lineTo(309, y + height + 9); ctx.lineTo(316, y + height - 1); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#583a2e';
  ctx.textBaseline = 'top';
  rows.forEach((row, i) => ctx.fillText(row, x + 15, y + 10 + i * 25));
  ctx.restore();
}
