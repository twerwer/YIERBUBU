import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';

const result=await build({entryPoints:['src/sceneDemo.ts'],bundle:true,minify:true,write:false,
  plugins:[{name:'inline-exit',setup(builder){
    builder.onLoad({filter:/[\\/]exit\.ts$/},async ({path})=>{
      const atlas=await readFile('src/assets/exit-frames.webp','base64');
      const code=await readFile(path,'utf8');
      return {contents:code.replace("new URL('./assets/exit-frames.webp', import.meta.url).href",JSON.stringify('data:image/webp;base64,'+atlas)),loader:'ts'};
    });
  }}],
});
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>一二和布布 · 双人小剧场</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f9f1e8;color:#502e26;font:15px system-ui,"Microsoft YaHei",sans-serif}
main{max-width:970px;margin:5vh auto;padding:18px}
header,footer,nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header{justify-content:space-between}h1{font-size:clamp(20px,4vw,28px)}h2{font-size:18px;color:#9c4e58}
section{margin:20px 0;display:flex;background:linear-gradient(#fffaf4,#fffdfb);border:1px solid #ead6c9;border-radius:28px;overflow:hidden}
canvas{display:block;width:50%;height:auto}
button{font:inherit;color:inherit;background:#fffcf8;padding:9px 14px;border:1px solid #e4cdbd;border-radius:13px;cursor:pointer}
button:hover{background:#ffe6da}button[aria-pressed=true],#play{background:#703f36;color:white;border-color:#703f36}
input{accent-color:#994e45;cursor:pointer}#time{flex:1;min-width:110px}output{font-variant-numeric:tabular-nums}
label{display:flex;align-items:center;gap:4px}nav{display:grid;grid-template-columns:repeat(24,1fr);gap:8px}
nav button{grid-column:span 3;padding-inline:3px}nav button:nth-child(-n+3){grid-column:span 8}
@media(max-width:820px){nav button{grid-column:span 6}}
@media(max-width:560px){main{margin:0 auto;padding:12px}button{font-size:14px;padding:8px 10px}footer{gap:8px}nav{gap:4px}nav button{font-size:12px}}
</style>
<main><header><h1>一二和布布 · 双人小剧场</h1><h2></h2></header>
<nav aria-label="选择互动"></nav>
<section><canvas width="1200" height="1000" aria-label="一二"></canvas><canvas width="1200" height="1000" aria-label="布布"></canvas></section>
<footer><button id="play"></button><button id="swap" title="交换发起方"></button><input id="time" type="range" min="0" aria-label="播放进度"><output></output><label><input type="checkbox" id="cycle" checked>自动轮播</label></footer>
</main><script>${result.outputFiles[0].text.replaceAll('</script','<\\/script')}</script></html>`;
await writeFile('双人小剧场.html',html);
