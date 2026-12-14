import './appearancePanel.css';
import {getAppearance,saveAppearance,defaultAppearance,keyboardThemes,deskDecorations,drawDeskDecoration} from './appearance';
import {drawKeyboard} from './keyboard';
import {drawMouse,mouseHomeFor} from './mouse';

export function mountAppearancePanel(root:HTMLElement):void {
  const title=document.createElement('h3');title.textContent='键盘与桌面';
  const hint=document.createElement('p');hint.textContent='仅修改本机自己和伙伴的外观，即时生效。';
  const canvas=document.createElement('canvas');canvas.width=600;canvas.height=165;canvas.setAttribute('role','img');
  const fields=document.createElement('div');fields.className='appearance-fields';
  const theme=document.createElement('select'),decoration=document.createElement('select');
  for(const [select,label,values] of [[theme,'键盘配色',keyboardThemes],[decoration,'桌面摆件',deskDecorations]] as const){
    const row=document.createElement('label');row.append(label,select);
    for(const [value,text] of Object.entries(values)){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);}
    fields.append(row);
  }
  const reset=document.createElement('button');reset.type='button';reset.textContent='恢复角色原色与空桌面';
  const status=document.createElement('p');status.setAttribute('role','status');
  root.classList.add('appearance-panel');root.append(title,hint,canvas,fields,reset,status);
  function refresh(){
    const appearance=getAppearance();theme.value=appearance.keyboardTheme;decoration.value=appearance.decoration;
    canvas.setAttribute('aria-label',keyboardThemes[appearance.keyboardTheme]+'键盘，'+deskDecorations[appearance.decoration]);
    const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.clearRect(0,0,600,165);ctx.save();ctx.translate(0,-320);
    drawKeyboard(ctx,new Map(),'一二',false,'87');drawDeskDecoration(ctx);
    drawMouse(ctx,mouseHomeFor('87'),true,false);ctx.restore();
  }
  function save(value:unknown){
    const ok=saveAppearance(value);status.textContent=ok?'已保存到本机':'保存失败，请检查本机存储权限。';
    refresh();
  }
  fields.addEventListener('change',()=>save({keyboardTheme:theme.value,decoration:decoration.value}));
  reset.onclick=()=>save(defaultAppearance);
  window.addEventListener('pet-appearance',refresh);refresh();
}
