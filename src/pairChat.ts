import {readLocal,writeLocal} from './companion';

export interface ChatMessage { id:string; from:string; name:string; text:string; at:number }
export interface Conversation { label:string; messages:ChatMessage[] }
const key = 'yierbubu-duo-history-v1';
const limit = 100;

export function loadChatHistory(): Record<string,Conversation> {
  const saved = readLocal<unknown>(key,{});
  return saved && typeof saved==='object' && !Array.isArray(saved) ? saved as Record<string,Conversation> : {};
}

export function appendChat(history:Record<string,Conversation>, thread:string, label:string, message:ChatMessage):Record<string,Conversation> {
  const { [thread]: previous, ...other } = history;
  const messages = Array.isArray(previous?.messages) ? previous.messages : [];
  if (messages.some(item => item?.id===message.id)) return history;
  // 按最近活跃排序，最多保留 8 个本机对话、每个 100 条。
  return {...Object.fromEntries(Object.entries(other).slice(-7)),[thread]:{label,messages:[...messages.slice(1-limit),message]}};
}

export function saveChatHistory(history:Record<string,Conversation>):boolean { return writeLocal(key,history); }

export function chatThread(endpoint:string,me:string,peer:string):string { return JSON.stringify([endpoint,me,peer]); }

const unreadKey='yierbubu-duo-unread-v1';
export function loadUnread():Record<string,number> {
  const saved=readLocal<unknown>(unreadKey,{});
  if(!saved || typeof saved!=='object' || Array.isArray(saved))return {};
  return Object.fromEntries(Object.entries(saved).filter(([,count])=>Number.isInteger(count) && Number(count)>0).map(([thread,count])=>[thread,Math.min(999,Number(count))]));
}
export function saveUnread(unread:Record<string,number>):boolean{return writeLocal(unreadKey,unread);}
export function receiveUnread(unread:Record<string,number>,thread:string,own:boolean,reading:boolean):Record<string,number>{
  if(own)return unread;
  return {...unread,[thread]:reading?0:Math.min(999,(unread[thread]||0)+1)};
}
