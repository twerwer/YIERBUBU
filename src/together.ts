import catalog from '../together.json';

export type TogetherKind=keyof typeof catalog;
export type TogetherCommand={op:'invite';kind:TogetherKind;minutes?:number} | {op:'accept'|'decline'|'cancel';id:string};
interface Base {id:string;from:string;kind:TogetherKind;minutes:number;deadline:number}
export type Together=Base & ({phase:'invite'}|{phase:'active';startAt:number;animationAt:number});
export const activities=catalog;

export function validActivity(value:Partial<Together>,me:string,peer:string):value is Together{
  if(typeof value?.id!=='string'|| (value.from!==me && value.from!==peer) || !value.kind ||
      !Object.hasOwn(catalog,value.kind) || !Number.isFinite(value.deadline))return false;
  if(value.kind==='focus' ? !catalog.focus.minutes.includes(value.minutes??0) : value.minutes!==0)return false;
  if(value.phase==='invite')return true;
  return value.phase==='active' && Number.isFinite(value.startAt) && value.animationAt===value.startAt!+value.minutes!*60000 &&
    value.deadline===value.animationAt+catalog[value.kind].animationMs;
}
export function togetherFrame(task:Together|undefined,now:number){
  if(task?.phase!=='active' || now<task.animationAt || now>=task.deadline)return;
  return {kind:task.kind,elapsed:now-task.animationAt};
}
export function remaining(ms:number){
  const seconds=Math.max(0,Math.ceil(ms/1000));
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}
export function activityText(task:Together,now:number,me:string){
  const title=catalog[task.kind].label;
  if(task.phase==='invite')return (task.from===me?'等回应 · ':'')+title+(task.minutes?' '+task.minutes+' 分钟':'')+' · '+remaining(task.deadline-now);
  if(now<task.startAt)return title+' · 准备中';
  if(task.kind==='focus')return now<task.animationAt?'专注 '+remaining(task.animationAt-now):'专注完成！';
  return task.kind==='off'?'收工啦！':'晚安，好梦';
}
export function createTogetherPanel(root:HTMLElement,send:(action:TogetherCommand)=>void){
  const text=document.createElement('span');
  text.className='rps-info';
  const controls=document.createElement('div');
  controls.className='together-actions';
  root.append(text,controls);
  let previous='';
  return (task:Together|undefined,now:number,me:string)=>{
    root.hidden=!task;
    if(!task){previous='';return;}
    const key=task.id+task.phase;
    const label=activityText(task,now,me);
    if(text.textContent!==label)text.textContent=label;
    if(previous===key)return;
    previous=key;
    controls.replaceChildren();
    function button(label:string,op:'accept'|'decline'|'cancel'){
      const b=document.createElement('button');
      b.type='button';b.textContent=label;
      b.onclick=()=>send({op,id:task!.id});
      controls.append(b);
    }
    if(task.phase==='invite' && task.from!==me){
      button('接受','accept');button('婉拒','decline');
    }else button(task.phase==='invite'?'撤回':'结束','cancel');
  };
}
