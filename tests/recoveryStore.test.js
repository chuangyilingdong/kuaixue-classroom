import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRecoveryStore} from '../electron/recovery-store.cjs';

test('recovery drafts are durable, deduplicated and clearable',async t=>{
  const root=mkdtempSync(join(tmpdir(),'kx-recovery-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const store=createRecoveryStore(root);
  const base={runId:'run-12345678',courseId:'course-1',versionId:'v1',mode:'CANVAS',title:'未完成画布',
    work:{nodes:[{id:'node-1'}],edges:[]}};
  await store.save(base);
  await store.save({...base,title:'更新后的画布',work:{nodes:[{id:'node-2'}],edges:[]}});
  const drafts=await store.list();
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].title,'更新后的画布');
  assert.equal(drafts[0].work.nodes[0].id,'node-2');
  assert.match(drafts[0].capturedAt,/T/);
  const reopened=createRecoveryStore(root);
  assert.equal((await reopened.list()).length,1);
  assert.equal(await reopened.clear(base.runId,'CANVAS'),true);
  assert.deepEqual(await reopened.list(),[]);
});

test('recovery drafts reject invalid workspaces and oversized payloads',async t=>{
  const root=mkdtempSync(join(tmpdir(),'kx-recovery-invalid-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const store=createRecoveryStore(root);
  await assert.rejects(store.save({mode:'CANVAS',runId:'run-12345678'}),/缺少课程/);
  await assert.rejects(store.save({runId:'run-12345678',courseId:'course',versionId:'v1',mode:'CANVAS',work:{nodes:[]}}),/画布恢复草稿/);
  await assert.rejects(store.save({runId:'run-12345678',courseId:'course',versionId:'v1',mode:'CANVAS',
    work:{nodes:[{id:'huge',data:'x'.repeat(25*1024*1024)}],edges:[]}}),/大小限制/);
});
