import {drawBearScene,type Workstation,type PawMotion} from './bearScene';
import {getAppearance} from './appearance';
import {drawCheekPinchFrame} from './cheekPinch';
import {mouseHomeFor} from './mouse';
import {keyForCode,keyPoint} from './keyboard';
import {lifePoseAt} from './lifeMotion';
import {previewActions,renderPreview} from './previewRenderer';
import {type DuoMember,type DuoInteraction,interactionDurations} from './duoTypes';
import {togetherFrame,type Together} from './together';
import {drawTogether} from './togetherRenderer';
import {drawSceneRole,scenePlaying} from './sceneRenderer';
import type {PairScene} from './duoTypes';
import type {RpsPose} from './rpsMotion';
import {drawPresence} from './drawPresence';
import {normalizePresence} from './presence';
import {typingTaps} from './pairTyping';
import {addCanvasKeyProjection,clearCanvasKeyProjections,drawCanvasKeyProjections,type CanvasKeyProjection} from './keyProjection';

const projectionsByCanvas=new WeakMap<CanvasRenderingContext2D,{
  owner:string; lastAt:number; caps:CanvasKeyProjection[];
}>();

function clearDuoProjections(ctx:CanvasRenderingContext2D):void {
  const state=projectionsByCanvas.get(ctx);
  if(state)clearCanvasKeyProjections(state.caps);
  projectionsByCanvas.delete(ctx);
}

/** Use the same anonymous keycaps as the paired typing animation; never project actual input. */
function drawDuoProjections(ctx:CanvasRenderingContext2D,member:DuoMember,now:number,taps:ReturnType<typeof typingTaps>,enabled:boolean):void {
  if(!member.online || !enabled){
    clearDuoProjections(ctx);
    return;
  }
  const owner=member.id+'|'+member.character+'|'+getAppearance().keyboardTheme;
  let state=projectionsByCanvas.get(ctx);
  if(state?.owner!==owner){
    clearDuoProjections(ctx);
    state={owner,lastAt:-Infinity,caps:[]};
    projectionsByCanvas.set(ctx,state);
  }
  const frameAt=performance.now();
  for(const tap of taps){
    if(tap.at<=state.lastAt)continue;
    state.lastAt=tap.at;
    const key=keyForCode(tap.code,'87');
    if(key)addCanvasKeyProjection(state.caps,key,member.character,false,'87',frameAt-(now-tap.at));
  }
  ctx.save();
  ctx.setTransform(2,0,0,2,0,0);
  drawCanvasKeyProjections(ctx,state.caps,frameAt);
  ctx.restore();
}

export function drawDuoMember(ctx:CanvasRenderingContext2D,member:DuoMember,now:number,reaction?:DuoInteraction,options:{together?:Together;scene?:PairScene;dir?:1|-1;showThought?:boolean;keyProjection?:boolean;rps?:RpsPose|null}={}):void {
  const mode = normalizePresence(member.state.mode);
  if (member.online && mode !== 'work') {
    clearDuoProjections(ctx);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 600, 500);
    drawPresence(ctx, mode, now - member.state.startedAt, member.character, {
      mouse: mouseHomeFor('87'), pressDepths: new Map(), devicesFacePet: false, keyboardLayout: '87',
    });
    return;
  }
  if (member.online && options.rps) {
    clearDuoProjections(ctx);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 600, 500);
    drawBearScene(ctx, null, null, { mouse: mouseHomeFor('87'), pressDepths: new Map(), devicesFacePet: false, keyboardLayout: '87' },
      member.character, 'left', { x: 0, y: 0, amount: 0 }, null, undefined, 1, { kind: 'rps', pose: options.rps });
    return;
  }
  const activity=togetherFrame(options.together,now);
  if(member.online && activity){
    clearDuoProjections(ctx);
    ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,600,500);
    drawTogether(ctx,{mouse:mouseHomeFor('87'),pressDepths:new Map(),devicesFacePet:false,keyboardLayout:'87'},
      member.character,activity.kind,activity.elapsed);
    return;
  }
  const scene=options.scene;
  if(member.online && scenePlaying(scene,now)){
    clearDuoProjections(ctx);
    ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,600,500);
    drawSceneRole(ctx,{mouse:mouseHomeFor('87'),pressDepths:new Map(),devicesFacePet:false,keyboardLayout:'87'},
      member.character,scene.kind,now-scene.playAt,member.id===scene.from,options.dir??1);
    return;
  }
  const elapsed=reaction?now-reaction.playAt:-1;
  const reacting=elapsed>=0 && elapsed<interactionDurations[reaction!.kind];
  const action=previewActions.find(x=>x.id===(reacting?reaction!.kind:member.state.action));
  if(action && member.online) {
    const t=reacting?elapsed:now-member.state.startedAt;
    const duration=reacting?interactionDurations[reaction!.kind]:action.coreMs+500;
    if(t>=0 && t<duration){clearDuoProjections(ctx);renderPreview(ctx,action,member.character,t,null,false,options.showThought!==false);return;}
  }
  ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,600,500);
  const depths=new Map();
  const workstation:Workstation={mouse:mouseHomeFor('87'),pressDepths:depths,devicesFacePet:false,keyboardLayout:'87'};
  const phase=reacting?Math.sin(Math.PI*elapsed/interactionDurations[reaction!.kind]):0;
  if(reacting && reaction?.kind==='poke') {
    clearDuoProjections(ctx);
    drawCheekPinchFrame(ctx,workstation,member.character,{x:14*phase,y:4*phase,amount:phase,returning:elapsed>900});return;
  }
  let left:PawMotion|null=null,right:PawMotion|null=null;
  let projectedTaps:ReturnType<typeof typingTaps>=[];
  if(member.online && !reacting && member.state.activity==='typing') {
    // Older servers share only a coarse activity; retain a varied fallback for them.
    const typing=member.state.typingCount===undefined
      ? {typingCount:Math.floor(now/120),typingAt:Math.floor(now/120)*120,typingBurst:1}
      : member.state;
    const taps=typingTaps(member.id,typing,now);
    if(member.state.typingCount!==undefined)projectedTaps=taps;
    for(const {code,depth} of taps) {
      const key=keyForCode(code,'87')!;
      depths.set(key,Math.max(depths.get(key)??0,depth));
      const paw={aim:keyPoint(key,depth,false,'87'),swing:1,pressDepth:depth};
      if(key.normal.hand==='left')left=paw;else right=paw;
    }
  } else if(member.online && !reacting && member.state.activity==='mouse') {
    left={aim:workstation.mouse,swing:1,pressDepth:(Math.sin(now/150)+1)/2,mouseGrip:1};
  }
  drawBearScene(ctx,left,right,workstation,member.character,'left',{x:phase*Math.sin(elapsed/130)*13,y:phase*3,amount:reacting?phase:0},null,undefined,1,null,false,undefined,0,lifePoseAt(now,now-5000));
  drawDuoProjections(ctx,member,now,projectedTaps,options.keyProjection===true && !reacting);
}
