import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readJsonBody} from '../course-models.mjs';

test('course model proxy accepts chat bodies larger than the old 2 MiB limit',async()=>{
  const content='x'.repeat(3*1024*1024);
  const bytes=Buffer.from(JSON.stringify({messages:[{role:'user',content}]}));
  const request=Readable.from([bytes]);
  request.headers={'content-length':String(bytes.length)};

  const parsed=await readJsonBody(request);
  assert.equal(parsed.bytes,bytes.length);
  assert.equal(parsed.value.messages[0].content.length,content.length);
});

test('course model proxy rejects above its configured cap before buffering',async()=>{
  const request=Readable.from([]);
  request.headers={'content-length':'1025'};
  await assert.rejects(readJsonBody(request,1024),error=>{
    assert.equal(error.status,413);
    assert.equal(error.code,'REQUEST_TOO_LARGE');
    return true;
  });
});
