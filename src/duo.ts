import './duo.css';
import {activities,activityText,createTogetherPanel,validActivity,type Together,type TogetherCommand,type TogetherKind} from './together';
import {presenceKey,type Presence} from './presence';
import {mountPoolInvite,poolRequestKey,poolViewKey,type PoolRequest,type PoolGame,type PoolCommand,type PoolView} from './poolState';
import './petSpeech.css';
import {createReminderCard} from './reminderCard';
import {createRpsPanel,type RpsCommand,type RpsGame} from './rpsGame';
import {rpsFrame} from './rpsMotion';
import {drawDuoMember} from './duoRenderer';
import {previewActions,recoveryMs} from './previewRenderer';
import {preloadStickers} from './stickerPlayer';
import {tauri,type PetPreferences,type PetSettings} from './desktopApi';
import {localDay,readLocal,writeLocal} from './companion';
import {todayInput} from './dailyInput';
import {isScene,type PairScene,duoKeys,interactionDurations,legacyInteractions,partnerActions,type Activity,type DuoMember,type DuoInteraction,type InteractionKind,type DesktopDuoState,type DesktopPairView,type DesktopPairRequest} from './duoTypes';
import {isPartnerReminder,normalizePresence,partnerReminderLabels,presenceLabels,reminderResponseText,type PartnerReminder,type PartnerReminderKind,type ReminderResponse} from './presence';
import {appendChat,chatThread,loadChatHistory,saveChatHistory,loadUnread,saveUnread,receiveUnread} from './pairChat';

const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const button=(id:string)=>el<HTMLButtonElement>(id);
const input=(id:string)=>el<HTMLInputElement>(id);
const select=(id:string)=>el<HTMLSelectElement>(id);
const endpoint=input('endpoint'), nickname=input('nickname'), character=select('character');
const share=input('share'), receive=input('receive'), desktop=input('desktop');
const autoScenes=input('idle-scenes');
let scene:PairScene|undefined;
let together:Together|undefined;
let requestedKind:TogetherKind|undefined,approvedId:string|undefined;
let webPresence:Presence='work',webPresenceAt=0;
const shareTotals=input('share-totals'),comparisonShare=input('comparison-share');
const selfCanvas=el<HTMLCanvasElement>('self-canvas'),peerCanvas=el<HTMLCanvasElement>('peer-canvas');
const selfCtx=selfCanvas.getContext('2d')!,peerCtx=peerCanvas.getContext('2d')!;
const freshState=()=>({activity:'idle' as Activity,action:null as string|null,startedAt:0,busyUntil:0});
let me:DuoMember={id:'local',name:'你',character:'一二',online:false,acceptInteractions:true,state:freshState()};
let peer:DuoMember|null=null, reactions=new Map<string,DuoInteraction>();
let socket:WebSocket|null=null, stopped=true, retry:number|undefined, room=false, waiting=false;
let serverOffset=0, profileReady=false, localActivity:Activity='idle', activityUntil=0;
let localAction:{id:string;startedAt:number}|null=null, desktopSource:DesktopDuoState|null=null;
let lastState='',lastPublish=0,lastFrame=0,lastInteractionAt=0;
let localTypingCount=0,localTypingAt=0;
let pendingRoomAction:Record<string,unknown>|null=null;
let interactionVersion=1,dailyInputSupported=false,lastDaily='',keyProjection=false;
let reminderSupported=false,lastReminderAt=0;
let reminderReplySupported=false;
const incomingReminders=new Map<string,PartnerReminder>();
const reminderHost=document.createElement('div');reminderHost.className='duo-reminder-host';document.body.append(reminderHost);
const partnerReminderCards=createReminderCard(reminderHost,()=>{},()=>{},replyToReminder);
let reminderStatus:{text:string;until:number}|undefined;
let rpsSupported=false, rps:RpsGame|null=null;
let poolSupported=false,poolGame:PoolGame|null=null,openedPool='';
const chatPool=mountPoolInvite(el('chat-pool'),actOnPool);
function syncPool(notice?:string){
  chatPool(poolGame);
  writeLocal(poolViewKey,{game:poolGame,offset:serverOffset,notice,connected:profileReady} satisfies PoolView);
}
function openPool(){
  if(tauri){
    void tauri.core.invoke('open_pool_window').catch(()=>status('无法打开桌面球桌，请更新完整客户端'));
  }else{
    const windowRef=window.open('./pool.html','yierbubu-pool');
    if(!windowRef)status('浏览器拦截了新窗口，请点「打开球桌」');
  }
}
let lastPoolRequest='';
window.addEventListener('storage',event=>{
  if(event.key!==poolRequestKey)return;
  const req=readLocal<PoolRequest|null>(poolRequestKey,null);
  if(!req||req.id===lastPoolRequest||Date.now()-req.at<0||Date.now()-req.at>4000)return;
  lastPoolRequest=req.id;actOnPool(req.command);
});
function poolBlock():string{
  if(together)return '请先结束共同活动';
  if(!profileReady||!peer?.online)return '伙伴尚未在线';
  if(!poolSupported||peer.poolVersion!==1)return '双方和配对服务更新后可玩';
  if(!peer.acceptInteractions)return '伙伴开启了免打扰';
  if(rps&&rps.phase!=='done')return '先结束当前猜拳对局';
  if(poolGame&&poolGame.phase!=='done')return '已有台球对局';
  return '';
}
function actOnPool(command:PoolCommand):boolean{
  if(command.op==='open'){if(poolGame&&poolGame.phase!=='invite')openPool();return !!poolGame;}
  if(command.op==='invite'){
    const reason=poolBlock();if(reason){status(reason);return false;}
  }else if(!profileReady||command.id!==poolGame?.id)return false;
  send({type:'game',game:'pool',...command});return true;
}
let rpsNotice:{text:string;until:number}|undefined;
const chatRps=createRpsPanel(el('chat-rps'),actOnRps);
const chatTogether=createTogetherPanel(el('chat-together'),actTogether);
const dailySyncMs=10_000;
const compactPanel=!!tauri || new URLSearchParams(location.search).has('panel');
function showPanel(mode:'room'|'chat',resize=false){
  document.body.dataset.panel=mode;
  document.body.classList.toggle('desktop-chat-bubble',!!tauri && mode==='chat');
  setActionsOpen(false);setComparisonOpen(false);
  for(const tab of document.querySelectorAll<HTMLButtonElement>('[data-panel-tab]'))tab.setAttribute('aria-pressed',String(tab.dataset.panelTab===mode));
  if(mode==='chat'){renderHistory();chatText.focus();markRead();}
  if(resize && tauri)void tauri.core.invoke('open_duo_window',{mode});
}
let partnerVisible=false,partnerWindowPending=false,lastDesktopRequest='',partnerRetryAt=0;
function syncDesktopPair(){
  if(!tauri)return;
  const visible=room && !!peer;
  const selfOnLeft=(desktopSource?.screenX??0)<readLocal(duoKeys.partnerX,0);
  writeLocal(duoKeys.view,{at:Date.now(),together:desktop.checked?together:undefined,scene:desktop.checked?scene:undefined,selfOnLeft,me:{...me,dailyInput:undefined},peer:visible && peer?{...peer,dailyInput:undefined}:null,serverOffset,reactions:[...reactions.values()],bubbles:[...chatBubbles].map(([from,message])=>({from,...message})),unread:currentUnread(),reminderSupported,reminderStatus,rps,rpsSupported,rpsNotice,poolSupported} satisfies DesktopPairView);
  if(visible!==partnerVisible && !partnerWindowPending && Date.now()>=partnerRetryAt){
    partnerWindowPending=true;
    void tauri.core.invoke('set_partner_visible',{visible}).then(()=>{partnerVisible=visible;}).catch(()=>{
      partnerRetryAt=Date.now()+5000;
      status('请重启更新后的开发程序，以显示桌面伙伴');
    }).finally(()=>{partnerWindowPending=false;});
  }
  const request=readLocal<DesktopPairRequest|null>(duoKeys.request,null);
  if(request && request.id!==lastDesktopRequest){
    lastDesktopRequest=request.id;
    if(Date.now()-request.at>=0 && Date.now()-request.at<2000){
      if('together' in request)actTogether(request.together);
      else if('reply' in request)replyToReminder(request.reply.id,request.reply.response);
      else if('rps' in request) actOnRps(request.rps);
      else if('reminder' in request && isPartnerReminder(request.reminder)) remindPartner(request.reminder);
      else if('kind' in request && Object.hasOwn(interactionDurations,request.kind)) interact(request.kind);
    }
  }
}
const chatText=el<HTMLTextAreaElement>('chat-text');
const historyList=el('chat-history'), actionList=el('chat-action-list'), comparison=el('chat-comparison');
let chatHistory=loadChatHistory(), selectedArchive='';
let unread=loadUnread();
let shownHistory:unknown, shownMe='';

function currentThread(){return peer && socket ? chatThread(socket.url,me.id,peer.id) : '';}
function currentUnread(){return unread[currentThread()]||0;}
function isReadingChat(){return document.body.dataset.panel==='chat' && !document.hidden && document.hasFocus();}
function refreshUnread(attention=false){
  const count=currentUnread(),badge=el('chat-unread');
  badge.hidden=count===0;badge.textContent=count>99?'99+':String(count);
  document.title=count?`(${count}) 小伙伴发来消息`:'一二与布布 · 双人陪伴';
  if(tauri)void tauri.core.invoke('set_chat_unread',{count,attention}).catch(()=>status('未读已保留，系统提醒不可用'));
  syncDesktopPair();
}
function markRead(){
  const thread=currentThread();
  if(!thread || !isReadingChat() || !unread[thread])return;
  unread={...unread,[thread]:0};saveUnread(unread);refreshUnread();
}
window.addEventListener('focus',markRead);
document.addEventListener('visibilitychange',markRead);
function renderHistory(){
  const current=currentThread();
  const archive=select('chat-archive');
  archive.hidden=!!current || Object.keys(chatHistory).length===0;
  if(!archive.hidden){
    const keys=Object.keys(chatHistory).reverse();
    if(!keys.includes(selectedArchive))selectedArchive=keys[0];
    archive.replaceChildren(...keys.map(key=>new Option(chatHistory[key]?.label || '历史对话',key)));
    archive.value=selectedArchive;
  }
  const thread=chatHistory[current || selectedArchive];
  if(thread===shownHistory && me.id===shownMe && historyList.hasChildNodes())return;
  shownHistory=thread;shownMe=me.id;
  const stayAtBottom=historyList.scrollHeight-historyList.scrollTop-historyList.clientHeight<30;
  const scrollBefore=historyList.scrollTop;
  historyList.replaceChildren();
  const messages=Array.isArray(thread?.messages)?thread.messages:[];
  if(!messages.length){
    const empty=document.createElement('li');empty.className='hint chat-empty';
    const icon=document.createElement('span');icon.className='empty-chat-icon';icon.setAttribute('aria-hidden','true');icon.textContent='♡';
    const label=document.createElement('span');label.textContent='说句你好，开启今天的聊天';
    empty.append(icon,label);historyList.append(empty);
    return;
  }
  // 历史会话的本机身份从保存的会话键读出，不使用新连接生成的 ID。
  let localId=me.id;
  if(!current){try{localId=JSON.parse(selectedArchive)[1];}catch{/* 旧记录按对方显示 */}}
  let currentDay='';
  for(const message of messages){
    if(!message || typeof message.text!=='string')continue;
    const day=localDay(message.at);
    if(day!==currentDay){
      const divider=document.createElement('li');divider.className='chat-day';
      divider.textContent=day===localDay(Date.now())?'今天':day;
      historyList.append(divider);currentDay=day;
    }
    const group=document.createElement('li');group.className='chat-message';
    const own=message.from===localId;group.classList.toggle('mine',own);
    const meta=document.createElement('small');
    meta.textContent=(own?'我':message.name || '伙伴')+' · '+new Date(message.at).toLocaleString('zh-CN',{hour:'2-digit',minute:'2-digit'});
    const body=document.createElement('p');body.textContent=message.text;
    group.append(meta,body);historyList.append(group);
  }
  historyList.scrollTop=stayAtBottom?historyList.scrollHeight:scrollBefore;
}
function setActionsOpen(on:boolean){
  if(on)setComparisonOpen(false);
  actionList.hidden=!on;historyList.inert=on || !comparison.hidden;button('chat-actions').setAttribute('aria-expanded',String(on));
}
function setComparisonOpen(on:boolean){
  if(on)setActionsOpen(false);
  comparison.hidden=!on;historyList.inert=on || !actionList.hidden;button('chat-today').setAttribute('aria-expanded',String(on));
  if(on)renderComparison();
}
const numberFormat=new Intl.NumberFormat('zh-CN');
let renderedComparison='';
function renderComparison(){
  if(comparison.hidden)return;
  const day=localDay(Date.now()),own=todayInput(),partner=peer?.online?peer.dailyInput:null;
  const other=partner?.day===day?partner:null;
  const note=!own?'本机统计由 Windows 或 Mac 桌宠记录；Mac 需启用输入监控。'
    :!peer?'配对后就能和伙伴比较。'
    :!peer.online?'伙伴离线，暂未取得对方数据。'
    :!dailyInputSupported?'配对服务升级后可同步统计。'
    :partner && !other?'双方本地日期不同，暂不比较。'
    :!other?'伙伴尚未共享今日数据。'
    :shareTotals.checked?'仅共享今日两个总量。':'你的数据仅本机可见。';
  const signature=JSON.stringify([day,own,other,note,peer?.name]);
  if(renderedComparison===signature)return;
  renderedComparison=signature;
  el('comparison-day').textContent=day;
  el('comparison-peer').textContent=peer?.name||'伙伴';
  const metrics=[['keys','按键次数'],['movement','鼠标移动量']] as const;
  const rows=metrics.map(([metric,title])=>{
    const card=document.createElement('section');card.className='comparison-metric';
    const heading=document.createElement('h3');heading.textContent=title;card.append(heading);
    const values=[own?.[metric],other?.[metric]];
    const max=Math.max(1,...values.map(value=>value??0));
    values.forEach((value,index)=>{
      const row=document.createElement('div');row.className=index?'metric-row theirs':'metric-row';
      const track=document.createElement('div');track.className='metric-track';track.setAttribute('aria-hidden','true');
      const bar=document.createElement('span');bar.style.width=`${(value??0)/max*100}%`;track.append(bar);
      const amount=document.createElement('strong');
      amount.textContent=value===undefined?'—':numberFormat.format(Math.round(value));
      amount.setAttribute('aria-label',`${index?peer?.name||'伙伴':'我'}：${value===undefined?'无数据':amount.textContent}`);
      row.append(track,amount);card.append(row);
    });
    return card;
  });
  el('comparison-grid').replaceChildren(...rows);
  el('comparison-note').textContent=note;
}
function publishDaily(){
  if(!profileReady || !dailyInputSupported || !peer)return;
  const local=shareTotals.checked?todayInput():null;
  const totals=local?{...local,movement:Math.round(local.movement)}:null;
  const signature=JSON.stringify(totals);
  if(signature===lastDaily)return;
  lastDaily=signature;
  send({type:'dailyInput',totals});
}
button('chat-today').addEventListener('click',()=>setComparisonOpen(comparison.hidden));
select('chat-archive').addEventListener('change',()=>{selectedArchive=select('chat-archive').value;renderHistory();});
button('chat-actions').addEventListener('click',()=>setActionsOpen(actionList.hidden));
button('chat-room').addEventListener('click',()=>showPanel('room',true));
function closeChat(){
  if(tauri)void tauri.core.invoke('hide_duo_window');
  else showPanel('room');
}
button('chat-close').addEventListener('click',closeChat);
document.addEventListener('keydown',e=>{if(e.key==='Escape' && document.body.dataset.panel==='chat' && !e.isComposing){
  if(!actionList.hidden){setActionsOpen(false);button('chat-actions').focus();}
  else if(!comparison.hidden){setComparisonOpen(false);button('chat-today').focus();}
  else closeChat();
}});
const activityTitle=document.createElement('h3');
activityTitle.textContent='一起做点事';
const togetherRow=document.createElement('div');
togetherRow.className='chat-action-grid';
const togetherButtons:HTMLButtonElement[]=[];
const focusOptions=document.createElement('label');
focusOptions.className='focus-options';
const focusMinutes=document.createElement('select');
for(const n of activities.focus.minutes)focusMinutes.add(new Option(n+' 分钟',String(n)));
focusMinutes.value='25';
focusOptions.append('专注时长',focusMinutes);
for(const kind of Object.keys(activities) as TogetherKind[]){
  const b=document.createElement('button');
  b.type='button';b.textContent=activities[kind].label;
  b.onclick=()=>{
    if(actTogether({op:'invite',kind,minutes:kind==='focus'?Number(focusMinutes.value):undefined}))setActionsOpen(false);
  };
  togetherRow.append(b);togetherButtons.push(b);
}
actionList.append(activityTitle,focusOptions,togetherRow);
const gameTitle = document.createElement('h3');
gameTitle.textContent = '小游戏';
const gameLaunch = document.createElement('button');
gameLaunch.id = 'launch-rps';
gameLaunch.type = 'button';
gameLaunch.textContent = '剪刀石头布';
gameLaunch.addEventListener('click', () => {
  if(actOnRps({op:'invite'}))setActionsOpen(false);
});
const poolLaunch=document.createElement('button');
poolLaunch.id='launch-pool';poolLaunch.type='button';poolLaunch.textContent='双人台球';
poolLaunch.onclick=()=>{if(actOnPool({op:'invite'}))setActionsOpen(false);};
actionList.append(gameTitle,gameLaunch,poolLaunch);
const reminderButtons = new Map<PartnerReminderKind,HTMLButtonElement>();
const reminderTitle = document.createElement('h3');
reminderTitle.textContent = '提醒伙伴';
const reminderRow = document.createElement('div');
reminderRow.className='chat-action-grid';
for(const kind of Object.keys(partnerReminderLabels) as PartnerReminderKind[]){
  const control=document.createElement('button');
  control.type='button';control.textContent='提醒'+partnerReminderLabels[kind];
  control.addEventListener('click',()=>{if(remindPartner(kind)){setActionsOpen(false);chatText.focus();}});
  reminderButtons.set(kind,control);reminderRow.append(control);
}
actionList.append(reminderTitle,reminderRow);
const actionButtons=new Map<InteractionKind,HTMLButtonElement>();
for(const group of new Set(Object.values(partnerActions).map(action=>action.group))){
  const title=document.createElement('h3');title.textContent=group;actionList.append(title);
  const row=document.createElement('div');row.className='chat-action-grid';
  for(const [kind,action] of Object.entries(partnerActions) as [InteractionKind,typeof partnerActions[InteractionKind]][]){
    if(action.group!==group)continue;
    const control=document.createElement('button');control.type='button';control.textContent=action.label;
    control.addEventListener('click',()=>{if(interact(kind)){setActionsOpen(false);chatText.focus();}});
    actionButtons.set(kind,control);row.append(control);
  }
  actionList.append(row);
}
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
const sessionKey='yierbubu-duo-session',rememberedKey='yierbubu-duo-pair',prefsKey='yierbubu-duo-preferences';
type PairIdentity={endpoint:string;token:string};
let connectionIdentity:PairIdentity|null=null;
const localDev=['127.0.0.1','localhost'].includes(location.hostname) && location.port==='1420';
const defaultEndpoint=tauri ? 'ws://101.201.237.12:9000/pair' : localDev || !['http:','https:'].includes(location.protocol) ? endpoint.value : `${location.protocol==='https:'?'wss':'ws'}://${location.host}/pair`;
const prefs=readLocal(prefsKey,{endpoint:defaultEndpoint,name:'小伙伴',character:'一二',share:true,receive:true,desktop:!!tauri,shareTotals:false,autoScenes:true});
endpoint.value=prefs.endpoint;nickname.value=prefs.name;character.value=prefs.character==='布布'?'布布':'一二';
autoScenes.checked=prefs.autoScenes!==false;
share.checked=prefs.share!==false;receive.checked=prefs.receive!==false;desktop.checked=prefs.desktop??!!tauri;
shareTotals.checked=comparisonShare.checked=prefs.shareTotals===true;
const status=(text:string)=>{
  el('event-status').textContent=text;
  el('chat-event-status').textContent=text;
};
function clearScene(){
  if(scene && !scene.automatic && el('event-status').textContent?.startsWith(partnerActions[scene.kind].label))status('');
  scene=undefined;
}
const serverNow=()=>Date.now()+serverOffset;
function savePreferences(){writeLocal(prefsKey,{endpoint:endpoint.value.trim(),name:nickname.value,character:character.value,share:share.checked,autoScenes:autoScenes.checked,receive:receive.checked,desktop:desktop.checked,shareTotals:shareTotals.checked});}
function send(data:Record<string,unknown>){if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(data));}
function profile(){send({type:'profile',name:nickname.value,character:character.value,acceptInteractions:receive.checked});savePreferences();}
function refreshControls(){
  const connected=socket?.readyState===WebSocket.OPEN && profileReady;
  button('connect').disabled=!stopped;button('disconnect').disabled=stopped;endpoint.disabled=!stopped;
  const busy=!connected && !stopped;
  button('create').disabled=busy || room || waiting;button('join').disabled=busy || room || waiting;
  button('show-join').disabled=busy || room || waiting;
  button('leave').disabled=!connected || (!room && !waiting);
  button('send').disabled=!connected || !peer?.online || !peer.acceptInteractions || serverNow()<lastInteractionAt || !!scene || !!together;
  button('chat-send').disabled=!connected || !peer?.online || serverNow()<chatAfter || !!pendingChat || !chatText.value.trim() || [...chatText.value.trim()].length>120;
  const peerMode=normalizePresence(peer?.state.mode);
  button('send').disabled ||= peerMode!=='work';
  button('resume-work').hidden=normalizePresence(me.state.mode)==='work';
  const blocked=togetherBlock();
  for(const b of togetherButtons){b.disabled=!!blocked;b.title=blocked;}
  const gameReason=rpsBlock();
  gameLaunch.disabled=!!gameReason;gameLaunch.title=gameReason;
  const poolReason=poolBlock();poolLaunch.disabled=!!poolReason;poolLaunch.title=poolReason;
  const reason=reminderBlock();
  for(const control of reminderButtons.values()){control.disabled=!!reason;control.title=reason;}
  const peerStatus=peer?(peer.online?'在线 · '+presenceLabels[peerMode]:'暂时离线'):'尚未配对';
  const displayName=peer?.name||'双人陪伴';
  if(el('chat-peer-name').textContent!==displayName)el('chat-peer-name').textContent=displayName;
  el('chat-peer-status').classList.toggle('is-online',!!peer?.online);
  el('chat-avatar').classList.toggle('is-bubu',peer?.character==='布布');
  const extended=interactionVersion===2 && peer?.interactionVersion===2;
  const scenesSupported=extended && me.sceneVersion===1 && peer?.sceneVersion===1;
  const note=extended && (me.togetherVersion!==1 || peer?.togetherVersion!==1)?'共同活动需要双方客户端及配对服务更新。':scenesSupported?'双人小剧场会在两边同步播放。':extended?'双人小剧场需要双方客户端及配对服务更新。':'进阶动作需要双方客户端及配对服务更新。';
  if(el('chat-action-note').textContent!==note)el('chat-action-note').textContent=note;
  for(const [kind,control] of actionButtons){
    const action=partnerActions[kind],compatible=action.scene?scenesSupported:legacyInteractions.includes(kind)||extended;
    const sceneBlocked=action.scene && (!receive.checked || normalizePresence(me.state.mode)!=='work' || !!rps || !!poolGame);
    control.disabled=button('send').disabled || !!sceneBlocked || !compatible || !!(action.owner && action.owner!==peer?.character);
    control.title=!compatible?'双方和配对服务更新后可用':sceneBlocked?'请双方回到工作状态、开启互动并结束小游戏':action.owner && action.owner!==peer?.character?`仅${action.owner}可用`:action.label;
  }
  if(el('chat-peer-status').textContent!==peerStatus)el('chat-peer-status').textContent=peerStatus;
}
function resetTogether(){
  together=undefined;approvedId=undefined;requestedKind=undefined;
  chatTogether(undefined,serverNow(),me.id);
}
function resetRoom(reason='未配对'){
  resetTogether();
  room=false;waiting=false;peer=null;scene=undefined;reactions.clear();lastInteractionAt=0;lastDaily='';reminderStatus=undefined;
  incomingReminders.clear();partnerReminderCards.clearPartners();
  rps=null;rpsNotice=undefined;chatRps(null,0);
  poolGame=null;syncPool();
  if(tauri)writeLocal(duoKeys.partnerReminder,null);
  clearChat();
  el('invitation').hidden=true;input('room-code').value='';
  el('pair-status').textContent=reason;el('request').hidden=true;refreshControls();renderHistory();refreshUnread();renderComparison();
}
function connect(){
  clearTimeout(retry);stopped=false;profileReady=false;
  let url:URL;
  try {url=new URL(endpoint.value);if(!['ws:','wss:'].includes(url.protocol)||url.username||url.password)throw new Error();}
  catch {stopped=true;status('请输入有效的 ws:// 或 wss:// 服务地址');refreshControls();return;}
  const identity=readSession(url.href);
  savePreferences();
  let ws:WebSocket;
  try {ws=new WebSocket(url);}catch{stopped=true;status('浏览器拒绝了连接，请检查服务协议和地址');refreshControls();return;}
  socket=ws;refreshControls();
  el('connection-status').textContent='正在连接…';
  ws.addEventListener('open',()=>{
    if(socket!==ws || stopped)return;
    send({type:'hello',togetherVersion:1,sceneVersion:1,interactionVersion:2,reminderVersion:1,reminderReplyVersion:1,rpsVersion:1,poolVersion:1,token:identity?.token,name:nickname.value,character:character.value,acceptInteractions:receive.checked});
  });
  ws.addEventListener('message',e=>{
    if(socket!==ws)return;
    let m;try{m=JSON.parse(e.data);}catch{return;}
    if(typeof m.serverTime==='number')serverOffset=m.serverTime-Date.now();
    if(m.type==='pong' && typeof m.sentAt==='number')serverOffset=m.serverTime-(m.sentAt+Date.now())/2;
    if(m.type==='welcome'){
      resetRoom();me=m.me;interactionVersion=m.interactionVersion===2?2:1;profileReady=true;dailyInputSupported=m.dailyInputVersion===1;reminderSupported=m.reminderVersion===1;rpsSupported=m.rpsVersion===1;poolSupported=m.poolVersion===1;lastReminderAt=0;
      reminderReplySupported=m.reminderReplyVersion===1;
      connectionIdentity={endpoint:url.href,token:m.token};
      try{sessionStorage.setItem(sessionKey,JSON.stringify(connectionIdentity));}catch{/* In-memory reconnect still works. */}
      if(m.paired===false && identity && remembered(url.href)?.token===identity.token){
        writeLocal(rememberedKey,null);status('原配对已解除或失效，需要重新配对');
      }
      el('connection-status').textContent='已连接';profile();lastState='';publish(true);
      if(pendingRoomAction){send(pendingRoomAction);pendingRoomAction=null;}
    } else if(m.type==='room'){
      room=true;waiting=false;const own=m.members.find((x:DuoMember)=>x.id===me.id);if(own)me={...me,...own};
      const next=m.members.find((x:DuoMember)=>x.id!==me.id)??null;
      const changed=peer?.id!==next?.id;peer=next;
      if(changed || !peer?.online){clearScene();resetTogether();}
      if(changed){lastDaily='';renderHistory();publishDaily();}
      renderComparison();
      if(peer && connectionIdentity && (changed || !remembered(url.href))){
        if(!writeLocal(rememberedKey,connectionIdentity))status('已配对，但无法保存本机配对配置');
      }
      el('pair-status').textContent=peer?`已与 ${peer.name} 配对${peer.online?'':' · 对方离线，等待重连'}`:'等待小伙伴加入…';
      el('invitation').hidden=!!peer;input('room-code').value=peer?'':m.code;
      el('join-area').hidden=true;
      el('request').hidden=!m.pending;el('request-name').textContent=m.pending?`${m.pending.name} 申请与你配对`:'';
      refreshUnread();markRead();
    } else if(m.type==='waiting'){waiting=true;el('pair-status').textContent='已申请，等待对方确认…';
    } else if(m.type==='unpaired'){
      if(remembered(url.href)?.token===connectionIdentity?.token)writeLocal(rememberedKey,null);
      resetRoom(m.reason);status(m.reason);
    } else if(m.type==='chat'){
      if(![me.id,peer?.id].includes(m.from) || typeof m.text!=='string' || [...m.text].length>120 || !Number.isFinite(m.expiresAt))return;
      chatBubbles.set(m.from,{text:m.text,expiresAt:m.expiresAt});updateBubbles();
      const thread=currentThread();
      if(thread && typeof m.id==='string' && m.id.length<=100){
        const own=m.from===me.id;
        const previousHistory=chatHistory;
        chatHistory=appendChat(chatHistory,thread,peer!.name,{id:m.id,from:m.from,name:own?me.name:peer!.name,text:m.text,at:Number.isFinite(m.serverTime)?m.serverTime:Date.now()});
        if(previousHistory!==chatHistory){
          unread=receiveUnread(unread,thread,own,isReadingChat());
          // Keep unread storage bounded to the same conversations as history.
          unread=Object.fromEntries(Object.entries(unread).filter(([key,count])=>key in chatHistory && count>0));
          saveUnread(unread);refreshUnread(!own && !isReadingChat());
        }
        if(!saveChatHistory(chatHistory))status('消息已收到，但本地存储不可用');
        renderHistory();
      }
      if(m.from===me.id){
        if(pendingChat && pendingChat.text===m.text){if(chatText.value===pendingChat.draft){chatText.value='';updateChatCount();}pendingChat=null;}
        status('已发送，消息显示在你的人物气泡上');
      }else status('小伙伴发来了一句话');
    } else if(m.type==='together'){
      if(!peer?.online || !validActivity(m,me.id,peer.id))return;
      if(m.phase==='invite'){
        if(m.from===me.id){
          if(requestedKind!==m.kind)return;
          approvedId=m.id;
        }else {
          approvedId=undefined;
          setActionsOpen(false);
        }
        requestedKind=undefined;
      }else if(together?.id!==m.id || together.kind!==m.kind || together.from!==m.from ||
        together.minutes!==m.minutes || approvedId!==m.id)return;
      together=m;
      chatTogether(together,serverNow(),me.id);syncDesktopPair();
    } else if(m.type==='togetherClosed'){
      if(!together || m.id!==together.id)return;
      const task=together;
      const completed=m.completed===true && approvedId===task.id && task.phase==='active'
        && receive.checked && Math.abs(task.deadline-m.serverTime)<10000;
      resetTogether();
      if(completed && task.kind!=='focus' && normalizePresence(me.state.mode)==='work'){
        changeOwnPresence(task.kind==='night'?'rest':'away');
      }
      if(completed)status(task.kind==='focus'?'专注完成，休息一下吧':task.kind==='night'?'晚安，明天见':'收工啦，明天见');
      else if(m.reason)status(m.reason);
      syncDesktopPair();
    } else if(m.type==='pool'){
      if(m.me!==me.id||m.other!==peer?.id||typeof m.id!=='string'||!['invite','play','done'].includes(m.phase))return;
      poolGame=m as PoolGame;syncPool();
      if(m.phase==='invite')status(m.incoming?'伙伴邀请你打台球':'台球邀请已发送');
      if(m.phase==='play'&&openedPool!==m.id){
        openedPool=m.id;openPool();
      }
    } else if(m.type==='poolClosed'){
      if(poolGame?.id===m.id){poolGame=null;syncPool(m.reason);if(m.reason)status(m.reason);}
    } else if(m.type==='rps'){
      if(typeof m.id!=='string' || !['invite','pick','reveal','done'].includes(m.phase))return;
      rps=m as RpsGame;rpsNotice=undefined;
      if(m.phase==='invite')status(m.incoming?'伙伴邀请你玩剪刀石头布':'已邀请伙伴玩剪刀石头布');
      if(!tauri)chatRps(rps,serverNow());
      else syncDesktopPair();
    } else if(m.type==='rpsClosed'){
      if(rps?.id===m.id){rps=null;chatRps(null,0);if(m.reason){status(m.reason);rpsNotice={text:m.reason,until:Date.now()+4000};}syncDesktopPair();}
    } else if(m.type==='reminder'){
      if(!peer || m.from!==peer.id || !isPartnerReminder(m.kind) || typeof m.id!=='string' || !Number.isFinite(m.expiresAt))return;
      const message:PartnerReminder={id:m.id,kind:m.kind,name:peer.name,expiresAt:m.expiresAt-serverOffset,canReply:m.canReply===true && reminderReplySupported};
      if(message.expiresAt<=Date.now())return;
      for(const [id,note] of incomingReminders)if(note.kind===message.kind || note.expiresAt<=Date.now())incomingReminders.delete(id);
      incomingReminders.set(message.id,message);
      if(desktop.checked)writeLocal(duoKeys.partnerReminder,message);
      else {
        partnerReminderCards.showPartner(message);
        chatBubbles.set(peer.id,{text:peer.name+'提醒你'+partnerReminderLabels[message.kind],expiresAt:m.expiresAt});
        updateBubbles();
      }
      status(peer.name+'提醒你'+partnerReminderLabels[message.kind]);
    } else if(m.type==='reminderSent'){
      const kind:unknown=m.kind;
      if(isPartnerReminder(kind))setReminderStatus('已提醒伙伴'+partnerReminderLabels[kind]+(m.canReply?'，等待回应':''));
    } else if(m.type==='reminderReply'){
      if(!peer || ![peer.id,me.id].includes(m.from) || !isPartnerReminder(m.kind) || !['done','later'].includes(m.response) || typeof m.id!=='string' || !Number.isFinite(m.expiresAt))return;
      const text=reminderResponseText(m.kind,m.response);
      if(m.from===me.id){
        incomingReminders.delete(m.id);partnerReminderCards.acknowledge(m.id);
        if(readLocal<PartnerReminder|null>(duoKeys.partnerReminder,null)?.id===m.id)writeLocal(duoKeys.partnerReminder,null);
      }
      chatBubbles.set(m.from,{text,expiresAt:m.expiresAt});updateBubbles();
      setReminderStatus(m.from===me.id?'已回应伙伴：'+text:peer.name+'：'+text);
      if(m.response==='done' && Number.isFinite(m.playAt)){
        const reaction={id:'reply:'+m.id,target:m.from,from:m.from,kind:'wave' as const,playAt:m.playAt};
        reactions.set(m.from,reaction);
        if(m.from===me.id && desktop.checked)writeLocal(duoKeys.command,{...reaction,playAt:m.playAt-serverOffset,at:Date.now()});
      }
      syncDesktopPair();
    } else if(m.type==='scene'){
      if(!peer?.online || !isScene(m.kind) || ![me.id,peer.id].includes(m.from) ||
        typeof m.id!=='string' || !Number.isFinite(m.playAt))return;
      scene={kind:m.kind,from:m.from,id:m.id,playAt:m.playAt,automatic:m.automatic===true};
      if(!scene.automatic)status(partnerActions[scene.kind].label+(m.playAt-serverNow()>900?'，等当前动作结束后播放':'，即将一起播放'));
      syncDesktopPair();
    } else if(m.type==='sceneEnd'){
      if(scene?.id===m.id){clearScene();syncDesktopPair();}
    } else if(m.type==='interaction'){
      if(isScene(m.kind) || !Object.hasOwn(interactionDurations,m.kind) || ![me.id,peer?.id].includes(m.target))return;
      reactions.set(m.target,m);
      lastInteractionAt=m.playAt+interactionDurations[m.kind as InteractionKind]+500;
      status(`${m.target===me.id?'收到':'已发送'}${partnerActions[m.kind as InteractionKind].label}${m.playAt-serverNow()>500?'，等当前动作结束后播放':''}`);
      if(m.target===me.id && desktop.checked){writeLocal(duoKeys.command,{...m,playAt:m.playAt-serverOffset,at:Date.now()});}
    } else if(m.type==='error'){pendingChat=null;requestedKind=undefined;status(m.message);}
    refreshControls();
  });
  ws.addEventListener('error',()=>{el('connection-status').textContent='连接失败，请检查服务地址和服务是否启动';});
  ws.addEventListener('close',e=>{
    if(socket!==ws)return;
    rps=null;chatRps(null,0);
    profileReady=false;clearScene();resetTogether();syncPool();me.online=false;if(peer)peer.online=false;reactions.clear();clearChat();renderComparison();
    if(e.code===1008 && e.reason!=='session already connected'){
      stopped=true;el('connection-status').textContent='连接被拒绝，请重新连接';
    }else el('connection-status').textContent=stopped?'连接已暂停，配对不变':'连接中断，3 秒后自动重连';
    refreshControls();if(!stopped)retry=window.setTimeout(connect,3000);
  });
}
function remembered(url:string):PairIdentity|null{
  const saved=readLocal<PairIdentity|null>(rememberedKey,null);
  return saved?.endpoint===url && typeof saved.token==='string'?saved:null;
}
function readSession(url:string):PairIdentity|null{
  // A currently open browser tab keeps its own identity; fresh sessions restore the saved partner.
  try{
    const session=JSON.parse(sessionStorage.getItem(sessionKey)||'null') as PairIdentity|null;
    if(session?.endpoint===url && typeof session.token==='string')return session;
  }catch{/* Storage can be blocked in private contexts. */}
  return connectionIdentity?.endpoint===url?connectionIdentity:remembered(url);
}
function changeOwnPresence(mode:Presence){
  if(desktop.checked){
    if(mode!=='work' && normalizePresence(readLocal(presenceKey,'work'))!=='work')return;
    if(!writeLocal(presenceKey,mode))status('无法更新桌宠状态');
  }else{
    webPresence=mode;webPresenceAt=serverNow();localAction=null;publish(true);
  }
}
button('resume-work').onclick=()=>changeOwnPresence('work');
function ownState():void {
  const now=serverNow(),wall=Date.now();
  desktopSource=desktop.checked?readLocal<DesktopDuoState|null>(duoKeys.state,null):null;
  if(desktopSource && wall-desktopSource.at>=0 && wall-desktopSource.at<2000){
    const source=desktopSource;
    const mode=normalizePresence(source.mode);
    me.character=source.character;me.state=mode!=='work'
      ? {mode,activity:'idle',action:null,startedAt:now-(source.modeElapsed??0)-(wall-source.at),busyUntil:0}
      : {activity:share.checked?source.activity:'idle',action:source.action,startedAt:now-source.elapsed-(wall-source.at),busyUntil:now+Math.max(0,source.busyFor-(wall-source.at)),...(share.checked?{typingCount:source.typingCount,typingAt:source.typingAt===undefined?undefined:source.typingAt+serverOffset}:{} )};
  }else{
    desktopSource=null;me.character=character.value==='布布'?'布布':'一二';
    const action=previewActions.find(x=>x.id===localAction?.id);
    const duration=action?action.coreMs+recoveryMs(action,me.character):0;
    if(localAction && now-localAction.startedAt>=duration)localAction=null;
    me.state={activity:share.checked && wall<activityUntil?localActivity:'idle',action:localAction?.id??null,startedAt:localAction?.startedAt??0,busyUntil:localAction?localAction.startedAt+duration:now,...(share.checked?{typingCount:localTypingCount,typingAt:localTypingAt+serverOffset}:{})};
  }
  if(!desktop.checked && webPresence!=='work')me.state={...freshState(),mode:webPresence,startedAt:webPresenceAt};
  me.name=nickname.value.trim()||'你';me.acceptInteractions=receive.checked;
}
function publish(force=false){
  ownState();if(!profileReady)return;
  const allowIdle=autoScenes.checked && share.checked && (desktop.checked?!!desktopSource && !desktopSource.hidden:!document.hidden);
  const state={allowIdle,mode:me.state.mode,activity:me.state.activity,action:me.state.action,elapsed:me.state.action?Math.max(0,serverNow()-me.state.startedAt):0,busyFor:Math.max(0,me.state.busyUntil-serverNow()),typingCount:me.state.typingCount};
  const signature=JSON.stringify([me.character,allowIdle,state.mode,state.activity,state.action,Math.round(me.state.startedAt/100),state.typingCount]);
  if(force || signature!==lastState || Date.now()-lastPublish>=3000){
    if(desktopSource)send({type:'profile',name:nickname.value,character:me.character,acceptInteractions:receive.checked});
    send({type:'state',...state});lastState=signature;lastPublish=Date.now();
  }
}
el<HTMLFormElement>('connect-form').addEventListener('submit',e=>{e.preventDefault();connect();});
button('disconnect').addEventListener('click',()=>{
  stopped=true;clearTimeout(retry);pendingRoomAction=null;
  socket?.close();el('connection-status').textContent='连接已暂停，配对不变';refreshControls();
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
endpoint.addEventListener('change',savePreferences);
for(const option of [share,autoScenes])option.addEventListener('change',()=>{savePreferences();publish(true);});
for(const option of [shareTotals,comparisonShare])option.addEventListener('change',()=>{
  shareTotals.checked=comparisonShare.checked=option.checked;
  savePreferences();publishDaily();renderComparison();
});
desktop.addEventListener('change',()=>{savePreferences();publish(true);status(desktop.checked?'已请求同步本机桌宠；主窗口须保持运行':'已切换为此窗口独立测试');});
button('play').addEventListener('click',()=>{
  if(desktop.checked){status('请取消“同步本机桌宠主窗口”后测试，或在桌宠主窗口选择动作');return;}
  localAction=select('action').value?{id:select('action').value,startedAt:serverNow()}:null;publish(true);
});
function togetherBlock():string {
  if(!profileReady || !peer?.online)return '请先与在线伙伴配对';
  if(me.togetherVersion!==1 || peer.togetherVersion!==1)return '双方客户端和配对服务更新后可用';
  if(!receive.checked || !peer.acceptInteractions)return '请双方开启接收互动';
  if(normalizePresence(me.state.mode)!=='work' || normalizePresence(peer.state.mode)!=='work')return '请双方回到工作状态';
  return together || scene || poolGame || rps || lastInteractionAt>serverNow()?'请先结束当前活动':'';
}
function actTogether(command:TogetherCommand):boolean{
  if(command.op==='invite'){
    const reason=togetherBlock();
    if(reason){status(reason);return false;}
    requestedKind=command.kind;
  }else{
    if(!together || command.id!==together.id)return false;
    if(command.op==='accept' && (!receive.checked || normalizePresence(me.state.mode)!=='work'))return false;
    approvedId=command.op==='accept'?command.id:undefined;
  }
  send({type:'together',...command});
  return true;
}
function rpsBlock():string {
  if(together)return '请先结束共同活动';
  if(!profileReady || !peer?.online)return '伙伴尚未在线';
  if(!rpsSupported || peer.rpsVersion!==1)return '双方和配对服务更新后可玩';
  if(!peer.acceptInteractions)return '伙伴开启了免打扰';
  if(rps && rps.phase!=='done')return '已有一局在进行';
  if(poolGame&&poolGame.phase!=='done')return '先结束当前台球对局';
  return '';
}
function actOnRps(command:RpsCommand):boolean {
  if(command.op==='invite'){
    const reason=rpsBlock();
    if(reason){status(reason);return false;}
  } else if(command.id!==rps?.id) return false;
  send({type:'game',game:'rps',...command});
  return true;
}
function reminderBlock():string {
  if(!profileReady || !peer?.online)return '伙伴尚未在线';
  if(!reminderSupported || peer.reminderVersion!==1)return '双方和配对服务更新后可用';
  if(!peer.acceptInteractions)return '伙伴开启了免打扰';
  if(Date.now()<lastReminderAt)return '刚提醒过，请稍等几秒';
  return '';
}
function setReminderStatus(text:string){
  status(text);reminderStatus={text,until:Date.now()+4000};
}
function replyToReminder(id:string,response:ReminderResponse):boolean {
  const note=incomingReminders.get(id);
  if(!profileReady || !peer?.online || !note?.canReply || note.expiresAt<=Date.now() || !['done','later'].includes(response))return false;
  send({type:'reminderReply',id,response});return true;
}
function remindPartner(kind:PartnerReminderKind):boolean {
  const reason=reminderBlock();
  if(reason){setReminderStatus(reason);return false;}
  lastReminderAt=Date.now()+5000;
  send({type:'remind',kind});refreshControls();
  return true;
}
function interact(kind=select('interaction').value as InteractionKind):boolean {
  if(button('send').disabled || actionButtons.get(kind)?.disabled){status(peer?.online?'暂时无法互动，请检查动作冷却、对方角色或免打扰设置':'对方尚未在线');return false;}
  send({type:'interact',kind});
  return true;
}
button('send').addEventListener('click',()=>interact());peerCanvas.addEventListener('click',()=>interact());
peerCanvas.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();interact();}});
function activity(kind:Activity){localActivity=kind;activityUntil=Date.now()+(kind==='typing'?900:500);publish();}
selfCanvas.addEventListener('keydown',e=>{if(!e.repeat){localTypingCount++;localTypingAt=Date.now();}if(!e.ctrlKey&&!e.metaKey&&!e.altKey){if(e.code==='Space')e.preventDefault();activity('typing');}});
selfCanvas.addEventListener('pointerdown',()=>{selfCanvas.focus();activity('mouse');});
selfCanvas.addEventListener('pointermove',()=>activity('mouse'));
function updateChatCount(){el('chat-count').textContent=`${[...chatText.value.trim()].length} / 120`;refreshControls();}
chatText.addEventListener('input',()=>{localTypingCount++;localTypingAt=Date.now();updateChatCount();activity('typing');});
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
  if(scene){
    if(serverNow()>=scene.playAt+interactionDurations[scene.kind])clearScene();
    else if(!scene.automatic && serverNow()>=scene.playAt && el('event-status').textContent?.startsWith(partnerActions[scene.kind].label)){
      const text=partnerActions[scene.kind].label+' · 正在一起播放';
      if(el('event-status').textContent!==text)status(text);
    }
  }
  chatTogether(together,serverNow(),me.id);
  publish();refreshControls();updateBubbles();syncDesktopPair();
  if(!tauri)chatRps(rps,serverNow());
},250);
window.setInterval(()=>{send({type:'ping',sentAt:Date.now()});publishDaily();},dailySyncMs);
window.setInterval(renderComparison,1000);
const labels={idle:'空闲',typing:'正在打字',mouse:'正在使用鼠标'};
function frame(time:number){
  requestAnimationFrame(frame);if(compactPanel || time-lastFrame<33 || document.hidden)return;lastFrame=time;
  ownState();const now=serverNow();
  for(const [id,reaction] of reactions)if(now>reaction.playAt+interactionDurations[reaction.kind])reactions.delete(id);
  drawDuoMember(selfCtx,{...me,online:true},now,reactions.get(me.id),{together,scene,dir:1,keyProjection,rps:rpsFrame(rps,now,'mine')});
  const other=peer??{id:'waiting',name:'等待小伙伴',character:me.character==='一二'?'布布':'一二',online:false,acceptInteractions:false,state:freshState()};
  peerCtx.globalAlpha=other.online?1:0.45;drawDuoMember(peerCtx,other,now,reactions.get(other.id),{together,scene,dir:-1,keyProjection,rps:rpsFrame(rps,now,'other')});peerCtx.globalAlpha=1;
  el('self-name').textContent=`${me.name} · ${me.character}（你）`;
  el('peer-name').textContent=peer?`${peer.name} · ${peer.character}`:'等待小伙伴';
  const describe=(m:DuoMember)=>together?activityText(together,now,m.id):scene?(now<scene.playAt?'互动已排队':partnerActions[scene.kind].label):normalizePresence(m.state.mode)!=='work'?presenceLabels[normalizePresence(m.state.mode)]:reactions.get(m.id)?(now<reactions.get(m.id)!.playAt?'互动已排队':'互动中'):m.state.action?(previewActions.find(x=>x.id===m.state.action)?.label??'动作中'):labels[m.state.activity];
  el('self-state').textContent=describe(me);
  el('peer-state').textContent=peer?(peer.online?describe(peer):'离线'):'未配对';
}
preloadStickers();refreshControls();renderHistory();syncPool();requestAnimationFrame(frame);
if(compactPanel){
  document.body.classList.add('compact-panel');
  const initialMode=new URLSearchParams(location.search).get('panel')==='chat'?'chat':'room';
  showPanel(initialMode);
  if(tauri){
    const current=tauri.window.getCurrentWindow();
    void current.listen<string>('duo-panel-mode',({payload})=>showPanel(payload==='chat'?'chat':'room'));
    void current.listen<string>('duo-chat-side',({payload})=>{document.body.dataset.bubbleSide=payload;});
    void current.listen<PetPreferences>('pet-preferences',({payload})=>{character.value=payload.character;keyProjection=payload.keyProjection;savePreferences();});
  }
}
function resumeSavedPair(){
  try{if(remembered(new URL(endpoint.value).href) && stopped)connect();}catch{/* Wait for a valid address. */}
}
if(tauri)void tauri.core.invoke<PetSettings>('get_pet_settings').then(settings=>{
  if(desktop.checked)character.value=settings.preferences.character;
  keyProjection=settings.preferences.keyProjection;
}).catch(()=>{/* Use the saved profile if native settings are unavailable. */}).finally(resumeSavedPair);
else resumeSavedPair();
for(const tab of document.querySelectorAll<HTMLButtonElement>('[data-panel-tab]'))tab.addEventListener('click',()=>showPanel(tab.dataset.panelTab==='chat'?'chat':'room',true));
