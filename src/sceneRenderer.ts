import {bearToScene, drawBearScene, type Character, type PawMotion, type Workstation} from './bearScene';
import {oval} from './drawUtils';
import {deskIdlePoseAt, deskIdleExitPoseAt, type BearIdlePose} from './idleActions';
import {keyForCode,keyPoint} from './keyboard';
import {sceneMotion, type SceneMotion, type SceneProp} from './sceneMotion';
import {interactionDurations,type PairScene,type SceneKind} from './duoTypes';

const heart=new Path2D('M0 14 C-5 10 -22 -2 -13 -12 Q-6 -18 0 -9 Q8 -19 15 -10 C22 -2 5 11 0 14Z');
const cup=new Path2D('M-15 -17 L-12 18 Q-12 22 -8 22 H8 Q12 22 12 18 L15 -17Z');
const chicken=new Path2D('M-8 10 C-20 8 -27 -6 -16 -17 C-3 -29 13 -16 13 -6 Q12 11 -8 10Z');
const bone=new Path2D('M0 6 L9 15 C7 23 16 25 17 19 C25 19 23 10 17 11 L9 1Z');
const glint=new Path2D('M0 -9 Q1 -1 7 0 Q1 1 0 9 Q-1 1 -7 0 Q-1 -1 0 -9Z');
function paint(ctx:CanvasRenderingContext2D,path:Path2D,fill:string,stroke:string){
  ctx.fillStyle=fill;ctx.strokeStyle=stroke;ctx.fill(path);ctx.stroke(path);
}
function drawProp(ctx:CanvasRenderingContext2D,kind:SceneProp){
  ctx.lineWidth=2.2;
  if(kind==='heart'){
    paint(ctx,heart,'#ff7995','#993f54');
    ctx.fillStyle='#ffe5ef';oval(ctx,-9,-8,3.5,1.8,-0.7);
  }else if(kind==='milk'){
    ctx.strokeStyle='#874c55';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(4,-13);ctx.lineTo(0,-27);ctx.stroke();
    ctx.lineWidth=2.2;paint(ctx,cup,'#ffd4a3','#743f34');
    ctx.fillStyle='#714135';
    for(const [x,y] of [[-7,15],[0,16],[7,14],[-4,9],[4,8]])oval(ctx,x,y,2.6,2.6);
    ctx.fillStyle='#fff0dd';ctx.beginPath();ctx.roundRect(-17,-19,34,6,3);ctx.fill();ctx.stroke();
    ctx.save();ctx.translate(0,-4);ctx.scale(.39,.39);drawProp(ctx,'heart');ctx.restore();
  }else{
    paint(ctx,bone,'#fff6da','#6e3825');paint(ctx,chicken,'#e89337','#6e3825');
    ctx.fillStyle='#ffcf68';oval(ctx,-10,-12,6,2.8,-0.49);
    ctx.fillStyle='#b95c2c';oval(ctx,4,0,3,2);oval(ctx,-3,4,2,1.4);
  }
}
function drawAccents(ctx:CanvasRenderingContext2D,p:SceneMotion,dir:number){
  ctx.save();
  const m=bearToScene;
  ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
  ctx.lineJoin='round';ctx.lineCap='round';
  if(p.prop && p.prop.scale>0){
    const {x,y,angle,scale,kind}=p.prop;
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);drawProp(ctx,kind);ctx.restore();
  }
  if(p.heart>0){
    ctx.save();ctx.translate(120+dir*85,57-16*p.heart);ctx.scale(.8*p.heart,.8*p.heart);
    drawProp(ctx,'heart');ctx.translate(-dir*24,-17);ctx.scale(.58,.58);drawProp(ctx,'heart');ctx.restore();
  }
  if(p.surprise>0){
    ctx.save();ctx.translate(120+dir*88,66);ctx.scale(p.surprise,p.surprise);
    ctx.strokeStyle='#90462c';ctx.lineWidth=4;
    ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(0,-3);ctx.moveTo(0,4);ctx.lineTo(0,5);ctx.stroke();ctx.restore();
  }
  if(p.flash>0){
    for(const [x,y] of [[125,62],[106,69],[131,111]]){
      ctx.save();ctx.translate(120+dir*x,y);ctx.scale(p.flash,p.flash);ctx.lineWidth=1.8;
      paint(ctx,glint,'#ffdf78','#b96729');ctx.restore();
    }
  }
  ctx.restore();
}

export function drawSceneRole(ctx:CanvasRenderingContext2D,work:Workstation,character:Character,kind:SceneKind,t:number,lead:boolean,dir:1|-1){
  const p=sceneMotion(kind,t,lead,dir);
  let idle:BearIdlePose|null=p.gesture?{kind:p.gesture.kind,pose:p.gesture}:null;
  if(p.phone!==undefined){
    const phone=deskIdlePoseAt('phone',Math.min(2450,p.phone),character);
    const pose=phone && p.phone>=2450?deskIdleExitPoseAt(phone,p.phone-2450):phone;
    if(pose?.kind==='phone')idle=pose;
  }
  let left:PawMotion|null=null,right:PawMotion|null=null;
  if(p.typing>0){
    const pressDepths=new Map(work.pressDepths);
    work={...work,pressDepths};
    for(const [i,code] of ['KeyD','KeyJ'].entries()){
      const key=keyForCode(code,work.keyboardLayout);
      if(!key)continue;
      const depth=(1+Math.sin(t/42+i*Math.PI))*.5*p.typing;
      pressDepths.set(key,depth);
      const paw={aim:keyPoint(key,depth,work.devicesFacePet,work.keyboardLayout),swing:p.typing,pressDepth:depth};
      if(key.normal.hand==='left')left=paw;else right=paw;
    }
  }
  const hit=drawBearScene(ctx,left,right,work,character,'left',{x:0,y:0,amount:0},null,undefined,1,idle,false,
    {x:p.look,y:0},0,{headRot:p.tilt,headY:p.dip,bodyY:0,bodyScaleY:1,eyeOpen:1-p.blink,gazeX:0,gazeY:0});
  drawAccents(ctx,p,dir);
  return hit;
}

export function scenePlaying(scene:PairScene|undefined,now:number):scene is PairScene{
  return !!scene && now>=scene.playAt && now<scene.playAt+interactionDurations[scene.kind];
}
