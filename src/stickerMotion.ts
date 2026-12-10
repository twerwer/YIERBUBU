// 贴纸动作的目录与时序。纯数据 + 纯函数，不碰 DOM，Node 测试可直接打包。
// 资产来自 yier 贴纸包：每个动作是一组 PNG 帧序列，原始像素未做任何改动。

import { clamp, smoothStep } from './drawUtils';

export type StickerPack = 'yier' | 'bubu' | 'duo' | 'house';
/** 贴纸里出现的角色。duo 表示一二和布布同时出现，不受当前桌宠角色限制。 */
export type StickerOwner = '一二' | '布布' | 'duo';

export interface StickerSpec {
  /** 动作 id：同时是 shortIdleActions 的键、菜单 data-interact 值和 Rust 侧 PetInteraction 的 camelCase 名。 */
  id: string;
  pack: StickerPack;
  /** 资产目录名，对应 src/assets/stickers/<pack>/<dir>/frame_NNN.png */
  dir: string;
  label: string;
  owner: StickerOwner;
  frames: number;
  frameMs: number;
  /**
   * 帧本身带实心背景（无透明通道）时置 true，播放前用边界洪泛把背景抠成透明。
   * HouseV27 的 source.json 注明原程序也是靠运行时遮罩控制外部可见性。
   */
  maskBackground?: boolean;
}

/** 淡入期间停在第 0 帧，避免首帧被透明度吃掉。 */
export const stickerEnterMs = 240;
export const stickerExitMs = 260;

const PACK_FRAME_MS = 125; // 贴纸包 meta.json 声明 8fps
const HOUSE_FRAME_MS = 90; // HouseV27/source.json 逐帧声明 90ms

export const stickerSpecs = [
  // 一二单角色
  { id: 'stickerYierZuozhe', pack: 'yier', dir: 's09_zuozhe', label: '坐着', owner: '一二', frames: 14, frameMs: PACK_FRAME_MS },
  { id: 'stickerYierFadai', pack: 'yier', dir: 's14_fadai', label: '发呆', owner: '一二', frames: 30, frameMs: PACK_FRAME_MS },
  { id: 'stickerYierKaodian', pack: 'yier', dir: 's15_kaodian', label: '坐坐垫', owner: '一二', frames: 41, frameMs: PACK_FRAME_MS },
  { id: 'stickerYierXingli', pack: 'yier', dir: 's21_xingli', label: '行礼', owner: '一二', frames: 19, frameMs: PACK_FRAME_MS },
  { id: 'stickerYierBixin', pack: 'yier', dir: 's47_bixin', label: '比心', owner: '一二', frames: 28, frameMs: PACK_FRAME_MS },
  { id: 'stickerYierDadianna', pack: 'yier', dir: 's50_dadianna', label: '打电脑', owner: '一二', frames: 18, frameMs: PACK_FRAME_MS },
  // 布布单角色
  { id: 'stickerBubuZuozhe', pack: 'bubu', dir: 's10_zuozhe', label: '坐着', owner: '布布', frames: 15, frameMs: PACK_FRAME_MS },
  { id: 'stickerBubuXingli', pack: 'bubu', dir: 's22_xingli', label: '行礼', owner: '布布', frames: 17, frameMs: PACK_FRAME_MS },
  { id: 'stickerBubuHekafei', pack: 'bubu', dir: 's49_hekafei', label: '喝咖啡', owner: '布布', frames: 18, frameMs: PACK_FRAME_MS },
  { id: 'stickerBubuZhanli', pack: 'bubu', dir: 's52_zhanli', label: '站立', owner: '布布', frames: 19, frameMs: PACK_FRAME_MS },
  { id: 'stickerHouseEat', pack: 'house', dir: 'bubu-eat', label: '吃饭', owner: '布布', frames: 34, frameMs: HOUSE_FRAME_MS, maskBackground: true },
  // 一二 + 布布双人
  { id: 'stickerDuoBaobao', pack: 'duo', dir: 's13_baobao', label: '抱抱', owner: 'duo', frames: 10, frameMs: PACK_FRAME_MS },
  { id: 'stickerDuoQitouBixin', pack: 'duo', dir: 's30_qitou-bixin', label: '骑头比心', owner: 'duo', frames: 9, frameMs: PACK_FRAME_MS },
  { id: 'stickerDuoQinqin', pack: 'duo', dir: 's34_qinqin', label: '亲亲', owner: 'duo', frames: 8, frameMs: PACK_FRAME_MS },
  { id: 'stickerDuoZipai', pack: 'duo', dir: 's36_zipai', label: '自拍', owner: 'duo', frames: 9, frameMs: PACK_FRAME_MS },
  { id: 'stickerDuoDieluohan', pack: 'duo', dir: 's37_dieluohan', label: '叠罗汉', owner: 'duo', frames: 8, frameMs: PACK_FRAME_MS },
  { id: 'stickerDuoMianduimian', pack: 'duo', dir: 's40_mianduimian', label: '面对面', owner: 'duo', frames: 12, frameMs: PACK_FRAME_MS },
  { id: 'stickerDuoBeihoubao', pack: 'duo', dir: 's48_beihoubao', label: '背后抱', owner: 'duo', frames: 16, frameMs: PACK_FRAME_MS },
  { id: 'stickerDuoLinlanzi', pack: 'duo', dir: 's55_linlanzi', label: '拎篮子', owner: 'duo', frames: 18, frameMs: PACK_FRAME_MS },
] as const satisfies readonly StickerSpec[];

/** 贴纸动作 id 的字面量联合类型。 */
export type StickerId = typeof stickerSpecs[number]['id'];

const specsById = new Map<string, StickerSpec>(stickerSpecs.map(spec => [spec.id, spec]));

export function stickerSpec(id: string): StickerSpec | null {
  return specsById.get(id) ?? null;
}

export function isStickerId(id: string): id is StickerId {
  return specsById.has(id);
}

export function stickerPlayMs(spec: StickerSpec): number {
  return spec.frames * spec.frameMs;
}

export function stickerDurationMs(spec: StickerSpec): number {
  return stickerEnterMs + stickerPlayMs(spec);
}

export function stickerFrameAt(spec: StickerSpec, elapsedMs: number): number {
  if (elapsedMs <= stickerEnterMs) return 0;
  const index = Math.floor((elapsedMs - stickerEnterMs) / spec.frameMs);
  return clamp(index, 0, spec.frames - 1);
}

/** 距离下一次换帧（或整段结束）还有多少毫秒，用于帧精确的定时器。 */
export function stickerNextFrameIn(spec: StickerSpec, elapsedMs: number): number {
  if (elapsedMs < stickerEnterMs) return stickerEnterMs - elapsedMs;
  const next = stickerEnterMs + (stickerFrameAt(spec, elapsedMs) + 1) * spec.frameMs;
  return Math.min(next, stickerDurationMs(spec)) - elapsedMs;
}

export interface StickerPose {
  frame: number;
  opacity: number;
  elapsedMs: number;
}

export function stickerPoseAt(spec: StickerSpec, elapsedMs: number): StickerPose | null {
  if (elapsedMs >= stickerDurationMs(spec)) return null;
  const time = Math.max(0, elapsedMs);
  return {
    frame: stickerFrameAt(spec, time),
    opacity: smoothStep(time / stickerEnterMs),
    elapsedMs: time,
  };
}

/** 被打断时从当前帧原地淡出，不跳到无关帧。 */
export function stickerExitPoseAt(from: StickerPose, elapsedMs: number): StickerPose | null {
  if (elapsedMs >= stickerExitMs) return null;
  const keep = 1 - smoothStep(elapsedMs / stickerExitMs);
  return { ...from, opacity: from.opacity * keep };
}
