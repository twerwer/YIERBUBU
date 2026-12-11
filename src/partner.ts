import './partner.css';
import {drawDuoMember} from './duoRenderer';
import {preloadStickers} from './stickerPlayer';
import {readLocal,writeLocal} from './companion';
import {duoKeys,type DesktopPairView,type InteractionKind} from './duoTypes';
import {tauri,petDragThreshold,startPetDragging,type PetPreferences,type PetSettings} from './desktopApi';

const canvas=document.querySelector<HTMLCanvasElement>('#partner-scene')!;
const ctx=canvas.getContext('2d')!;
const label=document.querySelector<HTMLElement>('#partner-label')!;
const bubble=document.querySelector<HTMLElement>('#partner-chat')!;
let view:DesktopPairView|null=null,lastFrame=0,keyProjection=false;
function refresh(){
  view=readLocal<DesktopPairView|null>(duoKeys.view,null);
  const count=view?.peer ? view.unread||0 : 0,control=document.querySelector<HTMLButtonElement>('#open-chat')!;
  control.textContent=count?`新消息 ${count>99?'99+':count}`:'聊天';
  control.setAttribute('aria-label',count?`${count} 条未读消息，打开聊天`:'打开聊天');
  document.body.classList.toggle('has-unread',count>0);
}
window.addEventListener('storage',e=>{if(e.key===duoKeys.view)refresh();});
window.setInterval(refresh,500);refresh();preloadStickers();
function sendInteraction(kind:InteractionKind){
  if(!view?.peer?.online || Date.now()-view.at>8000){label.textContent='小伙伴离线了';return;}
  writeLocal(duoKeys.request,{id:`${Date.now()}-${Math.random()}`,kind,at:Date.now()});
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
  if(!peer){ctx.clearRect(0,0,canvas.width,canvas.height);label.textContent='等待配对';bubble.hidden=true;return;}
  const now=Date.now()+view!.serverOffset,online=peer.online && Date.now()-view!.at<8000;
  const message=view!.bubbles.find(x=>x.from===peer.id && x.expiresAt>now);
  ctx.globalAlpha=online?1:0.5;
  drawDuoMember(ctx,{...peer,online},now,view!.reactions.find(x=>x.target===peer.id),{showThought:!message,keyProjection});ctx.globalAlpha=1;
  const caption=`${peer.name} · ${online?'在线':'离线'}`;
  if(label.textContent!==caption)label.textContent=caption;
  bubble.hidden=!message;
  if(bubble.textContent!==(message?.text??''))bubble.textContent=message?.text??'';
}
requestAnimationFrame(frame);
