import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('在线 Vibe 宿主的任务 profile 使用持久卷并从旧 tmpfs 容器迁移',()=>{
  const source=readFileSync(new URL('../integrations/vibecoding/deploy/provision-host.py',import.meta.url),'utf8');
  assert.match(source,/\('profile', 0o700\)/);
  assert.match(source,/docker\('cp', f'\{name\}:\/home\/node\/\.'/);
  assert.match(source,/\{profile\}:\/home\/node:rw/);
  assert.doesNotMatch(source,/--tmpfs',f'\/home\/node/);
});
