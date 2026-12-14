import {createServer} from 'node:http';
import {randomBytes, randomInt} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve,sep,extname,dirname,relative,isAbsolute} from 'node:path';
import {stat} from 'node:fs/promises';
import {createReadStream,readFileSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {WebSocket, WebSocketServer} from 'ws';
import {serveUpdate} from './update-files.mjs';
import {createTogether} from './together.mjs';
import {createPool} from './pool-game.mjs';

const actions = new Set(['wave','heart','dance','yawn','water','tea','boba','noodle','drumstick','stretch','whistle','makeup','nosePick','phone','sleep','fishing',
  'stickerYierZuozhe','stickerYierFadai','stickerYierKaodian','stickerYierXingli','stickerYierBixin','stickerYierDadianna',
  'stickerBubuZuozhe','stickerBubuXingli','stickerBubuHekafei','stickerBubuZhanli','stickerHouseEat','stickerDuoBaobao','stickerDuoQitouBixin',
  'stickerDuoQinqin','stickerDuoZipai','stickerDuoDieluohan','stickerDuoMianduimian','stickerDuoBeihoubao','stickerDuoLinlanzi']);
const partnerActions=JSON.parse(readFileSync(new URL('../pair-interactions.json',import.meta.url),'utf8'));
export const interactionMs=Object.fromEntries(Object.entries(partnerActions).map(([id,action])=>[id,action.ms]));
const basic=new Set(['pet','poke','heart']);
const idleScenes=Object.keys(partnerActions).filter(kind=>partnerActions[kind].scene==='idle');
const nextSceneTime=now=>now+randomInt(300_000,900_001);
const presenceModes = new Set(['away','rest','meal']);
const reminderKinds = new Set(['water','meal','off']);
const reminderCooldownMs = 5000;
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
  const pendingReminders=new Map();
  const clearReminders=id=>{for(const [key,note] of pendingReminders)if(note.from===id || note.target===id)pendingReminders.delete(key);};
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
  const member=s=>({id:s.id,name:s.name,character:s.character,online:!!s.ws,acceptInteractions:s.acceptInteractions,interactionVersion:s.interactionVersion,sceneVersion:s.sceneVersion,togetherVersion:s.togetherVersion,reminderVersion:s.reminderVersion,reminderReplyVersion:s.reminderReplyVersion,rpsVersion:s.rpsVersion,poolVersion:s.poolVersion,state:s.state,dailyInput:s.dailyInput});
  const snapshot=room=>{
    if(!room)return;
    for(const s of room.members)send(s,{type:'room',code:room.code,pending:room.pending?member(room.pending):null,members:room.members.map(member)});
  };
  const error=(s,message)=>send(s,{type:'error',message});
  const pool=createPool({send,error});
  const together=createTogether({send,error,sceneActive});
  function sceneActive(room,now){
    return room?.scene && room.scene.playAt+interactionMs[room.scene.kind]>now;
  }
  function sceneAllowed(room){
    return room.members.length===2 && room.members.every(x=>x.ws && x.interactionVersion===2 && x.sceneVersion===1 && x.acceptInteractions && !x.state.mode)
      && !room.rps && !room.pool && !room.together;
  }
  function startScene(room,from,kind,automatic,now){
    const playAt=Math.max(now+750,...room.members.map(x=>x.state.busyUntil));
    room.scene={type:'scene',id:randomBytes(12).toString('hex'),from:from.id,playAt,kind,automatic};
    room.nextScene=nextSceneTime(now);
    for(const player of room.members)send(player,room.scene);
  }
  // The normal state heartbeat drives scheduling, even for background desktop windows.
  function updateScene(room,now=Date.now()){
    if(!room || room.members.length!==2)return;
    const enabled=sceneAllowed(room);
    const idle=enabled && room.members.every(x=>x.allowIdle && now-x.lastStateAt<8000 &&
      x.state.activity==='idle' && !x.state.action && x.state.busyUntil<=now);
    if(sceneActive(room,now)){
      if(!enabled || (room.scene.automatic && !idle)){
        for(const player of room.members)send(player,{type:'sceneEnd',id:room.scene.id});
        room.scene=null;
      }
      return;
    }
    room.scene=null;
    if(!enabled || !room.members.every(x=>x.allowIdle)){room.nextScene=undefined;return;}
    room.nextScene??=nextSceneTime(now);
    if(!idle || now<room.nextScene || room.members.some(x=>x.cooldown>now))return;
    const choices=idleScenes.filter(kind=>kind!==room.lastIdleScene);
    const kind=choices[randomInt(choices.length)];
    room.lastIdleScene=kind;
    startScene(room,room.members[randomInt(2)],kind,true,now);
  }
  function closeRps(room, reason) {
    if (!room?.rps) return;
    const game = room.rps;
    clearTimeout(game.timer);
    room.rps = null;
    for (const player of room.members) send(player, {type:'rpsClosed', id:game.id, reason});
  }
  function publishRps(room) {
    const g = room.rps;
    for (const player of room.members) {
      const peer = room.members.find(other => other !== player);
      const revealed = g.phase === 'reveal' || g.phase === 'done';
      send(player, {type:'rps', id:g.id, phase:g.phase, incoming:player.id !== g.from, round:g.round,
        deadline:g.deadline, mine:g.choices[player.id], peerReady:!!g.choices[peer.id],
        other:revealed ? g.choices[peer.id] : undefined, score:g.score[player.id], peerScore:g.score[peer.id],
        winner:revealed ? (!g.winner ? 'draw' : g.winner === player.id ? 'me' : 'peer') : undefined,
        revealedAt:revealed ? g.revealedAt : undefined});
    }
  }
  function rpsPhase(room, phase, ms, next) {
    const g = room.rps;
    clearTimeout(g.timer);
    g.phase = phase;
    g.deadline = Date.now() + ms;
    g.timer = setTimeout(() => { if (room.rps === g) next(); }, ms);
    g.timer.unref();
    publishRps(room);
  }
  function rpsRound(room) {
    const g = room.rps;
    g.round++;
    g.choices = Object.create(null);
    rpsPhase(room, 'pick', 45_000, () => closeRps(room, '出拳超时，游戏已结束'));
  }
  function handleRps(s, m) {
    const room = s.room, peer = confirmed(s) ? room.members.find(x => x !== s) : null;
    if (!peer?.ws) { error(s, '配对且双方在线才能玩小游戏'); return; }
    if (s.rpsVersion !== 1 || peer.rpsVersion !== 1) { error(s, '双方更新后才能玩小游戏'); return; }
    const g = room.rps, now = Date.now();
    if (m.op === 'invite') {
      if (!peer.acceptInteractions) { error(s, '伙伴开启了免打扰'); return; }
      if (g && g.phase !== 'done') { publishRps(room); return; }
      if (room.pool && room.pool.phase !== 'done') { error(s, '先结束当前台球对局'); return; }
      if (s.rpsAfter > now) { error(s, '邀请太快，请稍等几秒'); return; }
      s.rpsAfter = now + 5000;
      if (g) clearTimeout(g.timer);
      room.rps = {id:randomBytes(12).toString('hex'), from:s.id, round:0, choices:Object.create(null),
        score:{[s.id]:0,[peer.id]:0}};
      rpsPhase(room, 'invite', 30_000, () => closeRps(room, '小游戏邀请已过期'));
      return;
    }
    if (!g || g.id !== m.id || g.deadline <= now) return;
    if (m.op === 'leave') { closeRps(room, g.phase === 'done' ? '' : '小游戏已退出'); return; }
    if (g.phase === 'invite' && s.id !== g.from) {
      if (m.op === 'accept') rpsRound(room);
      else if (m.op === 'decline') closeRps(room, '小游戏邀请已谢绝');
      return;
    }
    if (m.op !== 'pick' || g.phase !== 'pick' || m.round !== g.round || g.choices[s.id] ||
        !['rock','paper','scissors'].includes(m.choice)) return;
    g.choices[s.id] = m.choice;
    const theirs = g.choices[peer.id];
    if (!theirs) { publishRps(room); return; }
    const beats = {rock:'scissors',scissors:'paper',paper:'rock'};
    g.winner = m.choice === theirs ? null : beats[m.choice] === theirs ? s.id : peer.id;
    if (g.winner) g.score[g.winner]++;
    g.revealedAt = now;
    const done = g.winner && g.score[g.winner] >= 2;
    if (done) rpsPhase(room, 'done', 30_000, () => closeRps(room, ''));
    else rpsPhase(room, 'reveal', 2800, () => rpsRound(room));
  }
  function leave(s) {
    if(s.waiting) {const r=s.waiting;s.waiting=null;if(r.pending===s){r.pending=null;snapshot(r);}}
    const r=s.room;if(!r)return;
    if(confirmed(s)){savePairs(null,r);rememberedSessions-=2;}
    together.stop(r,'配对已解除');
    closeRps(r, '配对已解除');
    pool.close(r, '配对已解除');
    invites.delete(r.code);rooms.delete(r);
    if(r.pending){send(r.pending,{type:'unpaired',reason:'邀请已取消'});r.pending.waiting=null;}
    for(const m of r.members){clearReminders(m.id);m.room=null;m.state=initialState();m.allowIdle=false;m.dailyInput=undefined;send(m,{type:'unpaired',reason:'配对已解除'});}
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
        session.togetherVersion=m.togetherVersion===1 && session.interactionVersion===2 && m.reminderVersion===1?1:undefined;
        session.sceneVersion=m.sceneVersion===1?1:undefined;
        session.allowIdle=false;
        session.reminderVersion=m.reminderVersion===1?1:undefined;
        session.reminderReplyVersion=m.reminderReplyVersion===1?1:undefined;
        session.rpsVersion=m.rpsVersion===1?1:undefined;
        session.poolVersion=m.poolVersion===1?1:undefined;
        session.ws=ws;sessions.set(session.token,session);clearTimeout(helloTimer);
        send(session,{type:'welcome',token:session.token,me:member(session),togetherVersion:1,sceneVersion:1,interactionVersion:2,dailyInputVersion:1,reminderVersion:1,reminderReplyVersion:1,rpsVersion:1,poolVersion:1,paired:confirmed(session)});snapshot(session.room);pool.connection(session.room);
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
        s.name=cleanName(m.name);s.character=m.character==='布布'?'布布':'一二';s.acceptInteractions=m.acceptInteractions!==false;together.check(r);updateScene(r);snapshot(r);
      } else if(m.type==='state') {
        const now=Date.now();
        const previous=s.state;
        s.state={activity:['typing','mouse'].includes(m.activity)?m.activity:'idle',action:actions.has(m.action)?m.action:null,startedAt:now-Math.min(60_000,Math.max(0,Number(m.elapsed)||0)),busyUntil:now+Math.min(15_000,Math.max(0,Number(m.busyFor)||0))};
        if (s.reminderVersion===1 && presenceModes.has(m.mode)) {
          const sameMode = previous.mode===m.mode;
          s.state={mode:m.mode,activity:'idle',action:null,startedAt:sameMode?previous.startedAt:now,busyUntil:0};
        }
        if(!s.state.mode && Number.isSafeInteger(m.typingCount) && m.typingCount>=0) {
          const changed=m.typingCount!==previous.typingCount;
          const delta=m.typingCount-(previous.typingCount??0);
          s.state.typingCount=m.typingCount;
          s.state.typingAt=changed?now:previous.typingAt??now;
          s.state.typingBurst=changed?(delta>0?Math.min(6,delta):m.typingCount>0?1:0):previous.typingBurst??0;
        }
        s.allowIdle=m.allowIdle===true;
        s.lastStateAt=now;
        together.check(r);
        updateScene(r,now);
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
      } else if(m.type==='together'){
        together.handle(s,m);
      } else if(r?.together && (m.type==='game' || m.type==='interact')){
        error(s,'请先结束共同活动');
      } else if(m.type==='game' && m.game==='pool') {
        pool.handle(s,m);
        updateScene(r);
      } else if(m.type==='game' && m.game==='rps') {
        handleRps(s, m);
        updateScene(r);
      } else if(m.type==='remind') {
        const target = confirmed(s) ? r.members.find(x=>x!==s) : null;
        if(!target?.ws){error(s,'配对且对方在线后才能发送提醒');return;}
        if(s.reminderVersion!==1 || target.reminderVersion!==1){error(s,'双方更新后才能发送提醒');return;}
        if(!target.acceptInteractions){error(s,'对方开启了免打扰');return;}
        if(!reminderKinds.has(m.kind)){error(s,'不支持的提醒');return;}
        const now=Date.now();
        if(s.reminderAfter>now){error(s,'提醒发送太快，请等几秒');return;}
        s.reminderAfter=now+reminderCooldownMs;
        const id=randomBytes(12).toString('hex'),canReply=s.reminderReplyVersion===1 && target.reminderReplyVersion===1;
        const expiresAt=now+(canReply?300_000:30_000);
        for(const [key,note] of pendingReminders)if(note.target===target.id && note.kind===m.kind)pendingReminders.delete(key);
        if(canReply)pendingReminders.set(id,{from:s.id,target:target.id,kind:m.kind,expiresAt});
        send(target,{type:'reminder',id,from:s.id,kind:m.kind,expiresAt,canReply});
        send(s,{type:'reminderSent',id,kind:m.kind,canReply});
      } else if(m.type==='reminderReply') {
        const note=pendingReminders.get(m.id),target=confirmed(s)?r.members.find(x=>x!==s):null;
        if(!note || note.target!==s.id || note.from!==target?.id || note.expiresAt<=Date.now()){
          error(s,'提醒已过期或已经回应');return;
        }
        if(!['done','later'].includes(m.response)){error(s,'不支持的回应');return;}
        if(!target?.ws){error(s,'伙伴离线了，请稍后再回应');return;}
        pendingReminders.delete(m.id);
        const now=Date.now(),reply={type:'reminderReply',id:m.id,from:s.id,kind:note.kind,response:m.response,expiresAt:now+12_000,playAt:Math.max(now+200,s.state.busyUntil)};
        for(const member of r.members)send(member,reply);
      } else if(m.type==='interact') {
        const target=r?.members.find(x=>x!==s);
        if(!target?.ws){error(s,'对方未在线');return;}
        if(!target.acceptInteractions){error(s,'对方开启了免打扰');return;}
        if(typeof m.kind!=='string' || !Object.hasOwn(partnerActions,m.kind)){error(s,'不支持的互动');return;}
        if(target.state.mode){error(s,'对方当前不在工作状态，可发送提醒');return;}
        if(!basic.has(m.kind) && (s.interactionVersion!==2 || target.interactionVersion!==2)){error(s,'双方更新后才能使用此动作');return;}
        const action=partnerActions[m.kind];
        if(action.owner && action.owner!==target.character){error(s,'对方角色不支持这个动作');return;}
        const now=Date.now();
        if(s.cooldown>now || target.cooldown>now || sceneActive(r,now)){error(s,'动作进行中，请稍后再互动');return;}
        if(action.scene){
          if(s.sceneVersion!==1 || target.sceneVersion!==1){error(s,'双方更新后才能使用双人小剧场');return;}
          if(!sceneAllowed(r)){error(s,'请双方回到工作状态、开启互动并结束小游戏');return;}
          startScene(r,s,m.kind,false,now);
          return;
        }
        const playAt=Math.max(now+200,target.state.busyUntil);
        target.cooldown=playAt+interactionMs[m.kind]+500;s.cooldown=now+2500;
        const id=randomBytes(12).toString('hex');
        for(const x of r.members)send(x,{type:'interaction',id,target:target.id,from:s.id,kind:m.kind,playAt});
      } else if(m.type==='ping') send(s,{type:'pong',sentAt:m.sentAt});
    });
    ws.on('close',()=>{
      clearTimeout(helloTimer);if(!session || session.ws!==ws)return;
      session.ws=null;session.disconnectedAt=Date.now();session.state=initialState();session.dailyInput=undefined;
      together.stop(session.room,'伙伴离线，共同活动已结束');
      updateScene(session.room);
      clearReminders(session.id);
      closeRps(session.room, '伙伴暂时离线，小游戏已结束');
      pool.connection(session.room);
      if(session.waiting){const r=session.waiting;r.pending=null;session.waiting=null;snapshot(r);}
      snapshot(session.room);
    });
  });
  const timer=setInterval(()=>{
    const now=Date.now();
    for(const [id,note] of pendingReminders)if(note.expiresAt<=now)pendingReminders.delete(id);
    for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}
    for(const [token,s] of sessions)if(!s.ws && !confirmed(s) && now-s.disconnectedAt>graceMs){leave(s);sessions.delete(token);}
    for(const r of rooms)if(r.members.length===1 && r.expires<now)leave(r.members[0]);
  },15_000);timer.unref();
  return {
    listen:()=>new Promise(resolve=>http.listen(port,host,()=>resolve(http.address()))),
    close:async()=>{clearInterval(timer);for(const room of rooms){together.stop(room,'服务关闭');closeRps(room, '');pool.close(room,'');}for(const ws of wss.clients)ws.terminate();await new Promise(resolve=>wss.close(resolve));await new Promise(resolve=>http.close(resolve));},
  };
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=createPairServer({host:process.env.PAIR_HOST||'127.0.0.1',port:Number(process.env.PAIR_PORT||1431),origins:(process.env.PAIR_ORIGINS||'').split(',').filter(Boolean),staticRoot:process.env.PAIR_STATIC_ROOT,pairFile:process.env.PAIR_DATA_FILE||'pair-data/pairs.json',updateRoot:process.env.PAIR_UPDATE_ROOT});
  const address=await server.listen();console.log(`双人服务已启动：http://${address.address}:${address.port}/health，WebSocket 路径 /pair`);
}
