import { drawBearScene, drawSceneChair, type Character, type Workstation } from './bearScene';
import { deskIdlePoseAt, deskIdleExitPoseAt, teaDurationMs, bobaDurationMs, type DeskIdlePose } from './idleActions';
import { gestureDurations } from './gestureMotion';
import { drawStretchFrame } from './stretch';
import { stretchChairMotion, stretchDurationMs } from './stretchMotion';
import { drawMakeupFrame } from './makeup';
import { makeupDurationMs } from './makeupMotion';
import { whistleDurationMs } from './whistle';
import { nosePickDurationMs } from './nosePick';
import { noodleDurationMs } from './noodle';
import { drumstickDurationMs } from './drumstick';
import { drawFishingFrame, fishingEntryFrame, fishingFrameMs } from './fishing';
import { fishingChairMotion, fishingEnterMs, fishingHandoff } from './fishingChairMotion';
import { drawEntrance, entranceMs } from './entrance';
import { drawExit, exitMs } from './exit';
import { drawCharacterSwitch, characterSwitchMs, switchSpritesReady } from './characterSwitch';
import { lifePoseAt } from './lifeMotion';
import { smoothStep } from './drawUtils';
import { mouseHomeFor } from './mouse';
import { keyboardCenterX } from './keyboard';
import { stickerSpecs, stickerDurationMs, stickerPoseAt, stickerExitPoseAt, type StickerSpec } from './stickerMotion';
import { drawThoughtScene } from './thought';
import { rpsChoices, type RpsChoice } from './rpsGame';
import { rpsMotionMs, rpsPoseAt, type RpsOutcome } from './rpsMotion';
import {isScene,partnerActions,type SceneKind} from './duoTypes';
import {drawSceneRole} from './sceneRenderer';

export interface PreviewAction {
  id: string; label: string; group: string; coreMs: number; frameMs: number;
  rps?: RpsChoice;
  scene?: SceneKind;
  rpsOutcome?: RpsOutcome;
  desk?: DeskIdlePose['kind']; owner?: Character; sticker?: StickerSpec;
}
const desk = (id: DeskIdlePose['kind'], label: string, coreMs: number, owner?: Character): PreviewAction => ({id,label,coreMs,owner,desk:id,frameMs:1000/30,group:'工位动作'});
export const previewActions: PreviewAction[] = [
  ...Object.keys(partnerActions).filter(isScene).map(scene=>({
    id:scene,scene,label:partnerActions[scene].label,group:'双人小剧场',coreMs:partnerActions[scene].ms,frameMs:1000/30,
  })),
  {id:'life',label:'默认小动作',group:'默认与出入场',coreMs:36000,frameMs:50},
  {id:'entrance',label:'出场',group:'默认与出入场',coreMs:entranceMs,frameMs:1000/30},
  {id:'exit',label:'蹬桌下班',group:'默认与出入场',coreMs:exitMs,frameMs:1000/30},
  {id:'switch',label:'角色交班',group:'默认与出入场',coreMs:characterSwitchMs,frameMs:1000/30},
  ...Object.entries(gestureDurations).map(([id,duration]) => desk(id as DeskIdlePose['kind'], ({wave:'挥手',heart:'双手比心',dance:'开心摇摆',yawn:'打哈欠',water:'喝水',think:'托腮'} as Record<string,string>)[id],duration)),
  ...(Object.entries(rpsChoices) as [RpsChoice, {label:string}][]).map(([rps,{label}])=>({
    id:'rps-'+rps,label:'猜拳 · '+label,group:'双人游戏',coreMs:rpsMotionMs,frameMs:1000/30,rps,
  })),
  ...([{rps:'scissors',rpsOutcome:'win',label:'获胜庆祝'},{rps:'rock',rpsOutcome:'lose',label:'输了也没关系'},{rps:'paper',rpsOutcome:'draw',label:'平局回应'}] as const).map(item=>({
    ...item,id:'rps-'+item.rpsOutcome,label:'猜拳 · '+item.label,group:'双人游戏',coreMs:rpsMotionMs,frameMs:1000/30,
  })),
  desk('tea','喝热茶',teaDurationMs), desk('boba','喝奶茶',bobaDurationMs),
  desk('noodle','吃泡面',noodleDurationMs), desk('drumstick','吃鸡腿',drumstickDurationMs),
  desk('stretch','伸懒腰',stretchDurationMs), desk('whistle','吹口哨',whistleDurationMs),
  desk('makeup','补妆',makeupDurationMs,'一二'), desk('nosePick','抠鼻屎',nosePickDurationMs,'布布'),
  desk('phone','偷偷玩手机',7000), desk('sleep','打瞌睡',7000),
  {id:'fishing',label:'摸鱼',group:'工位动作',coreMs:fishingEnterMs+7500,frameMs:fishingFrameMs},
  ...stickerSpecs.map(spec => ({id:spec.id,label:`回忆 · ${spec.label}`,group:'闲时想象',coreMs:stickerDurationMs(spec),frameMs:spec.frameMs,sticker:spec})),
];

export function recoveryMs(action: PreviewAction, character: Character, fromTime = action.coreMs): number {
  if (action.owner && action.owner !== character) return 0;
  if (action.id === 'fishing') return 1340;
  if (action.sticker) return 260;
  if (!action.desk) return 0;
  const from = deskIdlePoseAt(action.desk, fromTime, character);
  if (!from) return 0;
  for (let time=0;time<=5000;time+=10) if (!deskIdleExitPoseAt(from,time)) return time;
  return 5000;
}

export function renderPreview(ctx: CanvasRenderingContext2D, action: PreviewAction, character: Character, time: number, interruptedAt: number | null, grid: boolean, showThought=true): string {
  ctx.setTransform(2,0,0,2,0,0); ctx.clearRect(0,0,600,500);
  const workstation: Workstation = {pressDepths:new Map(),mouse:mouseHomeFor('87'),devicesFacePet:false,keyboardLayout:'87'};
  const rest = (pose: DeskIdlePose | null = null) => {
    if (pose?.kind === 'stretch') {
      const chair=stretchChairMotion(pose.pose.chairMs);
      if (pose.pose.artwork) drawStretchFrame(ctx,workstation,character,pose.pose.artwork,chair);
      else drawBearScene(ctx,null,null,workstation,character,'left',{x:0,y:0,amount:0},null,chair);
    } else if (pose?.kind === 'makeup') drawMakeupFrame(ctx,workstation,pose.pose);
    else drawBearScene(ctx,null,null,workstation,character,'left',{x:0,y:0,amount:0},null,undefined,1,pose as Exclude<DeskIdlePose,{kind:'stretch'|'makeup'}> | null);
  };
  let message = '';
  const sourceTime = interruptedAt ?? action.coreMs;
  const exiting = interruptedAt !== null || time >= action.coreMs;
  const exitTime = interruptedAt !== null ? time : time-action.coreMs;
  if (action.owner && action.owner !== character) {
    rest(); message=`此动作仅适用于${action.owner}`;
  } else if (action.scene) {
    const lead=character==='一二';
    drawSceneRole(ctx,workstation,character,action.scene,time,lead,lead?1:-1);
    message=lead?'发起方':'回应方';
  } else if (action.rps) {
    const pose = rpsPoseAt(action.rps, time, action.rpsOutcome);
    if (pose) drawBearScene(ctx,null,null,workstation,character,'left',{x:0,y:0,amount:0},null,undefined,1,{kind:'rps',pose});
    else rest();
  } else if (action.sticker) {
    const spec=action.sticker;
    const from=stickerPoseAt(spec, Math.min(sourceTime,action.coreMs-1));
    const pose=exiting ? (from && stickerExitPoseAt(from,exitTime)) : stickerPoseAt(spec,time);
    if (!pose) rest();
    else drawThoughtScene(ctx,workstation,character,spec,pose,showThought);
  } else if (action.desk) {
    const from=deskIdlePoseAt(action.desk,sourceTime,character);
    rest(exiting ? (from && deskIdleExitPoseAt(from,exitTime)) : deskIdlePoseAt(action.desk,time,character));
  } else if (action.id === 'life') {
    drawBearScene(ctx,null,null,workstation,character,'left',{x:0,y:0,amount:0},null,undefined,1,null,false,undefined,0,lifePoseAt(time,5000));
  } else if (action.id === 'entrance') drawEntrance(ctx,time,character,workstation);
  else if (action.id === 'exit') drawExit(ctx,time,character,workstation);
  else if (action.id === 'switch') {
    if (switchSpritesReady()) drawCharacterSwitch(ctx,time,character,character==='一二'?'布布':'一二','left',workstation);
    else {rest();message='交班资源加载中…';}
  } else if (action.id === 'fishing') {
    const elapsed=exiting ? sourceTime : time;
    const amount=Math.min(1,elapsed/fishingEnterMs)*(exiting?Math.max(0,1-exitTime/1340):1);
    if (amount >= fishingHandoff) {
      const entryTime=fishingEntryFrame*fishingFrameMs;
      drawSceneChair(ctx,character,{swivel:1});
      drawFishingFrame(ctx,character,entryTime+62+Math.max(0,elapsed-fishingEnterMs*fishingHandoff),smoothStep((amount-0.82)/0.18));
      if (exiting && amount < Math.min(1,elapsed/fishingEnterMs)) {
        ctx.save();ctx.globalAlpha=smoothStep((Math.min(1,elapsed/fishingEnterMs)-amount)/(Math.min(1,elapsed/fishingEnterMs)-fishingHandoff));
        drawFishingFrame(ctx,character,entryTime,0);ctx.restore();
      }
    } else drawBearScene(ctx,null,null,workstation,character,'left',{x:0,y:0,amount:0},null,fishingChairMotion(amount));
  }
  if (grid) {
    ctx.save(); ctx.strokeStyle='#56879750';ctx.lineWidth=0.5;
    for(let x=0;x<=600;x+=50){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,500);ctx.stroke();}
    for(let y=0;y<=500;y+=50){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(600,y);ctx.stroke();}
    ctx.restore();
  }
  return message;
}
