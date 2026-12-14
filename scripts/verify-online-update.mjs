import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,createPublicKey,verify} from 'node:crypto';

const config=JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json',import.meta.url),'utf8'));
const endpoint=process.argv[2]||config.plugins.updater.endpoints[0];
async function get(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
  assert.equal(response.status,200,`GET ${url}`);return response;
}
const manifest=await (await get(endpoint)).json();
const publicLines=Buffer.from(config.plugins.updater.pubkey,'base64').toString().trim().split(/\r?\n/);
const publicBytes=Buffer.from(publicLines[1],'base64');
assert.equal(publicBytes.length,42);
const key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),publicBytes.subarray(10)]),format:'der',type:'spki'});
for(const [platform,entry] of Object.entries(manifest.platforms)){
  const bytes=Buffer.from(await (await get(entry.url)).arrayBuffer());
  const lines=Buffer.from(entry.signature,'base64').toString().trim().split(/\r?\n/);
  const signature=Buffer.from(lines[1],'base64');
  assert.equal(signature.length,74);assert.deepEqual(signature.subarray(2,10),publicBytes.subarray(2,10));
  const algorithm=signature.subarray(0,2).toString();assert.ok(['ED','Ed'].includes(algorithm));
  const signed=algorithm==='ED'?createHash('blake2b512').update(bytes).digest():bytes;
  assert.ok(verify(null,signed,key,signature.subarray(10)),`${platform}: installer signature`);
  assert.ok(lines[2].startsWith('trusted comment: '));
  assert.ok(lines[2].split('\t').includes(`version:${manifest.version}`),'signed version matches manifest');
  assert.ok(verify(null,Buffer.concat([signature.subarray(10),Buffer.from(lines[2].slice(17))]),key,Buffer.from(lines[3],'base64')),`${platform}: trusted comment`);
  const tampered=Buffer.from(signed);tampered[0]^=1;
  assert.equal(verify(null,tampered,key,signature.subarray(10)),false);
  console.log(`${platform}: ${manifest.version}, ${bytes.length} bytes, signature verified (tampering rejected)`);
}
assert.ok(Object.keys(manifest.platforms).length,'manifest has no platforms');
