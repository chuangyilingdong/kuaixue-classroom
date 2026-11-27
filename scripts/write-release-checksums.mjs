import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const directory=resolve(process.argv[2]||'release/classroom-official');
const metadata=await readFile(join(directory,'latest.yml'),'utf8');
const artifact=/^path:\s*(.+?)\s*$/m.exec(metadata)?.[1]?.trim();
if(!artifact)throw Error('latest.yml does not contain an artifact path');
const names=[artifact,artifact+'.blockmap','latest.yml'].filter((name,index,items)=>items.indexOf(name)===index);
const lines=[];
for(const name of names){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(join(directory,name)))hash.update(chunk);
  lines.push(`${hash.digest('hex')}  ${name}`);
}
await writeFile(join(directory,'SHA256SUMS'),lines.join('\n')+'\n');
console.log(join(directory,'SHA256SUMS'));
