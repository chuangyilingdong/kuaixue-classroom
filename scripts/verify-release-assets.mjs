import {createHash} from 'node:crypto';
import {access, readFile, readdir, stat, writeFile} from 'node:fs/promises';
import {join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const runtime=join(root,'release/vibe-local-runtime');
const web=join(root,'release/vibe-course-web');
const required=[
  join(runtime,'node/node.exe'),
  join(runtime,'zcode.cjs'),
  join(runtime,'course-runtime.mjs'),
  join(runtime,'course-iab-executor.mjs'),
  join(runtime,'THIRD-PARTY-NOTICES.md'),
  join(web,'index.html'),
];
for(const file of required)await access(file);

async function inventory(directory){
  const files=[];
  async function walk(current){
    for(const entry of await readdir(current,{withFileTypes:true})){
      const full=join(current,entry.name);
      if(entry.isDirectory())await walk(full);
      else if(entry.isFile()){
        const info=await stat(full);
        files.push({path:relative(root,full).split(sep).join('/'),size:info.size});
      }
    }
  }
  await walk(directory);
  return files.sort((a,b)=>a.path.localeCompare(b.path));
}
async function sha256(file){
  return createHash('sha256').update(await readFile(file)).digest('hex');
}
const runtimeFiles=await inventory(runtime);
const webFiles=await inventory(web);
const maps=[...runtimeFiles,...webFiles].filter(item=>item.path.endsWith('.map'));
if(maps.length)throw Error(`发布资源不允许包含 source map：${maps.map(item=>item.path).join(', ')}`);
const manifest={
  generatedAt:new Date().toISOString(),
  runtime:{files:runtimeFiles,totalBytes:runtimeFiles.reduce((sum,item)=>sum+item.size,0),hashes:{
    node:await sha256(join(runtime,'node/node.exe')),
    runtime:await sha256(join(runtime,'course-runtime.mjs')),
    executor:await sha256(join(runtime,'course-iab-executor.mjs')),
    api:await sha256(join(runtime,'zcode.cjs')),
  }},
  web:{files:webFiles,totalBytes:webFiles.reduce((sum,item)=>sum+item.size,0),indexSha256:await sha256(join(web,'index.html'))},
};
const target=join(root,'release/release-assets-manifest.json');
await writeFile(target,JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({manifest:target,runtimeFiles:runtimeFiles.length,runtimeBytes:manifest.runtime.totalBytes,webFiles:webFiles.length,webBytes:manifest.web.totalBytes},null,2));
