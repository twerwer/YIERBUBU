import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{contents:"export * from './src/sceneMotion';export * from './src/duoTypes';",resolveDir:process.cwd()},
  platform:'node',bundle:true,format:'esm',write:false,
});
const {sceneMotion,interactionDurations,isScene}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));

test('all eight timelines return to rest, with finite poses on both sides of the desk',()=>{
  const scenes=Object.keys(interactionDurations).filter(isScene);
  assert.equal(scenes.length,8);
  for(const kind of scenes)for(const lead of [true,false])for(const dir of [-1,1]){
    const sample=t=>sceneMotion(kind,t,lead,dir);
    const end=interactionDurations[kind];
    assert.deepEqual(sample(0),sample(end));
    let active=false;
    for(let t=0;t<=end;t+=16){
      const pose=sample(t);
      for(const v of Object.values({...pose,...pose.gesture,...pose.prop}))if(typeof v==='number')assert.ok(Number.isFinite(v));
      for(const v of [pose.blink,pose.heart,pose.flash,pose.typing,pose.surprise])assert.ok(v>=0&&v<=1);
      if(pose.gesture || pose.look || pose.phone)active=true;
    }
    assert.ok(active,kind);
  }
});
test('prop ownership changes once, in reverse for snatching',()=>{
  for(const [kind,prop] of [['kissPass','heart'],['milkPass','milk'],['snatch','chicken']]){
    const gives=kind!=='snatch';
    assert.equal(sceneMotion(kind,950,gives,1).prop.kind,prop);
    assert.equal(sceneMotion(kind,950,!gives,-1).prop,undefined);
    assert.equal(sceneMotion(kind,2860,gives,1).prop,undefined);
    assert.equal(sceneMotion(kind,2860,!gives,-1).prop.kind,prop);
  }
});
test('roles look inward, clap on the same beat and stagger reactions',()=>{
  assert.ok(sceneMotion('glance',1700,true,1).look>0);
  assert.ok(sceneMotion('glance',1700,false,-1).look<0);
  const a=sceneMotion('highFive',1570,true,1),b=sceneMotion('highFive',1570,false,-1);
  assert.equal(a.flash,1);assert.equal(a.flash,b.flash);
  assert.ok(a.gesture.rightX>240 && b.gesture.leftX<0);
  assert.ok(sceneMotion('chainYawn',1100,true,1).gesture);
  assert.equal(sceneMotion('chainYawn',1100,false,-1).gesture,undefined);
  assert.equal(sceneMotion('duet',2840,true,1).gesture.beat.toFixed(4),sceneMotion('duet',2840,false,-1).gesture.beat.toFixed(4));
  assert.equal(sceneMotion('caught',2300,false,-1).phone,2300);
  assert.equal(sceneMotion('caught',3500,false,-1).typing,1);
});
