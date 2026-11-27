import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDiagnostics} from '../electron/diagnostics.cjs';

test('diagnostics logs rotate into an exportable support bundle',async t=>{
  const root=mkdtempSync(join(tmpdir(),'kx-diagnostics-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const exportPath=join(root,'diagnostics.txt');
  const diagnostics=createDiagnostics({
    app:{getPath:name=>name==='userData'?root:root,getVersion:()=> '0.1.3'},
    dialog:{showSaveDialog:async()=>({canceled:false,filePath:exportPath})},
    getWindows:()=>[],
  });
  await diagnostics.append('error','renderer.test',{message:'boom'});
  const result=await diagnostics.exportLogs();
  assert.equal(result.canceled,false);
  const text=readFileSync(exportPath,'utf8');
  assert.match(text,/Kuaixue Desktop diagnostics/);
  assert.match(text,/renderer\.test/);
  assert.match(text,/boom/);
});
