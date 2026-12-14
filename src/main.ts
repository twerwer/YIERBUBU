import './style.css';
import {mountAppearancePanel} from './appearancePanel';
import './companionPanel';
import { startCompanion } from './companionRuntime';
import { createReminderCard } from './reminderCard';
import { showPetSpeech } from './petSpeech';
import { drawPresence } from './drawPresence';
import { createRpsPanel, type RpsGame } from './rpsGame';
import { rpsFrame, rpsLeadMs, rpsMotionMs } from './rpsMotion';
import type { DesktopPairRequest } from './duoTypes';
import { isPartnerReminder, normalizePresence, presenceKey, presenceLabels, type Presence, type PartnerReminder } from './presence';
import {
  defaultKeyboardLayout, isKeyboardLayout, isMainTypingKey, keyAtPoint, keyForCode, keyHand, keyPoint, keyPosition,
  keyboardCenterX, type KeyboardLayout, type KeyPlacement,
} from './keyboard';
import {
  addMouseClickEffect, drawMouseClickEffects, emptyMouseButtonDepths, mouseGripPoint, mouseHomeFor,
  type MouseButton, type MouseClickEffect, type MousePosition,
} from './mouse';
import { drawBearScene, drawSceneChair, scene, type Character, type HeadHitArea, type HeadRubMotion, type PawMotion } from './bearScene';
import { drawFishingFrame, fishingEntryFrame, fishingFrameMs } from './fishing';
import { fishingChairMotion, fishingEnterMs, fishingHandoff } from './fishingChairMotion';
import { smoothStep } from './drawUtils';
import {
  bobaDurationMs, deepSleepIdleMs, deskIdleEnterMs, deskIdleExitPoseAt, deskIdleFrameMs, deskIdlePoseAt, idleDelayMs,
  isLateNight, teaDurationMs, shortIdleMaxMs, shortIdleMinMs, type DeskIdlePose,
  type IdleKind,
} from './idleActions';
import { characterSwitchMs, drawCharacterSwitch, switchSpritesReady } from './characterSwitch';
import { drawEntrance, entranceMs } from './entrance';
import { drawExit, exitMs, redrawWhenExitLoads, releaseExitBuffer } from './exit';
import { drawStretchFrame } from './stretch';
import { stretchChairMotion, stretchDurationMs } from './stretchMotion';
import { whistleDurationMs } from './whistle';
import { gestureDurations } from './gestureMotion';
import { drawMakeupFrame } from './makeup';
import { makeupDurationMs, makeupNextFrameIn } from './makeupMotion';
import { nosePickDurationMs, nosePickNextFrameIn } from './nosePick';
import { noodleDurationMs } from './noodle';
import { drumstickDurationMs } from './drumstick';
import { drawCheekPinchFrame, type CheekPinchMotion } from './cheekPinch';
import {
  addCanvasKeyProjection, clearCanvasKeyProjections, clearDomKeyProjections, drawCanvasKeyProjections,
  showKeyProjection, type CanvasKeyProjection,
} from './keyProjection';
import { tauri, petDragThreshold, startPetDragging, type PassThroughCursor, type PetPreferences, type PetSettings } from './desktopApi';
import {
  isStickerId, stickerDurationMs, stickerEnterMs, stickerExitPoseAt, stickerNextFrameIn, stickerPoseAt, stickerSpec,
  stickerSpecs, type StickerId, type StickerPose, type StickerSpec,
} from './stickerMotion';
import { preloadStickers, stickerReady } from './stickerPlayer';
import { drawThoughtScene } from './thought';
import { ambientClipMs, chooseIdle, nextAmbientAt, sleepDue } from './idleSchedule';
import { lifePoseAt } from './lifeMotion';
import { newAttention, stepAttention } from './attentionMotion';
import { drawChatter, newChatter, sayChatter, type ChatterContext } from './chatter';
import { companionKeys, defaultCompanionSettings, localRequestId, normalizeCompanion, readLocal, writeLocal, type ReminderKind } from './companion';
import { recordDailyInput, type InputTotals } from './dailyInput';
import { drawSceneRole, scenePlaying } from './sceneRenderer';
import { createTogetherPanel, togetherFrame, type Together } from './together';
import { drawTogether } from './togetherRenderer';
import { duoKeys, interactionDurations, type PairScene, type DuoInteraction, type DesktopPairView } from './duoTypes';

const contactProgress = 0.75;
const minTapProgress = 0.94;
const changeKeySeconds = 0.06;
const mouseIdleDelayMs = 350;
const typingIdleDelayMs = 450;
const keyReleaseForMouse = 0.38;
const headRubRadius = 78;
const rapidKeyGapMs = 300;
const sweatDelayMs = 3_000;
const sweatFadeMs = 240;
const fishingExitMs = 1_340;
const fishingCycleStartMs = fishingEnterMs * fishingHandoff;
const fishingEntryOffsetMs = 62;
const passThroughHoverOpacity = 50;
const passThroughHoverRecheckMs = 100;

type PetAction =
  | { kind: 'key' | 'backgroundKey'; code: string; down: boolean }
  | { kind: 'mouse'; dx: number; dy: number }
  | { kind: 'mouseButton'; button: MouseButton; down: boolean }
  | { kind: 'activity' }
  | { kind: 'reset' };

const petWindow = tauri?.window.getCurrentWindow();
if (petWindow) document.documentElement.classList.add('desktop-pet');

interface KeyMotion {
  key: KeyPlacement;
  holds: number;
  progress: number;
  completingTap: boolean;
  expandedMousePaw: boolean;
}

interface MouseButtonMotion {
  held: boolean;
  progress: number;
  completingTap: boolean;
}

const mouseButtonOrder: readonly MouseButton[] = ['left', 'right', 'middle'];
const mouseButtonLabels: Record<MouseButton, string> = {
  left: '左键',
  right: '右键',
  middle: '滚轮键',
};

function mouseButtonFromDom(button: number): MouseButton | undefined {
  if (button === 0) return 'left';
  if (button === 1) return 'middle';
  if (button === 2) return 'right';
  return undefined;
}

interface HandTarget {
  id: KeyPlacement | 'mouse';
  pose: PawMotion;
}

interface HandMotion {
  target: HandTarget['id'] | null;
  pose: PawMotion | null;
  from: PawMotion | null;
  travel: number;
}

interface HeadRubGesture {
  pointerId: number;
  start: MousePosition;
  offset: MousePosition;
}

interface PendingKeyTap {
  pointerId: number;
  start: MousePosition;
  key: KeyPlacement;
}

interface FishingMotion {
  amount: number;
  elapsedMs: number;
}


interface StickerAction {
  durationMs: number;
  weight: number;
  nextFrameIn: (elapsedMs: number) => number;
  ready: (character: Character) => boolean;
}

// 贴纸仅作为闲时回忆，所有角色共享同一素材池，输入可打断。
const stickerActions = Object.fromEntries(stickerSpecs.map(spec => [spec.id, {
  durationMs: stickerDurationMs(spec),
  weight: 0.35,
  nextFrameIn: (elapsedMs: number) => stickerNextFrameIn(spec, elapsedMs),
  ready: (_character: Character) => stickerReady(spec.id),
}])) as { [Spec in typeof stickerSpecs[number] as Spec['id']]: StickerAction };

const shortIdleActions = {
  fishing: { durationMs: fishingEnterMs + 7500, weight: 2, nextFrameIn: () => fishingFrameMs },
  yawn: { durationMs: gestureDurations.yawn, weight: 3 },
  water: { durationMs: gestureDurations.water, weight: 3 },
  wave: { durationMs: gestureDurations.wave, weight: 1 },
  heart: { durationMs: gestureDurations.heart, weight: 1 },
  dance: { durationMs: gestureDurations.dance, weight: 1 },
  think: { durationMs: gestureDurations.think, weight: 0 },
  tea: { durationMs: teaDurationMs, weight: 2 },
  boba: { durationMs: bobaDurationMs, weight: 2 },
  noodle: { durationMs: noodleDurationMs, weight: 0 },
  drumstick: { durationMs: drumstickDurationMs, weight: 0 },
  stretch: { durationMs: stretchDurationMs, weight: 2 },
  whistle: { durationMs: whistleDurationMs, weight: 1 },
  makeup: {
    durationMs: makeupDurationMs, weight: 2, nextFrameIn: makeupNextFrameIn,
    ready: (character: Character) => character === '一二',
  },
  nosePick: {
    durationMs: nosePickDurationMs, weight: 2, nextFrameIn: (elapsedMs: number) => nosePickNextFrameIn(elapsedMs, deskIdleFrameMs),
    ready: (character: Character) => character === '布布',
  },
  ...stickerActions,
};
type ShortIdleKind = keyof typeof shortIdleActions;
/** 当前待机可以是矢量动作，也可以是一段贴纸帧序列。 */
type ActiveIdleKind = IdleKind | StickerId;
const shortIdleKinds = Object.keys(shortIdleActions) as ShortIdleKind[];

function isShortIdle(kind: string): kind is ShortIdleKind {
  return Object.hasOwn(shortIdleActions, kind);
}

function pickShortIdle(character: Character, recent: readonly ShortIdleKind[]): ShortIdleKind | null {
  const available = shortIdleKinds.filter(kind => {
    const action = shortIdleActions[kind];
    return action.weight > 0 && (!('ready' in action) || action.ready(character));
  });
  return chooseIdle(available.map(kind => ({ kind, weight: shortIdleActions[kind].weight })), recent);
}

function randomShortIdleDelay(): number {
  return shortIdleMinMs + Math.random() * (shortIdleMaxMs - shortIdleMinMs);
}

type IdleExit =
  | { kind: 'fishing'; at: number; elapsedMs: number; manual?: boolean }
  | { kind: 'desk'; at: number; from: DeskIdlePose; manual?: boolean };

const idleDescriptions: Record<IdleKind, string> = {
  wave: '正在挥手打招呼',
  heart: '正在双手比心',
  dance: '正在开心摇摆',
  yawn: '正在打哈欠',
  water: '正在喝水',
  think: '正在托腮回忆',
  fishing: '正在摸鱼',
  phone: '正在偷偷玩手机',
  tea: '正在喝热茶',
  boba: '正在喝珍珠奶茶',
  noodle: '正在吃泡面',
  drumstick: '正在吃鸡腿',
  stretch: '正在伸懒腰',
  whistle: '正在吹口哨',
  makeup: '正在补妆',
  nosePick: '正在抠鼻屎',
  sleep: '正在打瞌睡',
};

function idleEnterDuration(kind: ActiveIdleKind): number {
  if (isStickerId(kind)) return stickerEnterMs;
  return kind === 'fishing' ? fishingEnterMs : deskIdleEnterMs[kind];
}

const canvas = document.querySelector<HTMLCanvasElement>('#bear-scene');
const status = document.querySelector<HTMLParagraphElement>('#press-status');
const characters = document.querySelector<HTMLFieldSetElement>('#characters');
const context = canvas?.getContext('2d');

if (!canvas || !status || !context || !characters) {
  throw new Error('一二和布布的画面需要 Canvas 2D、角色选择和按键状态提示。');
}

void startBearScene(canvas, context, status, characters);

function pressDepthAt(progress: number): number {
  return Math.max(0, (progress - contactProgress) / (1 - contactProgress));
}

function keyTarget(motion: KeyMotion | null, devicesFacePet: boolean, keyboardLayout: KeyboardLayout): HandTarget | null {
  if (!motion) return null;
  const depth = pressDepthAt(motion.progress);
  return {
    id: motion.key,
    pose: {
      aim: keyPoint(motion.key, depth, devicesFacePet, keyboardLayout),
      swing: Math.min(1, motion.progress / contactProgress),
      pressDepth: depth,
    },
  };
}

function updateHand(hand: HandMotion, target: HandTarget | null, seconds: number): boolean {
  if (!target) {
    hand.target = null;
    hand.pose = null;
    hand.from = null;
    return false;
  }

  const next = target.pose;
  if (hand.target !== target.id) {
    hand.target = target.id;
    hand.from = hand.pose;
    hand.travel = 0;
  }

  // 同一只爪换键或在键盘和鼠标之间切换时，从当前画面接着走。
  hand.travel = Math.min(1, hand.travel + seconds / changeKeySeconds);
  if (hand.from && hand.travel < 1) {
    const mix = hand.travel * hand.travel * (3 - 2 * hand.travel);
    const from = hand.from;
    hand.pose = {
      aim: { x: from.aim.x + (next.aim.x - from.aim.x) * mix, y: from.aim.y + (next.aim.y - from.aim.y) * mix },
      swing: Math.max(0, from.swing + (next.swing - from.swing) * mix - 0.26 * Math.sin(Math.PI * mix)),
      pressDepth: from.pressDepth + (next.pressDepth - from.pressDepth) * mix,
      mouseGrip: (from.mouseGrip ?? 0) * (1 - mix) + (next.mouseGrip ?? 0) * mix,
    };
    return true;
  }

  hand.pose = next;
  hand.from = null;
  return false;
}

function approach(value: number, target: number, blend: number, tolerance: number): number {
  const next = value + (target - value) * blend;
  return Math.abs(next - target) < tolerance ? target : next;
}

async function startBearScene(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  status: HTMLParagraphElement,
  characters: HTMLFieldSetElement,
): Promise<void> {
  const header = characters.closest('header')!;
  const appearancePreview=document.querySelector<HTMLElement>('#appearance-preview');
  if(appearancePreview && !tauri)mountAppearancePanel(appearancePreview);
  const stage = canvas.closest<HTMLDivElement>('.scene-stage')!;
  const projectionControl = document.querySelector<HTMLInputElement>('#pet-key-projection')!;
  const layoutControl = document.querySelector<HTMLSelectElement>('#pet-keyboard-layout');
  const projectionLayer = document.querySelector<HTMLDivElement>('#key-projections')!;
  const canvasProjections: CanvasKeyProjection[] = [];
  let inputEnabled = true;
  const displayContext = ctx;
  let frameBuffer: HTMLCanvasElement | undefined;
  let baseOpacity = 100;
  let sceneOpacity = 100;
  let passThroughCursor: PassThroughCursor | null = null;
  let passThroughHovered = false;
  let lastHoverCheckAt = -Infinity;
  let exitStartedAt: number | null = null;
  let nativeFrameEnabled = true;
  let nativeFrameVisible = false;
  let nativeFrameTimer: number | undefined;
  let nativeFramePending = false;
  let nativeFrameDirty = false;
  let projectionEnabled = projectionControl.checked;
  const depths = new Map<KeyPlacement, number>();
  const initialLayout: KeyboardLayout = layoutControl && isKeyboardLayout(layoutControl.value)
    ? layoutControl.value : defaultKeyboardLayout;
  const mouse = { ...mouseHomeFor(initialLayout) };
  const workstation = {
    pressDepths: depths,
    mouse,
    mouseButtons: { ...emptyMouseButtonDepths },
    devicesFacePet: false,
    keyboardLayout: initialLayout,
  };
  let character = syncCharacter();

  function applySceneOpacity(): void {
    const percentage = passThroughHovered && exitStartedAt === null
      ? Math.min(baseOpacity, passThroughHoverOpacity)
      : baseOpacity;
    if (sceneOpacity !== percentage) {
      sceneOpacity = percentage;
      queueNativeFrame();
    }
    const opacity = String(percentage / 100);
    if (stage.style.opacity !== opacity) stage.style.opacity = opacity;
  }

  function setBaseOpacity(percentage: number): void {
    baseOpacity = percentage;
    applySceneOpacity();
  }

  function isCursorOnCharacter(cursor: PassThroughCursor): boolean {
    if (canvas.width <= 0 || canvas.height <= 0) return false;
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(cursor.x * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(cursor.y * canvas.height)));
    return ctx.getImageData(x, y, 1, 1).data[3] > 0;
  }

  function syncPassThroughHover(force = false): void {
    if (!passThroughCursor || exitStartedAt !== null) {
      lastHoverCheckAt = -Infinity;
      if (!passThroughHovered) return;
      passThroughHovered = false;
      applySceneOpacity();
      return;
    }
    const now = performance.now();
    if (!force && now - lastHoverCheckAt < passThroughHoverRecheckMs) return;
    lastHoverCheckAt = now;
    const hovered = isCursorOnCharacter(passThroughCursor);
    if (passThroughHovered === hovered) return;
    passThroughHovered = hovered;
    applySceneOpacity();
  }

  if (tauri) {
    const { core } = tauri;
    try {
      const settings = await core.invoke<PetSettings>('get_pet_settings');
      inputEnabled = settings.inputEnabled;
      if (settings.linuxInput !== undefined && settings.linuxInput !== 'wayland') {
        const buffer = document.createElement('canvas');
        const drawingContext = buffer.getContext('2d');
        if (drawingContext) {
          frameBuffer = buffer;
          ctx = drawingContext;
          displayContext.globalCompositeOperation = 'copy';
        }
      }
      character = settings.preferences.character;
      projectionEnabled = settings.preferences.keyProjection;
      workstation.devicesFacePet = settings.preferences.devicesFacePet;
      passThroughCursor = settings.passThroughCursor ?? null;
      if (isKeyboardLayout(settings.preferences.keyboardLayout)) {
        workstation.keyboardLayout = settings.preferences.keyboardLayout;
        Object.assign(mouse, mouseHomeFor(workstation.keyboardLayout));
      }
      setBaseOpacity(settings.preferences.opacity);
    } catch (error) {
      console.error('读取桌宠设置失败', error);
    }
    canvas.tabIndex = 0;
    canvas.title = '按住头顶揉一揉，按住左脸颊捏一捏，拖动身体或键盘移动桌宠，右键打开桌宠菜单';
    canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      resetMouseButtons();
      clearMouseClickEffects(80);
      void core.invoke('open_pet_menu', { x: event.clientX, y: event.clientY }).catch((error: unknown) => {
        console.error('打开桌宠菜单失败', error);
        status.textContent = '打开桌宠菜单失败';
      });
    });
  } else {
    projectionControl.addEventListener('change', () => setProjectionEnabled(projectionControl.checked));
    layoutControl?.addEventListener('change', () => {
      if (isKeyboardLayout(layoutControl.value)) setKeyboardLayout(layoutControl.value);
    });
    characters.addEventListener('change', () => selectCharacter(syncCharacter()));
  }

  let selectedCharacter = character;
  let characterSwitch: { to: Character; startedAt: number } | null = null;
  let gazeKey: KeyPlacement | undefined;
  let windowVisible = true;
  function isHidden(): boolean {
    return document.hidden || !windowVisible;
  }

  let presence = normalizePresence(readLocal(presenceKey, 'work'));
  let presenceAt = performance.now();
  let entranceStartedAt: number | null = isHidden() || presence !== 'work' ? null : presenceAt;
  const previewPresence = document.querySelector<HTMLSelectElement>('#preview-presence');
  if (previewPresence) {
    previewPresence.value = presence;
    previewPresence.addEventListener('change', () => {
      const next = normalizePresence(previewPresence.value);
      writeLocal(presenceKey, next);
      setPresence(next);
    });
  }
  window.addEventListener('storage', event => {
    if (event.key === presenceKey) setPresence(normalizePresence(readLocal(presenceKey, 'work')));
  });
  function setPresence(next: Presence): void {
    if (next === presence) return;
    const now = performance.now();
    endEntrance(now);
    presence = next;
    presenceAt = now;
    if (previewPresence) previewPresence.value = next;
    pairReaction = null;
    pendingPairReaction = null;
    activeIdle = null;
    idleExit = null;
    stickerExit = null;
    pendingSleep = false;
    characterSwitch = null;
    character = selectedCharacter;
    chatter.until = 0;
    pairTypingUntil = pairMouseUntil = 0;
    lastActivityAt = now;
    resetInput(true, true);
    clearKeyProjections();
    clearMouseClickEffects();
    updateSceneLabel();
    render();
    updateIdleScene();
  }
  const inputs = new Map<string, KeyMotion>();
  const motions = new Map<KeyPlacement, KeyMotion>();
  const mouseButtons: Record<MouseButton, MouseButtonMotion> = {
    left: { held: false, progress: 0, completingTap: false },
    right: { held: false, progress: 0, completingTap: false },
    middle: { held: false, progress: 0, completingTap: false },
  };
  const mouseClickEffects: MouseClickEffect[] = [];
  const left: HandMotion = { target: null, pose: null, from: null, travel: 1 };
  const right: HandMotion = { ...left };
  const headRub: HeadRubMotion = { x: 0, y: 0, amount: 0 };
  let pairReaction: { kind: 'pet' | 'poke'; at: number } | null = null;
  let pendingPairReaction: DuoInteraction | null = null;
  let scenePlayback: PairScene | undefined;
  let sceneLead = false, selfOnLeft = false;
  let lastPairCommand = '';
  let pairTypingUntil = 0, pairMouseUntil = 0;
  let pairTypingCount = 0, pairTypingAt = 0;
  const cheekPinch: CheekPinchMotion = { x: 0, y: 0, amount: 0, returning: false };
  let headHitArea: HeadHitArea | null = null;
  let headRubGesture: HeadRubGesture | null = null;
  let cheekPinchGesture: HeadRubGesture | null = null;
  let pendingKeyTap: PendingKeyTap | null = null;
  let pointer: MousePosition | null = null;
  let nativeMouse = false;
  let mouseIdleTimer: number | undefined;
  let leftMainUntil = -Infinity;
  let rightMainUntil = -Infinity;
  let typingIdleTimer: number | undefined;
  let typingLean = 0;
  let frameId: number | null = null;
  let previousTime = 0;
  let typingStartedAt = -Infinity;
  let lastKeyPressAt = -Infinity;
  let sweat: { startedAt: number; lastPressAt: number } | null = null;
  let sweatIdleTimer: number | undefined;
  let lastActivityAt = performance.now();
  let activeIdle: { kind: ActiveIdleKind; startedAt: number; manual?: boolean } | null = null;
  let idleExit: IdleExit | null = null;
  let stickerExit: { spec: StickerSpec; from: StickerPose; at: number; manual: boolean } | null = null;
  let pendingSleep = false;
  let lastShortIdleEndedAt = -Infinity;
  const recentShortIdles: ShortIdleKind[] = [];
  let shortIdleDelayMs = randomShortIdleDelay();
  let idleTimer: number | undefined;
  let idleTimerAt = Infinity;
  let fishingFrameVisible = false;
  let lifeTimer: number | undefined;
  const attention = newAttention();
  const chatter = newChatter(performance.now());
  const chatBubble = document.querySelector<HTMLElement>('#self-chat')!;
  const rpsPanel = createRpsPanel(document.querySelector<HTMLElement>('#self-rps')!, rps => {
    return writeLocal(duoKeys.request, {id:localRequestId(),at:Date.now(),rps} satisfies DesktopPairRequest);
  });
  let rpsGame: RpsGame | null | undefined;
  let sharedActivity: Together | undefined;
  const togetherPanel = createTogetherPanel(document.querySelector<HTMLElement>('#self-together')!, together => {
    writeLocal(duoKeys.request, {id:localRequestId(),at:Date.now(),together} satisfies DesktopPairRequest);
  });
  let rpsClockOffset = 0;
  function rpsInMotion(): boolean {
    const revealAt = rpsGame?.revealedAt;
    return presence === 'work' && revealAt !== undefined && Date.now() + rpsClockOffset < revealAt + rpsLeadMs + rpsMotionMs;
  }
  const testReminders = new Map<ReminderKind, boolean>();
  let lastPartnerReminder = '';
  const reminders = createReminderCard(document.querySelector<HTMLElement>('#pet-reminders')!, (kind, later) => {
    const test = testReminders.get(kind);
    testReminders.delete(kind);
    if (later) {
      if (!test) snoozeReminder(kind);
      return;
    }
    if (kind === 'off') {
      triggerInteraction('wave');
    } else if (!test) {
      const settings = normalizeCompanion(readLocal(companionKeys.settings, defaultCompanionSettings));
      writeLocal(companionKeys.settings, { ...settings, waterAckAt: Date.now() });
      window.dispatchEvent(new Event('companion-settings'));
    }
  }, render, (id,response)=>{
    const view=readLocal<DesktopPairView|null>(duoKeys.view,null);
    if(!view?.peer?.online || Date.now()-view.at>8000)return false;
    return writeLocal(duoKeys.request,{id:localRequestId(),at:Date.now(),reply:{id,response}} satisfies DesktopPairRequest);
  });
  const pairedChat = newChatter(performance.now());
  let pairedChatExpires = 0;
  let chatterEnabled = true;
  try { chatterEnabled = localStorage.getItem('yierbubu.chatter') !== 'off'; } catch { /* Storage can be unavailable. */ }
  const chatterControl = document.querySelector<HTMLInputElement>('#chatter-enabled');
  if (chatterControl) chatterControl.checked = chatterEnabled;
  function setChatterEnabled(enabled: boolean): void {
    chatterEnabled = enabled;
    if (chatterControl) chatterControl.checked = enabled;
    if (!enabled) chatter.until = 0;
    try { localStorage.setItem('yierbubu.chatter', enabled ? 'on' : 'off'); } catch { /* Session preference still applies. */ }
    render();
  }
  function speak(context: ChatterContext, force = false): void {
    if (!chatterEnabled || isHidden() || !inputEnabled) return;
    if (sayChatter(chatter, character, context, performance.now(), force)) {
      status.textContent = `${character}说：${chatter.text}`;
    }
  }
  chatterControl?.addEventListener('change', () => setChatterEnabled(chatterControl.checked));
  document.querySelector('#say-something')?.addEventListener('click', () => { speak('idle', true); render(); });
  let attentionPoint: MousePosition | null = null;

  function scheduleLifeTick(): void {
    if (lifeTimer !== undefined || isHidden() || !inputEnabled) return;
    lifeTimer = window.setTimeout(() => {
      lifeTimer = undefined;
      if (isHidden() || !inputEnabled) return;
      // The regular animation loop already redraws interaction and transition frames.
      if (frameId === null && !activeIdle && !idleExit && !stickerExit && !characterSwitch
        && !pendingSleep && entranceStartedAt === null && exitStartedAt === null) render();
      scheduleLifeTick();
    }, 50);
  }

  function clearKeyProjections(): void {
    if (canvasProjections.length) {
      clearCanvasKeyProjections(canvasProjections);
      if (!isHidden()) queueMicrotask(render);
    }
    clearDomKeyProjections(projectionLayer);
  }

  function clearMouseClickEffects(recentMs?: number): void {
    if (!mouseClickEffects.length) return;
    if (recentMs === undefined) {
      mouseClickEffects.length = 0;
      return;
    }
    const cutoff = performance.now() - recentMs;
    for (let index = mouseClickEffects.length - 1; index >= 0; index--) {
      if (mouseClickEffects[index].startedAt >= cutoff) mouseClickEffects.splice(index, 1);
    }
  }

  function hasHeldMouseButton(): boolean {
    return mouseButtons.left.held || mouseButtons.right.held || mouseButtons.middle.held;
  }

  function resetMouseButtons(immediate = false): void {
    for (const button of mouseButtonOrder) {
      const motion = mouseButtons[button];
      motion.held = false;
      motion.completingTap = false;
      if (immediate) {
        motion.progress = 0;
        workstation.mouseButtons[button] = 0;
      }
    }
  }

  function setProjectionEnabled(enabled: boolean): void {
    projectionEnabled = enabled;
    if (!enabled) clearKeyProjections();
  }

  function setKeyboardLayout(next: KeyboardLayout): void {
    if (workstation.keyboardLayout === next) return;
    const prevHome = mouseHomeFor(workstation.keyboardLayout);
    const nextHome = mouseHomeFor(next);
    workstation.keyboardLayout = next;
    mouse.x = Math.max(nextHome.x - 10, Math.min(nextHome.x + 10, mouse.x + (nextHome.x - prevHome.x)));
    inputs.clear();
    motions.clear();
    depths.clear();
    gazeKey = undefined;
    finishKeyTap(false);
    clearKeyProjections();
    clearMouseClickEffects();
    if (left.target === 'mouse') left.from = null;
    else updateHand(left, null, 0);
    updateHand(right, null, 0);
    clearTypingIdle();
    scheduleMotion();
  }

  function fishingMotionAt(now: number): FishingMotion | null {
    if (activeIdle?.kind === 'fishing') {
      const elapsedMs = now - activeIdle.startedAt;
      return { elapsedMs, amount: Math.min(1, elapsedMs / fishingEnterMs) };
    }
    if (idleExit?.kind !== 'fishing') return null;
    const remaining = 1 - (now - idleExit.at) / fishingExitMs;
    if (remaining <= 0) {
      idleExit = null;
      return null;
    }
    const { elapsedMs } = idleExit;
    return { elapsedMs, amount: Math.min(1, elapsedMs / fishingEnterMs) * remaining };
  }

  function isFishingVisible(fishing: FishingMotion | null): fishing is FishingMotion {
    return fishing !== null && fishing.amount > 0;
  }

  function currentDeskIdleAt(now: number): DeskIdlePose | null {
    if (activeIdle && activeIdle.kind !== 'fishing') {
      // 回忆气泡与托腮由 drawThoughtScene 一起绘制。
      if (isStickerId(activeIdle.kind)) return null;
      return deskIdlePoseAt(activeIdle.kind, now - activeIdle.startedAt, character);
    }
    if (idleExit?.kind === 'desk') {
      const pose = deskIdleExitPoseAt(idleExit.from, now - idleExit.at);
      if (!pose) idleExit = null;
      return pose;
    }
    return null;
  }

  function currentStickerAt(now: number): { spec: StickerSpec; pose: StickerPose } | null {
    if (activeIdle && isStickerId(activeIdle.kind)) {
      const spec = stickerSpec(activeIdle.kind);
      if (!spec) return null;
      const pose = stickerPoseAt(spec, now - activeIdle.startedAt);
      return pose ? { spec, pose } : null;
    }
    if (stickerExit) {
      const pose = stickerExitPoseAt(stickerExit.from, now - stickerExit.at);
      if (!pose) {
        stickerExit = null;
        return null;
      }
      return { spec: stickerExit.spec, pose };
    }
    return null;
  }

  function nextShortIdleAt(): number {
    return nextAmbientAt(lastActivityAt, lastShortIdleEndedAt, shortIdleDelayMs);
  }

  function nextIdleWaitMs(now: number): number {
    return Math.min(lastActivityAt + (isLateNight() ? idleDelayMs : deepSleepIdleMs), nextShortIdleAt()) - now;
  }

  function idleStatusText(kind: ActiveIdleKind): string {
    if (isStickerId(kind)) {
      const spec = stickerSpec(kind);
      return spec ? `${character}托腮想起「${spec.label}」` : `${character}正在回忆`;
    }
    return `${character}${idleDescriptions[kind]}`;
  }

  function startIdle(kind: ActiveIdleKind, now: number, manual = false): void {
    if (kind !== 'sleep' && !isStickerId(kind)) speak('action');
    if (isShortIdle(kind)) {
      recentShortIdles.push(kind);
      if (recentShortIdles.length > 2) recentShortIdles.shift();
    }
    activeIdle = manual ? { kind, startedAt: now, manual: true } : { kind, startedAt: now };
    pendingSleep = false;
    stickerExit = null;
    clearKeyProjections();
    clearMouseClickEffects();
    updateSceneLabel();
    status.textContent = idleStatusText(kind);
  }

  function beginIdleExit(now: number, queueSleep = false, keepManual = true): void {
    if (!activeIdle) return;
    const elapsedMs = now - activeIdle.startedAt;
    const manual = keepManual && Boolean(activeIdle.manual);
    if (isShortIdle(activeIdle.kind)) {
      lastShortIdleEndedAt = now;
      shortIdleDelayMs = randomShortIdleDelay();
    }
    if (isStickerId(activeIdle.kind)) {
      const spec = stickerSpec(activeIdle.kind);
      const from = spec ? stickerPoseAt(spec, Math.min(elapsedMs, stickerDurationMs(spec) - 1)) : null;
      stickerExit = spec && from ? { spec, from, at: now, manual } : null;
      idleExit = null;
    } else if (activeIdle.kind === 'fishing') {
      idleExit = { kind: 'fishing', at: now, elapsedMs, manual };
    } else {
      const from = deskIdlePoseAt(activeIdle.kind, elapsedMs, character);
      idleExit = from ? { kind: 'desk', at: now, from, ...(manual ? { manual: true } : {}) } : null;
    }
    const previousText = idleStatusText(activeIdle.kind);
    activeIdle = null;
    pendingSleep = queueSleep;
    if (status.textContent === previousText) status.textContent = '';
    updateSceneLabel();
  }

  function armIdleTimer(now: number, waitMs: number): void {
    const delay = Math.max(1, Math.ceil(waitMs));
    idleTimerAt = now + delay;
    idleTimer = window.setTimeout(updateIdleScene, delay);
  }

  function scheduleIdleTick(now: number): void {
    window.clearTimeout(idleTimer);
    idleTimer = undefined;
    idleTimerAt = Infinity;
    if (isHidden() || entranceStartedAt !== null || exitStartedAt !== null) return;

    if (!activeIdle) {
      if (pendingSleep || idleExit || stickerExit) return;
      armIdleTimer(now, nextIdleWaitMs(now));
      return;
    }

    if (isShortIdle(activeIdle.kind)) {
      const action = shortIdleActions[activeIdle.kind];
      const elapsed = now - activeIdle.startedAt;
      const remaining = action.durationMs - elapsed;
      if (remaining <= 0) {
        beginIdleExit(now);
        scheduleMotion();
        return;
      }
      if ('nextFrameIn' in action) {
        armIdleTimer(now, action.nextFrameIn(elapsed));
        return;
      }
      const enterMs = idleEnterDuration(activeIdle.kind);
      if (elapsed < enterMs) scheduleMotion();
      const wait = elapsed < enterMs ? enterMs - elapsed : deskIdleFrameMs;
      armIdleTimer(now, Math.min(wait, remaining));
      return;
    }

    const deepSleepRemaining = activeIdle.kind !== 'sleep' ? lastActivityAt + deepSleepIdleMs - now : Infinity;
    if (deepSleepRemaining <= 0) {
      beginIdleExit(now, true);
      scheduleMotion();
      return;
    }

    const elapsed = now - activeIdle.startedAt;
    const enterMs = idleEnterDuration(activeIdle.kind);
    const clipMs = activeIdle.manual ? 7000 : activeIdle.kind === 'sleep' ? Infinity : ambientClipMs;
    if (elapsed >= clipMs) {
      beginIdleExit(now);
      scheduleMotion();
      return;
    }
    if (elapsed < enterMs) scheduleMotion();
    const wait = elapsed < enterMs
      ? enterMs - elapsed
      : deskIdleFrameMs;
    armIdleTimer(now, Math.min(wait, deepSleepRemaining, clipMs - elapsed));
  }

  function render(): void {
    drawFrame();
    const now = performance.now();
    if (presence === 'work' && chatterEnabled && inputEnabled && !isHidden() && exitStartedAt === null && entranceStartedAt === null) {
      if (!activeIdle && !idleExit && !stickerExit && !characterSwitch && now - lastActivityAt > 8000 && now >= chatter.nextIdleAt) {
        speak(isLateNight() ? 'night' : 'idle');
      }
    }
    const speech = isHidden() || reminders.expanded ? null
      : now < pairedChat.until ? pairedChat
      : presence === 'work' && chatterEnabled && inputEnabled && exitStartedAt === null && entranceStartedAt === null && now < chatter.until ? chatter : null;
    showPetSpeech(chatBubble, frameBuffer && nativeFrameEnabled ? '' : speech?.text);
    // X11's native frame shows only the canvas; keep its text fallback.
    const nativeSpeech = !isHidden() && reminders.caption
      ? { ...chatter, text: reminders.caption, startedAt: now - 180, until: now + 350 }
      : speech;
    if (frameBuffer && nativeFrameEnabled && nativeSpeech) {
      ctx.save();
      ctx.setTransform(canvas.width / scene.width, 0, 0, canvas.height / scene.height, 0, 0);
      drawChatter(ctx, nativeSpeech, character, now);
      ctx.restore();
    }
    syncPassThroughHover();
    if (frameBuffer) {
      if (canvasProjections.length) {
        ctx.save();
        ctx.setTransform(canvas.width / scene.width, 0, 0, canvas.height / scene.height, 0, 0);
        drawCanvasKeyProjections(ctx, canvasProjections, performance.now());
        ctx.restore();
      }
      // Replace the entire visible bitmap, including transparent pixels.
      displayContext.drawImage(frameBuffer, 0, 0);
      queueNativeFrame();
    }
  }

  function queueNativeFrame(): void {
    if (!tauri || !frameBuffer || !nativeFrameEnabled || isHidden()) return;
    nativeFrameDirty = true;
    if (nativeFrameTimer !== undefined || nativeFramePending) return;

    nativeFrameTimer = window.setTimeout(() => {
      nativeFrameTimer = undefined;
      void sendNativeFrame();
    }, 1000 / 30);
  }

  async function sendNativeFrame(): Promise<void> {
    if (!tauri || !frameBuffer || !nativeFrameDirty) return;
    nativeFrameDirty = false;
    nativeFramePending = true;
    try {
      const { width, height } = frameBuffer;
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const packet = new Uint8Array(9 + rgba.length);
      const header = new DataView(packet.buffer);
      header.setUint32(0, width, true);
      header.setUint32(4, height, true);
      header.setUint8(8, sceneOpacity);
      packet.set(rgba, 9);
      await tauri.core.invoke('present_pet_frame', packet.buffer);
      nativeFrameVisible = true;
    } catch (error) {
      nativeFrameEnabled = false;
      console.error('呈现桌宠帧失败', error);
      if (nativeFrameVisible) {
        void tauri.core.invoke('present_pet_frame', new ArrayBuffer(0)).catch(console.error);
      }
    } finally {
      nativeFramePending = false;
      if (nativeFrameDirty) queueNativeFrame();
    }
  }

  function drawFrame(): void {
    const now = performance.now();
    if (frameBuffer) ctx.reset?.();
    ctx.setTransform(canvas.width / scene.width, 0, 0, canvas.height / scene.height, 0, 0);
    ctx.clearRect(0, 0, scene.width, scene.height);
    if (exitStartedAt !== null) {
      const elapsed = Math.min(now - exitStartedAt, exitMs);
      headHitArea = null;
      fishingFrameVisible = false;
      drawExit(ctx, elapsed, character, workstation);
      return;
    }
    if (presence !== 'work') {
      headHitArea = null;
      fishingFrameVisible = false;
      drawPresence(ctx, presence, now - presenceAt, character, workstation);
      return;
    }
    if (entranceStartedAt !== null) {
      const elapsed = now - entranceStartedAt;
      if (elapsed < entranceMs) {
        headHitArea = null;
        fishingFrameVisible = false;
        drawEntrance(ctx, elapsed, character, workstation);
        return;
      }
      endEntrance(now);
    }
    updateCharacterSwitch(now);
    const sweatMotion = sweat && {
      elapsedMs: now - sweat.startedAt,
      opacity: 1 - Math.min(1, Math.max(0, (now - sweat.lastPressAt - rapidKeyGapMs) / sweatFadeMs)),
    };
    const fishing = fishingMotionAt(now);
    let deskIdle = currentDeskIdleAt(now);
    if (!fishing && !deskIdle && !activeIdle && pendingSleep && !characterSwitch && !isHidden()) {
      startIdle('sleep', now);
      deskIdle = currentDeskIdleAt(now);
      scheduleIdleTick(now);
    }
    const amount = isFishingVisible(fishing) ? fishing.amount : 0;
    const facing = gazeKey ? keyPosition(gazeKey, workstation.devicesFacePet).facing : 'left';
    if (characterSwitch) {
      headHitArea = null;
      fishingFrameVisible = false;
      drawCharacterSwitch(ctx, now - characterSwitch.startedAt, character, characterSwitch.to, facing, workstation);
      return;
    }
    const rpsPose = rpsFrame(rpsGame, Date.now() + rpsClockOffset, 'mine');
    if (rpsPose) {
      fishingFrameVisible = false;
      headHitArea = drawBearScene(ctx, null, null, workstation, character, 'left', { x: 0, y: 0, amount: 0 }, null, undefined, 1, { kind: 'rps', pose: rpsPose });
      return;
    }
    const sceneNow = Date.now() + rpsClockOffset;
    const activity = togetherFrame(sharedActivity, sceneNow);
    if (activity) {
      headHitArea = null;
      fishingFrameVisible = false;
      drawTogether(ctx, workstation, character, activity.kind, activity.elapsed);
      return;
    }
    if (scenePlaying(scenePlayback, sceneNow) && !cheekPinchGesture && !headRubGesture) {
      fishingFrameVisible = false;
      headHitArea = drawSceneRole(ctx, workstation, character, scenePlayback.kind, sceneNow - scenePlayback.playAt, sceneLead, selfOnLeft ? 1 : -1);
      return;
    }
    if (cheekPinch.amount > 0) {
      fishingFrameVisible = false;
      headHitArea = drawCheekPinchFrame(ctx, workstation, character, cheekPinch);
      return;
    }
    const sticker = currentStickerAt(now);
    if (sticker) {
      headHitArea = drawThoughtScene(ctx, workstation, character, sticker.spec, sticker.pose, now >= pairedChat.until && !reminders.expanded && (!chatterEnabled || now >= chatter.until), facing);
      fishingFrameVisible = false;
      return;
    }
    fishingFrameVisible = amount >= fishingHandoff;
    if (deskIdle?.kind === 'makeup') {
      headHitArea = drawMakeupFrame(ctx, workstation, deskIdle.pose);
      return;
    }
    if (deskIdle?.kind === 'stretch') {
      const { artwork, chairMs } = deskIdle.pose;
      const chair = stretchChairMotion(chairMs);
      headHitArea = artwork
        ? drawStretchFrame(ctx, workstation, character, artwork, chair)
        : drawBearScene(ctx, left.pose, right.pose, workstation, character, facing, headRub, sweatMotion, chair);
      if (!artwork) drawMouseClickEffects(ctx, mouseClickEffects, character === '一二', now, scene.width);
      return;
    }
    if (!fishing || amount === 0) {
      const life = !deskIdle && !activeIdle && !idleExit && !stickerExit && inputEnabled
        && !inputs.size && !hasHeldMouseButton() && !headRubGesture
        ? lifePoseAt(now, now - lastActivityAt) : undefined;
      const look = stepAttention(attention, now, life && attentionPoint ? {
        x: attentionPoint.x - (keyboardCenterX - 25), y: attentionPoint.y - 220,
      } : null);
      if (life) {
        // Eyes arrive first; the head follows slowly, then gives one small nod.
        const direction = facing === 'right' ? -1 : 1;
        life.gazeX = life.gazeX * (1 - look.presence) + look.x * direction;
        life.gazeY = life.gazeY * (1 - look.presence) + look.y;
        life.headRot += look.tilt * direction;
        life.headY += look.response * 1.6;
        life.eyeOpen = Math.min(life.eyeOpen, 1 - look.response * 0.35);
        if (look.greetingStarted) { status.textContent = `${character}注意到你，轻轻点了点头`; speak('hello'); }
      }
      headHitArea = drawBearScene(ctx, left.pose, right.pose, workstation, character, facing, headRub, sweatMotion,
        undefined, 1, deskIdle, false, undefined, typingLean, life);
      drawMouseClickEffects(ctx, mouseClickEffects, character === '一二', now, scene.width);
      return;
    }

    if (fishingFrameVisible) {
      const entryTime = fishingEntryFrame * fishingFrameMs;
      const elapsed = entryTime + fishingEntryOffsetMs + Math.max(0, fishing.elapsedMs - fishingCycleStartMs);
      const titleOpacity = smoothStep((amount - 0.82) / 0.18);
      drawSceneChair(ctx, character, { swivel: 1 });
      headHitArea = drawFishingFrame(ctx, character, elapsed, titleOpacity);
      // 唤醒时先把当前拍鱼动作收回交接帧，再沿同一段坐姿动画返回。
      const exitFrom = Math.min(1, fishing.elapsedMs / fishingEnterMs);
      if (idleExit?.kind === 'fishing' && amount < exitFrom && exitFrom > fishingHandoff) {
        ctx.save();
        ctx.globalAlpha = smoothStep((exitFrom - amount) / (exitFrom - fishingHandoff));
        headHitArea = drawFishingFrame(ctx, character, entryTime, 0);
        ctx.restore();
      }
      return;
    }
    headHitArea = drawBearScene(ctx, left.pose, right.pose, workstation, character, facing,
      headRub, sweatMotion, fishingChairMotion(amount), 1, null, false, undefined, typingLean);
    drawMouseClickEffects(ctx, mouseClickEffects, character === '一二', now, scene.width);
  }

  function syncCharacter(): Character {
    return characters.querySelector<HTMLInputElement>('input:checked')?.value === '布布' ? '布布' : '一二';
  }

  function updateSceneLabel(): void {
    const label = exitStartedAt !== null ? `${character}正在蹬桌下班`
      : presence !== 'work' ? `${character} · ${presenceLabels[presence]}`
      : entranceStartedAt !== null ? `${character}正在从键盘后粗现`
      : characterSwitch ? `${character}正在交接给${characterSwitch.to}`
      : cheekPinchGesture ? `${character}正在被捏脸`
      : activeIdle === null ? `${character}坐在键盘和鼠标前` : idleStatusText(activeIdle.kind);
    canvas.setAttribute('aria-label', label);
  }

  // 出场动画只在这里结束：播完、切换角色或窗口隐藏时。
  function endEntrance(now = performance.now()): void {
    if (entranceStartedAt === null) return;
    entranceStartedAt = null;
    lastActivityAt = now;
    updateSceneLabel();
  }

  function updateCharacterSwitch(now: number): void {
    if (!characterSwitch && selectedCharacter === character) return;

    if (!switchSpritesReady()) {
      characterSwitch = null;
      idleExit = null;
      character = selectedCharacter;
      updateSceneLabel();
      status.textContent = `已选择${character}`;
      return;
    }

    if (characterSwitch && now - characterSwitch.startedAt >= characterSwitchMs) {
      character = characterSwitch.to;
      characterSwitch = null;
      updateSceneLabel();
      status.textContent = `已选择${character}`;
    }
    // 快速切回时先完成当前交接，再按最后一次选择继续。
    if (!characterSwitch && selectedCharacter !== character && !currentDeskIdleAt(now)
      && !isFishingVisible(fishingMotionAt(now))) {
      characterSwitch = { to: selectedCharacter, startedAt: now };
      updateSceneLabel();
      status.textContent = `正在切换到${selectedCharacter}`;
    }
  }

  function updateIdleScene(): void {
    window.clearTimeout(idleTimer);
    idleTimer = undefined;
    idleTimerAt = Infinity;
    if (isHidden() || entranceStartedAt !== null || exitStartedAt !== null) return;
    const now = performance.now();
    if (presence !== 'work') {
      if (presence !== 'away') {
        render();
        armIdleTimer(now, deskIdleFrameMs);
      }
      return;
    }
    if (pairReaction || pendingPairReaction || scenePlayback || sharedActivity?.phase === 'active') return;

    if (activeIdle === null) {
      if (pendingSleep || idleExit || stickerExit) {
        scheduleMotion();
        return;
      }
      // 移动鼠标时只记录时间，等到原来的定时器到期再按最新活动时间计算下一步。
      if (sleepDue(now, lastActivityAt, isLateNight())) {
        startIdle('sleep', now);
      } else if (now >= nextShortIdleAt()) {
        const kind = pickShortIdle(character, recentShortIdles);
        if (kind) startIdle(kind, now);
        else {
          lastShortIdleEndedAt = now;
          scheduleIdleTick(now);
          return;
        }

      } else {
        scheduleIdleTick(now);
        return;
      }
    }
    render();
    scheduleIdleTick(now);
  }

  function isManualInteractionActive(): boolean {
    return presence !== 'work' || Boolean(activeIdle?.manual || idleExit?.manual || stickerExit?.manual);
  }

  function triggerInteraction(kind: ShortIdleKind | 'phone' | 'sleep'): void {
    if (presence !== 'work' || exitStartedAt !== null || isHidden() || characterSwitch) return;
    const action = isShortIdle(kind) ? shortIdleActions[kind] : null;
    if (action && 'ready' in action && typeof action.ready === 'function' && !action.ready(character)) return;
    const now = performance.now();
    endEntrance(now);
    stopCheekPinch(true);
    resetInput(true, true);
    idleExit = null;
    lastActivityAt = now;
    startIdle(kind, now, true);
    render();
    scheduleIdleTick(now);
    scheduleMotion();
  }

  function recordActivity(): void {
    if (inputEnabled && presence === 'work') wakeFromIdle();
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-interact]')) {
    button.addEventListener('click', () => {
      const kind = button.dataset.interact;
      if (kind && isShortIdle(kind)) triggerInteraction(kind);
    });
  }

  function wakeFromIdle(force = false): void {
    const now = performance.now();
    lastActivityAt = now;
    if (!force && isManualInteractionActive()) return;
    pendingSleep = false;
    if (activeIdle !== null) {
      beginIdleExit(now, false, false);
      scheduleIdleTick(now);
      scheduleMotion();
      return;
    }
    if (!idleExit && idleTimer !== undefined && idleTimerAt > now + nextIdleWaitMs(now)) {
      scheduleIdleTick(now);
    }
  }

  function selectCharacter(next: Character): void {
    if (selectedCharacter === next) return;
    chatter.until = 0;
    endEntrance();
    wakeFromIdle(true);
    if (stopHeadRub()) scheduleMotion();
    if (stopCheekPinch(true)) scheduleMotion();
    finishKeyTap(false);
    canvas.classList.remove('head-rub-hover');
    selectedCharacter = next;
    if (presence !== 'work') { character = next; updateSceneLabel(); }
    clearKeyProjections();
    clearMouseClickEffects();
    render();
    if (characterSwitch) scheduleMotion();
  }

  function resizeCanvas(): void {
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(box.width * scale));
    const height = Math.max(1, Math.round(box.height * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (frameBuffer) {
      if (frameBuffer.width !== width) frameBuffer.width = width;
      if (frameBuffer.height !== height) frameBuffer.height = height;
      // Assigning canvas width or height resets the display context state.
      displayContext.globalCompositeOperation = 'copy';
    }
    lastHoverCheckAt = -Infinity;
    render();
  }

  function keyForMousePaw(mouseActive: boolean): KeyMotion | null {
    let target: KeyMotion | null = null;
    // 右爪在画面左侧。交给鼠标后，按键剩余的回弹不再抢回这只爪。
    for (const motion of motions.values()) {
      if (keyHand(motion.key, workstation.devicesFacePet, motion.expandedMousePaw) !== 'left') continue;
      const finishingRelease = !mouseActive && left.target === motion.key;
      if (motion.holds > 0 || motion.completingTap || motion.progress > keyReleaseForMouse || finishingRelease) {
        target = motion;
      }
    }
    return target;
  }

  function updateScene(seconds: number, immediate = false): boolean {
    const { devicesFacePet, keyboardLayout } = workstation;
    const mouseActive = mouseIdleTimer !== undefined || hasHeldMouseButton();
    workstation.mouseButtons.left = mouseButtons.left.progress;
    workstation.mouseButtons.right = mouseButtons.right.progress;
    workstation.mouseButtons.middle = mouseButtons.middle.progress;
    const leftKeyMotion = keyForMousePaw(mouseActive);
    let leftTarget = keyTarget(leftKeyMotion, devicesFacePet, keyboardLayout);
    let rightTarget: KeyMotion | null = null;
    let activeKey: KeyPlacement | undefined;
    depths.clear();
    for (const [key, motion] of motions) {
      // 顺序按最近一次按下更新。每只爪优先照顾自己这侧最后按的键。
      if (keyHand(key, devicesFacePet, motion.expandedMousePaw) === 'right') rightTarget = motion;
      if (motion.holds > 0 || motion.completingTap) activeKey = key;
      const depth = pressDepthAt(motion.progress);
      if (depth > 0) depths.set(key, depth);
    }
    // 松键回弹时保持原朝向，避免在连续敲键之间闪回左侧。
    if (activeKey || motions.size === 0) gazeKey = activeKey;

    let mouseMoving = false;
    if (!leftTarget && (mouseActive || left.target === 'mouse')) {
      const goal = mouseActive ? 1 : 0;
      const swing = approach(left.pose?.swing ?? 0, goal, immediate ? 1 : 1 - Math.exp(-18 * seconds), 0.004);
      mouseMoving = swing !== goal;
      if (swing > 0) {
        const clickPress = Math.max(
          workstation.mouseButtons.left,
          workstation.mouseButtons.right,
          workstation.mouseButtons.middle,
        );
        leftTarget = {
          id: 'mouse',
          pose: {
            aim: mouseGripPoint(mouse, devicesFacePet, workstation.mouseButtons),
            swing,
            pressDepth: clickPress * 0.25,
            mouseGrip: 1,
          },
        };
      }
    }
    const leftMoving = updateHand(left, leftTarget, seconds);
    const rightMoving = updateHand(right, keyTarget(rightTarget, devicesFacePet, keyboardLayout), seconds);
    let typingGoal = 0;
    if (!mouseActive && !headRubGesture && !cheekPinchGesture) {
      const now = performance.now();
      const leftMain = leftKeyMotion ? isMainTypingKey(leftKeyMotion.key) : leftMainUntil > now;
      const rightMain = rightTarget ? isMainTypingKey(rightTarget.key) : rightMainUntil > now;
      if (leftMain && rightMain) typingGoal = 1;
    }
    const typingBlend = immediate ? 1 : 1 - Math.exp(-(typingGoal > typingLean ? 12 : 8) * seconds);
    typingLean = approach(typingLean, typingGoal, typingBlend, 0.004);
    const typingMoving = typingLean !== typingGoal;
    const pairElapsed = pairReaction ? performance.now() - pairReaction.at : 0;
    const pairAmount = pairReaction ? Math.max(0, Math.sin(Math.PI * Math.min(1, pairElapsed / interactionDurations[pairReaction.kind]))) : 0;
    const pairRub = pairReaction?.kind === 'pet' ? pairAmount : 0;
    const pairPinch = pairReaction?.kind === 'poke' ? pairAmount : 0;
    const rubX = headRubGesture?.offset.x ?? pairRub * Math.sin(pairElapsed / 130) * 13;
    const rubY = headRubGesture?.offset.y ?? pairRub * 3;
    const rubAmount = headRubGesture ? 1 : pairRub;
    const rubBlend = immediate ? 1 : 1 - Math.exp(-(headRubGesture ? 24 : 16) * seconds);
    headRub.x = approach(headRub.x, rubX, rubBlend, 0.1);
    headRub.y = approach(headRub.y, rubY, rubBlend, 0.1);
    headRub.amount = approach(headRub.amount, rubAmount, rubBlend, 0.006);
    const headMoving = headRub.x !== rubX || headRub.y !== rubY || headRub.amount !== rubAmount;
    const pinchX = cheekPinchGesture?.offset.x ?? pairPinch * 14;
    const pinchY = cheekPinchGesture?.offset.y ?? pairPinch * 4;
    const pinchAmount = cheekPinchGesture ? 1 : pairPinch;
    if (cheekPinchGesture) cheekPinch.returning = false;
    const pinchDragBlend = immediate ? 1 : 1 - Math.exp(-(cheekPinchGesture ? 24 : 20) * seconds);
    cheekPinch.x = approach(cheekPinch.x, pinchX, pinchDragBlend, 0.1);
    cheekPinch.y = approach(cheekPinch.y, pinchY, pinchDragBlend, 0.1);
    // 松手时先让脸颊顺着回弹落回第 0 帧，再平滑收回待机姿态。
    const settledToRest = cheekPinchGesture !== null || Math.hypot(cheekPinch.x, cheekPinch.y) < 10;
    const pinchAmountBlend = immediate ? 1 : 1 - Math.exp(-(cheekPinchGesture ? 14 : 13) * seconds);
    if (settledToRest) cheekPinch.amount = approach(cheekPinch.amount, pinchAmount, pinchAmountBlend, 0.005);
    if (cheekPinch.amount === 0) cheekPinch.returning = false;
    const pinchMoving = cheekPinch.x !== pinchX || cheekPinch.y !== pinchY || cheekPinch.amount !== pinchAmount;
    render();
    return leftMoving || rightMoving || mouseMoving || typingMoving || headMoving || pinchMoving || pairReaction !== null;
  }

  function animate(time: number): void {
    frameId = null;
    if (isHidden() && exitStartedAt === null) {
      previousTime = 0;
      return;
    }
    const seconds = previousTime === 0 ? 1 / 60 : Math.min((time - previousTime) / 1_000, 0.05);
    previousTime = time;
    let keysMoving = false;

    for (const [key, motion] of motions) {
      const held = motion.holds > 0 ? 1 : 0;
      // 即使在首帧前松手，短敲也会先碰一次键帽，再开始回弹。
      const target = motion.completingTap ? 1 : held;
      const speed = target > motion.progress ? 19 : 17;
      motion.progress += (target - motion.progress) * (1 - Math.exp(-speed * seconds));
      if (motion.completingTap && motion.progress >= minTapProgress) motion.completingTap = false;
      if (!motion.completingTap && Math.abs(held - motion.progress) < 0.005) motion.progress = held;
      if (motion.progress === 0 && !motion.completingTap && !held) motions.delete(key);
      keysMoving ||= motion.completingTap || motion.progress !== held;
    }

    let mouseButtonsMoving = false;
    for (const button of mouseButtonOrder) {
      const motion = mouseButtons[button];
      const held = motion.held ? 1 : 0;
      const target = motion.completingTap ? 1 : held;
      const speed = target > motion.progress ? 26 : 18;
      motion.progress += (target - motion.progress) * (1 - Math.exp(-speed * seconds));
      if (motion.completingTap && motion.progress >= 0.92) motion.completingTap = false;
      if (!motion.completingTap && Math.abs(held - motion.progress) < 0.005) motion.progress = held;
      mouseButtonsMoving ||= motion.completingTap || motion.progress !== held;
    }

    const handsMoving = updateScene(seconds);
    const idleEntering = !isHidden() && activeIdle !== null
      && time - activeIdle.startedAt < idleEnterDuration(activeIdle.kind);
    if (!isHidden() && (canvasProjections.length || mouseClickEffects.length || keysMoving || mouseButtonsMoving || handsMoving || sweat || idleExit || stickerExit || idleEntering || pendingSleep || characterSwitch || rpsInMotion() || togetherFrame(sharedActivity, Date.now() + rpsClockOffset) || scenePlaying(scenePlayback, Date.now() + rpsClockOffset) || entranceStartedAt !== null)
      || (exitStartedAt !== null && performance.now() - exitStartedAt < exitMs)) {
      frameId = requestAnimationFrame(animate);
    }
    else {
      previousTime = 0;
      if (exitStartedAt !== null && performance.now() - exitStartedAt >= exitMs) releaseExitBuffer();
      if (!isHidden() && !activeIdle && !idleExit && !stickerExit && !pendingSleep) scheduleIdleTick(performance.now());
    }
  }

  function finishMotion(): void {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    previousTime = 0;
    updateScene(0, true);
    const idleEntering = !isHidden() && activeIdle !== null
      && performance.now() - activeIdle.startedAt < idleEnterDuration(activeIdle.kind);
    if ((!isHidden() && (canvasProjections.length || mouseClickEffects.length || idleExit || stickerExit || idleEntering || pendingSleep || characterSwitch || entranceStartedAt !== null))
      || exitStartedAt !== null) {
      scheduleMotion();
    }
  }

  function scheduleMotion(): void {
    if (isHidden() && exitStartedAt === null) return;
    if (frameId === null) frameId = requestAnimationFrame(animate);
  }

  function updateInput(motion: KeyMotion): void {
    status.textContent = `${character}${motion.holds > 0 ? '按下' : '松开'} ${motion.key.label} 键`;
    scheduleMotion();
  }

  function clearTypingIdle(): void {
    window.clearTimeout(typingIdleTimer);
    typingIdleTimer = undefined;
    leftMainUntil = -Infinity;
    rightMainUntil = -Infinity;
  }

  function noteHandKey(key: KeyPlacement, expandedMousePaw: boolean): void {
    const now = performance.now();
    const until = isMainTypingKey(key) && mouseIdleTimer === undefined && !hasHeldMouseButton() ? now + typingIdleDelayMs : -Infinity;
    if (keyHand(key, workstation.devicesFacePet, expandedMousePaw) === 'left') leftMainUntil = until;
    else rightMainUntil = until;
    window.clearTimeout(typingIdleTimer);
    typingIdleTimer = undefined;
    const nextExpiry = Math.min(
      leftMainUntil > now ? leftMainUntil : Infinity,
      rightMainUntil > now ? rightMainUntil : Infinity,
    );
    if (Number.isFinite(nextExpiry)) {
      typingIdleTimer = window.setTimeout(() => {
        typingIdleTimer = undefined;
        scheduleMotion();
      }, Math.ceil(nextExpiry - now));
    }
  }

  function clearSweat(): void {
    window.clearTimeout(sweatIdleTimer);
    sweatIdleTimer = undefined;
    sweat = null;
  }

  function recordKeyPress(): void {
    pairTypingCount++;
    pairTypingAt = Date.now();
    pairTypingUntil = Date.now() + 900;
    const now = performance.now();
    if (now - lastKeyPressAt > rapidKeyGapMs) typingStartedAt = now;
    lastKeyPressAt = now;
    if (now - typingStartedAt <= sweatDelayMs) return;

    sweat = { startedAt: sweat?.startedAt ?? now, lastPressAt: now };
    window.clearTimeout(sweatIdleTimer);
    sweatIdleTimer = window.setTimeout(() => {
      clearSweat();
      scheduleMotion();
    }, rapidKeyGapMs + sweatFadeMs);
  }

  function hold(source: string, key: KeyPlacement, fromKeyboard = false): void {
    if (inputs.has(source)) return;
    if (fromKeyboard) recordKeyPress();
    const motion = motions.get(key) ?? { key, holds: 0, progress: 0, completingTap: false, expandedMousePaw: false };
    inputs.set(source, motion);
    if (motion.holds++ > 0) {
      if (fromKeyboard) scheduleMotion();
      return;
    }
    motion.expandedMousePaw = mouseIdleTimer === undefined && !hasHeldMouseButton();
    motion.completingTap = true;
    noteHandKey(key, motion.expandedMousePaw);
    motions.delete(key);
    motions.set(key, motion);
    if (projectionEnabled && !fishingFrameVisible && !characterSwitch && entranceStartedAt === null) {
      if (frameBuffer && nativeFrameEnabled) {
        addCanvasKeyProjection(canvasProjections, key, character, workstation.devicesFacePet, workstation.keyboardLayout);
      } else {
        showKeyProjection(projectionLayer, key, character, workstation.devicesFacePet, workstation.keyboardLayout);
      }
    }
    updateInput(motion);
  }

  function release(source: string): void {
    const motion = inputs.get(source);
    if (!motion) return;
    inputs.delete(source);
    if (--motion.holds === 0) {
      noteHandKey(motion.key, motion.expandedMousePaw);
      updateInput(motion);
    }
  }

  function preserveBrowserShortcut(event: KeyboardEvent): boolean {
    return event.code === 'Tab' || event.code === 'Escape' || event.metaKey || event.ctrlKey || event.altKey;
  }

  window.addEventListener('keydown', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-rps-ui]')) return;
    if (!inputEnabled || exitStartedAt !== null) return;
    recordActivity();
    if (isManualInteractionActive()) return;
    if (event.target instanceof Element && header.contains(event.target)
      && (event.code === 'Space' || event.code === 'Enter' || event.code.startsWith('Arrow'))) return;
    const key = keyForCode(event.code, workstation.keyboardLayout);
    if (!key) return;
    if (!preserveBrowserShortcut(event)) event.preventDefault();
    if (!event.repeat) hold(`key:${event.code}`, key, true);
  });

  window.addEventListener('keyup', (event) => {
    if (!inputEnabled || exitStartedAt !== null) return;
    recordActivity();
    const source = `key:${event.code}`;
    if (!inputs.has(source)) return;
    if (!preserveBrowserShortcut(event)) event.preventDefault();
    release(source);
  });

  function resetPointer(): void {
    pointer = null;
    window.clearTimeout(mouseIdleTimer);
    mouseIdleTimer = undefined;
  }

  function refreshMouseIdleTimer(): void {
    window.clearTimeout(mouseIdleTimer);
    mouseIdleTimer = window.setTimeout(() => {
      mouseIdleTimer = undefined;
      scheduleMotion();
    }, mouseIdleDelayMs);
  }

  function setMouseButton(button: MouseButton, down: boolean): void {
    if (down) pairMouseUntil = Date.now() + 500;
    const motion = mouseButtons[button];
    if (down) {
      if (headRubGesture || cheekPinchGesture) return;
      clearTypingIdle();
      refreshMouseIdleTimer();
      if (!motion.held) {
        motion.held = true;
        motion.completingTap = true;
        if (!fishingFrameVisible && !characterSwitch && entranceStartedAt === null && exitStartedAt === null) {
          addMouseClickEffect(mouseClickEffects, button, mouse, workstation.devicesFacePet, performance.now());
        }
        status.textContent = `${character}点击鼠标${mouseButtonLabels[button]}`;
      }
      scheduleMotion();
      return;
    }
    if (!motion.held) return;
    motion.held = false;
    refreshMouseIdleTimer();
    scheduleMotion();
  }

  function moveMouse(deltaX: number, deltaY: number): void {
    pairMouseUntil = Date.now() + 500;
    if (headRubGesture || cheekPinchGesture) return;
    clearTypingIdle();
    if (!keyForMousePaw(true)) {
      // 换算桌面上的相对位移，在键盘左侧给鼠标留一小块活动范围；键鼠反向时轨迹同步旋转 180°。
      const home = mouseHomeFor(workstation.keyboardLayout);
      const direction = workstation.devicesFacePet ? -1 : 1;
      const dx = direction * deltaX * scene.width / Math.max(1, canvas.clientWidth) * 0.18;
      const dy = direction * deltaY * scene.height / Math.max(1, canvas.clientHeight) * 0.18;
      mouse.x = Math.max(home.x - 10, Math.min(home.x + 10, mouse.x + dx));
      mouse.y = Math.max(home.y - 12, Math.min(home.y + 12, mouse.y + dy));
    }
    refreshMouseIdleTimer();
    scheduleMotion();
  }

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') {
      const point = scenePoint(event);
      attentionPoint = point.x >= 0 && point.x <= scene.width && point.y >= 0 && point.y <= scene.height ? point : null;
    }
    if (event.pointerType !== 'mouse' || !inputEnabled) return;
    recordActivity();
    if (isManualInteractionActive()) return;
    if (cheekPinchGesture?.pointerId === event.pointerId) {
      if ((event.buttons & 1) === 0) {
        if (stopCheekPinch()) scheduleMotion();
        return;
      }
      if (!canvas.hasPointerCapture(event.pointerId)) canvas.setPointerCapture(event.pointerId);
      const point = scenePoint(event);
      const dx = point.x - cheekPinchGesture.start.x;
      const dy = point.y - cheekPinchGesture.start.y;
      const scale = Math.max(1, Math.hypot(dx, dy) / headRubRadius);
      cheekPinchGesture.offset = { x: dx / scale, y: dy / scale };
      scheduleMotion();
      return;
    }
    if (headRubGesture?.pointerId === event.pointerId) {
      if ((event.buttons & 1) === 0) {
        if (stopHeadRub()) scheduleMotion();
        return;
      }
      if (!canvas.hasPointerCapture(event.pointerId)) canvas.setPointerCapture(event.pointerId);
      const point = scenePoint(event);
      const dx = point.x - headRubGesture.start.x;
      const dy = point.y - headRubGesture.start.y;
      // 保留鼠标移动方向，限制拖出头部后颈部的摆幅。
      const scale = Math.max(1, Math.hypot(dx, dy) / headRubRadius);
      headRubGesture.offset = { x: dx / scale, y: dy / scale };
      scheduleMotion();
      return;
    }
    if (pendingKeyTap?.pointerId === event.pointerId) {
      if ((event.buttons & 1) === 0) {
        finishKeyTap(false);
      } else if (movedPastTap(event, pendingKeyTap.start)) {
        finishKeyTap(false);
        startPetDragging();
      }
      return;
    }
    if (!petWindow && event.target === canvas) {
      const hovered = scenePoint(event);
      canvas.classList.toggle('head-rub-hover', isOnHead(hovered) || isOnCheek(hovered));
    }
    if (nativeMouse) return;
    const next = { x: event.clientX, y: event.clientY };
    if (pointer && next.x === pointer.x && next.y === pointer.y) return;
    moveMouse(pointer ? next.x - pointer.x : 0, pointer ? next.y - pointer.y : 0);
    pointer = next;
  });

  document.documentElement.addEventListener('pointerleave', (event) => {
    attentionPoint = null;
    if (event.pointerType !== 'mouse') return;
    recordActivity();
    if (nativeMouse || !pointer) return;
    resetPointer();
    scheduleMotion();
  });

  function scenePoint(event: PointerEvent): MousePosition {
    const box = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - box.left) * scene.width / box.width,
      y: (event.clientY - box.top) * scene.height / box.height,
    };
  }

  function hitTestHead(path: Path2D | undefined, point: MousePosition): boolean {
    if (!headHitArea || !path) return false;
    ctx.save();
    ctx.setTransform(headHitArea.transform);
    const hit = ctx.isPointInPath(path, point.x * canvas.width / scene.width, point.y * canvas.height / scene.height);
    ctx.restore();
    return hit;
  }

  function isOnHead(point: MousePosition): boolean {
    return hitTestHead(headHitArea?.path, point);
  }

  function isOnCheek(point: MousePosition): boolean {
    return hitTestHead(headHitArea?.cheek, point);
  }

  function stopHeadRub(): boolean {
    if (!headRubGesture) return false;
    const { pointerId } = headRubGesture;
    headRubGesture = null;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    canvas.classList.remove('head-rubbing');
    status.textContent = '';
    return true;
  }

  function stopCheekPinch(immediate = false): boolean {
    const hadGesture = cheekPinchGesture !== null;
    if (cheekPinchGesture) {
      const { pointerId } = cheekPinchGesture;
      cheekPinchGesture = null;
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
      canvas.classList.remove('head-rubbing');
      if (status.textContent === `正在捏${character}的脸`) status.textContent = '';
    }
    if (immediate) {
      const wasActive = cheekPinch.amount > 0;
      cheekPinch.x = 0;
      cheekPinch.y = 0;
      cheekPinch.amount = 0;
      cheekPinch.returning = false;
      if (wasActive || hadGesture) updateSceneLabel();
      return wasActive || hadGesture;
    }
    if (hadGesture) {
      cheekPinch.returning = true;
      updateSceneLabel();
    }
    return hadGesture;
  }

  function movedPastTap(event: MouseEvent, start: MousePosition): boolean {
    return Math.hypot(event.clientX - start.x, event.clientY - start.y) >= petDragThreshold;
  }

  function finishKeyTap(tapped: boolean): void {
    if (!pendingKeyTap) return;
    const { pointerId, key } = pendingKeyTap;
    pendingKeyTap = null;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    if (tapped) {
      const source = `pointer:${pointerId}`;
      hold(source, key);
      release(source);
    }
  }

  if (!petWindow) canvas.addEventListener('pointerleave', () => canvas.classList.remove('head-rub-hover'));

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (event.ctrlKey && navigator.platform.startsWith('Mac')) || exitStartedAt !== null) return;
    if (!inputEnabled || isManualInteractionActive()) {
      if (event.isPrimary) startPetDragging();
      return;
    }
    const point = scenePoint(event);
    const key = fishingFrameVisible || characterSwitch || entranceStartedAt !== null
      ? undefined : keyAtPoint(point.x, point.y, workstation.devicesFacePet, workstation.keyboardLayout);
    if (!key) {
      if (event.isPrimary && event.pointerType === 'mouse' && !activeIdle && !idleExit && isOnCheek(point)) {
        canvas.setPointerCapture(event.pointerId);
        cheekPinchGesture = { pointerId: event.pointerId, start: point, offset: { x: 0, y: 0 } };
        cheekPinch.returning = false;
        resetPointer();
        resetMouseButtons();
        clearMouseClickEffects(80);
        canvas.classList.remove('head-rub-hover');
        canvas.classList.add('head-rubbing');
        status.textContent = `正在捏${character}的脸`;
        updateSceneLabel();
        scheduleMotion();
      } else if (event.isPrimary && event.pointerType === 'mouse' && isOnHead(point)) {
        canvas.setPointerCapture(event.pointerId);
        headRubGesture = { pointerId: event.pointerId, start: point, offset: { x: 0, y: 0 } };
        resetPointer();
        resetMouseButtons();
        clearMouseClickEffects(80);
        canvas.classList.remove('head-rub-hover');
        canvas.classList.add('head-rubbing');
        status.textContent = `正在揉${character}的头`;
        speak('rub');
        scheduleMotion();
      } else if (event.isPrimary) {
        resetMouseButtons();
        clearMouseClickEffects(80);
        startPetDragging();
      }
      return;
    }
    clearMouseClickEffects(80);
    canvas.setPointerCapture(event.pointerId);
    if (petWindow && event.isPrimary && event.pointerType === 'mouse') {
      pendingKeyTap = { pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, key };
    } else {
      hold(`pointer:${event.pointerId}`, key);
    }
  });
  const endPointer = (event: PointerEvent) => {
    if (cheekPinchGesture?.pointerId === event.pointerId && stopCheekPinch()) scheduleMotion();
    if (headRubGesture?.pointerId === event.pointerId && stopHeadRub()) scheduleMotion();
    if (pendingKeyTap?.pointerId === event.pointerId) {
      finishKeyTap(event.type === 'pointerup' && event.button === 0 && !movedPastTap(event, pendingKeyTap.start));
    }
    release(`pointer:${event.pointerId}`);
    if (!nativeMouse && event.pointerType === 'mouse') {
      const button = mouseButtonFromDom(event.button);
      if (button) setMouseButton(button, false);
    }
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  window.addEventListener('pointerdown', (event) => {
    recordActivity();
    if (nativeMouse || event.pointerType !== 'mouse' || !inputEnabled || exitStartedAt !== null || isManualInteractionActive()) return;
    if (event.target instanceof Element && (header.contains(event.target) || event.target.closest('[data-rps-ui]'))) return;
    if (cheekPinchGesture || headRubGesture || pendingKeyTap || inputs.has(`pointer:${event.pointerId}`)) return;
    if (petWindow && event.button === 0 && event.target === canvas) return;
    const button = mouseButtonFromDom(event.button);
    if (!button) return;
    if (button === 'middle' && event.target === canvas) event.preventDefault();
    setMouseButton(button, true);
  });
  window.addEventListener('pointerup', recordActivity);
  window.addEventListener('wheel', recordActivity, { passive: true });
  canvas.addEventListener('lostpointercapture', (event) => {
    const isGesture = cheekPinchGesture?.pointerId === event.pointerId || headRubGesture?.pointerId === event.pointerId || pendingKeyTap?.pointerId === event.pointerId;
    if (!isGesture || (event.buttons & 1) === 0) endPointer(event);
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button !== 0) return;
    if (stopCheekPinch()) scheduleMotion();
    if (stopHeadRub()) scheduleMotion();
    if (pendingKeyTap) finishKeyTap(!movedPastTap(event, pendingKeyTap.start));
  });

  function resetInput(cancelGestures = true, resetNativeMouse = false): void {
    // 失焦清空所有输入来源，防止系统把 keyup 送给其他窗口时留下压住的键。
    inputs.clear();
    motions.clear();
    typingStartedAt = -Infinity;
    lastKeyPressAt = -Infinity;
    clearSweat();
    clearTypingIdle();
    if (cancelGestures) {
      stopCheekPinch();
      stopHeadRub();
      finishKeyTap(false);
    }
    canvas.classList.remove('head-rub-hover');
    if (!nativeMouse || resetNativeMouse) {
      resetPointer();
      resetMouseButtons(true);
    }
    if (headRubGesture || cheekPinchGesture || cheekPinch.amount > 0) {
      scheduleMotion();
    } else {
      if (activeIdle === null) status.textContent = '';
      finishMotion();
    }
  }

  window.addEventListener('blur', () => { attentionPoint = null; resetInput(); });
  // The separate pairing window owns the network connection. The pet only
  // publishes coarse state while that window explicitly requests it.
  window.setInterval(() => {
    const wall = Date.now(), now = performance.now();
    const pairView = readLocal<DesktopPairView | null>(duoKeys.view, null);
    const game = pairView && wall - pairView.at < 8000 ? pairView.rps : null;
    const gameNow = wall + (pairView?.serverOffset ?? 0);
    const notice = pairView?.rpsNotice;
    rpsPanel(game, gameNow, notice && notice.until > wall ? notice.text : '');
    rpsGame = game;
    rpsClockOffset = pairView?.serverOffset ?? 0;
    const previousActivity = sharedActivity;
    sharedActivity = pairView?.peer?.online && wall-pairView.at<8000 ? pairView.together : undefined;
    togetherPanel(sharedActivity,gameNow,pairView?.me.id ?? '');
    if (sharedActivity?.phase==='active') {
      if (gameNow>=sharedActivity.startAt-650 && (activeIdle || pendingSleep)) wakeFromIdle(true);
      if (togetherFrame(sharedActivity,gameNow)) scheduleMotion();
    } else if (previousActivity?.phase==='active') {
      lastActivityAt = lastShortIdleEndedAt = now;
      updateIdleScene();
      scheduleMotion();
    }
    const nextScene = pairView?.peer?.online && wall - pairView.at < 2000 ? pairView.scene : undefined;
    const previousScene = scenePlayback;
    scenePlayback = nextScene && gameNow < nextScene.playAt + interactionDurations[nextScene.kind] ? nextScene : undefined;
    if (scenePlayback) {
      sceneLead = scenePlayback.from === pairView!.me.id;
      selfOnLeft = !!pairView!.selfOnLeft;
      if (gameNow >= scenePlayback.playAt - 650 && (activeIdle || pendingSleep)) wakeFromIdle(true);
      if (gameNow >= scenePlayback.playAt - 300) scheduleMotion();
    } else if (previousScene) {
      lastShortIdleEndedAt = now;
      updateIdleScene();
      scheduleMotion();
    }
    if (rpsInMotion()) scheduleMotion();
    const ownChat = pairView && wall - pairView.at < 8000
      ? pairView.bubbles.find(message => message.from === pairView.me.id && message.expiresAt > wall + pairView.serverOffset) : undefined;
    const hadChat = Boolean(pairedChat.text);
    if (ownChat && ownChat.expiresAt !== pairedChatExpires) {
      pairedChatExpires = ownChat.expiresAt;
      pairedChat.text = ownChat.text;
      pairedChat.startedAt = now;
      pairedChat.until = now + ownChat.expiresAt - wall - pairView!.serverOffset;
    } else if (!ownChat) { pairedChat.until = 0; pairedChat.text = ''; }
    if (!isHidden() && (hadChat || pairedChat.until > now)) render();
    if (pairReaction && now - pairReaction.at >= interactionDurations[pairReaction.kind]) {
      pairReaction = null; lastShortIdleEndedAt = now; scheduleMotion(); updateIdleScene();
    }
    const lease = readLocal(duoKeys.lease, { until: 0 });
    if (lease.until < wall) { pendingPairReaction = null; return; }
    const nudge = readLocal<PartnerReminder | null>(duoKeys.partnerReminder, null);
    if(!nudge && lastPartnerReminder)reminders.acknowledge(lastPartnerReminder);
    if (nudge && isPartnerReminder(nudge.kind) && nudge.id !== lastPartnerReminder && nudge.expiresAt > wall && !isHidden()
      && !document.fullscreenElement && entranceStartedAt === null && exitStartedAt === null) {
      lastPartnerReminder = nudge.id;
      if (!isManualInteractionActive() && !pairReaction && !headRubGesture && !cheekPinchGesture) {
        triggerInteraction(nudge.kind === 'water' ? 'water' : nudge.kind === 'meal' ? 'noodle' : 'stretch');
      }
      status.textContent = reminders.showPartner(nudge);
    }
    const command = presence === 'work' ? readLocal<(DuoInteraction & { at: number }) | null>(duoKeys.command, null) : null;
    if (command && command.id !== lastPairCommand && wall - command.at >= 0 && wall - command.at < 15_000
      && Object.hasOwn(interactionDurations, command.kind)) {
      lastPairCommand = command.id;
      pendingPairReaction = command;
    }
    if (pendingPairReaction && wall - pendingPairReaction.playAt >= 3000) {
      pendingPairReaction = null; updateIdleScene();
    }
    if (pendingPairReaction && wall >= pendingPairReaction.playAt - 1500 && activeIdle) wakeFromIdle(true);
    if (pendingPairReaction && wall >= pendingPairReaction.playAt && !activeIdle && !idleExit && !stickerExit
      && !headRubGesture && !cheekPinchGesture && !characterSwitch && entranceStartedAt === null && exitStartedAt === null && !isHidden()) {
      const command = pendingPairReaction; pendingPairReaction = null;
      if (wall - command.playAt < 3000) {
        if (command.kind === 'pet' || command.kind === 'poke') {
          resetInput(true, true); pairReaction = { kind: command.kind, at: now }; scheduleMotion();
        } else if (isShortIdle(command.kind) || command.kind === 'phone' || command.kind === 'sleep') {
          triggerInteraction(command.kind);
        }
      }
      updateIdleScene();
    }
    const duration = activeIdle && isShortIdle(activeIdle.kind) ? shortIdleActions[activeIdle.kind].durationMs : activeIdle?.manual ? 7000 : 0;
    writeLocal(duoKeys.state, {
      at: wall, screenX: window.screenX,
      hidden: isHidden() || !inputEnabled || !!headRubGesture || !!cheekPinchGesture || !!characterSwitch || entranceStartedAt !== null || exitStartedAt !== null,
      character, mode: presence, modeElapsed: presence === 'work' ? 0 : now - presenceAt, activity: presence === 'work' && inputEnabled && !isHidden() ? (wall < pairTypingUntil ? 'typing' : wall < pairMouseUntil ? 'mouse' : 'idle') : 'idle',
      typingCount: pairTypingCount, typingAt: pairTypingAt,
      action: activeIdle?.kind ?? null, elapsed: activeIdle ? now - activeIdle.startedAt : 0,
      busyFor: activeIdle ? Math.max(0, duration - (now - activeIdle.startedAt)) + 500 : idleExit || stickerExit ? 1340 : 0,
    });
  }, 250);
  if (petWindow) {
    void petWindow.listen<boolean>('pet-input-enabled', ({ payload }) => {
      if (inputEnabled === payload) return;
      inputEnabled = payload;
      if (!inputEnabled) {
        window.clearTimeout(lifeTimer);
        lifeTimer = undefined;
      } else scheduleLifeTick();
      resetInput(true, true);
      clearKeyProjections();
      clearMouseClickEffects();
    });
    void petWindow.listen<PetPreferences>('pet-preferences', ({ payload }) => {
      setBaseOpacity(payload.opacity);
      if (workstation.devicesFacePet !== payload.devicesFacePet) {
        workstation.devicesFacePet = payload.devicesFacePet;
        const home = mouseHomeFor(workstation.keyboardLayout);
        mouse.x = 2 * home.x - mouse.x;
        mouse.y = 2 * home.y - mouse.y;
        finishKeyTap(false);
        clearKeyProjections();
        clearMouseClickEffects();
        if (left.target === 'mouse') left.from = null;
        else updateHand(left, null, 0);
        updateHand(right, null, 0);
        clearTypingIdle();
        scheduleMotion();
      }
      if (isKeyboardLayout(payload.keyboardLayout)) {
        setKeyboardLayout(payload.keyboardLayout);
      }
      setProjectionEnabled(payload.keyProjection);
      selectCharacter(payload.character);
    });
    void petWindow.listen<PassThroughCursor | null>('pet-pass-through-cursor', ({ payload }) => {
      passThroughCursor = payload;
      syncPassThroughHover(true);
    });
    void petWindow.listen<boolean>('pet-visible', ({ payload }) => {
      if (windowVisible === payload) return;
      windowVisible = payload;
      syncVisibility();
    });
    void petWindow.listen<InputTotals>('pet-input-totals', ({ payload }) => recordDailyInput(payload));
    void petWindow.listen<PetAction>('pet-input', ({ payload }) => {
      if (payload.kind === 'reset') nativeMouse = false;
      if (!inputEnabled || isHidden() || exitStartedAt !== null) return;
      if (payload.kind !== 'reset') recordActivity();
      if (isManualInteractionActive()) return;
      if (payload.kind === 'mouse') {
        nativeMouse = true;
        moveMouse(payload.dx, payload.dy);
      } else if (payload.kind === 'mouseButton') {
        nativeMouse = true;
        setMouseButton(payload.button, payload.down);
      } else if (payload.kind === 'reset') {
        resetInput(true, true);
      } else if (payload.kind === 'key' || payload.kind === 'backgroundKey') {
        // A transparent WebView can report stale focus on macOS. Native events
        // are authoritative; share DOM key identity to avoid duplicate holds.
        const source = `key:${payload.code}`;
        if (!payload.down) {
          // 松开前可能已经把焦点切回桌宠。
          release(source);
        } else {
          const key = keyForCode(payload.code, workstation.keyboardLayout);
          if (key) hold(source, key, true);
        }
      }
    });
    void petWindow.listen<string>('pet-interact', ({ payload }) => {
      if (payload === 'toggleChatter') { setChatterEnabled(!chatterEnabled); return; }
      if (isShortIdle(payload)) triggerInteraction(payload);
    });
    void petWindow.listen('pet-exit', () => {
      if (exitStartedAt !== null) return;
      windowVisible = true;
      endEntrance();
      wakeFromIdle(true);
      stopCheekPinch(true);
      resetInput(true, true);
      clearKeyProjections();
      clearMouseClickEffects();
      exitStartedAt = performance.now();
      syncPassThroughHover();
      updateSceneLabel();
      scheduleMotion();
    });
    window.addEventListener('focus', () => resetInput(false));
  }
  function syncVisibility(): void {
    if (isHidden()) {
      chatter.until = 0;
      attentionPoint = null;
      Object.assign(attention, newAttention());
      window.clearTimeout(lifeTimer);
      lifeTimer = undefined;
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
      previousTime = 0;
      window.clearTimeout(idleTimer);
      idleTimer = undefined;
      idleTimerAt = Infinity;
      window.clearTimeout(nativeFrameTimer);
      nativeFrameTimer = undefined;
      nativeFrameDirty = false;
      endEntrance();
      stopCheekPinch(true);
      resetInput(true, true);
      clearKeyProjections();
      clearMouseClickEffects();
      stickerExit = null;
      releaseExitBuffer();
      return;
    }
    render();
    updateIdleScene();
    scheduleLifeTick();
    if (characterSwitch || idleExit || stickerExit || pendingSleep || exitStartedAt !== null) scheduleMotion();
  }
  document.addEventListener('visibilitychange', syncVisibility);
  new ResizeObserver(resizeCanvas).observe(canvas);
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('pet-appearance',()=>{clearKeyProjections();render();});
  redrawWhenExitLoads(render);
  preloadStickers();
  updateSceneLabel();
  resizeCanvas();
  if (entranceStartedAt !== null) scheduleMotion();
  updateIdleScene();
  scheduleLifeTick();
  const snoozeReminder = startCompanion(
    () => !isHidden() && !document.fullscreenElement && entranceStartedAt === null && exitStartedAt === null && !reminders.expanded,
    (kind, settings, test) => {
      testReminders.set(kind, test);
      if (!isManualInteractionActive() && !pairReaction && !headRubGesture && !cheekPinchGesture) {
        triggerInteraction(kind === 'water' ? 'water' : 'stretch');
      }
      status.textContent = reminders.show(kind, settings.offTime);
    },
  );
}
