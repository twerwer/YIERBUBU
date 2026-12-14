import './preview.css';
import { previewActions, recoveryMs, renderPreview } from './previewRenderer';
import { advancePreview, seekTime } from './previewPlayback';
import { preloadStickers } from './stickerPlayer';
import { redrawWhenExitLoads } from './exit';
import type { Character } from './bearScene';

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const actionSelect=get<HTMLSelectElement>('action'), character=get<HTMLSelectElement>('character');
const speed=get<HTMLSelectElement>('speed'), compare=get<HTMLInputElement>('compare'), loop=get<HTMLInputElement>('loop'), grid=get<HTMLInputElement>('grid');
const timeline=get<HTMLInputElement>('timeline'), input=get<HTMLInputElement>('time-input'), play=get<HTMLButtonElement>('play');
const status=get('preview-status'), recover=get<HTMLButtonElement>('recover'), normal=get<HTMLButtonElement>('normal');
const canvases = { 一二:get<HTMLCanvasElement>('canvas-yier'), 布布:get<HTMLCanvasElement>('canvas-bubu') };
const previewParams=new URLSearchParams(location.search);
let action=previewActions.find(item=>item.id===previewParams.get('action'))??previewActions.find(item=>item.id==='water')!;
let time=previewParams.has('time')?seekTime(Number(previewParams.get('time')),action.coreMs):1800, interruptedAt:number|null=null;
let playing=false, raf:number|undefined, previous:number|null=null, waitingForAssets=false;

for(const group of new Set(previewActions.map(item=>item.group))) {
  const options=document.createElement('optgroup'); options.label=group;
  for(const item of previewActions.filter(item=>item.group===group)) {
    const option=document.createElement('option'); option.value=item.id;option.textContent=item.label;options.append(option);
  }
  actionSelect.append(options);
}
actionSelect.value=action.id;
function characters(): Character[] { return compare.checked ? ['一二','布布'] : [character.value as Character]; }
function duration(): number {
  const recovery=Math.max(...characters().map(c=>recoveryMs(action,c,interruptedAt ?? action.coreMs)));
  return interruptedAt === null ? action.coreMs+recovery : recovery;
}
function draw() {
  const visible=characters();
  get('figure-yier').hidden=!visible.includes('一二');get('figure-bubu').hidden=!visible.includes('布布');
  document.querySelector('.stages')!.classList.toggle('single',!compare.checked);
  waitingForAssets=false;
  for(const c of visible) {
    const message=renderPreview(canvases[c].getContext('2d')!,action,c,time,interruptedAt,grid.checked);
    get(c==='一二'?'message-yier':'message-bubu').textContent=message;
    waitingForAssets ||= message.includes('加载中');
    canvases[c].setAttribute('aria-label',`${c} · ${action.label} · ${Math.round(time)} 毫秒`);
  }
  const total=duration();
  timeline.max=input.max=String(total);timeline.value=String(Math.round(time));
  timeline.setAttribute('aria-valuetext',`${Math.round(time)} 毫秒，共 ${Math.round(total)} 毫秒`);
  if(document.activeElement!==input) input.value=String(Math.round(time));
  get('time-label').textContent=`${(time/1000).toFixed(3)} / ${(total/1000).toFixed(3)} 秒`;
  get('phase').textContent=interruptedAt!==null?'测试收回':time>=action.coreMs?'自然收回':'完整动作';
  recover.disabled=interruptedAt!==null || time>=action.coreMs || !(action.desk || action.sticker || action.id==='fishing');
  normal.hidden=interruptedAt===null;
  play.textContent=playing?'暂停':'播放';play.setAttribute('aria-pressed',String(playing));
}
function stop() { playing=false; previous=null;if(raf!==undefined)cancelAnimationFrame(raf);raf=undefined; }
function frame(now:number) {
  raf=undefined;
  if(!playing || document.hidden) return;
  const delta=previous===null?0:now-previous;previous=now;
  const result=advancePreview(time,delta,duration(),Number(speed.value),loop.checked);
  time=result.time;if(result.ended)stop();draw();
  if(playing)raf=requestAnimationFrame(frame);
}
function start() { if(time>=duration())time=0;playing=true;previous=null;if(raf===undefined)raf=requestAnimationFrame(frame);draw(); }
function seek(value:number) { stop();time=seekTime(value,duration());draw(); }
function toggle() { if(playing){stop();draw();}else start(); }
play.addEventListener('click',toggle);
get('restart').addEventListener('click',()=>{stop();interruptedAt=null;time=0;start();});
get('previous').addEventListener('click',()=>seek(time-action.frameMs));
get('next').addEventListener('click',()=>seek(time+action.frameMs));
timeline.addEventListener('input',()=>seek(Number(timeline.value)));
get('seek').addEventListener('click',()=>seek(input.valueAsNumber));
actionSelect.addEventListener('change',()=>{stop();action=previewActions.find(item=>item.id===actionSelect.value)!;interruptedAt=null;time=0;status.textContent='';draw();});
for(const control of [compare,character,grid])control.addEventListener('change',()=>{time=seekTime(time,duration());draw();});
speed.addEventListener('change',()=>{previous=null;});
recover.addEventListener('click',()=>{stop();interruptedAt=time;time=0;start();});
normal.addEventListener('click',()=>{stop();time=interruptedAt??0;interruptedAt=null;draw();});
get('export').addEventListener('click',()=>{
  stop();draw();
  const visible=characters(), output=document.createElement('canvas');
  output.width=1200*visible.length;output.height=1050;
  const ctx=output.getContext('2d')!;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,output.width,output.height);
  visible.forEach((c,i)=>{ctx.drawImage(canvases[c],i*1200,50);ctx.fillStyle='#583a2e';ctx.font='24px sans-serif';ctx.fillText(`${c} · ${action.label} · ${Math.round(time)}ms${interruptedAt!==null?' · 收回测试':''}`,i*1200+20,33);});
  output.toBlob(blob=>{
    if(!blob){status.textContent='保存失败，请重试。';return;}
    const url=URL.createObjectURL(blob), link=document.createElement('a');
    link.href=url;link.download=`YIERBUBU-${action.id}-${Math.round(time)}ms.png`;link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent='已导出当前画面。';
  });
});
document.addEventListener('keydown',e=>{
  if(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLButtonElement) return;
  if(e.code==='Space'){e.preventDefault();toggle();}
  if(e.key==='ArrowLeft'){e.preventDefault();seek(time-action.frameMs);}
  if(e.key==='ArrowRight'){e.preventDefault();seek(time+action.frameMs);}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();draw();}});
redrawWhenExitLoads(draw);
preloadStickers();draw();
if(previewParams.get('play')==='1')start();
// Refresh paused frames only while an asynchronous atlas is still loading.
window.setInterval(()=>{if(!document.hidden && !playing && waitingForAssets)draw();},250);
