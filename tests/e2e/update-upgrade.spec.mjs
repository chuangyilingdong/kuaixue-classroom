import { test, expect, _electron as electron } from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const enabled = process.env.KUAIXUE_UPDATE_E2E === '1';
const executablePath = process.env.KUAIXUE_INSTALLED_EXE || '';
const expectedVersion = process.env.KUAIXUE_EXPECTED_VERSION || '';
const updateUrl = process.env.KUAIXUE_UPDATE_E2E_URL || '';

function productVersion() {
  const escaped=executablePath.replaceAll("'","''");
  return execFileSync('powershell',['-NoProfile','-Command',
    `$v=(Get-Item -LiteralPath '${escaped}').VersionInfo.ProductVersion; [Console]::Out.Write($v)`],
  {encoding:'utf8',windowsHide:true}).trim();
}

function stopInstalledApp() {
  const escaped=executablePath.replaceAll("'","''");
  execFileSync('powershell',['-NoProfile','-Command',
    `Get-Process | Where-Object { $_.Path -eq '${escaped}' } | Stop-Process -Force -ErrorAction SilentlyContinue`],
  {windowsHide:true});
}

test.skip(!enabled, 'Set KUAIXUE_UPDATE_E2E=1 with an installed base build and a staging update feed.');

test('installed client downloads, restarts and reports the target release version', async () => {
  test.setTimeout(20 * 60_000);
  test.skip(!executablePath || !expectedVersion || !updateUrl, 'KUAIXUE_INSTALLED_EXE, KUAIXUE_EXPECTED_VERSION and KUAIXUE_UPDATE_E2E_URL are required');
  const userData=await mkdtemp(join(tmpdir(),'kx-update-e2e-'));
  const launch = () => electron.launch({
    executablePath,
    args:[`--user-data-dir=${userData}`],
    env: {...process.env, KUAIXUE_UPDATE_URL:updateUrl, KUAIXUE_UPDATE_PROMPT:'0'},
  });

  try {
    const before = await launch();
    try {
      const page = await before.firstWindow();
      const demo = page.getByRole('button', {name:'使用演示学员登录'});
      if (await demo.isVisible().catch(() => false)) {
        await page.getByLabel('同意用户协议和隐私政策').check();
        await demo.click();
      }
      await expect(page.getByLabel('应用导航')).toBeVisible();
      await page.getByRole('button', {name:'设置'}).click();
      const settings = page.getByRole('dialog', {name:'设置'});
      await expect(settings).toBeVisible();
      await settings.getByRole('button', {name:'检查更新'}).click();
      await expect(settings.getByRole('button', {name:'下载更新'})).toBeVisible({timeout:60_000});
      await settings.getByRole('button', {name:'下载更新'}).click();
      await expect(settings.getByRole('button', {name:'重启安装'})).toBeVisible({timeout:15 * 60_000});
      await settings.getByRole('button', {name:'重启安装'}).click();
      await expect.poll(() => before.process().exitCode, {timeout:5 * 60_000}).not.toBeNull();
    } finally {
      await before.close().catch(() => {});
    }

    await expect.poll(() => productVersion(), {timeout:5 * 60_000}).toBe(expectedVersion+'.0');
    stopInstalledApp();
    await new Promise(resolve => setTimeout(resolve, 1200));
    const after = await launch();
    try {
      const version = await after.evaluate(async ({app}) => app.getVersion());
      expect(version).toBe(expectedVersion);
    } finally {
      await after.close().catch(() => {});
    }
  } finally {
    await rm(userData,{recursive:true,force:true});
  }
});
