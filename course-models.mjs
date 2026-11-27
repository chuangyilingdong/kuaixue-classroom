import http from 'node:http';
import {once} from 'node:events';
import {createHash,randomBytes} from 'node:crypto';
import {mkdir,chmod,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

const MAX_CHAT_BODY_BYTES=256*1024*1024;
const LARGE_CHAT_BODY_BYTES=10*1024*1024;

function json(res,status,data,headers={}) {
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store',...headers});
  res.end(JSON.stringify(data));
}
function bodyError(status,code,message) {return Object.assign(new Error(message),{status,code});}
export async function readJsonBody(stream,maxBytes=MAX_CHAT_BODY_BYTES) {
  const declared=Number(stream.headers?.['content-length']);
  if(Number.isSafeInteger(declared)&&declared>=0&&declared>maxBytes) {
    stream.resume?.();
    throw bodyError(413,'REQUEST_TOO_LARGE','模型请求超过 256 MiB 网关上限');
  }
  const chunks=[];let count=0;
  for await(const chunk of stream) {
    count+=chunk.length;
    if(count>maxBytes) {
      stream.resume?.();
      throw bodyError(413,'REQUEST_TOO_LARGE','模型请求超过 256 MiB 网关上限');
    }
    chunks.push(chunk);
  }
  let buffer=Buffer.concat(chunks,count);
  chunks.length=0;
  let text=buffer.toString('utf8');
  buffer=null;
  try {return {value:JSON.parse(text),bytes:count};}
  catch {throw bodyError(400,'INVALID_JSON','无效的 JSON');}
  finally {text='';}
}
function call(socketPath,path,data,headers={}) {
  return new Promise((resolve,reject)=>{
    const request=http.request({socketPath,path,method:data?'POST':'GET',headers:{...headers,'content-type':'application/json'},agent:false},resolve);
    request.setTimeout(190000,()=>request.destroy(Error('timeout')));request.on('error',reject);request.end(data && JSON.stringify(data));
  });
}
export function withCourseModels(platform,identity,{root='/var/lib/kx-models',backend='/run/kx-chat/bridge.sock',modelGateway}={}) {
  if(!modelGateway?.chat) throw Error('主站模型网关未配置');
  const hosts=new Map();
  let activeLargeRequests=0;
  async function models(grant) {
    const response=await call(backend,'/models');
    const {value:result}=await readJsonBody(response);
    if(response.statusCode!==200 || !Array.isArray(result.data)) throw Error('directory unavailable');
    const selected=platform.detail(grant.courseId,grant.versionId,grant.userId).vibeModelIds;
    // Existing Vibe courses with an empty selection inherit the site's two chat channels.
    return result.data.filter(m=>!selected?.length || selected.includes(m.id));
  }
  function current(grant) {return grant && identity(grant.session)?.userId===grant.userId && platform.hasRuntimeAccess(grant);}
  async function listen(entry,dir) {
    await mkdir(dir,{mode:0o2750,recursive:true});
    const path=join(dir,'m');await unlink(path).catch(e=>{if(e.code!=='ENOENT') throw e;});
    const server=http.createServer(async(req,res)=>{try{
      const g=entry.grant;
      if(!current(g)) return json(res,403,{error:{message:'请重新打开已购课程'}});
      const listing=await models(g);
      if(req.method==='GET' && req.url==='/binding') return json(res,200,{models:listing,key:g.key});
      if(req.headers.authorization!=='Bearer '+g.key) return json(res,403,{error:{message:'课程会话已更新'}});
      if(req.method==='GET' && req.url==='/v1/models') return json(res,200,{object:'list',data:listing.map(m=>({id:m.id.split('::')[1],name:m.name,object:'model'}))});
      if(req.method!=='POST' || req.url!=='/v1/chat/completions') return json(res,404,{});
      const declared=Number(req.headers['content-length']);
      if(Number.isSafeInteger(declared)&&declared>=0&&declared>MAX_CHAT_BODY_BYTES) {
        req.resume();
        return json(res,413,{error:{code:'MODEL_REQUEST_TOO_LARGE',message:'模型请求超过 256 MiB 网关上限'}});
      }
      const large=!Number.isSafeInteger(declared)||declared>LARGE_CHAT_BODY_BYTES;
      if(large&&activeLargeRequests>=1) {
        req.resume();
        return json(res,429,{error:{code:'LARGE_MODEL_REQUEST_BUSY',message:'当前有大型模型请求处理中，请稍后重试'},retryable:true});
      }
      if(large) {
        activeLargeRequests+=1;
        let released=false;
        const release=()=>{if(!released){released=true;activeLargeRequests-=1;}};
        res.once('finish',release);
        res.once('close',release);
      }
      let {value:message,bytes}=await readJsonBody(req);
      const model=listing.find(m=>m.id.split('::')[1]===message?.model);
      if(!model || entry.grant!==g || !current(g)) return json(res,403,{error:{message:'课程未授权此模型'}});
      const requestId=String(req.headers['x-query-id']||'').replace(/[\r\n]/g,'').slice(0,128);
      if(bytes>LARGE_CHAT_BODY_BYTES) {
        console.info('[kuaixue-model-proxy] large request accepted', {
          requestId:requestId||undefined,bodyBytes:bytes,model:model.id,
          messageCount:Array.isArray(message.messages)?message.messages.length:0,
          toolCount:Array.isArray(message.tools)?message.tools.length:0,
        });
      }
      let outgoing={...message,model:model.id};
      message=null;
      const remoteRequest=modelGateway.chat(g,outgoing,{queryId:requestId});
      outgoing=null;
      const remote=await remoteRequest;
      const headers={'content-type':remote.headers.get('content-type')||'application/json','cache-control':'no-store'};
      for(const name of ['x-kuaixue-usage-limit','x-kuaixue-usage-used','x-kuaixue-usage-remaining']) {
        const value=remote.headers.get(name);
        if(value) headers[name]=value;
      }
      headers['access-control-expose-headers']='X-Kuaixue-Usage-Limit, X-Kuaixue-Usage-Used, X-Kuaixue-Usage-Remaining';
      res.writeHead(remote.status,headers);
      if(remote.body) await pipeline(Readable.fromWeb(remote.body),res);
      else res.end();
    }catch(error){
      if(!res.headersSent) {
        const status=Number(error?.status);
        if(status===413) return json(res,413,{error:{code:'MODEL_REQUEST_TOO_LARGE',message:error.message}});
        if(status===429) return json(res,429,{error:{code:error.code||'LARGE_MODEL_REQUEST_BUSY',message:error.message},retryable:true});
        if(status===400) return json(res,400,{error:{code:error.code||'INVALID_JSON',message:error.message}});
        return json(res,503,{error:{message:'课程模型服务暂不可用'}});
      }
      res.destroy();
    }});
    server.listen(path);await once(server,'listening');await chmod(path,0o660);return server;
  }
  async function attach(user,run,session) {
    const ctx={userId:user,courseId:run.course.id,versionId:run.course.versionId,runId:run.id,mode:run.mode,session};
    if(!current(ctx)) throw Error('course session unavailable');
    const scope=createHash('sha256').update(JSON.stringify([user,ctx.courseId,ctx.versionId])).digest('hex');
    let entry=hosts.get(scope);
    if(!entry){entry={};hosts.set(scope,entry);entry.ready=listen(entry,join(root,scope)).catch(e=>{hosts.delete(scope);throw e;});}
    await entry.ready;
    if(entry.grant?.session!==session) entry.grant={...ctx,key:randomBytes(32).toString('base64url')};
  }
  return {...platform,async start(user,args,session){
    const run=await platform.start(user,args);
    if(run.mode==='VIBECODING') await attach(user,run,session);
    return run;
  },close(){for(const h of hosts.values()) h.ready.then(s=>s.close()).catch(()=>{});platform.close();}};
}
