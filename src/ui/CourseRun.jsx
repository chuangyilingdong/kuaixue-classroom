import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {CourseCanvas} from '../../vendor/academy-canvas/CourseCanvas.jsx';
import {courseClient} from '../services/courseClient.js';
import CourseBrowserPane from './CourseBrowserPane.jsx';
import {normalizeCourseBrowserUrl} from './courseBrowserUrl.js';
import { ArrowLeft, ArrowRight } from './icons.jsx';

function uploadPreviewAsset(file) {
  if (file.size > 1_500_000) return Promise.reject(new Error('本机演示素材需小于 1.5 MiB，联网课程支持更大的素材。'));
  const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : '';
  if (!kind) return Promise.reject(new Error('不支持的素材类型。'));
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取本地素材失败。'));
    reader.onload = () => resolve({id:`local-${Date.now()}`,name:file.name,mime:file.type,size:file.size,kind,
      assetUrl:String(reader.result),previewUrl:String(reader.result)});
    reader.readAsDataURL(file);
  });
}

function cleanCanvasWork(work) {
  if (!work || !Array.isArray(work.nodes)) return work;
  const nodes = work.nodes.filter(node => {
    const data = node?.data || {};
    const unfinishedLocal = data.uploaded === true && !data.assetUrl && (data.uploading === true || Boolean(data.uploadError));
    return !unfinishedLocal;
  });
  const ids = new Set(nodes.map(node => node.id));
  const edges = Array.isArray(work.edges) ? work.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)) : work.edges;
  return nodes.length === work.nodes.length ? work : {...work, nodes, edges};
}

export default function CourseRun({run,close,saveBeforeLeaving,saveDraftBeforeClose,onSwitch,userId='',onRecoveryDraftConsumed}) {
  const canvas = run.mode === 'CANVAS';
  const [initial,setInitial] = useState(() => cleanCanvasWork(run.work ?? run.course.canvasSnapshot ?? {nodes:[],edges:[]}));
  const [canvasRevision,setCanvasRevision] = useState(0);
  const work = useRef(initial), revision = useRef(run.revision), pending = useRef(false), quotes = useRef(new Map());
  const draftDirty = useRef(Boolean(run.recoveryDraftId)), draftPending = useRef(false), consumedDraftKey = useRef('');
  const [notice,setNotice] = useState(''), [busy,setBusy] = useState(false);
  useEffect(()=>{
    if(!canvas||initial.nodes?.length||!window.kuaixueDesktop?.recovery?.list)return undefined;
    let active=true;
    window.kuaixueDesktop.recovery.list().then(drafts=>{
      const match=(Array.isArray(drafts)?drafts:[]).filter(draft=>draft?.mode==='CANVAS'&&draft.courseId===run.course.id&&
        draft.runId!==run.id&&draft.work?.nodes?.length&&(!draft.userId||!userId||draft.userId===userId))
        .sort((a,b)=>Date.parse(b.capturedAt||0)-Date.parse(a.capturedAt||0))[0];
      if(!active||!match)return;
      const restored=cleanCanvasWork(match.work);
      work.current=restored;draftDirty.current=true;
      consumedDraftKey.current=match.runId+'/'+match.mode;
      setInitial(restored);setCanvasRevision(value=>value+1);
      setNotice('已恢复本课程旧版本的本机草稿，请检查内容后保存。');
      onRecoveryDraftConsumed?.({runId:match.runId,mode:match.mode});
    }).catch(()=>{});
    return ()=>{active=false;};
  },[canvas,initial.nodes?.length,run.course.id,run.id,userId,onRecoveryDraftConsumed]);
  const [switching,setSwitching] = useState(false);
  const [frameUrl,setFrameUrl] = useState(canvas ? null : run.lease ? run.frameUrl : null);
  const [workspaceState,setWorkspaceState] = useState(canvas || run.lease ? 'ready' : 'preparing');
  const [localLease,setLocalLease] = useState(null);
  const [localDirectory,setLocalDirectory] = useState('');
  const [modelUsage,setModelUsage] = useState(null);
  const [browserOpen,setBrowserOpen] = useState(false);
  const [browserRequest,setBrowserRequest] = useState(null);
  const browserRequestSequence = useRef(0);
  const localLeaseRef = useRef(null);
  const gatewayRef = useRef(null);
  const frameRef = useRef(null);
  const onChange = useCallback(snapshot => {work.current=snapshot;draftDirty.current=true;},[]);
  const quoteGeneration = useCallback(async ({nodeId,modality,input}) => {
    return courseClient.quotePreview({id:run.id,nodeId,modality:modality==='MUSIC'?'AUDIO':modality,input});
  },[run.id]);
  const uploadAsset = useCallback(file => courseClient.uploadAsset ? courseClient.uploadAsset(run.id,file) : uploadPreviewAsset(file),[run.id]);
  const recoverGeneration = useCallback(async ({nodeId}) => {
    const state=await courseClient.generationStatus({id:run.id,nodeId});
    if(!state?.jobId||state.status==='NONE'||state.status==='FAILED') return null;
    if(state.status==='COMPLETE'&&state.asset) return state.asset;
    return courseClient.generateTracked({id:run.id,nodeId,jobId:state.jobId});
  },[run.id]);
  const stopLocal = useCallback(async()=>{
    const lease=localLeaseRef.current;
    if(!lease) return;
    localLeaseRef.current=null;setLocalLease(null);
    await window.kuaixueDesktop?.vibe?.closeLocal(lease).catch(()=>{});
  },[]);
  const startWorkspace = useCallback(async()=>{
    if(canvas||run.lease) return true;
    if(!courseClient.localRuntime || !window.kuaixueDesktop?.vibe?.startLocal) {
      setFrameUrl(run.frameUrl);setWorkspaceState('ready');return false;
    }
    setWorkspaceState('preparing');
    try {
      await stopLocal();
      const local=await courseClient.localRuntime(run.id);
      const versionModels=run.course.vibeModelIds || [];
      if(versionModels.length && (local.modelGateway.modelIds.length!==versionModels.length ||
          versionModels.some(model=>!local.modelGateway.modelIds.includes(model)))) {
        throw new Error('本机模型授权与课程版本快照不一致');
      }
      const status=await window.kuaixueDesktop.vibe.localStatus({
        userId:local.userId,courseId:run.course.id,versionId:run.course.versionId,
      });
      if(!status?.exists&&run.revision>0) {
        let snapshot;
        try {
          snapshot=await courseClient.downloadSnapshot(run.id);
        } catch(error) {
          if(error.status!==404) {
            setFrameUrl(run.frameUrl);setWorkspaceState('ready');
            setNotice(`快照恢复失败：${error.message}${run.frameUrl?'，正在尝试备用连接':''}`);
            return false;
          }
        }
        if(snapshot)await window.kuaixueDesktop.vibe.restoreLocal({
          userId:local.userId,courseId:run.course.id,versionId:run.course.versionId,
          bytes:snapshot.bytes,revision:snapshot.revision,sha256:snapshot.sha256,capturedAt:snapshot.capturedAt,
        });
      }
      const started=await window.kuaixueDesktop.vibe.startLocal({
        run:{id:run.id,mode:run.mode,course:run.course,completed:run.completed},
        gateway:local.modelGateway,userId:local.userId,
      });
      localLeaseRef.current=started.lease;setLocalLease(started.lease);
      gatewayRef.current=local.modelGateway;
      setModelUsage(local.modelGateway.usage);
      setLocalDirectory(started.directory||'');setFrameUrl(started.frameUrl);setWorkspaceState('ready');
      return true;
    } catch(error) {
      setFrameUrl(run.frameUrl);setWorkspaceState('ready');
      setNotice(`工作区启动失败：${error.message}${run.frameUrl?'，正在尝试备用连接':''}`);
      return false;
    }
  },[canvas,run,stopLocal]);
  useEffect(()=>{
    if(canvas||run.lease) return undefined;
    void startWorkspace();
    return ()=>{if(localLeaseRef.current)void window.kuaixueDesktop?.vibe?.closeLocal(localLeaseRef.current).catch(()=>{});};
  },[canvas,run.id]);
  useEffect(()=>{
    if(canvas||!localLease||!gatewayRef.current) return undefined;
    let cancelled=false;
    async function refreshUsage(){
      const gateway=gatewayRef.current;
      if(!gateway) return;
      try {
        const base=gateway.baseUrl.endsWith('/')?gateway.baseUrl:`${gateway.baseUrl}/`;
        const response=await fetch(new URL('models',base),{
          headers:{Authorization:`Bearer ${gateway.token}`},cache:'no-store',
          signal:AbortSignal.timeout(8000),
        });
        if(!response.ok) return;
        const usage=(await response.json())?.usage;
        if(cancelled||!Number.isSafeInteger(usage?.limit)||!Number.isSafeInteger(usage?.used)) return;
        setModelUsage({
          limit:usage.limit,
          used:usage.used,
          remaining:usage.limit===0?null:usage.remaining,
        });
      } catch {}
    }
    const refreshWhenVisible=()=>{if(document.visibilityState==='visible')void refreshUsage();};
    void refreshUsage();
    const timer=setInterval(refreshWhenVisible,5000);
    document.addEventListener('visibilitychange',refreshWhenVisible);
    return ()=>{cancelled=true;clearInterval(timer);document.removeEventListener('visibilitychange',refreshWhenVisible);};
  },[canvas,localLease,run.id]);
  useEffect(()=>{
    const frame=frameRef.current;
    if(canvas||!frameUrl||!frame||!modelUsage) return undefined;
    const targetOrigin=new URL(frameUrl).origin;
    const sendUsage=()=>frame.contentWindow?.postMessage({type:'kuaixue-vibe-usage',usage:modelUsage},targetOrigin);
    sendUsage();
    frame.addEventListener('load',sendUsage);
    return ()=>frame.removeEventListener('load',sendUsage);
  },[canvas,frameUrl,modelUsage]);
  useEffect(()=>{
    function workbenchError(event){
      if(event.source!==frameRef.current?.contentWindow||event.data?.type!=='kuaixue-workbench-error')return;
      if(typeof event.data.message==='string'&&event.data.message)setNotice(event.data.message);
    }
    window.addEventListener('message',workbenchError);
    return ()=>window.removeEventListener('message',workbenchError);
  },[]);
  useEffect(()=>{
    function workbenchPaths(event){
      const frame=frameRef.current;
      const requestId=String(event.data?.requestId||'');
      if(event.source!==frame?.contentWindow||event.data?.type!=='kuaixue-classroom-paths-request'||
          !/^[a-zA-Z0-9-]{1,80}$/.test(requestId)||
          new URL(frame.src).origin!==event.origin||
          !['directory','file'].includes(event.data?.kind))return;
      const selectPaths=window.kuaixueDesktop?.vibe?.selectPaths;
      if(!selectPaths)return frame.contentWindow?.postMessage({
        type:'kuaixue-classroom-paths-result',requestId,paths:[],error:'文件选择器尚未就绪',
      },event.origin);
      void selectPaths({
        kind:event.data.kind,multiple:event.data.multiple===true,
      }).then(result=>{
        frame.contentWindow?.postMessage({
          type:'kuaixue-classroom-paths-result',requestId,paths:result?.paths||[],
        },event.origin);
      }).catch(error=>{
        frame.contentWindow?.postMessage({
          type:'kuaixue-classroom-paths-result',requestId,paths:[],
          error:error?.message||'无法打开文件选择器',
        },event.origin);
      });
    }
    window.addEventListener('message',workbenchPaths);
    return ()=>window.removeEventListener('message',workbenchPaths);
  },[]);
  useEffect(()=>{
    function workbenchBrowser(event){
      const frame=frameRef.current;
      if(!frameUrl||event.source!==frame?.contentWindow||new URL(frameUrl).origin!==event.origin||
          event.data?.type!=='kuaixue-open-browser')return;
      const mode=['toggle','new-tab','url'].includes(event.data.mode) ? event.data.mode : 'toggle';
      const rawUrl=typeof event.data.url==='string' ? event.data.url.trim().slice(0,4096) : '';
      const url=rawUrl ? normalizeCourseBrowserUrl(rawUrl) : '';
      const error=typeof event.data.error==='string' ? event.data.error.slice(0,200) : '';
      if(mode==='toggle'&&!rawUrl){
        setBrowserOpen(value=>!value);
        return;
      }
      setBrowserOpen(true);
      setBrowserRequest({
        id:++browserRequestSequence.current,mode:url ? 'url' : mode,url,error,
      });
    }
    window.addEventListener('message',workbenchBrowser);
    return ()=>window.removeEventListener('message',workbenchBrowser);
  },[frameUrl]);
  useEffect(()=>{
    const stop=window.kuaixueDesktop?.browser?.onOpenUrl?.(request=>{
      const url=normalizeCourseBrowserUrl(request?.url);
      if(!url){
        setNotice('网页弹窗地址不受支持');
        return;
      }
      setBrowserOpen(true);
      setBrowserRequest({id:++browserRequestSequence.current,mode:'url',url,error:''});
    });
    return stop;
  },[]);
  useEffect(()=>{
    function workbenchPreview(event){
      const frame=frameRef.current;
      if(!frameUrl||event.source!==frame?.contentWindow||new URL(frameUrl).origin!==event.origin)return;
      if(event.data?.type==='kuaixue-workbench-workspace'&&typeof event.data.directory==='string'&&
          event.data.directory.length<=4096) {
        setLocalDirectory(event.data.directory);
      }
    }
    window.addEventListener('message',workbenchPreview);
    return ()=>window.removeEventListener('message',workbenchPreview);
  },[frameUrl]);
  const persistDraft = useCallback(async () => {
    if(draftPending.current||!window.kuaixueDesktop?.recovery?.save) return null;
    if(canvas&&!draftDirty.current) return null;
    if(!canvas&&!localDirectory&&!run.lease) return null;
    draftPending.current=true;
    try {
      const draft=await window.kuaixueDesktop.recovery.save({
        runId:run.id,courseId:run.course.id,versionId:run.course.versionId,mode:run.mode,title:run.course.title,userId,
        ...(canvas?{work:cleanCanvasWork(work.current)}:{directory:localDirectory||''}),
      });
      draftDirty.current=false;
      return draft;
    } finally { draftPending.current=false; }
  },[canvas,localDirectory,run,userId]);
  useEffect(()=>{
    if(!canvas)return undefined;
    const timer=setInterval(()=>{if(draftDirty.current)void persistDraft().catch(error=>setNotice('自动保存草稿失败：'+error.message));},8000);
    return ()=>clearInterval(timer);
  },[canvas,persistDraft]);
  const save = useCallback(async ({allowEmpty=false}={}) => {
    if (pending.current) return false;
    pending.current=true;setBusy(true);
    try {
      let previewError = '';
      let hasLocalPreview = false;
      if(!canvas&&localLease) {
        const snapshot=await window.kuaixueDesktop?.vibe?.saveLocal({
          runId:run.id,lease:localLease,...(localDirectory?{directory:localDirectory}:{}),
        });
        hasLocalPreview=Boolean(snapshot?.html);
        if(!hasLocalPreview&&!allowEmpty) throw new Error('本机工程尚未生成 index.html。');
      }
      const cleanedWork=canvas?cleanCanvasWork(work.current):work.current;
      revision.current=await courseClient.save({id:run.id,mode:run.mode,revision:revision.current,completed:run.completed,
        ...(canvas ? {work:cleanedWork} : run.lease ? {lease:run.lease} : {})});
      draftDirty.current=false;
      void window.kuaixueDesktop?.recovery?.clear?.({runId:run.id,mode:run.mode})?.catch?.(()=>{});
      if(consumedDraftKey.current){const [runId,mode]=consumedDraftKey.current.split('/');consumedDraftKey.current='';void window.kuaixueDesktop?.recovery?.clear?.({runId,mode})?.catch?.(()=>{});}
      if (!canvas && localLease && hasLocalPreview) {
        try {
          await window.kuaixueDesktop.vibe.saveWorkPreview({
            runId: run.id, lease: localLease, ...(localDirectory ? { directory: localDirectory } : {}),
          });
        } catch (error) { previewError = error.message; }
      }
      setNotice(previewError ? `作品已保存，预览暂不可用：${previewError}` : '作品已保存');return true;
    } catch(error) {setNotice(error.message);return false;}
    finally {pending.current=false;setBusy(false);}
  },[run,canvas,localDirectory,localLease]);
  const alternateMode = canvas ? 'VIBECODING' : 'CANVAS';
  const canSwitchWorkspace = typeof onSwitch === 'function' &&
    run.course.permittedDeliveryModes?.includes('CANVAS') &&
    run.course.permittedDeliveryModes?.includes('VIBECODING');
  async function switchWorkspace(){
    if(switching||busy||!canSwitchWorkspace) return;
    setSwitching(true);
    try {
      if(!(await save({allowEmpty:true}))) return;
      onSwitch(await courseClient.start(run.course.id,run.course.versionId,alternateMode));
    } catch(error) {
      setNotice(error.message);
    } finally {
      setSwitching(false);
    }
  }
  useLayoutEffect(()=>{saveBeforeLeaving.current=save;return ()=>{saveBeforeLeaving.current=null;};},[save,saveBeforeLeaving]);
  useLayoutEffect(()=>{if(saveDraftBeforeClose)saveDraftBeforeClose.current=persistDraft;return ()=>{if(saveDraftBeforeClose)saveDraftBeforeClose.current=null;};},[persistDraft,saveDraftBeforeClose]);
  async function beforeGenerate({nodeId,modality,input}) {
    try {
      const offer=await courseClient.quote({id:run.id,nodeId,modality:modality==='MUSIC'?'AUDIO':modality,input});
      quotes.current.set(nodeId,offer.id);return true;
    } catch(error) {setNotice(error.message);return false;}
  }
  return <section className="course-surface" aria-label={canvas?'学院画布工作区':'灵动 VibeCoding 工作区'}>
    <header className="course-caption"><button disabled={busy} onClick={async()=>{if(await save()) close();}}><ArrowLeft size={16} />返回课程</button>
      <span>{run.course.title}</span>
      {canSwitchWorkspace ? <button className="course-mode-switch" disabled={busy||switching} onClick={switchWorkspace}
        aria-label={canvas?'进入 VibeCoding 工作区':'进入画布工作区'} title={canvas?'进入 VibeCoding 工作区':'进入画布工作区'}>
        {switching?'正在切换…':canvas?'进入 VibeCoding':'进入画布'}<ArrowRight size={14}/>
      </button> : null}
      {!canvas&&localDirectory ? <button disabled={busy} onClick={()=>window.kuaixueDesktop?.vibe?.openLocalFolder({directory:localDirectory}).catch(error=>setNotice(error.message))}>打开工程目录</button> : null}
      <button disabled={busy} onClick={save}>保存作品</button><output aria-live="polite">{notice}</output></header>
    {canvas ? <CourseCanvas key={canvasRevision} course={run.course} initial={initial} onChange={onChange} beforeGenerate={beforeGenerate} quoteGeneration={quoteGeneration}
      recoverGeneration={recoverGeneration}
      onUploadFiles={uploadAsset}
      onGenerateNode={run.generationModes?.length ? ({nodeId})=>courseClient.generateTracked({id:run.id,nodeId,jobId:quotes.current.get(nodeId)}) : undefined}/>
    : frameUrl ? <div className={`course-workbench-shell${browserOpen?' has-browser':''}`}>
      <div className="course-workbench-main">
        <iframe ref={frameRef} className="course-workbench" title="快学 VibeCoding 工作台" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads allow-forms allow-modals" src={frameUrl}/>
      </div>
      <CourseBrowserPane key={localLease || frameUrl} lease={localLease} setOpen={setBrowserOpen} open={browserOpen} request={browserRequest}
        onClose={()=>setBrowserOpen(false)} onNotice={setNotice}/>
    </div>
    : <p role="alert" className="course-runtime-loading">{workspaceState==='preparing'?'正在打开工作区…':'工作台未连接，请返回课程后重试。'}</p>}
  </section>;
}
