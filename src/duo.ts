import './duo.css';
import {drawDuoMember} from './duoRenderer';
import {previewActions,recoveryMs} from './previewRenderer';
import {preloadStickers} from './stickerPlayer';
import {tauri,type PetPreferences,type PetSettings} from './desktopApi';
import {readLocal,writeLocal} from './companion';
import {duoKeys,interactionDurations,type Activity,type DuoMember,type DuoInteraction,type InteractionKind,type DesktopDuoState,type DesktopPairView} from './duoTypes';

const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const button=(id:string)=>el<HTMLButtonElement>(id);
const input=(id:string)=>el<HTMLInputElement>(id);
const select=(id:string)=>el<HTMLSelectElement>(id);
const endpoint=input('endpoint'), nickname=input('nickname'), character=select('character');
const share=input('share'), receive=input('receive'), desktop=input('desktop');
const selfCanvas=el<HTMLCanvasElement>('self-canvas'),peerCanvas=el<HTMLCanvasElement>('peer-canvas');
const selfCtx=selfCanvas.getContext('2d')!,peerCtx=peerCanvas.getContext('2d')!;
const freshState=()=>({activity:'idle' as Activity,action:null as string|null,startedAt:0,busyUntil:0});
let me:DuoMember={id:'local',name:'你',character:'一二',online:false,acceptInteractions:true,state:freshState()};
let peer:DuoMember|null=null, reactions=new Map<string,DuoInteraction>();
let socket:WebSocket|null=null, stopped=true, retry:number|undefined, room=false, waiting=false;
let serverOffset=0, profileReady=false, localActivity:Activity='idle', activityUntil=0;
let localAction:{id:string;startedAt:number}|null=null, desktopSource:DesktopDuoState|null=null;
let lastState='',lastPublish=0,lastFrame=0,lastInteractionAt=0;
let pendingRoomAction:Record<string,unknown>|null=null;
const compactPanel=!!tauri || new URLSearchParams(location.search).has('panel');
function showPanel(mode:'room'|'chat',resize=false){
  document.body.dataset.panel=mode;
  for(const tab of document.querySelectorAll<HTMLButtonElement>('[data-panel-tab]'))tab.setAttribute('aria-pressed',String(tab.dataset.panelTab===mode));
  if(mode==='chat')chatText.focus();
  if(resize && tauri)void tauri.core.invoke('open_duo_window',{mode});
}
let partnerVisible=false,partnerWindowPending=false,lastDesktopRequest='',partnerRetryAt=0;
function syncDesktopPair(){
  if(!tauri)return;
  const visible=room && !!peer;
  writeLocal(duoKeys.view,{at:Date.now(),me,peer:visible?peer:null,serverOffset,reactions:[...reactions.values()],bubbles:[...chatBubbles].map(([from,message])=>({from,...message}))} satisfies DesktopPairView);
  if(visible!==partnerVisible && !partnerWindowPending && Date.now()>=partnerRetryAt){
    partnerWindowPending=true;
    void tauri.core.invoke('set_partner_visible',{visible}).then(()=>{partnerVisible=visible;}).catch(()=>{
      partnerRetryAt=Date.now()+5000;
      status('请重启更新后的开发程序，以显示桌面伙伴');
    }).finally(()=>{partnerWindowPending=false;});
  }
  const request=readLocal<{id:string;kind:InteractionKind;at:number}|null>(duoKeys.request,null);
  if(request && request.id!==lastDesktopRequest){
    lastDesktopRequest=request.id;
    if(Date.now()-request.at>=0 && Date.now()-request.at<2000 && Object.hasOwn(interactionDurations,request.kind)){
      select('interaction').value=request.kind;interact();
    }
  }
}
const chatText=el<HTMLTextAreaElement>('chat-text');
let chatAfter=0, pendingChat:{text:string;draft:string}|null=null;
const chatBubbles=new Map<string,{text:string;expiresAt:number}>();
function clearChat(){chatBubbles.clear();el('self-bubble').hidden=true;el('peer-bubble').hidden=true;pendingChat=null;chatAfter=0;}
function updateBubbles(){
  const now=serverNow();
  for(const [id,message] of chatBubbles)if(now>=message.expiresAt)chatBubbles.delete(id);
  for(const [side,id] of [['self',me.id],['peer',peer?.id]] as const){
    const bubble=el(`${side}-bubble`),message=id?chatBubbles.get(id):undefined;
    bubble.hidden=!message;
    const text=bubble.querySelector('span')!;
    if(text.textContent!==(message?.text??''))text.textContent=message?.text??'';
  }
}
const sessionKey='yierbubu-duo-session',prefsKey='yierbubu-duo-preferences';
const localDev=['127.0.0.1','localhost'].includes(location.hostname) && location.port==='1420';
const defaultEndpoint=tauri ? 'ws://101.201.237.12:9000/pair' : localDev || !['http:','https:'].includes(location.protocol) ? endpoint.value : `${location.protocol==='https:'?'wss':'ws'}://${location.host}/pair`;
const prefs=readLocal(prefsKey,{endpoint:defaultEndpoint,name:'小伙伴',character:'一二'});
endpoint.value=prefs.endpoint;nickname.value=prefs.name;character.value=prefs.character==='布布'?'布布':'一二';desktop.checked=!!tauri;
const status=(text:string)=>{el('event-status').textContent=text;};
const serverNow=()=>Date.now()+serverOffset;
function savePreferences(){writeLocal(prefsKey,{endpoint:endpoint.value,name:nickname.value,character:character.value});}
function send(data:Record<string,unknown>){if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(data));}
function profile(){send({type:'profile',name:nickname.value,character:character.value,acceptInteractions:receive.checked});savePreferences();}
function refreshControls(){
  const connected=socket?.readyState===WebSocket.OPEN && profileReady;
  button('connect').disabled=!stopped;button('disconnect').disabled=stopped;endpoint.disabled=!stopped;
  const busy=!connected && !stopped;
  button('create').disabled=busy || room || waiting;button('join').disabled=busy || room || waiting;
  button('show-join').disabled=busy || room || waiting;
  button('leave').disabled=!connected || (!room && !waiting);
  button('send').disabled=!connected || !peer?.online || !peer.acceptInteractions || serverNow()<lastInteractionAt;
  button('chat-send').disabled=!connected || !peer?.online || serverNow()<chatAfter || !!pendingChat || !chatText.value.trim() || [...chatText.value.trim()].length>120;
  const peerStatus=peer?`和 ${peer.name} 说句话${peer.online?'':' · 对方离线'}`:'先在“房间”中配对，再和小伙伴说句话。';
  if(el('chat-peer-status').textContent!==peerStatus)el('chat-peer-status').textContent=peerStatus;
}
function resetRoom(reason='未配对'){
  room=false;waiting=false;peer=null;reactions.clear();lastInteractionAt=0;
  clearChat();
  el('invitation').hidden=true;input('room-code').value='';
  el('pair-status').textContent=reason;el('request').hidden=true;refreshControls();
}
function connect(){
  clearTimeout(retry);stopped=false;profileReady=false;
  let url:URL;
  try {url=new URL(endpoint.value);if(!['ws:','wss:'].includes(url.protocol)||url.username||url.password)throw new Error();}
  catch {stopped=true;status('请输入有效的 ws:// 或 wss:// 服务地址');refreshControls();return;}
  const identity=readSession();
  let ws:WebSocket;
  try {ws=new WebSocket(url);}catch{stopped=true;status('浏览器拒绝了连接，请检查服务协议和地址');refreshControls();return;}
  socket=ws;refreshControls();
  el('connection-status').textContent='正在连接…';
  ws.addEventListener('open',()=>{
    send({type:'hello',token:identity?.endpoint===url.href?identity.token:undefined,name:nickname.value,character:character.value});
  });
  ws.addEventListener('message',e=>{
    if(socket!==ws)return;
    let m;try{m=JSON.parse(e.data);}catch{return;}
    if(typeof m.serverTime==='number')serverOffset=m.serverTime-Date.now();
    if(m.type==='pong' && typeof m.sentAt==='number')serverOffset=m.serverTime-(m.sentAt+Date.now())/2;
    if(m.type==='welcome'){
      // A server restart invalidates the old room and session token.
      resetRoom();me=m.me;profileReady=true;sessionStorage.setItem(sessionKey,JSON.stringify({endpoint:url.href,token:m.token}));
      el('connection-status').textContent='已连接';profile();lastState='';publish(true);
      if(pendingRoomAction){send(pendingRoomAction);pendingRoomAction=null;}
    } else if(m.type==='room'){
      room=true;waiting=false;const own=m.members.find((x:DuoMember)=>x.id===me.id);if(own)me={...me,...own};
      peer=m.members.find((x:DuoMember)=>x.id!==me.id)??null;
      el('pair-status').textContent=peer?`已与 ${peer.name} 配对${peer.online?'':' · 对方离线，等待重连'}`:'等待小伙伴加入…';
      el('invitation').hidden=!!peer;input('room-code').value=peer?'':m.code;
      el('join-area').hidden=true;
      el('request').hidden=!m.pending;el('request-name').textContent=m.pending?`${m.pending.name} 申请与你配对`:'';
    } else if(m.type==='waiting'){waiting=true;el('pair-status').textContent='已申请，等待对方确认…';
    } else if(m.type==='unpaired'){resetRoom(m.reason);status(m.reason);
    } else if(m.type==='chat'){
      if(![me.id,peer?.id].includes(m.from) || typeof m.text!=='string' || [...m.text].length>120 || !Number.isFinite(m.expiresAt))return;
      chatBubbles.set(m.from,{text:m.text,expiresAt:m.expiresAt});updateBubbles();
      if(m.from===me.id){
        if(pendingChat && pendingChat.text===m.text){if(chatText.value===pendingChat.draft){chatText.value='';updateChatCount();}pendingChat=null;}
        status('已发送，消息显示在你的人物气泡上');
      }else status('小伙伴发来了一句话');
    } else if(m.type==='interaction'){
      if(!Object.hasOwn(interactionDurations,m.kind) || ![me.id,peer?.id].includes(m.target))return;
      reactions.set(m.target,m);
      lastInteractionAt=m.playAt+interactionDurations[m.kind as InteractionKind]+500;
      status(`${m.target===me.id?'收到':'已发送'}${{pet:'摸摸头',poke:'戳戳脸',heart:'比心'}[m.kind as InteractionKind]}${m.playAt-serverNow()>500?'，等当前动作结束后播放':''}`);
      if(m.target===me.id && desktop.checked){writeLocal(duoKeys.command,{...m,playAt:m.playAt-serverOffset,at:Date.now()});}
    } else if(m.type==='error'){pendingChat=null;status(m.message);}
    refreshControls();
  });
  ws.addEventListener('error',()=>{el('connection-status').textContent='连接失败，请检查服务地址和服务是否启动';});
  ws.addEventListener('close',e=>{
    if(socket!==ws)return;
    profileReady=false;me.online=false;if(peer)peer.online=false;reactions.clear();clearChat();
    if(e.code===1008){stopped=true;el('connection-status').textContent='连接被拒绝，请重新连接';sessionStorage.removeItem(sessionKey);}
    else el('connection-status').textContent=stopped?'已断开':'连接中断，3 秒后重连（服务保留配对约两分钟）';
    refreshControls();if(!stopped)retry=window.setTimeout(connect,3000);
  });
}
function readSession():{endpoint:string;token:string}|null{try{return JSON.parse(sessionStorage.getItem(sessionKey)||'null');}catch{return null;}}
function ownState():void {
  const now=serverNow(),wall=Date.now();
  desktopSource=desktop.checked?readLocal<DesktopDuoState|null>(duoKeys.state,null):null;
  if(desktopSource && wall-desktopSource.at>=0 && wall-desktopSource.at<2000){
    const source=desktopSource;
    me.character=source.character;me.state={activity:share.checked?source.activity:'idle',action:source.action,startedAt:now-source.elapsed-(wall-source.at),busyUntil:now+Math.max(0,source.busyFor-(wall-source.at))};
  }else{
    desktopSource=null;me.character=character.value==='布布'?'布布':'一二';
    const action=previewActions.find(x=>x.id===localAction?.id);
    const duration=action?action.coreMs+recoveryMs(action,me.character):0;
    if(localAction && now-localAction.startedAt>=duration)localAction=null;
    me.state={activity:share.checked && wall<activityUntil?localActivity:'idle',action:localAction?.id??null,startedAt:localAction?.startedAt??0,busyUntil:localAction?localAction.startedAt+duration:now};
  }
  me.name=nickname.value.trim()||'你';me.acceptInteractions=receive.checked;
}
function publish(force=false){
  ownState();if(!profileReady)return;
  const state={activity:me.state.activity,action:me.state.action,elapsed:me.state.action?Math.max(0,serverNow()-me.state.startedAt):0,busyFor:Math.max(0,me.state.busyUntil-serverNow())};
  const signature=JSON.stringify([me.character,state.activity,state.action,Math.round(me.state.startedAt/100)]);
  if(force || signature!==lastState || Date.now()-lastPublish>=3000){
    if(desktopSource)send({type:'profile',name:nickname.value,character:me.character,acceptInteractions:receive.checked});
    send({type:'state',...state});lastState=signature;lastPublish=Date.now();
  }
}
el<HTMLFormElement>('connect-form').addEventListener('submit',e=>{e.preventDefault();connect();});
button('disconnect').addEventListener('click',()=>{
  stopped=true;clearTimeout(retry);send({type:'leave'});socket?.close();resetRoom('已断开并解除配对');refreshControls();
});
function roomAction(action:Record<string,unknown>){
  if(profileReady){send(action);return;}
  pendingRoomAction=action;
  if(stopped)connect();
}
button('create').addEventListener('click',()=>roomAction({type:'create'}));
button('show-join').addEventListener('click',()=>{el('join-area').hidden=false;input('invite').focus();});
button('join').addEventListener('click',()=>{
  const code=input('invite').value.trim();if(!/^\d{9}$/.test(code)){status('请输入 9 位邀请码');return;}roomAction({type:'join',code});
});
input('invite').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();button('join').click();}});
button('copy-code').addEventListener('click',()=>{
  const code=input('room-code').value;
  if(navigator.clipboard)void navigator.clipboard.writeText(code).then(()=>status('邀请码已复制')).catch(()=>{input('room-code').select();status('请复制选中的邀请码');});
  else{input('room-code').select();status('请复制选中的邀请码');}
});
for(const type of ['leave','accept','reject'])button(type).addEventListener('click',()=>send({type}));
for(const field of [nickname,receive])field.addEventListener('change',()=>{profile();publish(true);});
character.addEventListener('change',()=>{
  const save=tauri && desktop.checked?tauri.core.invoke('set_pet_preference',{change:{kind:'character',value:character.value}}):Promise.resolve();
  void save.then(()=>{profile();publish(true);}).catch(()=>status('角色切换失败，请重试'));
});
share.addEventListener('change',()=>publish(true));
desktop.addEventListener('change',()=>{publish(true);status(desktop.checked?'已请求同步本机桌宠；主窗口须保持运行':'已切换为此窗口独立测试');});
button('play').addEventListener('click',()=>{
  if(desktop.checked){status('请取消“同步本机桌宠主窗口”后测试，或在桌宠主窗口选择动作');return;}
  localAction=select('action').value?{id:select('action').value,startedAt:serverNow()}:null;publish(true);
});
function interact(){
  if(button('send').disabled){status(peer?.online?'暂时无法互动，请等待动作结束或检查对方免打扰设置':'对方尚未在线');return;}
  send({type:'interact',kind:select('interaction').value});
}
button('send').addEventListener('click',interact);peerCanvas.addEventListener('click',interact);
peerCanvas.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();interact();}});
function activity(kind:Activity){localActivity=kind;activityUntil=Date.now()+(kind==='typing'?900:500);publish();}
selfCanvas.addEventListener('keydown',e=>{if(!e.ctrlKey&&!e.metaKey&&!e.altKey){if(e.code==='Space')e.preventDefault();activity('typing');}});
selfCanvas.addEventListener('pointerdown',()=>{selfCanvas.focus();activity('mouse');});
selfCanvas.addEventListener('pointermove',()=>activity('mouse'));
function updateChatCount(){el('chat-count').textContent=`${[...chatText.value.trim()].length} / 120`;refreshControls();}
chatText.addEventListener('input',()=>{updateChatCount();activity('typing');});
el<HTMLFormElement>('chat-form').addEventListener('submit',e=>{
  e.preventDefault();const text=chatText.value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,'').trim();
  if(!profileReady || !peer?.online){status('配对且对方在线后才能发送聊天');return;}
  if(!text || [...text].length>120){status('请输入 1–120 个字符');return;}
  if(pendingChat || serverNow()<chatAfter)return;
  pendingChat={text,draft:chatText.value};chatAfter=serverNow()+1000;
  send({type:'chat',text});refreshControls();
});
chatText.addEventListener('keydown',e=>{
  if(e.key==='Enter' && !e.shiftKey && !e.isComposing && e.keyCode!==229){e.preventDefault();el<HTMLFormElement>('chat-form').requestSubmit();}
});
window.addEventListener('blur',()=>{activityUntil=0;publish(true);});
window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(retry);socket?.close();});
window.setInterval(()=>{
  if(desktop.checked)writeLocal(duoKeys.lease,{until:Date.now()+2000});
  publish();refreshControls();updateBubbles();syncDesktopPair();
},250);
window.setInterval(()=>send({type:'ping',sentAt:Date.now()}),10_000);
const labels={idle:'空闲',typing:'正在打字',mouse:'正在使用鼠标'};
function frame(time:number){
  requestAnimationFrame(frame);if(compactPanel || time-lastFrame<33 || document.hidden)return;lastFrame=time;
  ownState();const now=serverNow();
  for(const [id,reaction] of reactions)if(now>reaction.playAt+interactionDurations[reaction.kind])reactions.delete(id);
  drawDuoMember(selfCtx,{...me,online:true},now,reactions.get(me.id));
  const other=peer??{id:'waiting',name:'等待小伙伴',character:me.character==='一二'?'布布':'一二',online:false,acceptInteractions:false,state:freshState()};
  peerCtx.globalAlpha=other.online?1:0.45;drawDuoMember(peerCtx,other,now,reactions.get(other.id));peerCtx.globalAlpha=1;
  el('self-name').textContent=`${me.name} · ${me.character}（你）`;
  el('peer-name').textContent=peer?`${peer.name} · ${peer.character}`:'等待小伙伴';
  const describe=(m:DuoMember)=>reactions.get(m.id)?(now<reactions.get(m.id)!.playAt?'互动已排队':'互动中'):m.state.action?(previewActions.find(x=>x.id===m.state.action)?.label??'动作中'):labels[m.state.activity];
  el('self-state').textContent=describe(me);
  el('peer-state').textContent=peer?(peer.online?describe(peer):'离线'):'未配对';
}
preloadStickers();refreshControls();requestAnimationFrame(frame);
if(compactPanel){
  document.body.classList.add('compact-panel');
  const initialMode=new URLSearchParams(location.search).get('panel')==='chat'?'chat':'room';
  showPanel(initialMode);
  if(tauri)void tauri.window.getCurrentWindow().listen<string>('duo-panel-mode',({payload})=>showPanel(payload==='chat'?'chat':'room')).then(()=>tauri?.core.invoke('open_duo_window',{mode:initialMode}));
  if(tauri){
    void tauri.core.invoke<PetSettings>('get_pet_settings').then(settings=>{character.value=settings.preferences.character;});
    void tauri.window.getCurrentWindow().listen<PetPreferences>('pet-preferences',({payload})=>{character.value=payload.character;});
  }
}
for(const tab of document.querySelectorAll<HTMLButtonElement>('[data-panel-tab]'))tab.addEventListener('click',()=>showPanel(tab.dataset.panelTab==='chat'?'chat':'room',true));
