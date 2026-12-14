import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
async function load(entry){const result=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'esm',loader:{'.css':'empty'}});return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);}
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

test('guess stays local until confirmed and resets on a new round', async () => {
  const { createRpsPanel } = await load('src/rpsGame.ts');
  function element() {
    return {
      children: [], dataset: {}, setAttribute() {},
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; },
    };
  }
  const previous = globalThis.document;
  globalThis.document = { createElement: element };
  try {
    const root = element(), sends = [];
    const render = createRpsPanel(root, command => { sends.push(command); });
    const round = { id: 'g', phase: 'pick', round: 1, score: 0, peerScore: 0 };
    render(round, 0);
    const actions = root.children[1];
    assert.equal(actions.children.length, 4);
    const [scissors, rock, , confirm] = actions.children;
    assert.equal(confirm.disabled, true);
    scissors.onclick();
    rock.onclick();
    assert.equal(sends.length, 0);
    confirm.onclick();
    confirm.onclick();
    assert.deepEqual(sends, [{op:'pick',id:'g',round:1,choice:'rock'}]);
    render({...round, peerReady:true}, 0);
    assert.equal(actions.children.length, 1);
    render({...round, round:2}, 0);
    assert.equal(actions.children.at(-1).disabled, true);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});
