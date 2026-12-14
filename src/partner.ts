import './partner.css';
import {mountPoolInvite,poolRequest,subscribePool} from './poolState';
import { showPetSpeech } from './petSpeech';
import type { RpsCommand } from './rpsGame';
import { rpsFrame } from './rpsMotion';
import {drawDuoMember} from './duoRenderer';
import {preloadStickers} from './stickerPlayer';
import {localRequestId,readLocal,writeLocal} from './companion';
import {duoKeys,type DesktopPairView,type InteractionKind,type DesktopPairRequest} from './duoTypes';
import {isPartnerReminder,normalizePresence,presenceLabels,type PartnerReminderKind} from './presence';
import {tauri,petDragThreshold,startPetDragging,type PetPreferences,type PetSettings} from './desktopApi';

const canvas=document.querySelector<HTMLCanvasElement>('#partner-scene')!;
const ctx=canvas.getContext('2d')!;
const label=document.querySelector<HTMLElement>('#partner-label')!;
const bubble=document.querySelector<HTMLElement>('#partner-chat')!;
let view:DesktopPairView|null=null,lastFrame=0,keyProjection=false;
const reminderPanel = document.querySelector<HTMLElement>('#partner-reminders')!;
const reminderTrigger = document.querySelector<HTMLButtonElement>('#open-reminders')!;
let shortcutStatus='',shortcutUntil=0;
const gameTrigger=document.querySelector<HTMLButtonElement>('#partner-games')!;
const gameList=document.querySelector<HTMLElement>('#partner-game-list')!;
const tools=document.querySelector<HTMLElement>('#partner-tools')!;
function showPanel(panel?: HTMLElement){
  tools.hidden=!!panel;
  for(const [menu,trigger] of [[gameList,gameTrigger],[reminderPanel,reminderTrigger]] as const){
    menu.hidden=panel!==menu;
    trigger.setAttribute('aria-expanded',String(!menu.hidden));
  }
  panel?.querySelector('button')?.focus({preventScroll:true});
}
function backToTools(){
  const trigger=gameList.hidden?reminderTrigger:gameTrigger;
  showPanel();
  trigger.focus({preventScroll:true});
}
gameTrigger.onclick=()=>showPanel(gameList);
reminderTrigger.onclick=()=>showPanel(reminderPanel);
document.querySelectorAll('[data-back]').forEach(button=>button.addEventListener('click',backToTools));
const showPool=mountPoolInvite(document.querySelector<HTMLElement>('#partner-pool')!,poolRequest);
subscribePool(state=>showPool(state.game));
document.querySelector<HTMLButtonElement>('#partner-pool-launch')!.onclick=()=>{
  backToTools();
  const peer=view?.peer;
  if(!peer?.online||Date.now()-view!.at>8000)shortcutStatus='伙伴尚未在线';
  else if(!view?.poolSupported||peer.poolVersion!==1)shortcutStatus='双方和配对服务更新后可玩';
  else if(!peer.acceptInteractions)shortcutStatus='伙伴开启了免打扰';
  else {poolRequest({op:'invite'});return;}
  shortcutUntil=Date.now()+3000;
};
document.querySelector<HTMLButtonElement>('#partner-rps')!.onclick=()=>{
  backToTools();
  const peer=view?.peer;
  if(!peer?.online || Date.now()-view!.at>8000)shortcutStatus='伙伴尚未在线';
  else if(!view?.rpsSupported || peer.rpsVersion!==1)shortcutStatus='双方和配对服务更新后可玩';
  else if(!peer.acceptInteractions)shortcutStatus='伙伴开启了免打扰';
  else if(view.rps && view.rps.phase!=='done')shortcutStatus='已有一局在进行';
  else {queueRequest({rps:{op:'invite'}});shortcutStatus='正在邀请伙伴';}
  shortcutUntil=Date.now()+3000;
};
reminderPanel.addEventListener('click',event=>{
  const kind=(event.target as HTMLElement).closest('button')?.dataset.remind;
  if(!isPartnerReminder(kind))return;
  backToTools();
  const peer=view?.peer;
  if(!peer?.online || Date.now()-view!.at>8000)shortcutStatus='伙伴尚未在线';
  else if(!view?.reminderSupported || peer.reminderVersion!==1)shortcutStatus='双方和配对服务更新后可用';
  else if(!peer.acceptInteractions)shortcutStatus='伙伴开启了免打扰';
  else { queueRequest({reminder:kind});return; }
  shortcutUntil=Date.now()+4000;
});
document.addEventListener('pointerdown',event=>{
  if(event.target instanceof Element && !event.target.closest('nav'))showPanel();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && tools.hidden)backToTools();
});
function queueRequest(request: {kind:InteractionKind} | {reminder:PartnerReminderKind} | {rps:RpsCommand}){
  writeLocal(duoKeys.request,{id:localRequestId(),at:Date.now(),...request} satisfies DesktopPairRequest);
}
function refresh(){
  if(readLocal<number|null>(duoKeys.partnerX,null)!==window.screenX)writeLocal(duoKeys.partnerX,window.screenX);
  view=readLocal<DesktopPairView|null>(duoKeys.view,null);
  const count=view?.peer ? view.unread||0 : 0,control=document.querySelector<HTMLButtonElement>('#open-chat')!;
  control.dataset.count=count>99?'99+':String(count);
  control.title=count?`${count} 条未读消息`:'打开聊天';
  control.setAttribute('aria-label',count?`${count} 条未读消息，打开聊天`:'打开聊天');
  document.body.classList.toggle('has-unread',count>0);
}
window.addEventListener('storage',e=>{if(e.key===duoKeys.view)refresh();});
window.setInterval(refresh,500);refresh();preloadStickers();
function sendInteraction(kind:InteractionKind){
  if(!view?.peer?.online || Date.now()-view.at>8000){label.textContent='小伙伴离线了';return;}
  queueRequest({kind});
}
function openChat(){void tauri?.core.invoke('open_duo_window',{mode:'chat'});}
if(tauri){
  const appearance=(preferences:PetPreferences)=>{
    document.body.style.opacity=String(preferences.opacity/100);
    keyProjection=preferences.keyProjection;
  };
  void tauri.core.invoke<PetSettings>('get_pet_settings').then(settings=>appearance(settings.preferences));
  void tauri.window.getCurrentWindow().listen<PetPreferences>('pet-preferences',({payload})=>appearance(payload));
}
document.querySelector('#open-chat')!.addEventListener('click',openChat);
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-kind]'))button.addEventListener('click',()=>sendInteraction(button.dataset.kind as InteractionKind));
canvas.addEventListener('contextmenu',e=>{e.preventDefault();openChat();});
canvas.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();sendInteraction('pet');}});
let tap:{id:number;x:number;y:number}|null=null;
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0 || !e.isPrimary || (e.ctrlKey && navigator.platform.startsWith('Mac')))return;
  tap={id:e.pointerId,x:e.clientX,y:e.clientY};
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove',e=>{
  if(tap?.id!==e.pointerId || Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<petDragThreshold)return;
  tap=null;
  // Start the same native drag as the main pet once. Mouse movement no longer crosses IPC.
  startPetDragging();
});
canvas.addEventListener('pointerup',e=>{
  if(tap?.id!==e.pointerId)return;
  const clicked=Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<petDragThreshold;
  tap=null;
  if(clicked)sendInteraction('pet');
});
canvas.addEventListener('lostpointercapture',()=>{tap=null;});
window.addEventListener('blur',()=>{tap=null;});
function frame(time:number){
  requestAnimationFrame(frame);if(time-lastFrame<33 || document.hidden)return;lastFrame=time;
  const peer=view?.peer;
  if(!peer){ctx.clearRect(0,0,canvas.width,canvas.height);label.textContent='等待配对';showPetSpeech(bubble);return;}
  const now=Date.now()+view!.serverOffset,online=peer.online && Date.now()-view!.at<8000;
  const message=view!.bubbles.find(x=>x.from===peer.id && x.expiresAt>now);
  ctx.globalAlpha=online?1:0.5;
  drawDuoMember(ctx,{...peer,online},now,view!.reactions.find(x=>x.target===peer.id),{
    together:view?.together,scene:view?.scene,dir:view?.selfOnLeft?-1:1,showThought:!message,keyProjection,rps:rpsFrame(view?.rps,now,'other'),
  });ctx.globalAlpha=1;
  const result=view?.reminderStatus;
  const caption=shortcutUntil>Date.now()?shortcutStatus:result && result.until>Date.now()?result.text
    : `${peer.name} · ${online?presenceLabels[normalizePresence(peer.state.mode)]:'离线'}`;
  if(label.textContent!==caption)label.textContent=caption;
  showPetSpeech(bubble, message?.text);
}
requestAnimationFrame(frame);
