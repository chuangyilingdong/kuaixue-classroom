import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';

export const courseServiceRuntimeDependencies = [
  'buffer-crc32',
  'pend',
  'yauzl',
];

function packageDirectory(anchors,name){
  let entry;
  for(const anchor of anchors){
    try{entry=anchor.resolve(name);break;}catch{}
  }
  if(!entry)throw Error('找不到运行依赖: '+name);
  let current=dirname(entry);
  while(current!==dirname(current)){
    const manifest=join(current,'package.json');
    if(existsSync(manifest)){
      try{if(JSON.parse(readFileSync(manifest,'utf8')).name===name)return current;}catch{}
    }
    current=dirname(current);
  }
  throw Error('找不到运行依赖目录: '+name);
}
export function courseServiceRuntimePackages(root){
  const rootRequire=createRequire(join(root,'package.json'));
  const anchors=[rootRequire];
  for(const anchor of ['yazl','yauzl']){
    try{anchors.push(createRequire(rootRequire.resolve(anchor)));}catch{}
  }
  return Object.fromEntries(courseServiceRuntimeDependencies.map(name=>[name,packageDirectory(anchors,name)]));
}
