import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPairServer} from '../server/pair-server.mjs';
test('update downloads support GET/HEAD without exposing private or unexpected files',async t=>{
  const root=await mkdtemp(join(tmpdir(),'pet-updates-'));
  const server=createPairServer({port:0,updateRoot:root});
  t.after(async()=>{await server.close();await rm(root,{recursive:true,force:true});});
  await writeFile(join(root,'latest-aliyun.json'),'{"version":"0.2.3"}');
  await writeFile(join(root,'YIERBUBU_0.2.3_x64-setup.exe'),'installer');
  await writeFile(join(root,'private.key'),'secret');
  const address=await server.listen(),base=`http://127.0.0.1:${address.port}/updates/`;
  const manifest=await fetch(base+'latest-aliyun.json');
  assert.equal(manifest.status,200);assert.equal(manifest.headers.get('cache-control'),'no-cache');
  assert.equal((await manifest.json()).version,'0.2.3');
  const head=await fetch(base+'YIERBUBU_0.2.3_x64-setup.exe',{method:'HEAD'});
  assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),'9');assert.equal(await head.text(),'');
  assert.equal(await (await fetch(base+'YIERBUBU_0.2.3_x64-setup.exe')).text(),'installer');
  for(const name of ['private.key','%2e%2e%2fprivate.key','%5cprivate.key','%FF','missing-setup.exe']){
    assert.equal((await fetch(base+name)).status,404);
  }
});
