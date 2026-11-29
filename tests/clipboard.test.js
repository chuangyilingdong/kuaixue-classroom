import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {writeClipboardText}=require('../electron/clipboard.cjs');
test('Electron clipboard bridge writes exact text and rejects invalid payloads',()=>{
  const writes=[];
  assert.equal(writeClipboardText({writeText:value=>writes.push(value)},'复制内容'),true);
  assert.deepEqual(writes,['复制内容']);
  assert.throws(()=>writeClipboardText({writeText() {}}, ''),/剪贴板文本无效/);
  assert.throws(()=>writeClipboardText(null,'x'),/系统剪贴板不可用/);
});
