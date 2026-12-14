import { localRequestId, readLocal, writeLocal } from './companion';

export interface PoolBall {id:number;x:number;y:number}
export interface PoolShot {at:number;ms:number;step:number;ids:number[];frames:([number,number]|null)[][]}
export interface PoolGame {
  id:string;phase:'invite'|'play'|'done';incoming:boolean;deadline?:number;me:string;other:string;name:string;
  paused:boolean;turn?:string;score?:Record<string,number>;rev?:number;balls?:PoolBall[];
  place?:boolean;shot?:PoolShot;winner?:string;note?:string;
}
export interface PoolView {game:PoolGame|null;offset:number;notice?:string;connected:boolean}
export type PoolCommand={op:'invite'}|{op:'open'}
  |{op:'accept'|'decline'|'leave';id:string}
  |{op:'shoot';id:string;rev:number;angle:number;power:number}
  |{op:'place';id:string;rev:number;x:number;y:number};
export const poolViewKey='yierbubu-pool-view',poolRequestKey='yierbubu-pool-request';
export interface PoolRequest {id:string;at:number;command:PoolCommand}
export function poolRequest(command: PoolCommand):boolean {
  return writeLocal(poolRequestKey,{id:localRequestId(),at:Date.now(),command} satisfies PoolRequest);
}

export function mountPoolInvite(root:HTMLElement, send:(command:PoolCommand)=>void){
  const note=document.createElement('span');note.setAttribute('role','status');
  const primary=document.createElement('button'),secondary=document.createElement('button');
  primary.type=secondary.type='button';root.append(note,primary,secondary);
  let key='';
  return (game:PoolGame|null)=>{
    const signature=game?.id+':'+game?.phase;
    if(key===signature)return;
    key=signature;root.hidden=!game;
    if(!game)return;
    const {id}=game;
    primary.hidden=false;secondary.hidden=true;
    if(game.phase==='invite'){
      note.textContent=game.incoming?game.name+' 邀你打台球':'已邀请伙伴打台球';
      primary.textContent=game.incoming?'同意':'取消邀请';
      primary.onclick=()=>send({op:game.incoming?'accept':'leave',id});
      if(game.incoming){
        secondary.hidden=false;secondary.textContent='谢绝';
        secondary.onclick=()=>send({op:'decline',id});
      }
    }else{
      note.textContent=game.phase==='done'?'台球已结束':'台球对局';
      primary.textContent='打开球桌';primary.onclick=()=>send({op:'open'});
    }
  };
}

export function subscribePool(listener:(view:PoolView)=>void):void {
  const load=()=>listener(readLocal<PoolView>(poolViewKey,{game:null,offset:0,connected:false}));
  window.addEventListener('storage',e=>{if(e.key===poolViewKey||e.key===null)load();});
  load();
}
