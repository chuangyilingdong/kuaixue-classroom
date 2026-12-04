import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {createUpdateController, DEFAULT_UPDATE_URL, BETA_UPDATE_URL, versionLess} = require('../electron/updater.cjs');
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function fixture({packaged=true, response=1, rolloutPercent=100, disabled=false, minimumVersion=''} = {}) {
  const autoUpdater = new EventEmitter();
  const calls = {checks:0, downloads:0, feed:null, dialogs:0, installs:0, installArgs:null};
  autoUpdater.checkForUpdates = async () => { calls.checks += 1; };
  autoUpdater.downloadUpdate = async () => { calls.downloads += 1; };
  autoUpdater.setFeedURL = feed => { calls.feed = feed; };
  autoUpdater.quitAndInstall = (...args) => { calls.installs += 1; calls.installArgs = args; };
  const messages = [];
  const windows = [{
    isDestroyed: () => false,
    isVisible: () => true,
    webContents: {isDestroyed:() => false, send:(channel, payload) => messages.push({channel, payload})},
  }];
  const dialog = {
    showMessageBox: async () => { calls.dialogs += 1; return {response}; },
  };
  const controller = createUpdateController({
    app:{isPackaged:packaged, getVersion:() => '0.1.3', getPath:()=> 'C:/test-user'},
    autoUpdater,
    dialog,
    getWindows:() => windows,
    initialDelayMs:0,
    intervalMs:60_000,
    rolloutPercent,
    disabled,
    minimumVersion,
  });
  return {autoUpdater, calls, messages, controller};
}

test('packaged client checks once on startup, prompts immediately and only downloads after confirmation', async () => {
  const {autoUpdater, calls, messages, controller} = fixture();
  assert.deepEqual(calls.feed, {provider:'generic', url:DEFAULT_UPDATE_URL});
  assert.equal(autoUpdater.autoDownload, false);
  assert.equal(autoUpdater.autoInstallOnAppQuit, true);
  assert.equal(autoUpdater.autoRunAppAfterInstall, true);
  controller.start();
  await sleep(15);
  assert.equal(calls.checks, 1);
  await sleep(70);
  assert.equal(calls.checks, 1, 'open client must not poll for updates again');
  autoUpdater.emit('update-available', {version:'0.1.6'});
  await sleep(10);
  assert.equal(controller.getState().status, 'available');
  assert.equal(controller.getState().canDownload, true);
  assert.equal(calls.dialogs, 1, 'startup update must prompt the user');
  assert.equal(calls.downloads, 0);
  controller.download({manual:true});
  assert.equal(calls.downloads, 1);
  autoUpdater.emit('download-progress', {percent:42, transferred:42, total:100});
  assert.equal(controller.getState().status, 'downloading');
  assert.equal(controller.getState().percent, 42);
  autoUpdater.emit('update-downloaded', {version:'0.1.6'});
  await sleep(10);
  assert.equal(controller.getState().status, 'downloaded');
  assert.equal(calls.dialogs, 2);
  assert.ok(messages.some(message => message.channel === 'updates:state' && message.payload.status === 'downloaded'));
  controller.stop();
});

test('dismissing the startup prompt is silent for this run and prompts again on the next launch', async () => {
  const first = fixture({response:1});
  first.autoUpdater.emit('update-available', {version:'0.1.6'});
  await sleep(10);
  assert.equal(first.calls.dialogs, 1);
  assert.equal(first.controller.getState().status, 'available');
  assert.equal(first.calls.downloads, 0);
  await sleep(70);
  assert.equal(first.calls.dialogs, 1, 'later must not prompt again in the same run');

  const second = fixture({response:1});
  second.autoUpdater.emit('update-available', {version:'0.1.6'});
  await sleep(10);
  assert.equal(second.calls.dialogs, 1, 'next launch must prompt again');
});

test('choosing immediate update downloads without a second prompt', async () => {
  const {autoUpdater, calls, controller} = fixture({response:0});
  autoUpdater.emit('update-available', {version:'0.1.6'});
  await sleep(10);
  assert.equal(calls.dialogs, 1);
  assert.equal(calls.downloads, 1);
  assert.equal(controller.getState().status, 'downloading');
});

test('rollout and release switches defer downloads without user confirmation', async () => {
  const {autoUpdater, calls, controller} = fixture({rolloutPercent:0});
  autoUpdater.emit('update-available', {version:'0.1.6'});
  assert.equal(controller.getState().status, 'deferred');
  assert.equal(controller.getState().canDownload, false);
  assert.equal(calls.downloads, 0);
  controller.stop();
  const disabled = fixture({disabled:true});
  disabled.controller.start();
  await sleep(10);
  assert.equal(disabled.calls.checks, 0);
  assert.equal(disabled.controller.check().status, 'disabled');
});

test('beta channel uses its own feed and permits prerelease metadata', () => {
  const autoUpdater = new EventEmitter();
  const calls={};
  autoUpdater.setFeedURL=feed=>{calls.feed=feed;};
  autoUpdater.checkForUpdates=async()=>{};
  autoUpdater.downloadUpdate=async()=>{};
  const controller=createUpdateController({
    app:{isPackaged:true,getVersion:()=> '0.1.3',getPath:()=> 'C:/test'},
    autoUpdater,dialog:{showMessageBox:async()=>({response:1})},channel:'beta',rolloutPercent:100,
  });
  assert.deepEqual(calls.feed,{provider:'generic',url:BETA_UPDATE_URL});
  assert.equal(autoUpdater.allowPrerelease,true);
  assert.equal(controller.getState().channel,'beta');
});

test('minimum versions are evaluated locally', () => {
  assert.equal(versionLess('0.1.3','0.2.0'),true);
  assert.equal(versionLess('0.2.0','0.1.3'),false);
  const {autoUpdater,controller}=fixture({minimumVersion:'0.2.0'});
  autoUpdater.emit('update-available',{version:'0.1.6'});
  assert.equal(controller.getState().status,'available');
  assert.equal(controller.getState().required,true);
});

test('immediate restart installs a downloaded update', async () => {
  const {autoUpdater, calls, controller} = fixture({response:0});
  autoUpdater.emit('update-available', {version:'0.1.6'});
  controller.download({manual:true});
  autoUpdater.emit('update-downloaded', {version:'0.1.6'});
  await sleep(10);
  assert.equal(calls.installs, 1);
  assert.deepEqual(calls.installArgs,[true,true]);
  controller.stop();
});

test('development mode never contacts the update feed', async () => {
  const {calls, controller} = fixture({packaged:false});
  controller.start();
  await sleep(10);
  assert.equal(calls.checks, 0);
  assert.equal(controller.check({manual:true}).status, 'disabled');
  controller.stop();
});

test('build and runtime expose secure dependencies, update controls and diagnostics', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const main = readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  const preload = readFileSync(new URL('../electron/preload.cjs', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/ui/App.jsx', import.meta.url), 'utf8');
  const vite = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  assert.equal(pkg.version, '0.1.6');
  assert.equal(pkg.devDependencies.electron, '45.5.0');
  assert.equal(pkg.dependencies.yauzl, '3.4.0');
  assert.equal(pkg.devDependencies.ws, '8.23.0');
  assert.equal(pkg.dependencies['electron-updater'], '6.8.11');
  assert.deepEqual(pkg.build.publish, [{provider:'generic', url:'https://aicyld.com.cn/updates/kuaixue/stable'}]);
  assert.match(main, /configureAutoUpdates/);
  assert.match(main, /require\('electron-updater'\)/);
  assert.match(main, /updates:download/);
  assert.match(main, /config\.update/);
  assert.match(vite, /KUAIXUE_UPDATE_CHANNEL/);
  assert.match(preload, /updates: Object\.freeze/);
  assert.match(preload, /download: \(\) => ipcRenderer\.invoke\('updates:download'\)/);
  assert.match(app, /downloadUpdate/);
  assert.match(app, /导出日志/);
});
