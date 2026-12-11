import {createServer} from 'node:http';
import {randomBytes, randomInt} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve,sep,extname,dirname,relative,isAbsolute} from 'node:path';
import {stat} from 'node:fs/promises';
import {createReadStream,readFileSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {WebSocket, WebSocketServer} from 'ws';
import {serveUpdate} from './update-files.mjs';

const actions = new Set(['wave','heart','dance','yawn','water','tea','boba','noodle','drumstick','stretch','whistle','makeup','nosePick','phone','sleep','fishing',
  'stickerYierZuozhe','stickerYierFadai','stickerYierKaodian','stickerYierXingli','stickerYierBixin','stickerYierDadianna',
  'stickerBubuZuozhe','stickerBubuXingli','stickerBubuHekafei','stickerBubuZhanli','stickerHouseEat','stickerDuoBaobao','stickerDuoQitouBixin',
  'stickerDuoQinqin','stickerDuoZipai','stickerDuoDieluohan','stickerDuoMianduimian','stickerDuoBeihoubao','stickerDuoLinlanzi']);
const partnerActions=JSON.parse(readFileSync(new URL('../pair-interactions.json',import.meta.url),'utf8'));
export const interactionMs=Object.fromEntries(Object.entries(partnerActions).map(([id,action])=>[id,action.ms]));
const basic=new Set(['pet','poke','heart']);
const graceMs=120_000, inviteMs=600_000;
const cleanName = name => typeof name === 'string' ? name.trim().slice(0,20) || '小伙伴' : '小伙伴';
const dayMs=86_400_000;
function sanitizeDailyInput(value,now=Date.now()){
  if(typeof value?.day!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.day) ||
      !Number.isSafeInteger(value.keys) || value.keys<0 || value.keys>100_000_000 ||
      !Number.isSafeInteger(value.movement) || value.movement<0 || value.movement>100_000_000_000)return;
  const start=Date.parse(value.day);
  // Reject unrelated dates without assuming UTC midnight for the client.
  if(!Number.isFinite(start) || new Date(start).toISOString().slice(0,10)!==value.day || Math.abs(start-now)>2*dayMs)return;
  const {day,keys,movement}=value;
  return {day,keys,movement};
}
const initialState = () => ({activity:'idle',action:null,startedAt:0,busyUntil:0});

export function createPairServer({host='127.0.0.1',port=1431,origins=[],maxClients=200,staticRoot,pairFile,updateRoot}={}) {
  const sessions=new Map(), rooms=new Set(), invites=new Map();
  const root=staticRoot?resolve(staticRoot):null;
  const storage=pairFile?resolve(pairFile):null;
  const underRoot=root && storage ? relative(root,storage) : null;
  if(underRoot!==null && underRoot!=='..' && !underRoot.startsWith('..'+sep) && !isAbsolute(underRoot)){
    throw new Error('PAIR_DATA_FILE must be outside the public static directory');
  }
  const confirmed=s=>s.room?.members.length===2;
  // Only approved pairs survive restart; no messages, activity, or pending invitations go on disk.
  if(storage){
    mkdirSync(dirname(storage),{recursive:true,mode:0o700});
    let saved;
    try{saved=JSON.parse(readFileSync(storage,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
    if(saved!==undefined && (saved?.version!==1 || !Array.isArray(saved.pairs)))throw new Error('Invalid pair data');
    for(const pair of saved?.pairs??[]){
      if(!Array.isArray(pair) || pair.length!==2)throw new Error('Invalid saved pair');
      const room={code:'',expires:0,pending:null,members:[]};
      for(const entry of pair){
        if(typeof entry?.token!=='string' || !/^[a-f0-9]{48}$/.test(entry.token) ||
           typeof entry.id!=='string' || !/^[a-f0-9]{24}$/.test(entry.id) || sessions.has(entry.token)){
          throw new Error('Invalid saved pair identity');
        }
        const session={...entry,room,waiting:null,ws:null,state:initialState(),disconnectedAt:0,cooldown:0,chatAfter:0};
        sessions.set(session.token,session);room.members.push(session);
      }
      rooms.add(room);
    }
  }
  function savePairs(added,removed){
    if(!storage)return;
    const pairs=[...rooms].filter(room=>room!==removed && room.members.length===2).map(room=>room.members);
    if(added)pairs.push(added);
    const data=pairs.map(members=>members.map(({id,token,name,character,acceptInteractions})=>({id,token,name,character,acceptInteractions})));
    // Persist before acknowledging a change; atomic rename keeps the old data intact on failure.
    const temp=storage+'.tmp';
    writeFileSync(temp,JSON.stringify({version:1,pairs:data}),{mode:0o600});
    renameSync(temp,storage);
  }
  let rememberedSessions=rooms.size*2;
  const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2'};
  const http=createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    if(!['GET','HEAD'].includes(req.method)) {res.writeHead(405,{'Allow':'GET, HEAD'});res.end();return;}
    if(req.url==='/health') {res.writeHead(200,{'Content-Type':'application/json'});res.end(req.method==='HEAD'?undefined:JSON.stringify({ok:true}));return;}
    if(await serveUpdate(req,res,updateRoot))return;
    if(root)try {
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      const file=resolve(root,pathname==='/'?'duo.html':`.${pathname}`);
      if(file.startsWith(root+sep) && Object.hasOwn(mime,extname(file))){
        const info=await stat(file);
        if(info.isFile()){
          res.writeHead(200,{'Content-Type':mime[extname(file)],'Content-Length':info.size,'Cache-Control':extname(file)==='.html'?'no-cache':pathname.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache'});
          if(req.method==='HEAD')res.end();else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
          return;
        }
      }
    }catch { /* Missing files and invalid paths have the same public response. */ }
    res.writeHead(404,{'Content-Type':'application/json'});res.end(req.method==='HEAD'?undefined:JSON.stringify({error:'not found'}));
  });
  const wss=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
  http.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/pair' || (origins.length && !origins.includes(req.headers.origin)) || wss.clients.size>=maxClients) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');socket.destroy();return;
    }
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws));
  });
  const send=(s,data)=>{if(s?.ws?.readyState===WebSocket.OPEN)s.ws.send(JSON.stringify({...data,serverTime:Date.now()}));};
  const member=s=>({id:s.id,name:s.name,character:s.character,online:!!s.ws,acceptInteractions:s.acceptInteractions,interactionVersion:s.interactionVersion,state:s.state,dailyInput:s.dailyInput});
  const snapshot=room=>{
    if(!room)return;
    for(const s of room.members)send(s,{type:'room',code:room.code,pending:room.pending?member(room.pending):null,members:room.members.map(member)});
  };
  const error=(s,message)=>send(s,{type:'error',message});
  function leave(s) {
    if(s.waiting) {const r=s.waiting;s.waiting=null;if(r.pending===s){r.pending=null;snapshot(r);}}
    const r=s.room;if(!r)return;
    if(confirmed(s)){savePairs(null,r);rememberedSessions-=2;}
    invites.delete(r.code);rooms.delete(r);
    if(r.pending){send(r.pending,{type:'unpaired',reason:'邀请已取消'});r.pending.waiting=null;}
    for(const m of r.members){m.room=null;m.state=initialState();m.dailyInput=undefined;send(m,{type:'unpaired',reason:'配对已解除'});}
  }
  wss.on('connection',ws=>{
    let session=null, count=0, bucket=Date.now();
    ws.alive=true;ws.on('pong',()=>{ws.alive=true;});ws.on('error',()=>{});
    const helloTimer=setTimeout(()=>{if(!session)ws.close(1008,'hello required');},5000);
    ws.on('message',(raw,binary)=>{
      if(Date.now()-bucket>1000){bucket=Date.now();count=0;}
      if(++count>30){ws.close(1008,'rate limit');return;}
      let m;try{m=JSON.parse(raw.toString());}catch{ws.close(1008,'invalid JSON');return;}
      if(binary || !m || typeof m!=='object'){ws.close(1008,'invalid message');return;}
      if(!session){
        if(m.type!=='hello'){ws.close(1008,'hello required');return;}
        let old=typeof m.token==='string'?sessions.get(m.token):null;
        if(old?.ws){ws.close(1008,'session already connected');return;}
        if(old && !confirmed(old) && Date.now()-old.disconnectedAt>graceMs){leave(old);sessions.delete(old.token);old=null;}
        if(!old && sessions.size-rememberedSessions>=maxClients*4){ws.close(1013,'server busy');return;}
        session=old??{id:randomBytes(12).toString('hex'),token:randomBytes(24).toString('hex'),name:cleanName(m.name),character:m.character==='布布'?'布布':'一二',acceptInteractions:true,state:initialState(),room:null,waiting:null,ws:null,disconnectedAt:0,cooldown:0,chatAfter:0};
        if(typeof m.acceptInteractions==='boolean')session.acceptInteractions=m.acceptInteractions;
        session.interactionVersion=m.interactionVersion===2?2:1;
        session.ws=ws;sessions.set(session.token,session);clearTimeout(helloTimer);
        send(session,{type:'welcome',token:session.token,me:member(session),interactionVersion:2,dailyInputVersion:1,paired:confirmed(session)});snapshot(session.room);
        if(session.waiting)send(session,{type:'waiting'});
        return;
      }
      const s=session, r=s.room;
      if(m.type==='create') {
        if(r || s.waiting){error(s,'请先解除当前配对或取消申请');return;}
        let code;do{code=String(randomInt(100_000_000,1_000_000_000));}while(invites.has(code));
        const room={code,expires:Date.now()+inviteMs,members:[s],pending:null};rooms.add(room);invites.set(code,room);s.room=room;snapshot(room);
      } else if(m.type==='join') {
        if(r || s.waiting){error(s,'请先解除当前配对或取消申请');return;}
        const target=invites.get(m.code);
        if(!target || target.expires<Date.now() || target.members.length!==1 || !target.members[0].ws){error(s,'邀请码无效、已过期或对方离线');return;}
        if(target.pending){error(s,'对方正在处理另一条配对申请');return;}
        target.pending=s;s.waiting=target;send(s,{type:'waiting'});snapshot(target);
      } else if(m.type==='accept' || m.type==='reject') {
        if(!r || r.members[0]!==s || !r.pending)return;
        const pending=r.pending;
        const accepted=m.type==='accept' && pending.ws && r.expires>Date.now();
        if(accepted){
          try{savePairs([s,pending]);}catch(cause){console.error('Pair save failed:',cause.message);error(s,'无法保存配对，请稍后重试');return;}
        }
        r.pending=null;pending.waiting=null;
        if(accepted){r.members.push(pending);pending.room=r;rememberedSessions+=2;invites.delete(r.code);snapshot(r);}
        else {send(pending,{type:'unpaired',reason:'配对申请未通过'});snapshot(r);}
      } else if(m.type==='leave') {
        try{leave(s);send(s,{type:'unpaired',reason:'已退出'});}
        catch(cause){console.error('Pair removal failed:',cause.message);error(s,'无法保存解除配对，请稍后重试');}
      } else if(m.type==='profile') {
        s.name=cleanName(m.name);s.character=m.character==='布布'?'布布':'一二';s.acceptInteractions=m.acceptInteractions!==false;snapshot(r);
      } else if(m.type==='state') {
        const now=Date.now();
        const previous=s.state;
        s.state={activity:['typing','mouse'].includes(m.activity)?m.activity:'idle',action:actions.has(m.action)?m.action:null,startedAt:now-Math.min(60_000,Math.max(0,Number(m.elapsed)||0)),busyUntil:now+Math.min(15_000,Math.max(0,Number(m.busyFor)||0))};
        if(Number.isSafeInteger(m.typingCount) && m.typingCount>=0) {
          const changed=m.typingCount!==previous.typingCount;
          const delta=m.typingCount-(previous.typingCount??0);
          s.state.typingCount=m.typingCount;
          s.state.typingAt=changed?now:previous.typingAt??now;
          s.state.typingBurst=changed?(delta>0?Math.min(6,delta):m.typingCount>0?1:0):previous.typingBurst??0;
        }
        snapshot(r);
      } else if(m.type==='dailyInput') {
        if(!confirmed(s))return;
        const totals=m.totals===null?undefined:sanitizeDailyInput(m.totals);
        if(m.totals!==null && !totals)return;
        const before=s.dailyInput;
        if(before?.day===totals?.day && before?.keys===totals?.keys && before?.movement===totals?.movement)return;
        s.dailyInput=totals;snapshot(r);
      } else if(m.type==='chat') {
        const target=r?.members.find(x=>x!==s);
        if(!target?.ws){error(s,'配对且对方在线后才能聊天');return;}
        const text=typeof m.text==='string'?m.text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,'').trim():'';
        if(!text || [...text].length>120){error(s,'聊天内容需要为 1–120 个字符');return;}
        const now=Date.now();
        if(s.chatAfter>now){error(s,'发送太快，请稍等一秒');return;}
        s.chatAfter=now+1000;
        const message={type:'chat',id:randomBytes(12).toString('hex'),from:s.id,text,expiresAt:now+12_000};
        for(const x of r.members)send(x,message);
      } else if(m.type==='interact') {
        const target=r?.members.find(x=>x!==s);
        if(!target?.ws){error(s,'对方未在线');return;}
        if(!target.acceptInteractions){error(s,'对方开启了免打扰');return;}
        if(typeof m.kind!=='string' || !Object.hasOwn(partnerActions,m.kind)){error(s,'不支持的互动');return;}
        if(!basic.has(m.kind) && (s.interactionVersion!==2 || target.interactionVersion!==2)){error(s,'双方更新后才能使用此动作');return;}
        const action=partnerActions[m.kind];
        if(action.owner && action.owner!==target.character){error(s,'对方角色不支持这个动作');return;}
        const now=Date.now();
        if(s.cooldown>now || target.cooldown>now){error(s,'动作进行中，请稍后再互动');return;}
        const playAt=Math.max(now+200,target.state.busyUntil);
        target.cooldown=playAt+interactionMs[m.kind]+500;s.cooldown=now+2500;
        const id=randomBytes(12).toString('hex');
        for(const x of r.members)send(x,{type:'interaction',id,target:target.id,from:s.id,kind:m.kind,playAt});
      } else if(m.type==='ping') send(s,{type:'pong',sentAt:m.sentAt});
    });
    ws.on('close',()=>{
      clearTimeout(helloTimer);if(!session || session.ws!==ws)return;
      session.ws=null;session.disconnectedAt=Date.now();session.state=initialState();session.dailyInput=undefined;
      if(session.waiting){const r=session.waiting;r.pending=null;session.waiting=null;snapshot(r);}
      snapshot(session.room);
    });
  });
  const timer=setInterval(()=>{
    const now=Date.now();
    for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}
    for(const [token,s] of sessions)if(!s.ws && !confirmed(s) && now-s.disconnectedAt>graceMs){leave(s);sessions.delete(token);}
    for(const r of rooms)if(r.members.length===1 && r.expires<now)leave(r.members[0]);
  },15_000);timer.unref();
  return {
    listen:()=>new Promise(resolve=>http.listen(port,host,()=>resolve(http.address()))),
    close:async()=>{clearInterval(timer);for(const ws of wss.clients)ws.terminate();await new Promise(resolve=>wss.close(resolve));await new Promise(resolve=>http.close(resolve));},
  };
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=createPairServer({host:process.env.PAIR_HOST||'127.0.0.1',port:Number(process.env.PAIR_PORT||1431),origins:(process.env.PAIR_ORIGINS||'').split(',').filter(Boolean),staticRoot:process.env.PAIR_STATIC_ROOT,pairFile:process.env.PAIR_DATA_FILE||'pair-data/pairs.json',updateRoot:process.env.PAIR_UPDATE_ROOT});
  const address=await server.listen();console.log(`双人服务已启动：http://${address.address}:${address.port}/health，WebSocket 路径 /pair`);
}
