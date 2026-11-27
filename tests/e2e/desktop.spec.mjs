import { test, expect, _electron as electron } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('packaged renderer starts, enters the demo classroom and closes through the safe-close handshake', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'kuaixue-e2e-'));
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: { ...process.env, NODE_ENV: 'test', KUAIXUE_E2E: '1' },
  });
  try {
    const page = await app.firstWindow();
    await expect(page).toHaveTitle('快学课堂');
    await expect(page.getByRole('heading', { name: /快学课堂|登录|创易灵动/ }).first()).toBeVisible();
    await page.getByLabel('同意用户协议和隐私政策').check();
    await page.getByRole('button', { name: '使用演示学员登录' }).click();
    await expect(page.getByLabel('应用导航')).toBeVisible();
    await expect(page.getByRole('region', { name: '首页', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '设置' }).click();
    await expect(page.getByRole('dialog', { name: '设置' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: '设置' })).toBeHidden();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await expect.poll(() => app.windows().length, { timeout: 15_000 }).toBe(0);
  } finally {
    await app.close().catch(() => {});
    await rm(userData, { recursive: true, force: true });
  }
});

