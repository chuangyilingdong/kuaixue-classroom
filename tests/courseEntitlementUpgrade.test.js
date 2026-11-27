import test from 'node:test';
import assert from 'node:assert/strict';
import {openCoursePlatform} from '../apps/api/course-platform.mjs';
import {createApiServer} from '../apps/api/server.mjs';
import {createAccountReader} from '../apps/api/account.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const model='aicyld-runninghub-llm-cn::deepseek/deepseek-v4.1-flash';
const draft={title:'升级权益回归',subtitle:'同课程更新继续享有权益',price:100,
  permittedDeliveryModes:['CANVAS','VIBECODING'],vibeModelIds:[model],
  steps:[{id:'first',title:'第一步',description:'完成练习',deliverable:'作品'}]};
const receipt=order=>({...order,status:'confirmed',transactionId:`ledger-${order.orderId}`});

async function fixture(t){
  const debits=[];
  const grants=[];
  const platform=openCoursePlatform(':memory:',{
    debitOrLookup:async order=>{debits.push(order);return receipt(order);},
    issueRuntimeTicket:async context=>{grants.push(context);return 'ticket'.repeat(8);},
    issueLocalModelGrant:async context=>({baseUrl:'https://aicyld.com.cn/api/kuaixue/runtime/v1/',
      token:'model-grant',expiresAt:Date.now()+60000,modelIds:context.modelIds,
      usageLimit:0,usageUsed:0,usageRemaining:null}),
  });
  t.after(()=>platform.close());
  const course=platform.publish('operator',draft);
  const target={courseId:course.id,versionId:course.versionId};
  const order=await platform.purchase('learner',target);
  return {platform,debits,grants,course,order,target};
}

test('old purchase opens updated canvas and Vibe without purchase, and keeps historical work',async t=>{
  const {platform:p,debits,course,order,target}=await fixture(t);
  const oldRun=await p.start('learner',{...target,mode:'CANVAS'});
  p.save('learner',{id:oldRun.id,revision:oldRun.revision,mode:'CANVAS',completed:['first'],work:{nodes:[{id:'old-work'}],edges:[]}});
  const next=p.publish('operator',{...draft,id:course.id,baseVersion:course.versionId,price:500});
  assert.equal(next.id,course.id);
  assert.notEqual(next.versionId,course.versionId);
  const current={courseId:next.id,versionId:next.versionId};
  const canvas=await p.start('learner',{...current,mode:'CANVAS'});
  const vibe=await p.start('learner',{...current,mode:'VIBECODING'});
  assert.equal(canvas.id,vibe.id);
  assert.deepEqual(canvas.completed,['first']);
  assert.deepEqual(canvas.work,{nodes:[{id:'old-work'}],edges:[]});
  assert.equal(debits.length,1);
  assert.equal(p.listGrants('learner').length,1);
  const context={userId:'learner',runId:vibe.id,...current,mode:'VIBECODING'};
  assert.equal(p.hasRuntimeAccess(context),true);
  assert.equal(p.hasRuntimeAccess({...context,userId:'other'}),false);
  assert.equal(p.hasRuntimeAccess({...context,courseId:'other'}),false);
  assert.equal((await p.localRuntime('learner',{id:vibe.id})).modelGateway.token,'model-grant');
  p.save('learner',{id:canvas.id,revision:canvas.revision,mode:'CANVAS',completed:['first'],work:{nodes:[{id:'new-work'}],edges:[]}});
  assert.equal(p.works('learner').find(w=>w.mode==='CANVAS').versionId,next.versionId);
  const restored=await p.start('learner',{...target,mode:'CANVAS'});
  assert.deepEqual(restored.work,{nodes:[{id:'old-work'}],edges:[]});
  assert.deepEqual(restored.completed,['first']);
  const inherited=await p.purchase('learner',current);
  assert.equal(inherited.inherited,true);
  assert.equal(debits.length,1);
  assert.equal(p.revoke(order.orderId,`ledger-${order.orderId}`),1);
  assert.equal(p.hasRuntimeAccess(context),false);
  await assert.rejects(p.start('learner',{...current,mode:'CANVAS'}),error=>error.status===403);
  await assert.rejects(p.start('learner',{...current,mode:'VIBECODING'}),error=>error.status===403);
  await assert.rejects(p.localRuntime('learner',{id:vibe.id}),error=>error.status===403);
  assert.deepEqual(p.works('learner'),[]);
});

test('a revoked newer order still inherits another valid course purchase',async t=>{
  const {platform:p,course,target,order}=await fixture(t);
  assert.equal(p.revoke(order.orderId,`ledger-${order.orderId}`),1);
  const next=p.publish('operator',{...draft,id:course.id,baseVersion:course.versionId});
  const current={courseId:next.id,versionId:next.versionId};
  const newer=await p.purchase('learner',current);
  assert.equal(p.revoke(newer.orderId,`ledger-${newer.orderId}`),1);
  const third=p.publish('operator',{...draft,id:course.id,baseVersion:next.versionId});
  await p.purchase('learner',{courseId:third.id,versionId:third.versionId});
  assert.equal((await p.purchase('learner',current)).inherited,true);
  const run=await p.start('learner',{...target,mode:'VIBECODING'});
  assert.equal(p.hasRuntimeAccess({userId:'learner',runId:run.id,...target,mode:'VIBECODING'}),true);
});

test('deployed account API preserves both avatar field names and complete combined balance',async t=>{
  for(const field of ['avatar','avatarUrl']){
    const profile={id:'learner',username:'学员',[field]:'https://aicyld.com.cn/uploads/avatar.png'};
    const accountReader=createAccountReader({mainSite:'http://127.0.0.1:3001',
      identity:async token=>token==='valid'?{userId:'learner',mainSiteToken:'test-main-token'}:null,
      listGrants:()=>[],fetchImpl:async url=>Response.json(url.pathname==='/api/auth/me'?profile:{pointsPaid:700,pointsSub:300,total:1000})});
    const server=createApiServer({accountReader});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    try{
      const response=await fetch(`http://127.0.0.1:${server.address().port}/api/v1/me`,{headers:{Cookie:'kuaixue_session=valid'}});
      assert.equal(response.status,200);
      const {data}=await response.json();
      assert.equal(data.user.avatarUrl,profile[field]);
      assert.equal(data.points,1000);
      assert.deepEqual(data.entitlements,[]);
    }finally{await new Promise(resolve=>server.close(resolve));}
  }
});


test('loopback account reads retain the public HTTPS origin for main-site media rewriting',async()=>{
  const reader=createAccountReader({mainSite:'http://127.0.0.1:3001',publicMainSite:'https://aicyld.com.cn',
    identity:()=>({userId:'learner',mainSiteToken:'test-main-token'}),listGrants:()=>[],
    fetchImpl:async(url,init)=>{
      assert.equal(url.origin,'http://127.0.0.1:3001');
      assert.equal(init.headers['X-Forwarded-Host'],'aicyld.com.cn');
      assert.equal(init.headers['X-Forwarded-Proto'],'https');
      return Response.json(url.pathname==='/api/auth/me'
        ?{id:'learner',username:'学员',avatar:`${init.headers['X-Forwarded-Proto']}://${init.headers['X-Forwarded-Host']}/api/media/avatar.jpg`}
        :{pointsPaid:700,pointsSub:300,total:1000});
    }});
  assert.equal((await reader('session')).user.avatarUrl,'https://aicyld.com.cn/api/media/avatar.jpg');
});


test('internal runtime access rechecks historical course purchases and their revocation',async t=>{
  const {platform:p,course,order}=await fixture(t);
  const next=p.publish('operator',{...draft,id:course.id,baseVersion:course.versionId});
  const target={courseId:next.id,versionId:next.versionId};
  const run=await p.start('learner',{...target,mode:'VIBECODING'});
  const server=createApiServer({platform:p,internalAccessSecret:'fixture-internal-secret'});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url=`http://127.0.0.1:${server.address().port}/internal/course-runtime/access`;
  const context={userId:'learner',runId:run.id,...target,mode:'VIBECODING'};
  const check=(body=context,secret='fixture-internal-secret')=>fetch(url,{method:'POST',headers:{
    'Content-Type':'application/json','x-kuaixue-internal-secret':secret},body:JSON.stringify(body)});
  assert.equal((await check(context,'wrong')).status,403);
  assert.equal((await check({})).status,400);
  assert.equal((await (await check()).json()).data.allowed,true);
  assert.equal((await (await check({...context,userId:'other'})).json()).data.allowed,false);
  p.revoke(order.orderId,`ledger-${order.orderId}`);
  assert.equal((await (await check()).json()).data.allowed,false);
});


test('course version update restores generated canvas assets and reuses completed jobs across versions',async t=>{
  const model='aicyld-runninghub-ai-media::test-image';
  const generationDraft={...draft,modelPolicy:[{modality:'IMAGE',modelId:model}],
    canvasSnapshot:{nodes:[{id:'node-1',type:'box',position:{x:0,y:0},data:{title:'生成图'}}],edges:[]}};
  let generations=0;
  const platform=openCoursePlatform(':memory:',{
    debitOrLookup:async order=>receipt(order),
    quoteGeneration:async()=>({quoteId:'quote-1',points:2,expiresAt:Date.now()+60000}),
    generateOrLookup:async job=>{
      generations+=1;
      return {jobId:job.jobId,status:'settled',transactionId:'generation-tx',
        asset:{assetUrl:'https://cdn.example/generated.png',previewUrl:'https://cdn.example/generated.png'}};
    },
  });
  t.after(()=>platform.close());
  const first=platform.publish('operator',generationDraft);
  const target={courseId:first.id,versionId:first.versionId};
  await platform.purchase('learner',target);
  const oldRun=await platform.start('learner',{...target,mode:'CANVAS'});
  const offer=await platform.quote('learner',{id:oldRun.id,nodeId:'node-1',modality:'IMAGE',input:{prompt:'一只猫'}});
  const asset=await platform.generate('learner',{id:oldRun.id,jobId:offer.id});
  assert.equal(asset.assetUrl,'https://cdn.example/generated.png');
  platform.save('learner',{id:oldRun.id,revision:oldRun.revision,mode:'CANVAS',completed:[],
    work:{nodes:[{id:'node-1',type:'box',position:{x:10,y:20},data:{assetUrl:asset.assetUrl,previewUrl:asset.previewUrl}}],edges:[]}});

  const second=platform.publish('operator',{...generationDraft,id:first.id,baseVersion:first.versionId});
  const nextTarget={courseId:second.id,versionId:second.versionId};
  const next=await platform.start('learner',{...nextTarget,mode:'CANVAS'});
  assert.equal(next.work.nodes[0].data.assetUrl,'https://cdn.example/generated.png');
  const state=await platform.generationState('learner',{id:next.id,nodeId:'node-1'});
  assert.equal(state.status,'COMPLETE');
  assert.equal(state.asset.assetUrl,'https://cdn.example/generated.png');
  await platform.generate('learner',{id:next.id,jobId:state.jobId});
  assert.equal(generations,1,'reopening a new course version must not settle the same generation twice');
  const pending=await platform.quote('learner',{id:next.id,nodeId:'node-1',modality:'IMAGE',input:{prompt:'再生成一次'}});
  assert.ok(pending.id);
  assert.notEqual(pending.id,state.jobId);
});


test('an already-created empty new-version run is backfilled from the previous course version',async t=>{
  const root=mkdtempSync(join(tmpdir(),'kx-version-backfill-'));
  const filename=join(root,'course.sqlite');
  const p=openCoursePlatform(filename,{debitOrLookup:async order=>receipt(order)});
  t.after(()=>{p.close();rmSync(root,{recursive:true,force:true});});
  const first=p.publish('operator',draft);
  const target={courseId:first.id,versionId:first.versionId};
  await p.purchase('learner',target);
  const oldRun=await p.start('learner',{...target,mode:'CANVAS'});
  p.save('learner',{id:oldRun.id,revision:oldRun.revision,mode:'CANVAS',completed:['first'],
    work:{nodes:[{id:'saved-before-update'}],edges:[]}});
  const second=p.publish('operator',{...draft,id:first.id,baseVersion:first.versionId});
  const emptyRunId=randomUUID();
  const db=new DatabaseSync(filename);
  db.prepare("INSERT INTO kx_runs VALUES(?,?,?,0,'[]',NULL)").run(emptyRunId,'learner',second.versionId);
  db.close();
  const restored=await p.start('learner',{courseId:second.id,versionId:second.versionId,mode:'CANVAS'});
  assert.equal(restored.id,emptyRunId);
  assert.deepEqual(restored.completed,['first']);
  assert.deepEqual(restored.work,{nodes:[{id:'saved-before-update'}],edges:[]});
});


test('course version update copies a saved Vibe project snapshot to the new run',async t=>{
  const snapshots=new Map();
  let revision=0;
  const p=openCoursePlatform(':memory:',{
    debitOrLookup:async order=>receipt(order),
    uploadLocalSnapshot:async({runId,bytes})=>{
      revision+=1;
      const data={runId,revision,sha256:createHash('sha256').update(bytes).digest('hex'),bytes,
        capturedAt:new Date().toISOString()};
      snapshots.set(runId,data);
      return {...data,bytes:bytes.length};
    },
    downloadLocalSnapshot:async({runId})=>{
      const data=snapshots.get(runId);
      if(!data)throw Object.assign(new Error('missing snapshot'),{status:404});
      return data;
    },
    issueRuntimeTicket:async()=> 'ticket'.repeat(8),
  });
  t.after(()=>p.close());
  const first=p.publish('operator',draft);
  const target={courseId:first.id,versionId:first.versionId};
  await p.purchase('learner',target);
  const oldRun=await p.start('learner',{...target,mode:'VIBECODING'});
  const bytes=Buffer.from('<html>saved-project</html>');
  await p.uploadLocalSnapshot('learner',{runId:oldRun.id,baseRevision:0,
    sha256:createHash('sha256').update(bytes).digest('hex'),bytes});
  p.save('learner',{id:oldRun.id,revision:oldRun.revision,mode:'VIBECODING',completed:['first']});
  const second=p.publish('operator',{...draft,id:first.id,baseVersion:first.versionId});
  const next=await p.start('learner',{courseId:second.id,versionId:second.versionId,mode:'VIBECODING'});
  assert.ok(next.revision>=1);
  const copied=await p.downloadLocalSnapshot('learner',{runId:next.id});
  assert.equal(Buffer.from(copied.bytes).toString('utf8'),'<html>saved-project</html>');
  assert.deepEqual(p.works('learner').map(item=>item.mode),['VIBECODING']);
});


test('an in-flight canvas generation resumes after the course publishes a new version',async t=>{
  const root=mkdtempSync(join(tmpdir(),'kx-version-generation-'));
  const filename=join(root,'course.sqlite');
  let resumedTask='';
  const p=openCoursePlatform(filename,{
    debitOrLookup:async order=>receipt(order),
    quoteGeneration:async()=>({quoteId:'quote-pending',points:2,expiresAt:Date.now()+60000}),
    generateOrLookup:async(job,_quote,options)=>{
      resumedTask=options?.providerTaskId||'';
      return {jobId:job.jobId,status:'settled',transactionId:'pending-tx',
        asset:{assetUrl:'https://cdn.example/resumed.png',previewUrl:'https://cdn.example/resumed.png'}};
    },
  });
  t.after(()=>{p.close();rmSync(root,{recursive:true,force:true});});
  const model='aicyld-runninghub-ai-media::pending-image';
  const courseDraft={...draft,modelPolicy:[{modality:'IMAGE',modelId:model}]};
  const first=p.publish('operator',courseDraft);
  const target={courseId:first.id,versionId:first.versionId};
  await p.purchase('learner',target);
  const oldRun=await p.start('learner',{...target,mode:'CANVAS'});
  const offer=await p.quote('learner',{id:oldRun.id,nodeId:'pending-node',modality:'IMAGE',input:{prompt:'生成一半'}});
  const db=new DatabaseSync(filename);
  db.prepare("UPDATE kx_generation SET status='submitted',provider_task='provider-task-1' WHERE id=?").run(offer.id);
  db.close();
  const second=p.publish('operator',{...courseDraft,id:first.id,baseVersion:first.versionId});
  const next=await p.start('learner',{courseId:second.id,versionId:second.versionId,mode:'CANVAS'});
  const state=await p.generationState('learner',{id:next.id,nodeId:'pending-node'});
  assert.equal(state.status,'SUBMITTED');
  assert.equal(state.jobId,offer.id);
  const asset=await p.generate('learner',{id:next.id,jobId:state.jobId});
  assert.equal(resumedTask,'provider-task-1');
  assert.equal(asset.assetUrl,'https://cdn.example/resumed.png');
});
