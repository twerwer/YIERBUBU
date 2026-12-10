import './partner.css';
import {drawDuoMember} from './duoRenderer';
import {preloadStickers} from './stickerPlayer';
import {readLocal,writeLocal} from './companion';
import {duoKeys,type DesktopPairView,type InteractionKind} from './duoTypes';
import {tauri,type PetPreferences,type PetSettings} from './desktopApi';

const canvas=document.querySelector<HTMLCanvasElement>('#partner-scene')!;
const ctx=canvas.getContext('2d')!;
const label=document.querySelector<HTMLElement>('#partner-label')!;
const bubble=document.querySelector<HTMLElement>('#partner-chat')!;
let view:DesktopPairView|null=null,lastFrame=0;
function refresh(){view=readLocal<DesktopPairView|null>(duoKeys.view,null);}
window.addEventListener('storage',e=>{if(e.key===duoKeys.view)refresh();});
window.setInterval(refresh,500);refresh();preloadStickers();
function sendInteraction(kind:InteractionKind){
  if(!view?.peer?.online || Date.now()-view.at>8000){label.textContent='小伙伴离线了';return;}
  writeLocal(duoKeys.request,{id:`${Date.now()}-${Math.random()}`,kind,at:Date.now()});
}
function openChat(){void tauri?.core.invoke('open_duo_window',{mode:'chat'});}
if(tauri){
  const appearance=(preferences:PetPreferences)=>{document.body.style.opacity=String(preferences.opacity/100);};
  void tauri.core.invoke<PetSettings>('get_pet_settings').then(settings=>appearance(settings.preferences));
  void tauri.window.getCurrentWindow().listen<PetPreferences>('pet-preferences',({payload})=>appearance(payload));
}
document.querySelector('#open-chat')!.addEventListener('click',openChat);
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-kind]'))button.addEventListener('click',()=>sendInteraction(button.dataset.kind as InteractionKind));
canvas.addEventListener('contextmenu',e=>{e.preventDefault();openChat();});
canvas.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();sendInteraction('pet');}});
let pointer:{id:number;x:number;y:number;lastX:number;lastY:number;dragging:boolean}|null=null;
let movement=Promise.resolve();
function movePointer(e:PointerEvent){
  if(!pointer || pointer.id!==e.pointerId)return;
  if(!pointer.dragging && Math.hypot(e.screenX-pointer.x,e.screenY-pointer.y)<=5)return;
  pointer.dragging=true;
  const dx=e.screenX-pointer.lastX,dy=e.screenY-pointer.lastY;
  pointer.lastX=e.screenX;pointer.lastY=e.screenY;
  // Queue deltas so quick drags still move after the mouse button is released.
  // Screen coordinates stay stable while the window itself is moving.
  if(dx || dy)movement=movement.then(async()=>{await tauri?.core.invoke('move_partner_window',{dx,dy});}).catch(()=>{label.textContent='拖动失败，请重启开发程序';});
}
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  pointer={id:e.pointerId,x:e.screenX,y:e.screenY,lastX:e.screenX,lastY:e.screenY,dragging:false};
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove',movePointer);
canvas.addEventListener('pointerup',e=>{
  if(pointer?.id!==e.pointerId)return;
  movePointer(e);
  if(!pointer.dragging)sendInteraction('pet');
  pointer=null;
  if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
});
canvas.addEventListener('pointercancel',()=>{pointer=null;});
window.addEventListener('blur',()=>{pointer=null;});
function frame(time:number){
  requestAnimationFrame(frame);if(time-lastFrame<33 || document.hidden)return;lastFrame=time;
  const peer=view?.peer;
  if(!peer){ctx.clearRect(0,0,canvas.width,canvas.height);label.textContent='等待配对';bubble.hidden=true;return;}
  const now=Date.now()+view!.serverOffset,online=peer.online && Date.now()-view!.at<8000;
  const message=view!.bubbles.find(x=>x.from===peer.id && x.expiresAt>now);
  ctx.globalAlpha=online?1:0.5;
  drawDuoMember(ctx,{...peer,online},now,view!.reactions.find(x=>x.target===peer.id),!message);ctx.globalAlpha=1;
  const caption=`${peer.name} · ${online?'在线':'离线'}`;
  if(label.textContent!==caption)label.textContent=caption;
  bubble.hidden=!message;
  if(bubble.textContent!==(message?.text??''))bubble.textContent=message?.text??'';
}
requestAnimationFrame(frame);
