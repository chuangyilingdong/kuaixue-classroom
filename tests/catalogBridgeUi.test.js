import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('桌面课程目录和详情通过主进程桥接，避开自定义协议的浏览器 CORS',()=>{
  const main=readFileSync(new URL('../electron/main.cjs',import.meta.url),'utf8');
  const preload=readFileSync(new URL('../electron/preload.cjs',import.meta.url),'utf8');
  const catalog=readFileSync(new URL('../src/services/courseCatalog.js',import.meta.url),'utf8');
  assert.match(main,/ipcMain\.handle\('catalog:list'/);
  assert.match(main,/ipcMain\.handle\('catalog:detail'/);
  assert.match(main,/readCatalogPages/);
  assert.match(preload,/list: \(\) => ipcRenderer\.invoke\('catalog:list'\)/);
  assert.match(preload,/detail: request => ipcRenderer\.invoke\('catalog:detail', request\)/);
  assert.match(catalog,/nativeCatalog\.list\(\)/);
  assert.match(catalog,/nativeDetail\(\{courseId,versionId\}\)/);
});
