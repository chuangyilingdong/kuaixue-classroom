const AI_MEDIA_MODELS=new Set([
  'rhart-image-g-2.6-official-token/sunburst/edit',
  'rhart-image-g-2.6-official-token/flare/edit',
  'rhart-image-g-2.6-official-token/sunburst/text-to-image',
  'rhart-image-g-2.6-official-token/flare/text-to-image',
  'rhart-image-g-2.5-official-token/sunburst/edit',
  'rhart-image-g-2.5-official-token/flare/edit',
  'rhart-image-g-2.5-official-token/sunburst/text-to-image',
  'rhart-image-g-2.5-official-token/flare/text-to-image',
  'rhart-image-n-nb21-official/image-to-image',
  'rhart-image-n-nb21-official/text-to-image',
  'rhart-image-n-nb2-official/image-to-image',
  'rhart-image-n-nb2-official/text-to-image',
  'mureka-ai/mureka-v9/generate-bgm',
  'mureka-ai/mureka-v9/generate-song',
  'meta/muse-video/economy',
  'youchuan/text-to-image-v81',
  'youchuan/text-to-image-v8.2-fast',
  'youchuan/text-to-image-v8.2-turbo',
]);
import {signedCourseAssetUrl} from '../../shared/course-asset-url.mjs';

const COURSE_ASSET_PATTERN=/^\/api\/v1\/course-assets\/([a-zA-Z0-9-]{8,80})$/;
const ASSET_MIRROR_TTL_MS=20*60*60*1000;
const ASSET_MIRROR_MAX_BYTES=50*1024*1024;

export const canvasBillingAliases=Object.freeze({
  'rh-seedream-v5-pro-t2i':'seedream-v5-pro/text-to-image',
  'rh-seedream-v5-pro-i2i':'seedream-v5-pro/image-to-image',
  'rh-seedream-v5.5-t2i':'seedream-v5.5/text-to-image',
  'rh-seedream-v5.5-i2i':'seedream-v5.5/image-to-image',
  'rh-seedream-v5.5-layer':'seedream-v5.5/layer-decomposition',
  'rh-minimax-h3-image-t2i':'minimax/h3-image/text-to-image',
  'rh-minimax-h3-image-edit':'minimax/h3-image/image-edit',
  'rh-seedance-2.5-multi':'bytedance/seedance-2.5-token/multimodal-video',
  'rh-seedance-2.5-t2v':'bytedance/seedance-2.5-token/text-to-video',
  'rh-seedance-2.5-i2v':'bytedance/seedance-2.5-token/image-to-video',
  'rh-seedance-2.5-flash-multi':'bytedance/seedance-2.5-flash-token/multimodal-video',
  'rh-seedance-2.5-flash-t2v':'bytedance/seedance-2.5-flash-token/text-to-video',
  'rh-seedance-2.5-flash-i2v':'bytedance/seedance-2.5-flash-token/image-to-video',
  'rh-seedance-2.0-multi':'rhart-video/sparkvideo-2.0/multimodal-video',
  'rh-seedance-2.0-t2v':'rhart-video/sparkvideo-2.0/text-to-video',
  'rh-seedance-2.0-i2v':'rhart-video/sparkvideo-2.0/image-to-video',
  'rh-seedance-2.0-fast-multi':'rhart-video/sparkvideo-2.0-fast/multimodal-video',
  'rh-seedance-2.0-fast-t2v':'rhart-video/sparkvideo-2.0-fast/text-to-video',
  'rh-seedance-2.0-fast-i2v':'rhart-video/sparkvideo-2.0-fast/image-to-video',
  'rh-seedance-2.0-mini-multi':'rhart-video/sparkvideo-2.0-mini/multimodal-video',
  'rh-seedance-2.0-mini-i2v':'rhart-video/sparkvideo-2.0-mini/image-to-video',
  'rh-minimax-h3-multi':'minimax/hailuo-h3/multimodal-to-video',
  'rh-minimax-h3-i2v':'minimax/hailuo-h3/image-to-video',
  'rh-kling-4-omni':'kling-v4/omni-video',
  'rh-kling-4-i2v':'kling-v4/image-to-video',
  'rh-kling-4-t2v':'kling-v4/text-to-video',
  'rh-kling-lipsync-tts':'kling-lip-sync/tts',
  'rh-kling-lipsync-video':'kling-lip-sync/lip-sync-video',
  'rh-kling-motion-v3-pro':'kling-v3.0-pro/motion-control',
  'rh-kling-v2-avatar-standard':'kling-v2-ai-avatar-standard/image-audio-to-video',
  'rh-wan-3-ref':'alibaba/wan-3.0/reference-to-video',
  'rh-wan-3-i2v':'alibaba/wan-3.0/image-to-video',
  'rh-wan-3-t2v':'alibaba/wan-3.0/text-to-video',
  'rh-video-upscale':'rhart-video/video-upscaler',
  'rh-speech-2.8-hd':'rhart-audio/text-to-audio/speech-2.8-hd',
  'rh-speech-2.8-turbo':'rhart-audio/text-to-audio/speech-2.8-turbo',
  'rh-mureka-v9-bgm':'mureka-ai/mureka-v9/generate-bgm',
  'rh-mureka-v9-song':'mureka-ai/mureka-v9/generate-song',
  'rh-muse-video-economy':'meta/muse-video/economy',
  'rh-midjourney-v8.1-t2i':'youchuan/text-to-image-v81',
  'rh-midjourney-v8.2-fast-t2i':'youchuan/text-to-image-v8.2-fast',
  'rh-midjourney-v8.2-turbo-t2i':'youchuan/text-to-image-v8.2-turbo',
  'rh-gpt-image-2.6-sunburst-i2i':'rhart-image-g-2.6-official-token/sunburst/edit',
  'rh-gpt-image-2.6-flare-i2i':'rhart-image-g-2.6-official-token/flare/edit',
  'rh-gpt-image-2.6-sunburst-t2i':'rhart-image-g-2.6-official-token/sunburst/text-to-image',
  'rh-gpt-image-2.6-flare-t2i':'rhart-image-g-2.6-official-token/flare/text-to-image',
  'rh-gpt-image-2.5-sunburst-i2i':'rhart-image-g-2.5-official-token/sunburst/edit',
  'rh-gpt-image-2.5-flare-i2i':'rhart-image-g-2.5-official-token/flare/edit',
  'rh-gpt-image-2.5-sunburst-t2i':'rhart-image-g-2.5-official-token/sunburst/text-to-image',
  'rh-gpt-image-2.5-flare-t2i':'rhart-image-g-2.5-official-token/flare/text-to-image',
  'rh-nano-banana-2.1-i2i':'rhart-image-n-nb21-official/image-to-image',
  'rh-nano-banana-2.1-t2i':'rhart-image-n-nb21-official/text-to-image',
});

// RunningHub price-preview and execution both use the canonical provider model key.
// Course/admin channel aliases are display/selection keys only and must never reach
// /openapi/v2. Keeping one table prevents a newly added model from working for quote
// but failing later with an opaque "1001 Invalid URL".
export const canvasExecutionAliases=Object.freeze(Object.fromEntries(
  Object.entries(canvasBillingAliases),
));

function modelEndpoint(value){
  let model=String(value||'').trim().split('::').at(-1).replace(/^\/+/,'');
  if(!model||model.includes('://'))throw Error('画布模型编号无效');
  if(model.startsWith('rh')||model.includes('/')&&!model.startsWith('gpt-image-')&&!model.startsWith('nano-banana-'))return model;
  const gpt=model.match(/^gpt-image-(2\.\d+)\/(flare|sunburst)\/(text-to-image|image-to-image)\/stable-token$/);
  if(gpt)return `rhart-image-g-${gpt[1]}-official-token/${gpt[2]}/${gpt[3]}`;
  const nano=model.match(/^nano-banana-(2\.1|2)\/(text-to-image|image-to-image)(?:-official-stable|-offcial-stable)?$/);
  if(nano)return `rhart-image-n-${nano[1]==='2.1'?'nb21':'nb2'}-official/${nano[2]}`;
  return model.replace(/\/stable-token$/,'');
}

function providerModel(value){
  return String(value||'').trim().split('::').at(-1).replace(/^\/+/,'');
}

export function canvasModelRoute(job){
  const raw=providerModel(job?.modelId);
  const provider=String(job?.modelId||'').split('::')[0];
  const text=provider==='aicyld-runninghub-llm-cn'||provider==='aicyld-runninghub-llm-global'||String(job?.modality||'').toUpperCase()==='TEXT';
  const execution=canvasExecutionAliases[raw]||(!raw.startsWith('rh-')||text?modelEndpoint(raw):'');
  if(!execution)throw Error(`画布模型 ${raw} 尚未配置 RunningHub 正式执行路径`);
  const billingKey=canvasBillingAliases[raw]||modelEndpoint(raw);
  return {
    execution,billingKey,
    aiSite:provider==='aicyld-runninghub-ai-media'||provider==='aicyld-runninghub-llm-global'||AI_MEDIA_MODELS.has(execution),
    text,
  };
}

export function runningHubActualCostCny(amount,aiSite,usdCnyRate=7.2){
  const value=Math.max(0,Number(amount)||0);
  if(!aiSite)return value;
  const rate=Number(usdCnyRate);
  const exchangeRate=Number.isFinite(rate)&&rate>0?rate:7.2;
  return Math.round(value*exchangeRate*1_000_000)/1_000_000;
}

function modalityCategory(modality){
  return ({TEXT:'text',IMAGE:'image',VIDEO:'video',AUDIO:'audio',MUSIC:'audio'})[modality]||'image';
}

function normalizedImageResolution(value,fallback='1k'){
  const raw=String(value||'').toLowerCase();
  if(raw.includes('4k'))return '4k';
  if(raw.includes('2k')||raw.includes('1080'))return '2k';
  return raw.includes('1k')||raw.includes('720')?fallback:'2k';
}

function generationBody(job,assetOptions={},route=canvasModelRoute(job)){
  const input=job.input&&typeof job.input==='object'?job.input:{};
  const params=input.params&&typeof input.params==='object'?input.params:{};
  const body={};
  const endpoint=route.execution;
  const category=modalityCategory(job.modality);
  for(const key of [
    'aspectRatio','resolution','quality','outputFormat','n','speed','targetResolution',
    'firstFrameUrl','firstImageUrl','lastFrameUrl','voiceId','voiceLanguage','voiceSpeed',
    'voice_id','enable_base64_output','english_normalization','lyrics','sessionId','faceId',
    'soundStartTime','soundEndTime','soundInsertTime','characterOrientation','keepOriginalSound',
    'thinkingLevel','complexity','moderation','svgModel','svgReasoningEffort','frameCount',
    'frameDurationMs','outputCompression','textRecognition',
  ]){
    if(params[key]!==undefined&&params[key]!=='')body[key]=params[key];
  }
  const signingOptions=assetOptions.secret?{
    publicOrigin:assetOptions.publicOrigin,secret:assetOptions.secret,
    expires:Math.floor(Date.now()/1000)+Math.max(60,Math.min(7200,assetOptions.ttlSeconds||3600)),
  }:null;
  if(typeof input.prompt==='string'&&input.prompt.trim())body.prompt=input.prompt.trim();
  if(typeof input.title==='string'&&input.title.trim())body.title=input.title.trim();
  const referenceTexts=Array.isArray(input.referenceTexts)?input.referenceTexts.slice(0,9).map(item=>({
    title:typeof item?.title==='string'?item.title.trim().slice(0,120):'',
    text:typeof item?.text==='string'?item.text.trim().slice(0,12000):'',
  })).filter(item=>item.text):[];
  if(String(job.modality||'').toUpperCase()==='TEXT'&&referenceTexts.length){
    const context=referenceTexts.map((item,index)=>'【参考文本 '+(index+1)+(item.title?'：'+item.title:'')+'】\n'+item.text).join('\n\n').slice(0,40000);
    body.prompt=[body.prompt,'请结合以下由画布连线提供的上游文本生成结果：',context].filter(Boolean).join('\n\n');
  }
  const reference=item=>{
    if(typeof item==='string')return /^https:\/\//.test(item)?{type:'IMAGE',url:item}:null;
    if(!item||typeof item!=='object')return null;
    const url=String(item.url||item.assetUrl||item.previewUrl||'');
    if(!/^https:\/\//.test(url))return null;
    return {type:String(item.type||'IMAGE').toUpperCase(),url};
  };
  const references=Array.isArray(input.referenceAssets)?input.referenceAssets.map(reference).filter(Boolean):[];
  const signedReference=item=>signingOptions?signedCourseAssetUrl(item.url,signingOptions):item.url;
  const imageUrls=references.filter(item=>item.type==='IMAGE').map(signedReference);
  const videoUrls=references.filter(item=>item.type==='VIDEO').map(signedReference);
  const audioUrls=references.filter(item=>item.type==='AUDIO').map(signedReference);
  if(typeof input.sourceAssetUrl==='string'&&/^https:\/\//.test(input.sourceAssetUrl))
    body.sourceImage=signingOptions?signedCourseAssetUrl(input.sourceAssetUrl,signingOptions):input.sourceAssetUrl;
  if(typeof input.lastFrameAssetUrl==='string'&&/^https:\/\//.test(input.lastFrameAssetUrl))
    body.lastFrameImage=signingOptions?signedCourseAssetUrl(input.lastFrameAssetUrl,signingOptions):input.lastFrameAssetUrl;
  const aspectRatio=params.aspectRatio==='auto'?'adaptive':params.aspectRatio;
  const duration=String(params.durationSeconds||5);
  const imageEndpoint=category==='image';
  const videoEndpoint=category==='video';
  const audioEndpoint=category==='audio';

  if(imageEndpoint){
    const youchuan=endpoint.includes('youchuan/text-to-image');
    if(youchuan){
      body.aspectRatio=aspectRatio||'1:1';
      body.quality=endpoint.includes('v81')?(body.quality==='4'?'4':'1'):(['2','3','4'].includes(body.quality)?body.quality:'1');
      body.hd=String(body.resolution||params.resolution||'').toLowerCase().includes('2k');
      if(imageUrls[0])body.imageUrl=imageUrls[0];
      if(imageUrls[1])body.sref=imageUrls[1];
      for(const key of ['n','resolution','outputFormat','speed'])delete body[key];
    }else if(endpoint.includes('minimax/h3-image')){
      body.size=/^\d+x\d+$/.test(aspectRatio)?aspectRatio:'auto';
      if(endpoint.includes('image-edit'))body.imageUrls=imageUrls.map(imageUrl=>({imageUrl}));
      for(const key of ['aspectRatio','resolution','quality','outputFormat','speed'])delete body[key];
    }else if(endpoint.includes('seedream-v5')){
      if(endpoint.includes('layer-decomposition')){
        body.resolution=['auto','1k','1.5k','2k'].includes(String(body.quality||body.resolution).toLowerCase())
          ?String(body.quality||body.resolution).toLowerCase():'auto';
        if(imageUrls[0])body.imageUrl=imageUrls[0];
      }else if(/^\d+x\d+$/.test(aspectRatio)){
        const [width,height]=aspectRatio.split('x').map(Number);
        body.width=width;body.height=height;
      }else{
        body.resolution=normalizedImageResolution(body.resolution||body.quality);
      }
      if(endpoint.includes('image-to-image')&&imageUrls.length)body.imageUrls=imageUrls;
      for(const key of ['aspectRatio','quality','outputFormat','speed'])delete body[key];
    }else if(endpoint.includes('rhart-image-g-2.6-')){
      body.size=/^\d+x\d+$/.test(aspectRatio)?aspectRatio:'auto';
      if((endpoint.includes('/edit')||endpoint.includes('image-to-image'))&&imageUrls.length)body.imageUrls=imageUrls;
      for(const key of ['aspectRatio','resolution','speed'])delete body[key];
    }else if(endpoint.includes('rhart-image-g-2.5-')){
      body.aspectRatio=aspectRatio||'1:1';
      body.resolution=normalizedImageResolution(body.quality||body.resolution);
      if((endpoint.includes('/edit')||endpoint.includes('image-to-image'))&&imageUrls.length)body.imageUrls=imageUrls;
      delete body.speed;
    }else if(endpoint.includes('rhart-image-n-nb')){
      body.aspectRatio=aspectRatio||'1:1';
      body.resolution=normalizedImageResolution(body.quality||body.resolution);
      if((endpoint.includes('/edit')||endpoint.includes('image-to-image'))&&imageUrls.length)body.imageUrls=imageUrls;
      for(const key of ['quality','outputFormat','speed'])delete body[key];
    }else{
      body.aspectRatio=aspectRatio||'1:1';
      if((endpoint.includes('/edit')||endpoint.includes('image-to-image'))&&imageUrls.length)body.imageUrls=imageUrls;
      delete body.speed;
    }
    if(!youchuan&&body.n===undefined)body.n=1;
    for(const key of ['durationSeconds','audio','generateAudio','audioRole','inputMode','title'])delete body[key];
  }else if(videoEndpoint){
    if(endpoint.includes('seedance')||endpoint.includes('hailuo-h3')){
      body.ratio=endpoint.includes('seedance-2.5')&&endpoint.includes('image-to-video')?'adaptive':aspectRatio||'adaptive';
    }else{
      body.aspectRatio=aspectRatio||'16:9';
    }
    if(endpoint.includes('multimodal')||endpoint.includes('reference-to-video')||endpoint.includes('omni-video')){
      if(imageUrls.length)body.imageUrls=imageUrls;
      if(videoUrls.length)body.videoUrls=videoUrls;
      if(audioUrls.length)body.audioUrls=audioUrls;
    }
    if(endpoint.includes('kling-lip-sync/lip-sync-video')){
      body.audioUrl=audioUrls[0]||body.audioUrl;
      body.sessionId=params.sessionId;body.faceId=params.faceId;
      body.soundStartTime=String(params.soundStartTime??'0');
      body.soundEndTime=String(params.soundEndTime??'1');
      body.soundInsertTime=String(params.soundInsertTime??'0');
    }else if(endpoint.includes('motion-control')){
      body.imageUrl=imageUrls[0];body.videoUrl=videoUrls[0];
      body.characterOrientation='video';body.keepOriginalSound=params.keepOriginalSound!==false;
    }else if(endpoint.includes('image-audio-to-video')){
      body.imageUrl=imageUrls[0];body.audioUrl=audioUrls[0];
    }else if(endpoint.includes('video-upscaler')){
      body.videoUrl=videoUrls[0]||body.videoUrl;
      body.targetResolution=body.targetResolution||'1080p';
    }else if(endpoint.includes('muse-video')){
      body.duration='10';body.resolution='720p';body.nsfwCheck=false;
      body.imageUrls=imageUrls;
    }
    if(endpoint.includes('hailuo-h3')){
      body.resolution=/^(2k|1080p|native1080p|4k)$/i.test(String(body.resolution||''))?'2K':'768P';
    }
    if(!endpoint.includes('lip-sync-video')&&!endpoint.includes('motion-control')&&
        !endpoint.includes('image-audio-to-video')&&!endpoint.includes('video-upscaler')){
      body.duration=endpoint.includes('muse-video')?'10':duration;
    }
    if(!endpoint.includes('kling')&&!endpoint.includes('hailuo-h3')&&
        !endpoint.includes('lip-sync-video')&&!endpoint.includes('video-upscaler')&&!endpoint.includes('muse-video')){
      body.generateAudio=params.generateAudio===true||params.audio===true;
    }
    if(endpoint.includes('image-to-video')){
      const firstImage=imageUrls[0]||body.sourceImage;
      if(endpoint.includes('kling-v4'))body.firstImageUrl=body.firstImageUrl||firstImage;
      else body.firstFrameUrl=body.firstFrameUrl||firstImage;
    }
    if(endpoint.includes('seedance')||endpoint.includes('hailuo-h3'))delete body.aspectRatio;
    for(const key of ['durationSeconds','audio','audioRole','inputMode','title','sourceImage','lastFrameImage'])delete body[key];
    for(const key of ['quality','outputFormat','speed'])delete body[key];
    if(endpoint.includes('hailuo-h3'))delete body.generateAudio;
  }else if(audioEndpoint){
    if(endpoint.includes('kling-lip-sync/tts')){
      body.text=body.prompt||body.text;
      body.voiceId=params.voiceId||'genshin_klee2';
      body.voiceLanguage=params.voiceLanguage||'zh';
      body.voiceSpeed=Number(params.voiceSpeed)||1;
    }else if(endpoint.includes('text-to-audio/speech')){
      body.text=body.prompt||body.text;
      body.voice_id=params.voice_id||'Wise_Woman';
      body.enable_base64_output=false;
      body.english_normalization=false;
    }else if(endpoint.includes('mureka')){
      body.prompt=body.prompt||body.text;
      body.n=Number(body.n)||2;
      if(endpoint.includes('generate-song'))body.lyrics=params.lyrics||body.lyrics||body.prompt;
    }
    for(const key of ['aspectRatio','resolution','quality','outputFormat','speed','targetResolution','imageUrls','videoUrls','audioUrls'])delete body[key];
    if(!endpoint.includes('mureka'))delete body.n;
    for(const key of ['durationSeconds','audio','generateAudio','audioRole','inputMode','title'])delete body[key];
  }else if(String(job.modality||'').toUpperCase()==='TEXT'){
    body.prompt=body.prompt||'';
    for(const key of ['durationSeconds','audio','generateAudio','audioRole','inputMode','title'])delete body[key];
  }
  return body;
}

export function canvasGenerationRequest(job){
  const route=canvasModelRoute(job);
  return {route,body:generationBody(job,{},route)};
}

function billingFacts(job,route=canvasModelRoute(job),assetOptions={}){
  const displayText=String(job.modelLabel||job.modelId||'').trim();
  const body=generationBody(job,assetOptions,route);
  const input=job.input&&typeof job.input==='object'?job.input:{};
  const params=input.params&&typeof input.params==='object'?input.params:{};
  const video=String(job.modality||'').toUpperCase()==='VIDEO';
  const category=modalityCategory(job.modality);
  const facts={
    modelKey:route.billingKey,
    providerModelKey:route.billingKey,
    displayName:job.modelLabel||job.modelId,
    category,
    operation:`kuaixue.canvas.${route.execution.split('/').at(-1)}`,
    outputCount:1,
    batchCount:1,
  };
  for(const key of ['aspectRatio','resolution','quality','outputFormat','speed','durationSeconds']) {
    const value=params[key]!==undefined?params[key]:body[key];
    if(value!==undefined&&value!=='')facts[key]=key==='aspectRatio'&&video&&value==='auto'?'adaptive':value;
  }
  if(!route.execution.includes('hailuo-h3')&&
    (body.generateAudio===true||params.generateAudio===true||params.audio===true))facts.generateAudio=true;
  if(Array.isArray(body.imageUrls)&&body.imageUrls.length)facts.referenceImageCount=body.imageUrls.length;
  if(category==='text') {
    const characters=String(body.prompt||'').length;
    facts.inputCharacters=characters;
    facts.inputTokens=Math.max(1,Math.ceil(characters/2));
  }
  return facts;
}

function unwrap(payload){
  if(payload&&typeof payload==='object'&&!Array.isArray(payload)&&'code' in payload&&Number(payload.code)!==0){
    throw Object.assign(Error(String(payload.msg||payload.message||`RunningHub 错误 ${payload.code}`)),{definitive:true});
  }
  return payload?.data&&typeof payload.data==='object'?payload.data:payload;
}

function failureDetail(result){
  const response=result?.__kuaixueResponse||{};
  const failed=result?.failedReason;
  const values=[
    result?.errorMessage,
    typeof failed==='object'?failed?.exceptionMessage||failed?.message:failed,
    result?.errorCode,
    response.message,
    result?.status,
  ].map(value=>typeof value==='string'?value.trim():value!==undefined&&value!==null?JSON.stringify(value):'')
    .filter(Boolean);
  return [...new Set(values)].join('；').slice(0,800);
}

function resultAsset(result,job){
  const rows=Array.isArray(result?.results)?result.results:[];
  const first=rows.find(row=>row&&typeof row==='object')||{};
  const url=first.fileUrl||first.url||first.outputUrl||first.imageUrl||first.videoUrl||first.audioUrl;
  const text=first.text||first.content||result?.text;
  if(typeof url==='string'&&/^https:\/\//.test(url)){
    return {assetUrl:url,previewUrl:url,metadata:{taskId:result.taskId||'',text:typeof text==='string'?text:undefined}};
  }
  if(typeof text==='string'&&text.trim())return {text:text.trim(),metadata:{taskId:result.taskId||''}};
  throw Error('RunningHub 未返回可展示的作品地址');
}

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export function createCanvasGenerationAdapter({
  origin,
  billingSecret,
  runningHubApiKey,
  runningHubAiApiKey=runningHubApiKey,
  runningHubBaseUrl='https://www.runninghub.cn/openapi/v2',
  runningHubAiBaseUrl='https://www.runninghub.ai/openapi/v2',
  runningHubLlmBaseUrl='https://llm.runninghub.cn/v1',
  runningHubLlmAiBaseUrl='https://llm.runninghub.ai/v1',
  runningHubAiUsdCnyRate=7.2,
  publicOrigin=origin,
  courseAssetOrigin=origin,
  assetSigningSecret='',
  assetUrlTtlSeconds=3600,
  assetMirrorTtlMs=ASSET_MIRROR_TTL_MS,
  maxMirrorAssetBytes=ASSET_MIRROR_MAX_BYTES,
  fetchImpl=fetch,
  pollIntervalMs=2000,
  generationTimeoutMs=480000,
}={}){
  if(!origin||!billingSecret||!runningHubApiKey)throw Error('画布生成适配配置不完整');
  const mainSite=new URL(origin);
  const courseAssets=new URL(courseAssetOrigin);
  const cnBase=new URL(runningHubBaseUrl);
  const aiBase=new URL(runningHubAiBaseUrl);
  const llmCnBase=new URL(runningHubLlmBaseUrl);
  const llmAiBase=new URL(runningHubLlmAiBaseUrl);
  const assetOptions=assetSigningSecret?{publicOrigin,secret:assetSigningSecret,ttlSeconds:assetUrlTtlSeconds}:{};
  const assetMirrorCache=new Map();

  async function billing(path,body,timeout=30000){
    const response=await fetchImpl(new URL(`/internal/canvas-billing/${path}`,mainSite),{
      method:'POST',redirect:'error',cache:'no-store',
      headers:{'Content-Type':'application/json','x-canvas-billing-secret':billingSecret},
      body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),
    });
    const payload=await response.json().catch(()=>null);
    if(!response.ok)throw Object.assign(Error(payload?.error?.message||payload?.error||'画布计费暂不可用'),{
      status:response.status,code:payload?.error?.code||payload?.code,
    });
    return payload?.data||payload;
  }

  function runningHubConfig(route){
    return {base:route.aiSite?aiBase:cnBase,key:route.aiSite?runningHubAiApiKey:runningHubApiKey};
  }

  async function runningHub(path,body,config,timeout=120000){
    const response=await fetchImpl(new URL(path.replace(/^\/+/,''),`${config.base.href.replace(/\/+$/,'')}/`),{
      method:'POST',redirect:'error',cache:'no-store',
      headers:{Authorization:`Bearer ${config.key}`,'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),
    });
    const payload=await response.json().catch(()=>null);
    if(!response.ok)throw Error(payload?.msg||payload?.error||`RunningHub HTTP ${response.status}`);
    const data=unwrap(payload);
    if(data&&typeof data==='object'&&!Array.isArray(data)){
      Object.defineProperty(data,'__kuaixueResponse',{enumerable:false,value:{
        status:response.status,code:payload?.code,
        message:String(payload?.msg||payload?.message||data.msg||data.message||'')
          .slice(0,500),
      }});
    }
    return data;
  }

  async function chatCompletion(route,job){
    const body=generationBody(job,{},route);
    const base=route.aiSite?llmAiBase:llmCnBase;
    const key=route.aiSite?runningHubAiApiKey:runningHubApiKey;
    const response=await fetchImpl(new URL('chat/completions',`${base.href.replace(/\/+$/,'')}/`),{
      method:'POST',redirect:'error',cache:'no-store',
      headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify({model:route.execution,messages:[{role:'user',content:String(body.prompt||'')}],stream:false}),
      signal:AbortSignal.timeout(120000),
    });
    const payload=await response.json().catch(()=>null);
    if(!response.ok)throw Error(payload?.error?.message||payload?.message||`RunningHub Chat HTTP ${response.status}`);
    const text=payload?.choices?.[0]?.message?.content??payload?.output_text??payload?.data?.choices?.[0]?.message?.content;
    if(typeof text!=='string'||!text.trim())throw Error('文本模型未返回内容');
    return {text:text.trim(),usage:payload?.usage||{}};
  }

  function mirrorFileName(contentType,sourceUrl){
    const extension={
      'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif',
      'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov',
      'audio/mpeg':'mp3','audio/mp4':'m4a','audio/aac':'aac','audio/ogg':'ogg',
      'audio/wav':'wav','audio/webm':'weba',
    }[String(contentType||'').split(';')[0].trim().toLowerCase()]
      ||String(sourceUrl).match(/\.([a-z0-9]{2,5})(?:[?#]|$)/i)?.[1]||'bin';
    return `course-asset.${extension}`;
  }

  async function mirrorCourseAsset(value,config){
    let signed;
    try{
      const signingOptions=assetOptions.secret?{
        ...assetOptions,
        expires:Math.floor(Date.now()/1000)+Math.max(60,Math.min(7200,assetUrlTtlSeconds||3600)),
      }:null;
      signed=new URL(signedCourseAssetUrl(value,signingOptions));
    }catch{return value;}
    const match=signed.pathname.match(COURSE_ASSET_PATTERN);
    if(!match)return value;
    const cacheKey=`${config.base.href}\n${signed.pathname}`;
    const cached=assetMirrorCache.get(cacheKey);
    if(cached&&Date.now()-cached.at<assetMirrorTtlMs)return cached.url;

    const local=new URL(signed.href);
    local.protocol=courseAssets.protocol;
    local.host=courseAssets.host;
    const download=await fetchImpl(local.href,{
      method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(120000),
    });
    if(!download.ok)throw Object.assign(Error(`读取课程素材失败：HTTP ${download.status}`),{definitive:true});
    const declared=Number(download.headers?.get?.('content-length')||0);
    if(declared>maxMirrorAssetBytes)throw Object.assign(Error(`课程素材超过上游 ${Math.round(maxMirrorAssetBytes/1024/1024)}MB 上限`),{definitive:true});
    const bytes=new Uint8Array(await download.arrayBuffer());
    if(!bytes.length)throw Object.assign(Error('课程素材为空'),{definitive:true});
    if(bytes.length>maxMirrorAssetBytes)throw Object.assign(Error(`课程素材超过上游 ${Math.round(maxMirrorAssetBytes/1024/1024)}MB 上限`),{definitive:true});
    const contentType=String(download.headers?.get?.('content-type')||'application/octet-stream').split(';')[0].trim();
    const form=new FormData();
    form.append('file',new Blob([bytes],{type:contentType}),mirrorFileName(contentType,signed.href));
    const uploadUrl=new URL('media/upload/binary',`${config.base.href.replace(/\/+$/,'')}/`);
    const response=await fetchImpl(uploadUrl,{
      method:'POST',redirect:'error',cache:'no-store',
      headers:{Authorization:`Bearer ${config.key}`,Accept:'application/json'},
      body:form,signal:AbortSignal.timeout(120000),
    });
    const payload=await response.json().catch(()=>null);
    if(!response.ok||Number(payload?.code||0)!==0){
      const detail=payload?.msg||payload?.message||payload?.error?.message||`HTTP ${response.status}`;
      throw Object.assign(Error(`素材上传到 RunningHub 失败：${String(detail).slice(0,500)}`),{definitive:true});
    }
    const mirrored=String(payload?.data?.download_url||payload?.download_url||payload?.data?.url||payload?.url||'').trim();
    if(!/^https:\/\//i.test(mirrored))throw Object.assign(Error('RunningHub 素材上传未返回下载地址'),{definitive:true});
    assetMirrorCache.set(cacheKey,{url:mirrored,at:Date.now()});
    return mirrored;
  }

  async function mirrorGenerationAssets(body,config){
    const next={...body};
    for(const key of ['imageUrls','videoUrls','audioUrls']){
      if(Array.isArray(next[key]))next[key]=await Promise.all(next[key].map(value=>mirrorCourseAsset(value,config)));
    }
    for(const key of ['sourceImage','lastFrameImage']){
      if(typeof next[key]==='string')next[key]=await mirrorCourseAsset(next[key],config);
    }
    return next;
  }

  async function quoteGeneration(job){
    const route=canvasModelRoute(job);
    const facts=billingFacts(job,route,assetOptions);
    const quote=await billing('quote',{userId:job.userId,facts});
    if(!quote||!Number.isSafeInteger(quote.points)||quote.points<0)throw Error('画布报价待确认');
    return {quoteId:job.jobId,points:quote.points,expiresAt:Date.now()+5*60*1000,modelKey:facts.modelKey,executionModelKey:route.execution,balance:quote.balance};
  }

  async function generateOrLookup(job,_quote,{providerTaskId='',onProviderTask=null}={}){
    const route=canvasModelRoute(job);
    const facts=billingFacts(job,route,assetOptions);
    const reservation=await billing('reserve',{
      userId:job.userId,idempotencyKey:job.jobId,taskId:job.jobId,projectId:job.runId,facts,
    });
    const holdId=reservation?.holdId||'';
    let taskId=String(providerTaskId||job.providerTaskId||'').trim();
    let result=null;
    try{
      const config=runningHubConfig(route);
      let body={...generationBody(job,assetOptions,route),clientId:job.jobId};
      if(route.text) {
        const chat=await chatCompletion(route,job);
        const usage=chat.usage||{};
        const actualFacts={
          inputTokens:Math.max(0,Number(usage.prompt_tokens??usage.input_tokens??0)||0),
          outputTokens:Math.max(0,Number(usage.completion_tokens??usage.output_tokens??0)||0),
          cachedInputTokens:Math.max(0,Number(usage.prompt_tokens_details?.cached_tokens??usage.input_tokens_details?.cached_tokens??0)||0),
        };
        if(holdId)await billing('settle',{holdId,outcome:'succeeded',actualFacts,reason:'文本生成完成'});
        return {jobId:job.jobId,status:'settled',transactionId:holdId||`free-${job.jobId}`,
          asset:{text:chat.text,metadata:{taskId:'',text:chat.text}}};
      }
      body=await mirrorGenerationAssets(body,config);
      if(taskId){
        console.error('[canvas-generation] resume',JSON.stringify({jobId:job.jobId,taskId,model:route.execution}));
        result=await runningHub('query',{taskId},config,30000);
      }else{
        result=await runningHub(route.execution,body,config);
        taskId=String(result?.taskId||'').trim();
        if(!taskId){
          const upstream=result?.__kuaixueResponse||{};
          console.error('[canvas-generation] RunningHub task not created',JSON.stringify({
            model:route.execution,httpStatus:upstream.status,code:upstream.code,
            message:upstream.message,detail:failureDetail(result),
            dataKeys:result&&typeof result==='object'?Object.keys(result).slice(0,30):[],
          }));
          const detail=failureDetail(result);
          throw Object.assign(Error(detail?`RunningHub 未返回任务编号：${detail}`:'RunningHub 未返回任务编号'),{definitive:true});
        }
        if(onProviderTask)await onProviderTask(taskId);
        console.error('[canvas-generation] task created',JSON.stringify({jobId:job.jobId,taskId,model:route.execution}));
      }
      let status=String(result?.status||'QUEUED').toUpperCase();
      let lastLoggedStatus=status;
      const started=Date.now();
      while(!['SUCCESS','FAILED'].includes(status)){
        if(Date.now()-started>=generationTimeoutMs)throw Error('画布生成超时，费用将在对账后处理');
        await sleep(pollIntervalMs);
        result=await runningHub('query',{taskId},config,30000);
        status=String(result?.status||'').toUpperCase();
        if(status!==lastLoggedStatus){
          console.error('[canvas-generation] task status',JSON.stringify({jobId:job.jobId,taskId,status}));
          lastLoggedStatus=status;
        }
      }
      if(status==='FAILED')throw Object.assign(
        Error(result?.errorMessage||result?.failedReason?.exceptionMessage||'RunningHub 生成失败'),
        {definitive:true,providerTerminal:true},
      );
      const asset=resultAsset({...result,taskId},job);
      const usage=result?.usage||{};
      const actualCostAmount=Math.max(0,Number(usage.consumeMoney||usage.thirdPartyConsumeMoney||0)||0);
      const actualCostCny=runningHubActualCostCny(actualCostAmount,route.aiSite,runningHubAiUsdCnyRate);
      if(holdId)await billing('settle',{holdId,outcome:'succeeded',actualCostCny:actualCostCny>0?actualCostCny:undefined,reason:'画布生成完成'});
      return {jobId:job.jobId,status:'settled',transactionId:holdId||`free-${job.jobId}`,asset};
    }catch(error){
      // Once RunningHub accepted a task, a polling/transport timeout must not
      // release the hold. A retry resumes this taskId and can still settle it.
      const canRelease=!taskId||error?.definitive===true||error?.providerTerminal===true;
      if(holdId&&canRelease)await billing('release',{holdId,reason:error.message||'画布生成失败'}).catch(()=>{});
      console.error('[canvas-generation] failed',JSON.stringify({
        jobId:job.jobId,taskId:taskId||null,model:route.execution,
        releaseRequested:Boolean(holdId&&canRelease),message:String(error?.message||error).slice(0,500),
      }));
      throw error;
    }
  }

  return {quoteGeneration,generateOrLookup};
}

export function canvasGenerationFromEnv(env=process.env){
  const origin=env.KUAIXUE_INTERNAL_ORIGIN||env.KUAIXUE_MAIN_SITE_ORIGIN;
  const billingSecret=env.KUAIXUE_CANVAS_BILLING_SECRET||env.CANVAS_BILLING_SECRET;
  const runningHubApiKey=env.RUNNINGHUB_API_KEY;
  if(!origin||!billingSecret||!runningHubApiKey)return null;
  return createCanvasGenerationAdapter({
    origin,billingSecret,runningHubApiKey,
    runningHubAiApiKey:env.RUNNINGHUB_AI_API_KEY||runningHubApiKey,
    runningHubBaseUrl:env.KUAIXUE_RUNNINGHUB_BASE_URL||undefined,
    runningHubAiBaseUrl:env.KUAIXUE_RUNNINGHUB_AI_BASE_URL||undefined,
    runningHubLlmBaseUrl:env.KUAIXUE_RUNNINGHUB_LLM_BASE_URL||undefined,
    runningHubLlmAiBaseUrl:env.KUAIXUE_RUNNINGHUB_LLM_AI_BASE_URL||undefined,
    runningHubAiUsdCnyRate:env.RUNNINGHUB_AI_USD_CNY_RATE||undefined,
    publicOrigin:env.KUAIXUE_PUBLIC_MAIN_ORIGIN||origin,
    courseAssetOrigin:env.KUAIXUE_COURSE_ASSET_ORIGIN||env.KUAIXUE_COURSE_SERVICE_ORIGIN||origin,
    assetSigningSecret:env.KUAIXUE_ASSET_SIGNING_SECRET||env.KUAIXUE_INTERNAL_SECRET||env.KUAIXUE_CANVAS_BILLING_SECRET||'',
  });
}
