import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const lock=JSON.parse(await readFile(resolve(project,'release-assets.lock.json'),'utf8'));
const upstream=resolve(process.env.KUAIXUE_ZCODE_CLIENT_ROOT||lock.zcodeClientRoot);
function run(command,args,options={}){
  return execFileSync(command,args,{cwd:project,stdio:'inherit',...options});
}
function output(command,args){
  return execFileSync(command,args,{cwd:project,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
}
const commit=output('git',['-C',upstream,'rev-parse','HEAD']);
if(commit!==lock.zcodeCommit)throw Error(`ZCode 上游提交不匹配：锁文件 ${lock.zcodeCommit}，实际 ${commit}。如需升级，请同步更新 release-assets.lock.json 并完成回归。`);
const cli=resolve(upstream,'apps/zcode-cli/packages/cli/dist/zcode.cjs');
const raw=output(process.execPath,[cli,'version','--json']);
const version=raw.startsWith('"')?JSON.parse(raw):raw;
if(version!==lock.zcodeVersion)throw Error(`ZCode 版本不匹配：锁文件 ${lock.zcodeVersion}，实际 ${version}`);
run(process.execPath,['scripts/build-vibe-workbench.mjs',upstream]);
run(process.execPath,['scripts/build-vibe-local.mjs',upstream]);
run(process.execPath,['scripts/build-course-admin.mjs']);
run(process.execPath,['scripts/verify-release-assets.mjs']);
console.log(JSON.stringify({upstream,commit,version},null,2));
