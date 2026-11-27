import test from 'node:test';
import assert from 'node:assert/strict';
import { createCourseClient } from '../src/services/courseClient.js';

const clientFor = response => createCourseClient({
  base:'https://classroom.invalid',
  vibeOrigin:'https://vibe.invalid',
  parentOrigin:'https://classroom.invalid',
  fetchImpl:async () => response,
  account:async () => ({user:{id:'learner'}}),
});

test('missing works API route reports an actionable service message', async () => {
  const client = clientFor(new Response(JSON.stringify({
    error:{code:'NOT_FOUND',message:'API route not found.'},
  }), {status:404,headers:{'Content-Type':'application/json'}}));
  await assert.rejects(client.works(), error => {
    assert.equal(error.status,404);
    assert.equal(error.code,'NOT_FOUND');
    assert.match(error.message,/我的作品服务暂不可用/);
    return true;
  });
});

test('other 404 responses preserve the server-provided message', async () => {
  const client = clientFor(new Response(JSON.stringify({
    error:{code:'WORK_NOT_FOUND',message:'找不到已保存的作品'},
  }), {status:404,headers:{'Content-Type':'application/json'}}));
  await assert.rejects(client.works(), error => {
    assert.equal(error.message,'找不到已保存的作品');
    return true;
  });
});
