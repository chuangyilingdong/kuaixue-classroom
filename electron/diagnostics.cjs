const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const MAX_LOG_BYTES = 2 * 1024 * 1024;

function createDiagnostics({ app, dialog, getWindows = () => [] } = {}) {
  const root = path.join(app.getPath('userData'), 'diagnostics');
  const logFile = path.join(root, 'desktop.log');
  const crashRoot = path.join(app.getPath('userData'), 'crash-dumps');
  let queue = Promise.resolve();
  let installed = false;

  async function rotateIfNeeded() {
    try {
      const stat = await fsp.stat(logFile);
      if (stat.size < MAX_LOG_BYTES) return;
      await fsp.rm(`${logFile}.1`, { force: true });
      await fsp.rename(logFile, `${logFile}.1`);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }

  function append(level, event, details = {}) {
    const entry = {
      at: new Date().toISOString(),
      level,
      event: String(event || 'event').slice(0, 160),
      pid: process.pid,
      ...details,
    };
    const line = JSON.stringify(entry) + '\n';
    queue = queue.then(async () => {
      await fsp.mkdir(root, { recursive: true });
      await rotateIfNeeded();
      await fsp.appendFile(logFile, line, { mode: 0o600 });
    }).catch(error => {
      try { console.error('[diagnostics]', error.message); } catch {}
    });
    return queue;
  }

  function normalizeError(error) {
    return {
      name: String(error?.name || 'Error').slice(0, 80),
      message: String(error?.message || error || 'Unknown error').slice(0, 2000),
      stack: String(error?.stack || '').slice(0, 12000),
    };
  }

  function install() {
    if (installed) return;
    installed = true;
    process.on('uncaughtException', error => {
      void append('fatal', 'main.uncaught-exception', normalizeError(error));
    });
    process.on('unhandledRejection', error => {
      void append('error', 'main.unhandled-rejection', normalizeError(error));
    });
    app.on('child-process-gone', (_event, details) => {
      void append('error', 'app.child-process-gone', details);
    });
  }

  function watchWindow(window) {
    const contents = window.webContents;
    contents.on('render-process-gone', (_event, details) => {
      void append('error', 'window.render-process-gone', {
        webContentsId: contents.id,
        ...details,
      });
    });
    contents.on('unresponsive', () => {
      void append('warn', 'window.unresponsive', { webContentsId: contents.id });
    });
    contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      void append('warn', 'window.did-fail-load', {
        webContentsId: contents.id, code, description, url: String(url || '').slice(0, 2000),
      });
    });
    contents.on('console-message', (_event, levelOrDetails, message, line, sourceId) => {
      const details=levelOrDetails&&typeof levelOrDetails==='object'?levelOrDetails:
        {level:levelOrDetails,message,line,sourceId};
      const numeric=Number(details.level);
      const important=Number.isFinite(numeric)?numeric>=2:['warning','error','fatal'].includes(String(details.level));
      if(!important)return;
      void append('warn', 'renderer.console', {
        webContentsId: contents.id,
        level: details.level,
        message: String(details.message || '').slice(0, 4000),
        line: details.line,
        sourceId: String(details.sourceId || '').slice(0, 1000),
      });
    });
  }

  async function readRecentLogs() {
    await queue;
    const files = [`${logFile}.1`, logFile];
    const parts = [];
    for (const file of files) {
      try { parts.push(await fsp.readFile(file, 'utf8')); } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
    }
    return parts.join('');
  }

  async function exportLogs() {
    const parent = getWindows().find(window => window?.isVisible?.()) || getWindows()[0];
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const choice = await dialog.showSaveDialog(parent, {
      title: '导出诊断日志',
      defaultPath: path.join(app.getPath('downloads'), `快学课堂诊断-${stamp}.txt`),
      filters: [{ name: '文本日志', extensions: ['txt'] }],
    });
    if (choice.canceled || !choice.filePath) return { canceled: true };
    const logs = await readRecentLogs();
    let crashFiles = [];
    try { crashFiles = (await fsp.readdir(crashRoot)).sort().slice(-30); } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    const header = [
      'Kuaixue Desktop diagnostics',
      `Generated: ${new Date().toISOString()}`,
      `App version: ${app.getVersion()}`,
      `Electron: ${process.versions.electron}`,
      `Chrome: ${process.versions.chrome}`,
      `Node: ${process.versions.node}`,
      `Platform: ${process.platform} ${process.arch} ${os.release()}`,
      `Log file: ${logFile}`,
      `Crash dump directory: ${crashRoot}`,
      `Crash dumps: ${crashFiles.length ? crashFiles.join(', ') : 'none'}`,
      '',
      '--- desktop.log ---',
      logs,
    ].join('\n');
    await fsp.writeFile(choice.filePath, header, { mode: 0o600 });
    return { canceled: false, filePath: choice.filePath };
  }

  return { logFile, crashRoot, append, install, watchWindow, exportLogs, readRecentLogs };
}

module.exports = { createDiagnostics };
