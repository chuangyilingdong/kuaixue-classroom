import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';

const feed=(process.argv.find(item=>item.startsWith('--feed='))?.slice(7)||process.env.KUAIXUE_UPDATE_URL||'https://aicyld.com.cn/updates/kuaixue/stable').replace(/\/+$/,'');
const skipHash=process.argv.includes('--head-only');
const response=await fetch(`${feed}/latest.yml`,{redirect:'error',headers:{'cache-control':'no-cache'},signal:AbortSignal.timeout(30000)});
if(!response.ok)throw Error(`latest.yml unavailable: HTTP ${response.status}`);
const yaml=await response.text();
function scalar(name){
  const match=new RegExp(`^${name}:\\s*(.+?)\\s*$`,`m`).exec(yaml);
  return match?.[1]?.replace(/^['"]|['"]$/g,'').trim()||'';
}
const version=scalar('version');
const path=scalar('path');
const sha512=scalar('sha512');
const size=Number(scalar('size')||/^\s+size:\s*(\d+)\s*$/m.exec(yaml)?.[1]);
if(!/^\d+\.\d+\.\d+(?:[-+].*)?$/.test(version))throw Error('latest.yml has an invalid version');
if(!path||!sha512||!Number.isSafeInteger(size)||size<=0)throw Error('latest.yml is missing artifact path, sha512 or size');
const artifactUrl=new URL(path,feed+'/');
if(artifactUrl.protocol!=='https:')throw Error('update artifact must use HTTPS');
const head=await fetch(artifactUrl,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(30000)});
if(!head.ok)throw Error(`update artifact unavailable: HTTP ${head.status}`);
const declaredLength=Number(head.headers.get('content-length'));
if(Number.isSafeInteger(declaredLength)&&declaredLength>0&&declaredLength!==size)throw Error(`artifact size mismatch: feed ${size}, server ${declaredLength}`);
let verifiedSha512=null;
if(!skipHash){
  const temporary=await mkdtemp(join(tmpdir(),'kuaixue-update-'));
  const file=join(temporary,'installer.exe');
  try{
    const download=await fetch(artifactUrl,{redirect:'error',signal:AbortSignal.timeout(15*60*1000)});
    if(!download.ok||!download.body)throw Error(`artifact download failed: HTTP ${download.status}`);
    await pipeline(Readable.fromWeb(download.body),createWriteStream(file));
    const hash=createHash('sha512');
    for await(const chunk of createReadStream(file))hash.update(chunk);
    verifiedSha512=hash.digest('base64');
    if(verifiedSha512!==sha512)throw Error('artifact sha512 does not match latest.yml');
  }finally{await rm(temporary,{recursive:true,force:true});}
}
console.log(JSON.stringify({feed,version,path,size,sha512Verified:Boolean(verifiedSha512),artifactUrl:artifactUrl.href},null,2));

