import {resolve,sep} from 'node:path';
import {stat,realpath} from 'node:fs/promises';
import {createReadStream} from 'node:fs';

// A separate public directory keeps installers independent of web deployments.
export async function serveUpdate(req,res,directory) {
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(!pathname.startsWith('/updates/'))return false;
  let name;
  try{name=decodeURIComponent(pathname.slice('/updates/'.length));}catch{}
  if(!directory || !name || name.includes('/') || name.includes('\\') || name.startsWith('.') ||
     !/^(latest-aliyun\.json|[^/\\]+(?:-setup\.exe|\.app\.tar\.gz|\.deb|\.dmg)(?:\.sig)?|SHA256SUMS[^/\\]*\.txt)$/.test(name)) {
    res.writeHead(404);res.end();return true;
  }
  try {
    const root=await realpath(directory),file=await realpath(resolve(root,name));
    if(!file.startsWith(root+sep))throw new Error('outside public updates');
    const info=await stat(file);
    if(!info.isFile())throw new Error('not a file');
    res.writeHead(200,{'Content-Type':name.endsWith('.json')?'application/json':'application/octet-stream',
      'Content-Length':info.size,'Cache-Control':'no-cache'});
    if(req.method==='HEAD')res.end();else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch{res.writeHead(404);res.end();}
  return true;
}
