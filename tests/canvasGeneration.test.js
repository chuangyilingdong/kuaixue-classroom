import test from 'node:test';
import assert from 'node:assert/strict';
import {canvasBillingAliases,canvasExecutionAliases,canvasGenerationRequest,canvasModelRoute,createCanvasGenerationAdapter,runningHubActualCostCny} from '../apps/api/canvas-generation.mjs';
import {generationBinding} from '../apps/api/generation-binding.mjs';

test('RunningHub AI 站美元成本折算为人民币，标准站保持人民币',()=>{
  assert.equal(runningHubActualCostCny(0.0091,true,7.2),0.06552);
  assert.equal(runningHubActualCostCny(0.0091,false,7.2),0.0091);
  assert.equal(runningHubActualCostCny(0.0091,true,'invalid'),0.06552);
});
test('画布生成经主站报价预扣、RunningHub 执行后结算作品',async()=>{
  const calls=[];
  let queried=false;
  const fetchImpl=async(url,options)=>{
    const href=String(url);
    calls.push({href,body:JSON.parse(options.body||'{}'),headers:options.headers});
    if(href.endsWith('/internal/canvas-billing/quote'))return Response.json({points:3,balance:100});
    if(href.endsWith('/internal/canvas-billing/reserve'))return Response.json({holdId:'hold-1',points:3,status:'reserved'});
    if(href.endsWith('/internal/canvas-billing/settle'))return Response.json({status:'succeeded'});
    if(href.endsWith('/rhart-image-g-2.5-official-token/flare/text-to-image')){
      return Response.json({code:0,data:{taskId:'task-1',status:'QUEUED'}});
    }
    if(href.endsWith('/openapi/v2/query')){
      queried=true;
      return Response.json({code:0,data:{taskId:'task-1',status:'SUCCESS',
        results:[{fileUrl:'https://cdn.example/result.png'}],usage:{consumeMoney:'0.2'}}});
    }
    throw Error(`unexpected request ${href}`);
  };
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',
    runningHubApiKey:'rh-key',fetchImpl,pollIntervalMs:0,
  });
  const job={jobId:'job-1',userId:'user-1',runId:'run-1',
    modelId:'aicyld-runninghub-ai-media::rh-gpt-image-2.5-flare-t2i',
    modelLabel:'gpt-image-2.5/flare/text-to-image/stable-token',
    modality:'IMAGE',input:{prompt:'一只兔子',params:{aspectRatio:'1:1'}}};
  const quote=await adapter.quoteGeneration(job);
  assert.equal(quote.points,3);
  const result=await adapter.generateOrLookup(job);
  assert.equal(queried,true);
  assert.equal(result.status,'settled');
  assert.equal(result.transactionId,'hold-1');
  assert.equal(result.asset.assetUrl,'https://cdn.example/result.png');
  assert.equal(calls.find(call=>call.href.includes('/reserve')).body.facts.modelKey,
    'rhart-image-g-2.5-official-token/flare/text-to-image');
  assert.equal(calls.find(call=>call.href.includes('/reserve')).body.facts.operation,
    'kuaixue.canvas.text-to-image');
  assert.equal(calls.find(call=>call.href.endsWith('/text-to-image')).headers.Authorization,'Bearer rh-key');
  assert.equal(calls.find(call=>call.href.endsWith('/internal/canvas-billing/settle')).body.actualCostCny,1.44);
});

test('RunningHub 失败时释放画布预扣',async()=>{
  const calls=[];
  const fetchImpl=async(url,options)=>{
    const href=String(url);calls.push(href);
    if(href.endsWith('/reserve'))return Response.json({holdId:'hold-fail',points:2,status:'reserved'});
    if(href.includes('/text-to-image'))return Response.json({code:0,data:{taskId:'task-fail',status:'FAILED',
      errorMessage:'模型执行失败'}});
    if(href.endsWith('/release'))return Response.json({status:'released'});
    throw Error(`unexpected request ${href}`);
  };
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',
    runningHubApiKey:'rh-key',fetchImpl,pollIntervalMs:0,
  });
  await assert.rejects(adapter.generateOrLookup({jobId:'job-fail',userId:'user-1',runId:'run-1',
    modelId:'gpt-image-2.5/flare/text-to-image/stable-token',modality:'IMAGE',input:{prompt:'test'}}),
  /模型执行失败/);
  assert.ok(calls.some(href=>href.endsWith('/release')));
});

test('MiniMax-H3 使用正式模型键报价并把自动画幅发送为 adaptive',async()=>{
  let quoteFacts;
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',runningHubApiKey:'rh-key',fetchImpl:async(url,options)=>{
      assert.ok(String(url).endsWith('/internal/canvas-billing/quote'));
      quoteFacts=JSON.parse(options.body).facts;
      return Response.json({points:4,balance:100});
    },pollIntervalMs:0,
  });
  const quote=await adapter.quoteGeneration({
    jobId:'job-video',userId:'user-1',runId:'run-1',
    modelId:'aicyld-runninghub::rh-minimax-h3-multi',modelLabel:'MiniMax-H3 多模态参考生视频',
    modality:'VIDEO',input:{prompt:'猴子跳起来',params:{aspectRatio:'auto',resolution:'768P',durationSeconds:5}},
  });
  assert.equal(quote.points,4);
  assert.equal(quote.executionModelKey,'minimax/hailuo-h3/multimodal-to-video');
  assert.equal(quoteFacts.modelKey,'minimax/hailuo-h3/multimodal-to-video');
  assert.equal(quoteFacts.operation,'kuaixue.canvas.multimodal-to-video');
  assert.equal(quoteFacts.aspectRatio,'adaptive');
  assert.equal(quoteFacts.durationSeconds,5);
  const displayNameCannotRoute=canvasModelRoute({
    modelId:'aicyld-runninghub::rh-minimax-h3-multi',
    modelLabel:'minimax/hailuo-h3/multimodal-to-video',
    modality:'VIDEO',
  });
  assert.equal(displayNameCannotRoute.execution,'minimax/hailuo-h3/multimodal-to-video');
  assert.equal(displayNameCannotRoute.billingKey,'minimax/hailuo-h3/multimodal-to-video');
});

test('Seedance 2.0 Mini 多模态使用 RunningHub 正式执行路径',async()=>{
  const requested=[];
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',runningHubApiKey:'rh-key',
    fetchImpl:async(url)=>{
      const href=String(url);requested.push(href);
      if(href.endsWith('/internal/canvas-billing/quote'))return Response.json({points:4,balance:100});
      if(href.endsWith('/internal/canvas-billing/reserve'))return Response.json({holdId:'hold-mini',status:'reserved'});
      if(href.endsWith('/openapi/v2/rhart-video/sparkvideo-2.0-mini/multimodal-video'))
        return Response.json({code:0,data:{taskId:'task-mini',status:'QUEUED'}});
      if(href.endsWith('/openapi/v2/query'))return Response.json({code:0,data:{taskId:'task-mini',status:'SUCCESS',
        results:[{videoUrl:'https://cdn.example/mini.mp4'}]}});
      if(href.endsWith('/internal/canvas-billing/settle'))return Response.json({status:'succeeded'});
      throw Error(`unexpected request ${href}`);
    },pollIntervalMs:0,
  });
  const job={jobId:'job-mini',userId:'user-1',runId:'run-1',
    modelId:'aicyld-runninghub::rh-seedance-2.0-mini-multi',
    modelLabel:'seedance2.0-Mini/多模态视频',modality:'VIDEO',
    input:{prompt:'小猫跳舞',params:{aspectRatio:'16:9',resolution:'480p',durationSeconds:4,audio:true}}};
  const quote=await adapter.quoteGeneration(job);
  assert.equal(quote.executionModelKey,'rhart-video/sparkvideo-2.0-mini/multimodal-video');
  assert.equal(quote.modelKey,'rhart-video/sparkvideo-2.0-mini/multimodal-video');
  const result=await adapter.generateOrLookup(job);
  assert.equal(result.asset.assetUrl,'https://cdn.example/mini.mp4');
  assert.ok(requested.some(href=>href.endsWith('/openapi/v2/rhart-video/sparkvideo-2.0-mini/multimodal-video')));
  assert.ok(!requested.some(href=>href.includes('/openapi/v2/rh-seedance-2.0-mini-multi')));
});

test('全模态渠道模型都拆分为执行键和正式计费键',()=>{
  assert.ok(Object.keys(canvasBillingAliases).length>=52);
  assert.equal(Object.keys(canvasExecutionAliases).length,Object.keys(canvasBillingAliases).length);
  for(const [model,billingKey] of Object.entries(canvasBillingAliases)){
    const route=canvasModelRoute({modelId:`aicyld-runninghub::${model}`,modelLabel:'自定义名称',modality:'IMAGE'});
    assert.equal(route.execution,billingKey);
    assert.equal(route.billingKey,billingKey);
  }
  assert.throws(
    ()=>canvasModelRoute({modelId:'aicyld-runninghub::rh-unmapped-new-model',modality:'VIDEO'}),
    /尚未配置 RunningHub 正式执行路径/,
  );
  for(const [model,key] of [
    ['deepseek/deepseek-v4.1-flash','deepseek/deepseek-v4.1-flash'],
    ['openai/gpt-6.2-sol-saver','openai/gpt-6.2-sol-saver'],
    ['qwen/qwen3.8-omni-flash','qwen/qwen3.8-omni-flash'],
  ]){
    const route=canvasModelRoute({modelId:`aicyld-runninghub-llm-cn::${model}`,modelLabel:model,modality:'TEXT'});
    assert.equal(route.execution,model);
    assert.equal(route.billingKey,key);
    assert.equal(route.text,true);
  }
});

test('全部已发布渠道模型都生成正式执行键兼容的请求体',()=>{
  assert.equal(Object.keys(canvasBillingAliases).length,52);
  for(const [model,billingKey] of Object.entries(canvasBillingAliases)){
    const modality=billingKey.includes('audio')||billingKey.includes('kling-lip-sync/tts')||billingKey.includes('mureka')
      ?'AUDIO':billingKey.includes('video')?'VIDEO':'IMAGE';
    const {route,body}=canvasGenerationRequest({
      modelId:`aicyld-runninghub::${model}`,modelLabel:'渠道模型',modality,
      input:{prompt:'兼容请求测试',params:{aspectRatio:'16:9',resolution:'1080p',quality:'high',
        durationSeconds:5,audio:true,lyrics:'测试歌词',voiceId:'test',sessionId:'test',
        faceId:'test',soundStartTime:'0',soundEndTime:'1',soundInsertTime:'0'}},
    });
    assert.equal(route.execution,billingKey);
    assert.equal(route.billingKey,billingKey);
    assert.equal(JSON.stringify(body).includes(model),false,`${model} 的执行请求泄漏了渠道键`);
    assert.equal('durationSeconds' in body,false,`${model} 泄漏了课程内部时长字段`);
    assert.equal('audioRole' in body,false,`${model} 泄漏了课程内部音频角色字段`);
    if(billingKey.includes('hailuo-h3'))assert.equal('generateAudio' in body,false);
    if(billingKey.includes('mureka'))assert.equal(body.n,2);
    if(billingKey.includes('kling-lip-sync/tts')||billingKey.includes('text-to-audio/speech')){
      assert.equal(typeof body.text,'string');
      assert.equal(body.text,'兼容请求测试');
    }
  }
});

test('文本模型走 OpenAI 兼容聊天通道而不是 RunningHub 任务接口',async()=>{
  const calls=[];
  let settleBody=null;
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',runningHubApiKey:'rh-key',
    fetchImpl:async(url,options)=>{
      const href=String(url);calls.push(href);
      if(href.endsWith('/internal/canvas-billing/reserve'))return Response.json({holdId:'hold-text',points:2,status:'reserved'});
      if(href.endsWith('/internal/canvas-billing/settle')){
        settleBody=JSON.parse(options.body||'{}');
        return Response.json({status:'succeeded'});
      }
      if(href==='https://llm.runninghub.cn/v1/chat/completions')return Response.json({
        choices:[{message:{content:'生成的文字'}}],usage:{prompt_tokens:5,completion_tokens:4},
      });
      throw Error(`unexpected request ${href}`);
    },pollIntervalMs:0,
  });
  const result=await adapter.generateOrLookup({
    jobId:'job-text',userId:'user-1',runId:'run-1',
    modelId:'aicyld-runninghub-llm-cn::deepseek/deepseek-v4.1-flash',modelLabel:'deepseek/deepseek-v4.1-flash',
    modality:'TEXT',input:{prompt:'写一句标题'},
  });
  assert.equal(result.status,'settled');
  assert.equal(result.asset.text,'生成的文字');
  assert.ok(calls.includes('https://llm.runninghub.cn/v1/chat/completions'));
  assert.ok(!calls.some(href=>href.includes('/openapi/v2/')));
  assert.deepEqual(settleBody.actualFacts,{inputTokens:5,outputTokens:4,cachedInputTokens:0});
});

test('MiniMax-H3 上传课程素材到 RunningHub，且执行体不发送 generateAudio',async()=>{
  const calls=[];
  const fetchImpl=async(url,options)=>{
    const href=String(url);
    const body=options.body instanceof FormData?Object.fromEntries(options.body.entries()):JSON.parse(options.body||'{}');
    calls.push({href,body,headers:options.headers||{}});
    if(href.endsWith('/internal/canvas-billing/quote'))return Response.json({points:42,balance:1000});
    if(href.endsWith('/internal/canvas-billing/reserve'))return Response.json({holdId:'hold-video',status:'reserved'});
    if(href.startsWith('https://course.example.test/api/v1/course-assets/')){
      return new Response(new Uint8Array([137,80,78,71]),{headers:{'Content-Type':'image/png','Content-Length':'4'}});
    }
    if(href.endsWith('/openapi/v2/media/upload/binary')){
      return Response.json({code:0,data:{download_url:'https://rh.example/uploaded-course-asset.png'}});
    }
    if(href.endsWith('/openapi/v2/minimax/hailuo-h3/multimodal-to-video'))return Response.json({code:0,data:{taskId:'task-video',status:'QUEUED'}});
    if(href.endsWith('/openapi/v2/query'))return Response.json({code:0,data:{taskId:'task-video',status:'SUCCESS',
      results:[{videoUrl:'https://cdn.example/video.mp4'}]}});
    if(href.endsWith('/internal/canvas-billing/settle'))return Response.json({status:'succeeded'});
    throw Error(`unexpected request ${href}`);
  };
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',runningHubApiKey:'rh-key',
    publicOrigin:'https://aicyld.com.cn',assetSigningSecret:'course-asset-test-secret',
    courseAssetOrigin:'https://course.example.test',
    fetchImpl,pollIntervalMs:0,
  });
  const job={jobId:'job-video-refs',userId:'user-1',runId:'run-1',
    modelId:'aicyld-runninghub::rh-minimax-h3-multi',
    modelLabel:'MiniMax-H3 多模态参考生视频',modality:'VIDEO',
    input:{prompt:'猴子跳起来',params:{aspectRatio:'16:9',resolution:'768P',durationSeconds:5},
      referenceAssets:[
        {type:'IMAGE',url:'https://cdn.example/reference.png'},
        {type:'IMAGE',url:'https://aicyld.com.cn/api/v1/course-assets/11111111-2222-3333-4444-555555555555'},
      ]}};
  const quote=await adapter.quoteGeneration(job);
  assert.equal(quote.points,42);
  await adapter.generateOrLookup(job);
  const execute=calls.find(call=>call.href.endsWith('/openapi/v2/minimax/hailuo-h3/multimodal-to-video'));
  assert.deepEqual(execute.body.imageUrls.slice(0,1),['https://cdn.example/reference.png']);
  assert.deepEqual(execute.body.imageUrls.slice(1),['https://rh.example/uploaded-course-asset.png']);
  assert.equal(execute.body.ratio,'16:9');
  assert.equal(execute.body.duration,'5');
  assert.equal('generateAudio' in execute.body,false);
  assert.equal(execute.body.aspectRatio,undefined);
  assert.equal(execute.body.durationSeconds,undefined);
  assert.equal(execute.body.audioRole,undefined);
  assert.equal(execute.body.inputMode,undefined);
  const upload=calls.find(call=>call.href.endsWith('/openapi/v2/media/upload/binary'));
  assert.equal(upload.headers.Authorization,'Bearer rh-key');
  assert.ok(upload.body.file?.name?.endsWith('.png'));
  const internal=calls.find(call=>call.href.startsWith('https://course.example.test/api/v1/course-assets/'));
  const signed=new URL(internal.href);
  assert.equal(signed.origin,'https://course.example.test');
  assert.match(signed.searchParams.get('signature')||'',/^[a-zA-Z0-9_-]{43}$/);
  assert.ok(Number(signed.searchParams.get('expires'))>Math.floor(Date.now()/1000));
});

test('上游 taskId 持久化后可幂等续查，不会重复提交生成',async()=>{
  const calls=[];
  let storedTaskId='';
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',runningHubApiKey:'rh-key',
    fetchImpl:async(url,options)=>{
      const href=String(url);calls.push(href);
      if(href.endsWith('/internal/canvas-billing/reserve'))return Response.json({holdId:'hold-resume',status:'reserved'});
      if(href.endsWith('/internal/canvas-billing/settle'))return Response.json({status:'succeeded'});
      if(href.endsWith('/openapi/v2/minimax/hailuo-h3/multimodal-to-video'))
        return Response.json({code:0,data:{taskId:'task-resume',status:'QUEUED'}});
      if(href.endsWith('/openapi/v2/query'))
        return Response.json({code:0,data:{taskId:'task-resume',status:'SUCCESS',
          results:[{videoUrl:'https://cdn.example/resumed.mp4'}]}});
      throw Error(`unexpected request ${href}`);
    },pollIntervalMs:0,
  });
  const job={jobId:'job-resume',userId:'user-1',runId:'run-1',
    modelId:'aicyld-runninghub::rh-minimax-h3-multi',modality:'VIDEO',
    input:{prompt:'续查已有任务',params:{aspectRatio:'16:9',resolution:'768P',durationSeconds:5}}};
  const first=await adapter.generateOrLookup(job,null,{onProviderTask:taskId=>{storedTaskId=taskId;}});
  assert.equal(storedTaskId,'task-resume');
  assert.equal(first.asset.assetUrl,'https://cdn.example/resumed.mp4');
  calls.length=0;
  const resumed=await adapter.generateOrLookup(job,null,{providerTaskId:storedTaskId});
  assert.equal(resumed.asset.assetUrl,'https://cdn.example/resumed.mp4');
  assert.ok(!calls.some(href=>href.endsWith('/minimax/hailuo-h3/multimodal-to-video')));
  assert.ok(calls.filter(href=>href.endsWith('/openapi/v2/query')).length>=1);
});

test('任务已提交后的轮询超时保留预扣，供 taskId 续查结算',async()=>{
  const calls=[];
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',runningHubApiKey:'rh-key',
    fetchImpl:async(url,options)=>{
      const href=String(url);calls.push(href);
      if(href.endsWith('/internal/canvas-billing/reserve'))return Response.json({holdId:'hold-timeout',status:'reserved'});
      if(href.endsWith('/openapi/v2/minimax/hailuo-h3/multimodal-to-video'))
        return Response.json({code:0,data:{taskId:'task-timeout',status:'QUEUED'}});
      if(href.endsWith('/openapi/v2/query'))return Response.json({code:0,data:{taskId:'task-timeout',status:'RUNNING'}});
      if(href.endsWith('/internal/canvas-billing/release'))return Response.json({status:'released'});
      throw Error(`unexpected request ${href}`);
    },pollIntervalMs:2,generationTimeoutMs:8,
  });
  await assert.rejects(adapter.generateOrLookup({
    jobId:'job-timeout',userId:'user-1',runId:'run-1',
    modelId:'aicyld-runninghub::rh-minimax-h3-multi',modality:'VIDEO',
    input:{prompt:'等待续查',params:{aspectRatio:'16:9',resolution:'768P',durationSeconds:5}},
  }),/画布生成超时/);
  assert.ok(calls.some(href=>href.endsWith('/openapi/v2/query')));
  assert.ok(!calls.some(href=>href.endsWith('/internal/canvas-billing/release')));
});

test('课程素材无法镜像时中止 H3、释放预扣且不提交生成任务',async()=>{
  const calls=[];
  const adapter=createCanvasGenerationAdapter({
    origin:'https://course.example.test',billingSecret:'billing-secret',runningHubApiKey:'rh-key',
    publicOrigin:'https://aicyld.com.cn',assetSigningSecret:'course-asset-test-secret',
    courseAssetOrigin:'https://course.example.test',
    fetchImpl:async(url,options)=>{
      const href=String(url);calls.push(href);
      if(href.endsWith('/internal/canvas-billing/reserve'))return Response.json({holdId:'hold-mirror-fail',status:'reserved'});
      if(href.startsWith('https://course.example.test/api/v1/course-assets/'))return new Response('',{status:500});
      if(href.endsWith('/internal/canvas-billing/release'))return Response.json({status:'released'});
      throw Error(`unexpected request ${href}`);
    },pollIntervalMs:0,
  });
  await assert.rejects(adapter.generateOrLookup({
    jobId:'job-mirror-fail',userId:'user-1',runId:'run-1',
    modelId:'aicyld-runninghub::rh-minimax-h3-multi',modality:'VIDEO',
    input:{prompt:'猴子跳起来',params:{aspectRatio:'16:9',resolution:'768P',durationSeconds:5},
      referenceAssets:[{type:'IMAGE',url:'https://aicyld.com.cn/api/v1/course-assets/11111111-2222-3333-4444-555555555555'}]},
  }),/读取课程素材失败/);
  assert.ok(calls.some(href=>href.endsWith('/internal/canvas-billing/release')));
  assert.ok(!calls.some(href=>href.includes('/openapi/v2/minimax/hailuo-h3/multimodal-to-video')));
});


test('文本生成会把上游连线文本框内容纳入提示词并计入计费字符数',()=>{
  const {body}=canvasGenerationRequest({
    jobId:'text-reference',userId:'learner',runId:'run-1',modality:'TEXT',
    modelId:'aicyld-runninghub-llm-cn::deepseek/deepseek-v4.1-flash',modelLabel:'DeepSeek',
    input:{prompt:'根据参考改写成短视频口播',referenceTexts:[
      {title:'剧本生成',text:'古装场景出现现代罐头，形成喜剧反差。'},
      {title:'镜头描述',text:'16:9 横屏，中景双人镜头。'},
    ]},
  });
  assert.match(body.prompt,/根据参考改写成短视频口播/);
  assert.match(body.prompt,/剧本生成/);
  assert.match(body.prompt,/古装场景出现现代罐头/);
  assert.match(body.prompt,/镜头描述/);
  assert.match(body.prompt,/16:9 横屏/);
});

test('课程生成框体绑定会保留上游文本参考字段',()=>{
  const input={prompt:'把参考文本改成一个镜头提示词',referenceTexts:[{title:'剧本',text:'上游生成结果'}]};
  const binding=generationBinding({
    materialGroups:[{materials:[{id:'text-box',materialType:'GENERATION_BOX',snapshot:{box:{
      modality:'TEXT',modelBinding:'BOX',model:'aicyld-runninghub-llm-cn::deepseek/deepseek-v4.1-flash',inputMode:'TEXT',
    }}}]}],
    canvasSnapshot:{nodes:[{id:'box-text-box'}]},
  },'box-text-box','TEXT',input);
  assert.equal(binding.modelId,'aicyld-runninghub-llm-cn::deepseek/deepseek-v4.1-flash');
  assert.deepEqual(binding.input.referenceTexts,[{title:'剧本',text:'上游生成结果'}]);
});