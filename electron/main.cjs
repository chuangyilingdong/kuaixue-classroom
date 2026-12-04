require('./process-pipe-guard.cjs').guardProcessPipes(process);
const { app, BrowserWindow, dialog, ipcMain, shell, protocol, net, crashReporter, clipboard } = require("electron");
const path = require("node:path");
const {createHash}=require('node:crypto');
const { pathToFileURL } = require("node:url");
const fsp=require('node:fs/promises');
const {localProjectStatus,projectPaths,writeSnapshotMetadata}=require('./local-project.cjs');
const {installCourseBrowserWindow,registerCourseBrowserIpc}=require('./course-browser.cjs');
const {createDiagnostics}=require('./diagnostics.cjs');
const {createRecoveryStore}=require('./recovery-store.cjs');
const classroomWindows = new Set();
const confirmedClose = new WeakSet();
const closeRequests = new Map();
let updateController = null;
let diagnostics = null;
let recoveryStore = null;
const dist = path.resolve(__dirname, '../dist');
const {readFileSync,mkdirSync} = require('node:fs');
app.setName("快学课堂");
if (!app.commandLine.hasSwitch("user-data-dir")) {
  app.setPath("userData", path.join(app.getPath("appData"), "KuaixueClassroom"));
}
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });
}
const crashDumps = path.join(app.getPath('userData'), 'crash-dumps');
mkdirSync(crashDumps, { recursive: true });
app.setPath('crashDumps', crashDumps);
const configFile = path.join(dist,'desktop-service.json');
const config = require('node:fs').existsSync(configFile) ? JSON.parse(readFileSync(configFile,'utf8')) : {};
let workspaceRootsCache=null;
function workspaceRootsFile(){return path.join(app.getPath('userData'),'workspace-roots.json');}
function directoryContains(root,target){
  const relative=path.relative(root,target);
  return relative===''||(!relative.startsWith('..')&&!path.isAbsolute(relative));
}
async function existingDirectory(value){
  if(typeof value!=='string'||!value||!path.isAbsolute(value))throw Error('本机工程目录无效');
  const resolved=await fsp.realpath(value);
  if(!(await fsp.stat(resolved)).isDirectory())throw Error('本机工程路径不是文件夹');
  return resolved;
}
async function workspaceRoots(){
  if(workspaceRootsCache)return workspaceRootsCache;
  let roots=[];
  try {
    const value=JSON.parse(await fsp.readFile(workspaceRootsFile(),'utf8'));
    if(Array.isArray(value))roots=value.filter(item=>typeof item==='string'&&path.isAbsolute(item));
  } catch {}
  roots=(await Promise.all(roots.map(existingDirectory))).map(root=>path.resolve(root)).slice(-64);
  workspaceRootsCache=roots;
  return roots;
}
async function rememberWorkspaceRoot(value){
  const root=await existingDirectory(value);
  const roots=await workspaceRoots();
  if(!roots.some(item=>path.resolve(item)===path.resolve(root))){
    roots.push(path.resolve(root));
    workspaceRootsCache=roots.slice(-64);
    await fsp.mkdir(path.dirname(workspaceRootsFile()),{recursive:true});
    await fsp.writeFile(workspaceRootsFile(),JSON.stringify(workspaceRootsCache),{mode:0o600});
  }
  return root;
}
async function authorizedWorkspaceDirectory(host,value){
  const target=await existingDirectory(value||host.directory);
  const defaults=[host.directory];
  for(const candidate of defaults){
    const root=await fsp.realpath(candidate).catch(()=>null);
    if(root&&directoryContains(root,target))return target;
  }
  for(const root of await workspaceRoots()){
    if(directoryContains(root,target))return target;
  }
  if(await host.authorizeWorkspace?.(target))return target;
  throw Error('此工程目录尚未通过系统选择器授权，请重新选择项目文件夹');
}
const classroomEntry = config.integrated ? 'kuaixue://classroom/index.html' : pathToFileURL(path.join(dist,'index.html')).href;
if (config.integrated) protocol.registerSchemesAsPrivileged([{scheme:'kuaixue', privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);

let store;
function workshop() {
  if (config.integrated) throw Error('联网模式使用课程服务');
  store ??= require('./workshop.cjs').createWorkshop(path.join(app.getPath('userData'), 'workshop-demo.sqlite'));
  return store;
}
function trustedWindow(event, windows) {
  const win = BrowserWindow.fromWebContents(event.sender);
  const trustedEntry = process.env.KUAIXUE_DEV_URL || classroomEntry;
  if (!windows.has(win) || event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url.split(/[?#]/)[0] !== trustedEntry.split(/[?#]/)[0]) throw new Error('仅限本地快学窗口');
  return win;
}
function diagnosticError(error) {
  return { name:String(error?.name||'Error').slice(0,80), message:String(error?.message||error||'Unknown error').slice(0,2000),
    stack:String(error?.stack||'').slice(0,12000) };
}
function requestSafeClose(window) {
  if (!window || window.isDestroyed() || confirmedClose.has(window) || closeRequests.has(window)) return;
  const timer = setTimeout(() => {
    closeRequests.delete(window);
    diagnostics?.append('warn','window.close-timeout',{webContentsId:window.webContents.id});
    if (!window.isDestroyed()) { confirmedClose.add(window); window.destroy(); }
  }, 12_000);
  closeRequests.set(window,{timer});
  diagnostics?.append('info','window.close-requested',{webContentsId:window.webContents.id});
  window.webContents.send('app:close-request');
}
function settleClose(event, payload) {
  const window = trustedWindow(event, classroomWindows);
  const pending = closeRequests.get(window);
  if (!pending) return { accepted:false, reason:'no-pending-request' };
  clearTimeout(pending.timer);
  closeRequests.delete(window);
  if (payload?.ok === true) {
    confirmedClose.add(window);
    setImmediate(() => { if (!window.isDestroyed()) window.close(); });
    return { accepted:true };
  }
  const detail = String(payload?.message || payload?.error || '作品尚未保存').slice(0, 1000);
  diagnostics?.append('warn','window.close-blocked',{webContentsId:window.webContents.id,message:detail});
  setImmediate(async () => {
    const result = await dialog.showMessageBox(window,{type:'warning',title:'作品尚未安全保存',
      message:'当前作品保存失败。直接关闭可能丢失最新修改。',detail,
      buttons:['返回保存','仍然关闭'],defaultId:0,cancelId:0,noLink:true});
    if (result.response === 1) {
      confirmedClose.add(window);
      if (!window.isDestroyed()) window.destroy();
    } else if (!window.isDestroyed()) {
      window.webContents.send('app:close-cancelled');
    }
  }).catch(error => diagnostics?.append('error','window.close-dialog-failed',diagnosticError(error)));
  return { accepted:false, prompt:'shown' };
}
function register(scope, windows, handlers) {
  for (const [action, handle] of Object.entries(handlers)) {
    ipcMain.handle(`${scope}:${action}`, (event, ...args) => {
      trustedWindow(event, windows);
      return handle(...args);
    });
  }
}
register('workshop', classroomWindows, {
  catalog: () => workshop().catalog(), detail: (id, v) => workshop().detail(id, v), account: () => workshop().account(),
  purchase: (id, v) => workshop().purchase(id, v),
  works: () => workshop().works(),
  workPreview: item => workshop().workPreview(item),
  exportProject: async id => {
    const { mkdir, mkdtemp, writeFile } = require('node:fs/promises');
    const project = workshop().projectFile(id);
    const root = path.join(app.getPath('userData'), 'demo-projects', project.runId);
    await mkdir(root, { recursive:true });
    const dir = await mkdtemp(path.join(root, `revision-${project.revision}-`));
    await writeFile(path.join(dir, 'index.html'), project.html, {flag:'wx'});
    const error = await shell.openPath(dir);
    if (error) throw new Error(`工程已导出至 ${dir}`);
    return dir;
  },
});
registerCourseBrowserIpc({
  ipcMain,
  trustedWindow:event=>trustedWindow(event,classroomWindows),
});
ipcMain.handle('app:close-result', settleClose);
ipcMain.handle('app:version',event=>{
  trustedWindow(event,classroomWindows);
  return app.getVersion();
});
ipcMain.handle('clipboard:write-text',(event,text)=>{
  trustedWindow(event,classroomWindows);
  return require('./clipboard.cjs').writeClipboardText(clipboard,text);
});
ipcMain.handle('recovery:list', event => {
  trustedWindow(event,classroomWindows);
  return recoveryStore.list();
});
ipcMain.handle('recovery:save', (event,draft) => {
  trustedWindow(event,classroomWindows);
  return recoveryStore.save(draft);
});
ipcMain.handle('recovery:clear', (event,request) => {
  trustedWindow(event,classroomWindows);
  return recoveryStore.clear(request?.runId,request?.mode);
});
ipcMain.handle('diagnostics:log', (event,payload) => {
  trustedWindow(event,classroomWindows);
  const level = ['debug','info','warn','error','fatal'].includes(payload?.level) ? payload.level : 'error';
  return diagnostics.append(level,String(payload?.event||'renderer.event'),{
    source:'renderer', message:String(payload?.message||'').slice(0,8000),
    stack:String(payload?.stack||'').slice(0,16000), url:String(payload?.url||'').slice(0,2000),
  });
});
ipcMain.handle('diagnostics:export', event => {
  trustedWindow(event,classroomWindows);
  return diagnostics.exportLogs();
});
const localHosts = new Map();
const courseLocalHosts = new Map();
function endHost(owner, lease) {
  const current = localHosts.get(owner);
  if (current && (!lease || current.host?.lease === lease)) {
    localHosts.delete(owner);
    current.host?.close();
  }
}
function requireHost(owner, lease) {
  const host = localHosts.get(owner)?.host;
  if (!lease || !host || host.lease !== lease) throw Error('工作区已关闭，请从课程重新进入');
  return host;
}
ipcMain.handle('workshop:start', async (event,id,version,mode) => {
  trustedWindow(event,classroomWindows);
  const owner = event.sender.id;
  const run = workshop().start(id,version,mode);
  endHost(owner);
  if (run.mode !== 'VIBECODING') return run;
  const current = {};
  localHosts.set(owner,current);
  try {
    const host = await require('./local-vibe.cjs').openLocalVibe({run,store:workshop(),
      resourceRoot:app.isPackaged ? process.resourcesPath : path.resolve(__dirname,'../release'),dataRoot:app.getPath('userData')});
    if (localHosts.get(owner) !== current) {host.close();throw Error('课程工作区已关闭');}
    current.host = host;
    return {...run,frameUrl:host.frameUrl,lease:host.lease,work:host.readHtml()};
  } catch (error) {if (localHosts.get(owner) === current) endHost(owner);throw error;}
});
ipcMain.handle('workshop:readVibe', (event,lease) => {
  trustedWindow(event,classroomWindows);
  return requireHost(event.sender.id,lease).readHtml();
});
ipcMain.handle('workshop:closeVibe', (event,lease) => {
  trustedWindow(event,classroomWindows);
  if (lease) endHost(event.sender.id,lease);
});
ipcMain.handle('workshop:save', (event,run) => {
  trustedWindow(event,classroomWindows);
  if (!run.lease) return workshop().save(run);
  return requireHost(event.sender.id,run.lease).save(run);
});
function endCourseLocal(owner,lease) {
  const current=courseLocalHosts.get(owner);
  if(current&&(!lease||current.host?.lease===lease)) {
    courseLocalHosts.delete(owner);
    current.host?.close();
  }
}
function requireCourseLocal(owner,lease) {
  const host=courseLocalHosts.get(owner)?.host;
  if(!host||!lease||host.lease!==lease) throw Error('本机工作区已关闭，请从课程重新进入');
  return host;
}
ipcMain.handle('vibe:startLocal',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  if(!config.integrated) throw Error('演示版使用本机工程入口');
  const run=request?.run;
  if(!run||run.mode!=='VIBECODING'||!run.id||!run.course?.id||!run.course?.versionId||
      !request?.gateway||typeof request?.userId!=='string') throw Error('本机运行参数无效');
  const owner=event.sender.id;
  endCourseLocal(owner);
  const current={};
  courseLocalHosts.set(owner,current);
  try {
    const host=await require('./course-local-vibe.cjs').openCourseLocalVibe({
      run,gateway:request.gateway,userId:request.userId,browserHost:event.sender,
      resourceRoot:app.isPackaged?process.resourcesPath:path.resolve(__dirname,'../release'),
      dataRoot:app.getPath('userData'),
    });
    if(courseLocalHosts.get(owner)!==current){host.close();throw Error('本机工作区已关闭');}
    current.host=host;
    return {runtime:'local',frameUrl:host.frameUrl,lease:host.lease,directory:host.directory};
  } catch(error) {
    if(courseLocalHosts.get(owner)===current) endCourseLocal(owner);
    throw error;
  }
});
ipcMain.handle('vibe:saveLocal',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  const host=requireCourseLocal(event.sender.id,request?.lease);
  if(request?.runId!==host.runId) throw Error('本机工作区与课程不符');
  const directory = await authorizedWorkspaceDirectory(host,request?.directory);
  return host.snapshot(directory);
});
ipcMain.handle('vibe:saveWorkPreview', async (event, request) => {
  trustedWindow(event, classroomWindows);
  const host = requireCourseLocal(event.sender.id, request?.lease);
  if (request?.runId !== host.runId) throw Error('本机工作区与课程不符');
  const directory = await authorizedWorkspaceDirectory(host, request?.directory);
  await require('./saved-work.cjs').saveWorkPreview(app.getPath('userData'), host.context, directory);
  return { saved: true };
});
ipcMain.handle('vibe:readSavedWork', (event, request) => {
  trustedWindow(event, classroomWindows);
  return require('./saved-work.cjs').readSavedWorkPreview(app.getPath('userData'), request);
});
ipcMain.handle('vibe:previewLocal',(event,request)=>{
  trustedWindow(event,classroomWindows);
  const host=requireCourseLocal(event.sender.id,request?.lease);
  if(request?.runId!==host.runId) throw Error('本机工作区与课程不符');
  return authorizedWorkspaceDirectory(host,request?.directory).then(directory=>
    host.preview(directory,request?.file,Number(request?.knownMtime)||0));
});
ipcMain.handle('vibe:packLocal',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  const host=requireCourseLocal(event.sender.id,request?.lease);
  if(request?.runId!==host.runId)throw Error('本机工作区与课程不符');
  const {createSnapshotZip}=await import('../shared/local-snapshot.mjs');
  const snapshot=await createSnapshotZip(host.directory);
  const status=await localProjectStatus(app.getPath('userData'),host.context);
  return {...snapshot,bytes:new Uint8Array(snapshot.bytes),baseRevision:status.revision};
});
ipcMain.handle('vibe:recordLocalSnapshot',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  const host=requireCourseLocal(event.sender.id,request?.lease);
  if(request?.runId!==host.runId)throw Error('本机工作区与课程不符');
  if(!Number.isSafeInteger(request?.revision)||request.revision<1||
      typeof request?.sha256!=='string'||!/^[a-f0-9]{64}$/.test(request.sha256)||
      typeof request?.capturedAt!=='string'||Number.isNaN(Date.parse(request.capturedAt)))throw Error('云端快照回执无效');
  const paths=projectPaths(app.getPath('userData'),host.context);
  await writeSnapshotMetadata(paths,{revision:request.revision,sha256:request.sha256,capturedAt:request.capturedAt});
  return {revision:request.revision,sha256:request.sha256,capturedAt:request.capturedAt};
});
ipcMain.handle('vibe:closeLocal',(event,lease)=>{
  trustedWindow(event,classroomWindows);
  if(lease) endCourseLocal(event.sender.id,lease);
});
ipcMain.handle('vibe:localStatus',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  if(!request?.userId||!request?.courseId||!request?.versionId) throw Error('本机工程参数无效');
  const context={userId:String(request.userId),courseId:String(request.courseId),versionId:String(request.versionId)};
  return localProjectStatus(app.getPath('userData'),context);
});
ipcMain.handle('vibe:restoreLocal',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  const context={
    userId:String(request?.userId||''),courseId:String(request?.courseId||''),versionId:String(request?.versionId||''),
  };
  if(!context.userId||!context.courseId||!context.versionId)throw Error('本机工程参数无效');
  const paths=projectPaths(app.getPath('userData'),context);
  for(const current of courseLocalHosts.values()){
    if(current.host?.directory===paths.workspace)throw Error('请先关闭本机工作区再恢复云端工程');
  }
  const bytes=Buffer.from(request?.bytes||[]);
  if(!bytes.length)throw Error('云端工程快照为空');
  const digest=createHash('sha256').update(bytes).digest('hex');
  if(digest!==request?.sha256)throw Error('云端工程快照摘要不一致');
  if(!Number.isSafeInteger(request?.revision)||request.revision<1||
      typeof request?.capturedAt!=='string'||Number.isNaN(Date.parse(request.capturedAt)))throw Error('云端工程快照回执无效');
  const {replaceWorkspaceFromSnapshot}=await import('../shared/local-snapshot.mjs');
  const restored=await replaceWorkspaceFromSnapshot(bytes,paths.workspace,{backupRoot:paths.backups});
  await writeSnapshotMetadata(paths,{revision:request.revision,sha256:request.sha256,capturedAt:request.capturedAt});
  return {exists:true,directory:paths.workspace,revision:request.revision,sha256:request.sha256,
    capturedAt:request.capturedAt,backup:restored.backup};
});
ipcMain.handle('vibe:openLocalFolder',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  if(!request?.directory||!path.isAbsolute(request.directory)) throw Error('本机工程目录无效');
  const error=await shell.openPath(request.directory);
  if(error) throw Error(error);
  return true;
});
ipcMain.handle('vibe:selectPaths',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  const kind=request?.kind;
  if(!['directory','file'].includes(kind)) throw Error('文件选择类型无效');
  const multiple=request?.multiple===true;
  const properties=kind==='directory'
    ? ['openDirectory','createDirectory']
    : [...(multiple?['multiSelections']:[]),'openFile'];
  const choice=await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender),{
    title:kind==='directory'?'选择工作区文件夹':'选择文件',
    properties,
  });
  if(choice.canceled)return {cancelled:true,paths:[]};
  if(kind==='directory'){
    for(const selected of choice.filePaths)await rememberWorkspaceRoot(selected);
  }
  return {cancelled:false,paths:choice.filePaths};
});
ipcMain.handle('media:download',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  const win=BrowserWindow.fromWebContents(event.sender);
  let target;
  try {target=new URL(String(request?.url||''),config.apiOrigin);} catch {throw Error('下载地址无效');}
  if(target.protocol!=='https:'||target.username||target.password)throw Error('仅支持下载 HTTPS 素材');
  const fallback=request?.kind==='video'?'.mp4':request?.kind==='audio'?'.mp3':'.png';
  const fromUrl=path.extname(target.pathname).toLowerCase();
  const base=String(request?.name||'课程素材').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').trim().slice(0,120)||'课程素材';
  const filename=/\.[a-z0-9]{2,6}$/i.test(base)?base:base+(/^\.[a-z0-9]{2,6}$/.test(fromUrl)?fromUrl:fallback);
  const choice=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('downloads'),filename)});
  if(choice.canceled||!choice.filePath)return {cancelled:true};
  const response=await win.webContents.session.fetch(target.href,{credentials:'include',redirect:'follow'});
  if(!response.ok||!response.body)throw Error(`素材下载失败（${response.status}）`);
  const {Readable}=require('node:stream');
  const {pipeline}=require('node:stream/promises');
  await pipeline(Readable.fromWeb(response.body),require('node:fs').createWriteStream(choice.filePath));
  return {cancelled:false,filePath:choice.filePath};
});

async function readCatalogPages(read) {
  const rows=[];
  const seen=new Set();
  let cursor='';
  do {
    const query=cursor?`?cursor=${encodeURIComponent(cursor)}`:'';
    const page=await read(`/api/v1/catalog/courses${query}`);
    if(page.status<200||page.status>=300)throw Error(page.body?.error?.message||`课程目录读取失败（${page.status}）`);
    const items=page.body?.data?.items;
    if(!Array.isArray(items))throw Error('课程目录格式异常');
    for(const item of items){
      if(!item?.id||seen.has(item.id))continue;
      seen.add(item.id);rows.push(item);
    }
    const next=page.body?.data?.page?.nextCursor;
    cursor=typeof next==='string'?next:'';
    if(cursor&&seen.has(`cursor:${cursor}`))throw Error('课程目录分页异常');
    if(cursor)seen.add(`cursor:${cursor}`);
  } while(cursor);
  return rows;
}
ipcMain.handle('catalog:categories',async event => {
  trustedWindow(event,classroomWindows);
  if (!config.integrated) throw Error('此版本使用演示课程目录');
  const response = await event.sender.session.fetch(config.apiOrigin + '/api/v1/catalog/categories', {
    headers: {Accept:'application/json'},
    credentials:'omit',
    cache:'no-store',
    redirect:'error',
    signal:AbortSignal.timeout(15000),
  });
  return {status:response.status, body:await response.json().catch(() => null)};
});
ipcMain.handle('catalog:list',async event => {
  trustedWindow(event,classroomWindows);
  if (!config.integrated) return [];
  const read=async pathname=>{
    const response=await event.sender.session.fetch(config.apiOrigin+pathname,{
      headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(15000),
    });
    return {status:response.status,body:await response.json().catch(()=>null)};
  };
  return readCatalogPages(read);
});
ipcMain.handle('catalog:detail',async(event,request)=>{
  trustedWindow(event,classroomWindows);
  if(!config.integrated)throw Error('此版本使用演示课程目录');
  const courseId=String(request?.courseId||'');
  const versionId=String(request?.versionId||'');
  if(!courseId||courseId.length>160)throw Error('课程参数无效');
  const url=new URL(`/api/v1/catalog/courses/${encodeURIComponent(courseId)}`,config.apiOrigin);
  if(versionId)url.searchParams.set('versionId',versionId);
  const response=await event.sender.session.fetch(url,{
    headers:{Accept:'application/json'},credentials:'include',cache:'no-store',redirect:'error',
    signal:AbortSignal.timeout(15000),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
});
ipcMain.handle('account:login',async event => {
  trustedWindow(event,classroomWindows);
  if (!config.integrated) throw Error('此版本使用演示学员');
  return require('./desktop-login.cjs').desktopLogin(BrowserWindow.fromWebContents(event.sender),config);
});
ipcMain.handle('account:cancel-login',event => {
  trustedWindow(event,classroomWindows);
  require('./desktop-login.cjs').cancelLogin(BrowserWindow.fromWebContents(event.sender));
});
ipcMain.handle('updates:check',event => {
  trustedWindow(event,classroomWindows);
  return updateController?.check({manual:true}) || {status:'disabled',message:'更新模块尚未就绪'};
});
ipcMain.handle('updates:state',event => {
  trustedWindow(event,classroomWindows);
  return updateController?.getState() || {status:'idle',currentVersion:app.getVersion(),message:''};
});
ipcMain.handle('updates:download',event => {
  trustedWindow(event,classroomWindows);
  return updateController?.download({manual:true}) || {status:'disabled',message:'更新模块尚未就绪'};
});
ipcMain.handle('updates:install',event => {
  trustedWindow(event,classroomWindows);
  return updateController?.install() === true;
});
const integrated = process.platform === "win32";
function overlay(theme) {
  return { color: "#00000000", symbolColor: theme === "light" ? "#777b85" : "#d3d5dd", height: 32 };
}
ipcMain.on("window:theme", (event, theme) => {
  if (!integrated || !["light", "dark"].includes(theme) || event.senderFrame !== event.sender.mainFrame) return;
  BrowserWindow.fromWebContents(event.sender)?.setTitleBarOverlay(overlay(theme));
});
function createWindow() {
  const window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1040, minHeight: 680,
    backgroundColor: "#0b0c0d", title: "快学课堂", autoHideMenuBar: true,
    icon: path.join(__dirname, 'app-icon.png'),
    ...(integrated ? { titleBarStyle: "hidden", titleBarOverlay: overlay("dark") } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
    },
  });
  const windows = classroomWindows;
  windows.add(window);
  installCourseBrowserWindow(window);
  diagnostics?.watchWindow(window);
  const owner = window.webContents.id;
  window.on('close', event => {
    if (confirmedClose.has(window)) return;
    event.preventDefault();
    requestSafeClose(window);
  });
  window.on("closed", () => {
    const pending = closeRequests.get(window);
    if (pending) clearTimeout(pending.timer);
    closeRequests.delete(window);
    endHost(owner);endCourseLocal(owner);windows.delete(window);
  });
  window.webContents.on("render-process-gone", () => {endHost(owner);endCourseLocal(owner);});
  window.setMenuBarVisibility(false);
  const classroomSession=window.webContents.session;
  classroomSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  classroomSession.setPermissionCheckHandler(()=>false);
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on('will-navigate',(event,url)=>{
    const devUrl=process.env.KUAIXUE_DEV_URL;
    const allowedEntry=(devUrl||classroomEntry).split(/[?#]/)[0];
    if(url.split(/[?#]/)[0]===allowedEntry)return;
    event.preventDefault();
    if(/^https?:\/\//i.test(url))void shell.openExternal(url);
  });
  const devUrl = process.env.KUAIXUE_DEV_URL;
  if (devUrl) void window.loadURL(devUrl);
  else {
    const accountRequested = process.argv.includes("--open-account");
    void window.loadURL(classroomEntry + (accountRequested ? "#account" : ""))
      .catch(error => console.error("Unable to open classroom window:", error.message));
  }
}
function configureAutoUpdates() {
  const {autoUpdater} = require('electron-updater');
  updateController = require('./updater.cjs').createUpdateController({
    app,
    autoUpdater,
    dialog,
    getWindows: () => [...classroomWindows],
    channel:process.env.KUAIXUE_UPDATE_CHANNEL||config.update?.channel,
    rolloutPercent:process.env.KUAIXUE_UPDATE_ROLLOUT_PERCENT??config.update?.rolloutPercent,
    minimumVersion:process.env.KUAIXUE_UPDATE_MIN_VERSION||config.update?.minimumVersion,
    disabled:process.env.KUAIXUE_UPDATE_DISABLED?process.env.KUAIXUE_UPDATE_DISABLED==='1':config.update?.disabled==='1',
    allowDowngrade:process.env.KUAIXUE_UPDATE_ALLOW_DOWNGRADE?process.env.KUAIXUE_UPDATE_ALLOW_DOWNGRADE==='1':config.update?.allowDowngrade==='1',
    promptOnDownloaded:process.env.KUAIXUE_UPDATE_PROMPT!=='0',
    feedUrl:process.env.KUAIXUE_UPDATE_URL||config.update?.url||undefined,
  });
  updateController.start();
}
if (singleInstance) app.whenReady().then(async () => {
  diagnostics = createDiagnostics({app,dialog,getWindows:()=>[...classroomWindows]});
  diagnostics.install();
  recoveryStore = createRecoveryStore(app.getPath('userData'));
  crashReporter.start({uploadToServer:false,compress:true,companyName:'Kuaixue',productName:'快学课堂'});
  if (process.platform === 'win32') app.setAppUserModelId('com.kuaixue.classroom');
  if (config.integrated) protocol.handle('kuaixue', async request => {
    const url = new URL(request.url);
    if (url.host !== 'classroom' || request.method !== 'GET') return new Response(null,{status:404});
    const file = path.resolve(dist,'.' + decodeURIComponent(url.pathname));
    const relative = path.relative(dist,file);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return new Response(null,{status:404});
    const response = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('Referrer-Policy','no-referrer');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  });
  createWindow();
  configureAutoUpdates();
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('before-quit', () => updateController?.stop());
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
