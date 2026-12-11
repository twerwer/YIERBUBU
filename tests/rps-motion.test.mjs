import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
async function load(entry){const result=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'esm'});return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);}
const {rpsFrame,rpsPoseAt,rpsLeadMs,rpsRevealMs,rpsOpenMs,rpsResultDelayMs,rpsMotionMs}=await load('src/rpsMotion.ts');
const {drawRpsArms}=await load('src/rpsPaw.ts');
function drawing(pose){
  const calls=[],values={globalAlpha:1};
  const ctx=new Proxy(values,{get:(target,key)=>key in target?target[key]:(...args)=>{calls.push([key,...args]);},set:(target,key,value)=>{target[key]=value;calls.push(['set',key,value]);return true;}});
  drawRpsArms(ctx,'#fffefd',pose);return calls;
}
test('all choices draw the same fist before reveal, including knuckle details',()=>{
  for(const time of [0,100,285,465,645,rpsRevealMs-1]){
    const rock=drawing(rpsPoseAt('rock',time));
    for(const choice of ['paper','scissors'])assert.deepEqual(drawing(rpsPoseAt(choice,time)),rock,`${choice} leaks at ${time}ms`);
  }
  assert.notDeepEqual(drawing(rpsPoseAt('paper',1100)),drawing(rpsPoseAt('rock',1100)));
  assert.notDeepEqual(drawing(rpsPoseAt('scissors',1100)),drawing(rpsPoseAt('rock',1100)));
});
test('three wind-up beats precede a fully open hand and the result label',()=>{
  for(const peak of [285,465,645])assert.ok(rpsPoseAt('rock',peak).rightY>rpsPoseAt('rock',peak+80).rightY+8);
  assert.equal(rpsPoseAt('paper',rpsRevealMs-1).open,0);
  assert.equal(rpsPoseAt('paper',rpsRevealMs+rpsOpenMs).open,1);
  assert.equal(rpsResultDelayMs,rpsLeadMs+rpsRevealMs+rpsOpenMs);
});
test('each player sees the correct result reaction without revealing it during wind-up',()=>{
  const game={mine:'paper',other:'rock',winner:'me',revealedAt:10000};
  const before=10000+rpsLeadMs+rpsRevealMs-1;
  assert.deepEqual({...rpsFrame(game,before,'mine'),choice:'rock'},rpsFrame(game,before,'other'));
  const now=10000+rpsLeadMs+1250;
  const winner=rpsFrame(game,now,'mine'),loser=rpsFrame(game,now,'other');
  assert.equal(winner.outcome,'win');assert.equal(loser.outcome,'lose');
  assert.ok(winner.leftY<loser.leftY-20);assert.ok(winner.headDy<loser.headDy);assert.ok(winner.eyeSmile>loser.eyeSmile);
  assert.equal(rpsFrame({...game,winner:'peer'},now,'mine').outcome,'lose');
  assert.equal(rpsFrame({...game,winner:'draw'},now,'other').outcome,'draw');
});
test('all result motions remain continuous and return to rest inside the server round window',()=>{
  assert.ok(rpsLeadMs+rpsMotionMs<2800);
  for(const outcome of ['win','lose','draw'])for(const choice of ['rock','paper','scissors']){
    let previous=rpsPoseAt(choice,0,outcome);
    for(let time=1;time<rpsMotionMs;time++){
      const pose=rpsPoseAt(choice,time,outcome);
      for(const key of ['amount','open','reaction','punch','eyeSmile'])assert.ok(pose[key]>=0&&pose[key]<=1,key);
      for(const key of ['rightX','rightY','leftX','leftY','headDy','headRot'])assert.ok(Math.abs(pose[key]-previous[key])<0.6,`${outcome}: ${key} jumps at ${time}`);
      previous=pose;
    }
    assert.ok(Math.abs(previous.leftY-178)<0.005);assert.ok(Math.abs(previous.rightY-176)<0.005);assert.equal(previous.reaction,0);
    assert.equal(rpsPoseAt(choice,rpsMotionMs,outcome),null);
  }
});
