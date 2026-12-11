import {drawBearScene,type Workstation,type PawMotion} from './bearScene';
import {drawCheekPinchFrame} from './cheekPinch';
import {mouseHomeFor} from './mouse';
import {keyForCode,keyPoint} from './keyboard';
import {lifePoseAt} from './lifeMotion';
import {previewActions,renderPreview} from './previewRenderer';
import {type DuoMember,type DuoInteraction,interactionDurations} from './duoTypes';
import {typingTaps} from './pairTyping';

export function drawDuoMember(ctx:CanvasRenderingContext2D,member:DuoMember,now:number,reaction?:DuoInteraction,showThought=true):void {
  const elapsed=reaction?now-reaction.playAt:-1;
  const reacting=elapsed>=0 && elapsed<interactionDurations[reaction!.kind];
  const action=previewActions.find(x=>x.id===(reacting?reaction!.kind:member.state.action));
  if(action && member.online) {
    const t=reacting?elapsed:now-member.state.startedAt;
    const duration=reacting?interactionDurations[reaction!.kind]:action.coreMs+500;
    if(t>=0 && t<duration){renderPreview(ctx,action,member.character,t,null,false,showThought);return;}
  }
  ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,600,500);
  const depths=new Map();
  const workstation:Workstation={mouse:mouseHomeFor('87'),pressDepths:depths,devicesFacePet:false,keyboardLayout:'87'};
  const phase=reacting?Math.sin(Math.PI*elapsed/interactionDurations[reaction!.kind]):0;
  if(reacting && reaction?.kind==='poke') {
    drawCheekPinchFrame(ctx,workstation,member.character,{x:14*phase,y:4*phase,amount:phase,returning:elapsed>900});return;
  }
  let left:PawMotion|null=null,right:PawMotion|null=null;
  if(member.online && !reacting && member.state.activity==='typing') {
    // Older servers share only a coarse activity; retain a varied fallback for them.
    const typing=member.state.typingCount===undefined
      ? {typingCount:Math.floor(now/120),typingAt:Math.floor(now/120)*120,typingBurst:1}
      : member.state;
    for(const {code,depth} of typingTaps(member.id,typing,now)) {
      const key=keyForCode(code,'87')!;
      depths.set(key,Math.max(depths.get(key)??0,depth));
      const paw={aim:keyPoint(key,depth,false,'87'),swing:1,pressDepth:depth};
      if(key.normal.hand==='left')left=paw;else right=paw;
    }
  } else if(member.online && !reacting && member.state.activity==='mouse') {
    left={aim:workstation.mouse,swing:1,pressDepth:(Math.sin(now/150)+1)/2,mouseGrip:1};
  }
  drawBearScene(ctx,left,right,workstation,member.character,'left',{x:phase*Math.sin(elapsed/130)*13,y:phase*3,amount:reacting?phase:0},null,undefined,1,null,false,undefined,0,lifePoseAt(now,now-5000));
}
