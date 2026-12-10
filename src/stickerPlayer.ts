/// <reference types="vite/client" />
// 贴纸帧播放层：加载 PNG 帧序列、测量联合包围盒、按帧绘制。
// 播放贴纸时由 main.ts 整帧接管画面（隐藏矢量角色与工位），因此这里只负责把一张帧画到场景里。

import {
  stickerSpecs, type StickerPose, type StickerSpec,
} from './stickerMotion';

// 相对本文件（src/stickerPlayer.ts）解析，指向 src/assets/stickers/。
const frameUrls = import.meta.glob('./assets/stickers/**/*.png', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;

/** 洪泛抠背景时与角落背景色的逐通道容差。 */
const backgroundTolerance = 6;

interface StickerBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface StickerEntry {
  spec: StickerSpec;
  images: HTMLImageElement[];
  /** 抠过背景的帧缓存；仅 maskBackground 的贴纸会用到。 */
  masked: (HTMLCanvasElement | null)[];
  box: StickerBox | null;
  ready: boolean;
}

const entries = new Map<string, StickerEntry>();

function assetPrefix(spec: StickerSpec): string {
  return `./assets/stickers/${spec.pack}/${spec.dir}/`;
}

function urlsFor(spec: StickerSpec): string[] {
  const prefix = assetPrefix(spec);
  // 帧文件名是 frame_000.png 这样的三位补零，字典序即时间序。
  return Object.keys(frameUrls)
    .filter(key => key.startsWith(prefix))
    .sort()
    .map(key => frameUrls[key]);
}

function contextFor(width: number, height: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true });
}

/**
 * 从四条边向内洪泛，把与角落背景色相近的连通像素抠成透明。
 * 角色有连续深色描边，所以内部白色（碗里、眼睛高光）不会被误伤。
 */
function maskExterior(image: HTMLImageElement): HTMLCanvasElement | null {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const context = contextFor(width, height);
  if (!context) return null;
  context.drawImage(image, 0, 0);
  let imageData: ImageData;
  try {
    imageData = context.getImageData(0, 0, width, height);
  } catch {
    // 画布被污染时读不到像素，只能原样使用。
    return null;
  }
  const data = imageData.data;

  const corner = 0;
  const bgR = data[corner];
  const bgG = data[corner + 1];
  const bgB = data[corner + 2];
  const matches = (index: number): boolean => {
    const offset = index * 4;
    return Math.abs(data[offset] - bgR) <= backgroundTolerance
      && Math.abs(data[offset + 1] - bgG) <= backgroundTolerance
      && Math.abs(data[offset + 2] - bgB) <= backgroundTolerance;
  };

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const seed = (index: number): void => {
    if (visited[index] || !matches(index)) return;
    visited[index] = 1;
    queue[tail++] = index;
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    const y = (index - x) / width;
    if (x > 0) seed(index - 1);
    if (x < width - 1) seed(index + 1);
    if (y > 0) seed(index - width);
    if (y < height - 1) seed(index + width);
  }

  for (let index = 0; index < visited.length; index++) {
    if (visited[index]) data[index * 4 + 3] = 0;
  }
  context.putImageData(imageData, 0, 0);
  return context.canvas;
}

function frameSource(entry: StickerEntry, index: number): CanvasImageSource | null {
  const image = entry.images[index];
  if (!image) return null;
  if (!entry.spec.maskBackground) return image;
  if (entry.masked[index] === null) entry.masked[index] = maskExterior(image);
  return entry.masked[index] ?? image;
}

function measure(entry: StickerEntry): StickerBox | null {
  const first = entry.images[0];
  const width = first.naturalWidth;
  const height = first.naturalHeight;
  if (!width || !height) return null;
  const fallback: StickerBox = { x: 0, y: 0, width, height };

  const context = contextFor(width, height);
  if (!context) return fallback;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  try {
    for (let index = 0; index < entry.images.length; index++) {
      const source = frameSource(entry, index);
      if (!source) continue;
      context.clearRect(0, 0, width, height);
      context.drawImage(source, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > 8) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  } catch {
    // 画布被污染时读不到像素，退回整帧，贴纸仍然能播放，只是四周留白更多。
    return fallback;
  }
  if (maxX < minX || maxY < minY) return fallback;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function entryFor(spec: StickerSpec): StickerEntry {
  const cached = entries.get(spec.id);
  if (cached) return cached;
  const entry: StickerEntry = { spec, images: [], masked: [], box: null, ready: false };
  entries.set(spec.id, entry);
  const urls = urlsFor(spec);
  if (urls.length !== spec.frames) {
    console.warn(`贴纸 ${spec.id} 期望 ${spec.frames} 帧，实际找到 ${urls.length} 帧`);
  }
  if (!urls.length) return entry;

  let settled = 0;
  const finish = () => {
    settled += 1;
    if (settled < urls.length) return;
    entry.box = measure(entry);
    entry.ready = entry.box !== null;
  };
  entry.images = urls.map(url => {
    const image = new Image();
    image.decoding = 'async';
    image.addEventListener('load', finish);
    image.addEventListener('error', () => {
      console.warn(`贴纸帧加载失败：${url}`);
      finish();
    });
    image.src = url;
    return image;
  });
  entry.masked = new Array<HTMLCanvasElement | null>(urls.length).fill(null);
  return entry;
}

/** 启动时预热全部贴纸，避免点播时才发现没加载完。 */
export function preloadStickers(): void {
  for (const spec of stickerSpecs) entryFor(spec);
}

export function stickerReady(id: string): boolean {
  const entry = entries.get(id);
  return Boolean(entry?.ready);
}

export interface StickerPlacement {
  centerX: number;
  /** 贴纸包围盒底边对齐的 y 坐标。 */
  baselineY: number;
  maxWidth: number;
  maxHeight: number;
}

/** 画一帧贴纸。返回 false 表示贴纸尚未就绪，调用方应保持原画面。 */
export function drawStickerFrame(
  ctx: CanvasRenderingContext2D,
  spec: StickerSpec,
  pose: StickerPose,
  placement: StickerPlacement,
): boolean {
  const entry = entryFor(spec);
  if (!entry.ready || !entry.box) return false;
  const source = frameSource(entry, pose.frame);
  if (!source) return false;

  const { box } = entry;
  const scale = Math.min(placement.maxWidth / box.width, placement.maxHeight / box.height);
  const width = box.width * scale;
  const height = box.height * scale;
  ctx.save();
  ctx.globalAlpha *= pose.opacity;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    source,
    box.x, box.y, box.width, box.height,
    placement.centerX - width / 2, placement.baselineY - height, width, height,
  );
  ctx.restore();
  return true;
}
