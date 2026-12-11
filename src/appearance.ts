import {readLocal,writeLocal} from './companion';

export const appearanceKey='yierbubu.pet.appearance';
export const keyboardThemes={original:'角色原色',mint:'薄荷绿',lavender:'薰衣草紫',mocha:'奶咖色'} as const;
export const deskDecorations={none:'不摆放',plant:'小盆栽',star:'星星摆件'} as const;
export interface Appearance {keyboardTheme:keyof typeof keyboardThemes;decoration:keyof typeof deskDecorations}
export const defaultAppearance:Readonly<Appearance>={keyboardTheme:'original',decoration:'none'};
export function normalizeAppearance(value:unknown):Appearance {
  const saved=value && typeof value==='object'?value as Partial<Appearance>:{};
  return {
    keyboardTheme:typeof saved.keyboardTheme==='string' && Object.hasOwn(keyboardThemes,saved.keyboardTheme)?saved.keyboardTheme:'original',
    decoration:typeof saved.decoration==='string' && Object.hasOwn(deskDecorations,saved.decoration)?saved.decoration:'none',
  };
}
let current=normalizeAppearance(readLocal(appearanceKey,null));
export function getAppearance():Readonly<Appearance>{return current;}
export function saveAppearance(value:unknown):boolean {
  const next=normalizeAppearance(value);
  if(!writeLocal(appearanceKey,next))return false;
  current=next;
  window.dispatchEvent(new Event('pet-appearance'));
  return true;
}
if(typeof window!=='undefined')window.addEventListener('storage',event=>{
  if(event.key!==appearanceKey && event.key!==null)return;
  current=normalizeAppearance(readLocal(appearanceKey,null));
  window.dispatchEvent(new Event('pet-appearance'));
});

export function drawDeskDecoration(ctx:CanvasRenderingContext2D):void {
  const kind=current.decoration;
  if(kind==='none')return;
  // Keep the left-side mouse area free in every keyboard layout and orientation.
  ctx.save();ctx.translate(565,409);ctx.lineWidth=2;ctx.lineJoin='round';ctx.strokeStyle='#715344';
  ctx.fillStyle='#71534420';ctx.beginPath();ctx.ellipse(0,14,22,5,0,0,Math.PI*2);ctx.fill();
  if(kind==='plant'){
    ctx.strokeStyle='#4f7855';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-35);ctx.stroke();
    ctx.fillStyle='#85b98a';
    for(const [x,y,angle] of [[-8,-25,-0.6],[9,-34,0.6],[-7,-41,-0.6]]){
      ctx.beginPath();ctx.ellipse(x,y,10,5,angle,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    ctx.lineWidth=2;ctx.strokeStyle='#936950';ctx.fillStyle='#e7b491';ctx.beginPath();
    ctx.moveTo(-17,-4);ctx.lineTo(17,-4);ctx.lineTo(12,14);ctx.lineTo(-12,14);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#f2c7a8';ctx.fillRect(-18,-7,36,6);ctx.strokeRect(-18,-7,36,6);
  }else{
    ctx.fillStyle='#bd9475';ctx.fillRect(-3,-11,6,24);ctx.strokeRect(-3,-11,6,24);
    ctx.fillStyle='#ffe29a';ctx.beginPath();
    for(let i=0;i<10;i++){const angle=-Math.PI/2+i*Math.PI/5,r=i%2?10:21;const x=Math.cos(angle)*r,y=-28+Math.sin(angle)*r;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
    ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#e8c8a5';ctx.beginPath();ctx.ellipse(0,13,17,5,0,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
  ctx.restore();
}
