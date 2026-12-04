const {createHash} = require('node:crypto');

const DEFAULT_UPDATE_URL = 'https://aicyld.com.cn/updates/kuaixue/stable';
const BETA_UPDATE_URL = 'https://aicyld.com.cn/updates/kuaixue/beta';
const DEFAULT_INITIAL_DELAY_MS = 3_000;

function clampPercent(value, fallback = 100) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(100, Math.round(number))) : fallback;
}

function parseVersion(value) {
  const match = String(value || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/i);
  return match ? match.slice(1).map(Number) : null;
}

function versionLess(left, right) {
  const a = parseVersion(left), b = parseVersion(right);
  if (!a || !b) return false;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index];
  }
  return false;
}

function rolloutRatio(seed) {
  return parseInt(createHash('sha256').update(String(seed)).digest('hex').slice(0, 8), 16) / 0xffffffff;
}

function createUpdateController({
  app,
  autoUpdater,
  dialog,
  getWindows = () => [],
  feedUrl = process.env.KUAIXUE_UPDATE_URL,
  channel = process.env.KUAIXUE_UPDATE_CHANNEL || 'stable',
  rolloutPercent = process.env.KUAIXUE_UPDATE_ROLLOUT_PERCENT,
  minimumVersion = process.env.KUAIXUE_UPDATE_MIN_VERSION || '',
  disabled = process.env.KUAIXUE_UPDATE_DISABLED === '1',
  allowDowngrade = process.env.KUAIXUE_UPDATE_ALLOW_DOWNGRADE === '1',
  promptOnDownloaded = process.env.KUAIXUE_UPDATE_PROMPT !== '0',
  initialDelayMs = DEFAULT_INITIAL_DELAY_MS,
  logger = console,
} = {}) {
  const effectiveChannel = channel === 'beta' ? 'beta' : 'stable';
  const effectiveFeedUrl = feedUrl || (effectiveChannel === 'beta' ? BETA_UPDATE_URL : DEFAULT_UPDATE_URL);
  const effectiveRollout = clampPercent(rolloutPercent, 100);
  const currentVersion = app?.getVersion?.() || '';
  let state = {
    status: disabled ? 'disabled' : app?.isPackaged ? 'idle' : 'disabled',
    currentVersion,
    channel: effectiveChannel,
    rolloutPercent: effectiveRollout,
    minimumVersion,
    canDownload: false,
    message: disabled ? '自动更新已由发布开关停用' : app?.isPackaged ? '' : '仅正式安装版支持自动更新',
  };
  let manualCheck = false;
  let promptedAvailableVersion = '';
  let promptedVersion = '';
  let initialTimer = null;
  let lastProgressAt = 0;

  function broadcast(next) {
    state = {
      ...state,
      ...next,
      currentVersion: app?.getVersion?.() || state.currentVersion,
      channel: effectiveChannel,
      rolloutPercent: effectiveRollout,
      minimumVersion,
    };
    for (const window of getWindows()) {
      if (!window?.isDestroyed?.() && !window.webContents?.isDestroyed?.()) {
        window.webContents.send('updates:state', state);
      }
    }
    return state;
  }

  function fail(error) {
    const message = String(error?.message || error || '检查更新失败').slice(0, 500);
    logger.error?.('[updates]', message);
    return broadcast({ status: 'error', message, manual: manualCheck, canDownload: false });
  }

  function isRolloutSelected(version) {
    if (effectiveRollout >= 100) return true;
    if (effectiveRollout <= 0) return false;
    const seed = `${app?.getPath?.('userData') || 'kuaixue'}|${version}`;
    return rolloutRatio(seed) < effectiveRollout / 100;
  }

  async function promptUpdateAvailable(info) {
    const version = String(info?.version || state.availableVersion || '');
    if (!version || promptedAvailableVersion === version) return;
    promptedAvailableVersion = version;
    const required = state.required === true;
    const options = {
      type: required ? 'warning' : 'info',
      title: '快学课堂更新',
      message: `发现快学课堂新版本 ${version}`,
      detail: required
        ? '当前客户端版本已停止支持，请立即更新。'
        : '建议在开始学习前完成更新。选择稍后后本次运行不再提醒，下次启动客户端时会再次提示。',
      buttons: required ? ['立即更新'] : ['立即更新', '稍后'],
      defaultId: 0,
      cancelId: required ? 0 : 1,
      noLink: true,
    };
    try {
      const parent = getWindows().find(window => window?.isVisible?.()) || getWindows()[0];
      const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
      if (result.response === 0) download({manual:true});
    } catch (error) {
      fail(error);
    }
  }

  // Ensure the window and the renderer are ready before a native startup modal is shown.
  function promptWhenReady(info) {
    const version = String(info?.version || state.availableVersion || '');
    if (!version || promptedAvailableVersion === version) return;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      void promptUpdateAvailable(info);
    };
    const window = getWindows().find(candidate => candidate?.isVisible?.()) || getWindows()[0];
    if (!window?.isVisible?.()) window?.once?.('show', finish);
    if (window?.webContents?.isLoading?.()) window.webContents.once('did-finish-load', finish);
    // The updater check and window load run in parallel. If the window was already
    // ready, prompt immediately; otherwise the first readiness event wins.
    if (window?.isVisible?.() && !window?.webContents?.isLoading?.()) finish();
    setTimeout(finish, 4_000);
  }

  async function promptInstall(info) {
    const version = String(info?.version || state.availableVersion || state.version || '');
    if (!version || promptedVersion === version) return;
    promptedVersion = version;
    const required = state.required === true;
    const options = {
      type: required ? 'warning' : 'info',
      title: '快学课堂更新',
      message: `快学课堂 ${version} 已下载完成`,
      detail: required
        ? '当前客户端版本已停止支持，请立即重启完成安全更新。'
        : '重启客户端后完成安装。选择稍后时，更新会在下次退出客户端时安装。',
      buttons: required ? ['立即重启更新'] : ['立即重启更新', '稍后'],
      defaultId: 0,
      cancelId: required ? 0 : 1,
      noLink: true,
    };
    try {
      const parent = getWindows().find(window => window?.isVisible?.()) || getWindows()[0];
      const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
      if (result.response === 0) install();
    } catch (error) {
      fail(error);
    }
  }

  function install() {
    if (state.status !== 'downloaded') return false;
    logger.info?.('[updates] restarting to install', state.availableVersion || '');
    broadcast({ status: 'installing', message: '正在重启并安装更新', canDownload: false });
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return true;
  }

  function download({manual = true} = {}) {
    manualCheck = manual;
    if (disabled) return broadcast({ status: 'disabled', message: '自动更新已由发布开关停用', canDownload: false });
    if (state.status === 'downloaded') {
      if (manual) void promptInstall({ version: state.availableVersion });
      return state;
    }
    if (!state.availableVersion) return check({ manual });
    if (state.status === 'downloading' || state.status === 'installing') return state;
    broadcast({
      status: 'downloading',
      percent: 0,
      canDownload: false,
      message: `正在下载 ${state.availableVersion}`,
      manual,
    });
    Promise.resolve(autoUpdater.downloadUpdate()).catch(fail);
    return state;
  }

  function check({manual = false} = {}) {
    manualCheck = manual;
    if (disabled) {
      return broadcast({ status: 'disabled', message: '自动更新已由发布开关停用', manual, canDownload: false });
    }
    if (!app?.isPackaged) {
      return broadcast({ status: 'disabled', message: '开发模式不检查更新', manual, canDownload: false });
    }
    if (state.status === 'downloaded') {
      if (manual) void promptInstall({ version: state.availableVersion });
      return state;
    }
    if (state.status === 'available') {
      if (manual) void promptUpdateAvailable({ version: state.availableVersion });
      return state;
    }
    if (['checking', 'downloading', 'installing'].includes(state.status)) return state;
    broadcast({ status: 'checking', message: '正在检查更新', manual, canDownload: false });
    Promise.resolve(autoUpdater.checkForUpdates()).catch(fail);
    return state;
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.autoRunAppAfterInstall = true;
  autoUpdater.allowPrerelease = effectiveChannel === 'beta';
  autoUpdater.allowDowngrade = allowDowngrade;
  autoUpdater.setFeedURL({ provider: 'generic', url: effectiveFeedUrl });

  autoUpdater.on('checking-for-update', () => {
    broadcast({ status: 'checking', message: '正在检查更新', manual: manualCheck, canDownload: false });
  });
  autoUpdater.on('update-available', info => {
    const version = String(info?.version || '');
    const required = Boolean(minimumVersion && versionLess(currentVersion, minimumVersion));
    const selected = manualCheck || required || isRolloutSelected(version);
    broadcast({
      status: selected ? 'available' : 'deferred',
      availableVersion: version,
      releaseNotes: typeof info?.releaseNotes === 'string' ? info.releaseNotes.slice(0, 12000) : '',
      required,
      canDownload: selected,
      percent: 0,
      manual: manualCheck,
      message: selected
        ? `发现新版本 ${version}，等待确认更新`
        : `新版本 ${version} 尚未对当前设备开放，可稍后手动检查`,
    });
    if (selected) promptWhenReady(info);
  });
  autoUpdater.on('download-progress', progress => {
    const now = Date.now();
    if (now - lastProgressAt < 500 && Number(progress?.percent) < 100) return;
    lastProgressAt = now;
    broadcast({
      status: 'downloading',
      percent: Math.max(0, Math.min(100, Number(progress?.percent) || 0)),
      transferred: Number(progress?.transferred) || 0,
      total: Number(progress?.total) || 0,
      manual: manualCheck,
      canDownload: false,
      message: '正在下载更新',
    });
  });
  autoUpdater.on('update-not-available', info => {
    broadcast({
      status: 'up-to-date',
      availableVersion: '',
      version: String(info?.version || app?.getVersion?.() || ''),
      manual: manualCheck,
      canDownload: false,
      message: '当前已是最新版本',
    });
  });
  autoUpdater.on('update-downloaded', info => {
    const version = String(info?.version || state.availableVersion || '');
    broadcast({
      status: 'downloaded',
      availableVersion: version,
      percent: 100,
      manual: manualCheck,
      canDownload: false,
      message: '更新已下载，重启后安装',
    });
    if(promptOnDownloaded)void promptInstall(info);
  });
  autoUpdater.on('error', fail);

  function start() {
    if (disabled || !app?.isPackaged || initialTimer) return;
    initialTimer = setTimeout(() => {
      initialTimer = null;
      check({ manual: false });
    }, Math.max(0, initialDelayMs));
  }

  function stop() {
    if (initialTimer) clearTimeout(initialTimer);
    initialTimer = null;
  }

  return {
    start,
    stop,
    check,
    download,
    install,
    getState: () => state,
    promptInstall,
    feedUrl: effectiveFeedUrl,
  };
}

module.exports = {
  createUpdateController,
  DEFAULT_UPDATE_URL,
  BETA_UPDATE_URL,
  parseVersion,
  versionLess,
  clampPercent,
};
