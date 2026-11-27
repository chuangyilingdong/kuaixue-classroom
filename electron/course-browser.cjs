const {session}=require('electron');
const {
  COURSE_BROWSER_PARTITION,
  isSafeCourseBrowserUrl,
  normalizeCourseBrowserPopup,
} = require('./course-browser-policy.cjs');

const {courseIabFor}=require('./course-iab.cjs');
const guests = new Map();

function guestRecord(host,payload) {
  const record=guests.get(payload?.webContentsId);
  if(!record||record.host!==host)return null;
  return record;
}

function installGuestPolicy(host, guest) {
  const browserSession = guest.session;
  browserSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  browserSession.setPermissionCheckHandler(() => false);

  const blockUnsafeNavigation = (event, url) => {
    if (!isSafeCourseBrowserUrl(url)) event.preventDefault();
  };
  guest.on('will-navigate', blockUnsafeNavigation);
  guest.on('will-redirect', blockUnsafeNavigation);
  guest.setWindowOpenHandler(details => {
    const request = normalizeCourseBrowserPopup(details);
    if (request && !host.isDestroyed()) host.send('browser:open-url', request);
    return {action:'deny'};
  });
}

function installCourseBrowserWindow(window) {
  const host = window.webContents;
  host.on('will-attach-webview', (event, webPreferences, params) => {
    const agentPartition=params.src==='about:blank' && courseIabFor(host)?.pending(params.partition);
    if ((!agentPartition && params.partition !== COURSE_BROWSER_PARTITION) || !isSafeCourseBrowserUrl(params.src)) {
      event.preventDefault();
      return;
    }
    // Browser 页面是任意第三方内容，不能获得课程壳层的 preload、Node 或同源能力。
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    delete params.preload;
    delete params.nodeintegration;
    delete params.disablewebsecurity;
  });
  host.on('did-attach-webview', (_event, guest) => {
    const record={guest,host,resident:true,lastActiveAt:Date.now(),key:''};
    guests.set(guest.id,record);
    installGuestPolicy(host, guest);
    guest.setBackgroundThrottling(true);
    // The main-process event is authoritative and cannot be missed if the
    // renderer's React effect subscribes after Electron attached the guest.
    const bridge=courseIabFor(host);
    for(const key of bridge?.pendingKeys?.() || []) {
      if(guest.session!==session.fromPartition(key))continue;
      record.key=key;
      bridge.attach(key,guest);
      break;
    }
    guest.once('destroyed', () => guests.delete(guest.id));
  });
  host.once('destroyed', () => {
    for (const [id, record] of guests) {
      if (record.host === host) guests.delete(id);
    }
  });
}

function registerCourseBrowserIpc({ipcMain, trustedWindow}) {
  ipcMain.handle('browser:attach-guest', (event, payload) => {
    trustedWindow(event);
    const record = guestRecord(event.sender,payload);
    if (!record || typeof payload?.key !== 'string' || !payload.key) {
      return {ok:false, reason:'not-found', recoveryRequested:false};
    }
    record.key=payload.key;
    if(payload.key.startsWith('kx-iab-')) {
      const bridge=courseIabFor(event.sender);
      if(!bridge?.pending(payload.key) || record.guest.session!==session.fromPartition(payload.key) || !bridge.attach(payload.key,record.guest)) return {ok:false};
    }
    return {ok:true, recoveryRequested:false};
  });
  ipcMain.handle('browser:detach-guest', (event, payload) => {
    trustedWindow(event);
    return Boolean(guestRecord(event.sender,payload));
  });
  ipcMain.handle('browser:close-tab', (event,payload) => {
    trustedWindow(event);
    const record=guestRecord(event.sender,payload);
    if(!record||record.guest.isDestroyed())return false;
    record.guest.close();
    return true;
  });
  ipcMain.handle('browser:report-residency', (event,payload) => {
    trustedWindow(event);
    const record=guestRecord(event.sender,payload);
    if(!record)return {ok:false};
    record.resident=payload?.resident!==false;
    record.lastActiveAt=Number.isFinite(payload?.lastActiveAt)?payload.lastActiveAt:Date.now();
    record.guest.setBackgroundThrottling(!record.resident);
    return {ok:true,resident:record.resident,lastActiveAt:record.lastActiveAt};
  });
  ipcMain.handle('browser:suspend-ready', (event,payload) => {
    trustedWindow(event);
    const record=guestRecord(event.sender,payload);
    return {ok:Boolean(record),canSuspend:Boolean(record&&!record.resident&&!record.guest.isLoading())};
  });
  ipcMain.handle('browser:ensure-resident', (event,payload) => {
    trustedWindow(event);
    const record=guestRecord(event.sender,payload);
    if(!record)return {ok:false};
    record.resident=true;
    record.lastActiveAt=Date.now();
    record.guest.setBackgroundThrottling(false);
    return {ok:true,url:record.guest.getURL(),title:record.guest.getTitle()};
  });
  ipcMain.handle('browser:restore-tabs', (event) => {
    trustedWindow(event);
    return [...guests.values()].filter(record=>record.host===event.sender).map(record=>({
      key:record.key,url:record.guest.getURL(),title:record.guest.getTitle(),resident:record.resident,lastActiveAt:record.lastActiveAt,
    })).filter(item=>isSafeCourseBrowserUrl(item.url));
  });
  ipcMain.handle('browser:update-viewport', (event,payload) => {
    trustedWindow(event);
    const record=guestRecord(event.sender,payload);
    if(!record)return false;
    record.viewport={width:Number(payload?.width)||0,height:Number(payload?.height)||0};
    return true;
  });
  ipcMain.handle('browser:clear-data', async (event, mode) => {
    trustedWindow(event);
    if (!['cache','all'].includes(mode)) throw Error('浏览器数据清理模式无效');
    const browserSession = session.fromPartition(COURSE_BROWSER_PARTITION);
    if (mode === 'cache') await browserSession.clearCache();
    else await browserSession.clearStorageData();
    return {success:true};
  });
}

module.exports = {installCourseBrowserWindow, registerCourseBrowserIpc};
