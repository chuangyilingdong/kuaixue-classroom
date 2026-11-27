# Kuaixue Desktop

Standalone desktop client for Kuaixue AI courses.

## Current scope

- Independent Electron + React application and Git repository.
- Local catalog API PoC and desktop UI share a single demo course seed. The client also supports a clearly labeled demo fallback when no API origin is configured.
- The default package uses a local demo learner. A separate service mode implements course publishing, version purchases, progress, and scoped workspace access through platform adapters. Production identity, wallet and runtime integration require staging verification.
- Service mode supports short-lived per-run model grants and full-project ZIP snapshots through loopback-only main-site internal APIs. Desktop restore keeps a backup of the replaced workspace.
- Existing project plan documents are retained as planning references.

## Requirements

- Node.js 22 or newer
- pnpm 11.25 or newer

## Development

```powershell
pnpm install
pnpm dev
```

## Build

```powershell
pnpm build
pnpm start
```

## Windows package

```powershell
pnpm package:win
```

正式联网 Windows 包使用 `pnpm package:win:official`，读取仓库内仅含公开地址的 `.env.official`，输出至 `release/classroom-official/`。打包会校验独立的 VibeCoding HTTPS 源，并将其写入 `app.asar` 内的 `dist/desktop-service.json` 和实际工作区代码；默认离线包仍用原命令。

The NSIS installer is written to `release/`. The current App ID (`com.kuaixue.classroom`) is a provisional, product-specific packaging identity for internal testing. Confirm the official reverse-domain identifier, signing certificate, icon, and update channel before any external distribution. The default package supports offline demo purchases. Enable service mode at build time for staging.

## Production course service

`formal-server.cjs` is the production entry point. Its required environment variables, loopback internal-origin rule, source file inventory, health checks and rollback expectations are documented in `docs/快学课堂_生产课程服务启动说明_20261123.md`.

Do not compile `KUAIXUE_INTERNAL_SECRET`, `KUAIXUE_SESSION_SECRET`, `KUAIXUE_CANVAS_BILLING_SECRET`, `KUAIXUE_WALLET_SECRET` or RunningHub credentials into the desktop package. `KUAIXUE_MAIN_SITE_ORIGIN` is the public site; loopback-only `/internal/*` calls use `KUAIXUE_INTERNAL_ORIGIN`.

## Catalog integration

`pnpm dev` starts the local API on `http://127.0.0.1:4175` alongside Vite and Electron. The API reads `data/course-catalog.demo.json`, which is sample content, not a production catalog. The client reads `GET /api/v1/catalog/courses`; see `docs/快学课堂_主站正式接口交付清单.md` for the integration contract. If a service origin is set but the request fails or returns an incompatible response, the client shows an error instead of silently showing demo courses. The development port is set to `4175` to avoid an unrelated local service already using `4174`.

To run the API by itself, use `pnpm dev:api`. `GET /healthz` is a local health check. `KUAIXUE_API_PORT` and `KUAIXUE_ALLOWED_ORIGINS` can override the local server defaults.

Run the focused adapter tests with `pnpm test`.

## P1 integration gates

1. Confirm the desktop authentication/token-exchange contract with the Chuangyi Lingdong main site.
2. Define course catalog, immutable course version, purchase, refund, and entitlement APIs in the Kuaixue service.
3. Confirm the Canvas embedding approach and course-template handoff.
4. Define VibeCoding course-run context and short-lived runtime credentials without classroom-session authorization.
5. Verify the implemented ZIP snapshot upload, download, conflict, and cross-machine restore flow against production.
6. Assign a unique app ID, product name, data directory, deep-link scheme, and update channel before packaging.

Do not use production accounts, payment endpoints, or generation billing until these contracts are reviewed and configured.

## 桌面课程配图

在 Windows 项目目录运行 `pnpm course:images`，选择课程和图片用途，使用文件选择器导入 PNG、JPEG 或 WebP。封面每次替换一张，预览图和介绍图支持多选，按传入顺序追加。该工具维护本地平台演示目录，图片随桌面构建分发。运行 `pnpm dev` 时请在导入后重启本地目录 API，发布预览版时重新构建。

首页优先展示 `bannerUrl`，缺省时使用卡片封面 `thumbnailUrl`。配图工具支持独立替换横幅、设置卡片裁切焦点 `coverFocus`（x、y 为 0 到 100）以及将一张作品图置于详情轮播首位。详情支持有序的 `galleryImages` 和 `introImages`，每项包含 `url` 和 `alt`。远端素材请提供可访问的完整 HTTPS 地址。购买次数取自 `purchaseCount`，缺失时显示「暂无统计」。收藏保存在当前设备，积分结算和账号授权仍待平台接入。

## 快学课堂课程流程

运营在创易灵动主站后台发布课程版本，编排画布素材组与框体、设置 VibeCoding 预设提示词及积分价，选择本课工作区。学员在快学客户端购课后按所购版本进入一个或两个工作区。画布与 VibeCoding 各自铺满主内容区，保存各自作品，不共用步骤清单。

`docs/本机课程验收.md` 给出桌面包体验路径。对创易灵动主站只交付 `docs/快学课堂_主站正式接口交付清单.md`。`integrations/main-site-admin/` 是主站后台挂载组件。运行 `node scripts/build-vibe-workbench.mjs <灵动客户端源码根目录>` 可使用灵动项目自身的依赖和构建配置生成课程工作台，输出到 `release/vibe-course-web/`。

默认 Windows 验收包把学院画布和灵动原版工作台放在快学窗口内。VibeCoding 的本机演示工程可编辑、预览和恢复，正式 AI 生成使用主站授权的模型网关。重新打包前，先从同一份灵动源码生成前端和本机运行服务。

```powershell
node scripts/build-vibe-workbench.mjs 'E:/灵动ai客户端'
node scripts/build-vibe-local.mjs 'E:/灵动ai客户端'
pnpm package:win:dir
```

## 稳定性、更新与发布

- 关闭主窗口时，主进程先向渲染器发起安全关闭请求；渲染器保存当前工作区并写入本机恢复草稿，再确认关闭。12 秒无响应时主进程会记录诊断并强制退出，避免无法关闭窗口。
- 未完成工作会定期写入 `%APPDATA%/KuaixueClassroom/recovery-drafts.json`。下次启动首页会显示“恢复草稿”入口。诊断日志位于 `%APPDATA%/KuaixueClassroom/diagnostics/desktop.log`，可在设置中导出。
- 自动更新默认不静默下载。发现新版本后由用户确认下载，支持 stable/beta 通道、灰度百分比、最低版本、停用开关与显式降级开关。
- 课程目录和账户信息会保留最近一次成功同步的本地快照；断网时可打开最近一次课程库和已解锁课程。
- 收藏已接入服务端 `GET/POST /api/v1/course-favorites`，首次升级会把本机收藏迁移到账号，之后跨设备同步。
- 课程发布新版本后，首次进入新版本会继承同课程上一版本已保存的画布、Vibe 工程快照和有效步骤进度；生成状态按课程跨版本幂等恢复，避免作品清空或重复扣费。
- 主界面生产构建注入严格 CSP；课程富文本在渲染端使用 DOMPurify 二次清洗。

```powershell
pnpm test
pnpm test:e2e
pnpm audit --audit-level high
pnpm verify:release-assets
pnpm verify:update-feed
```

正式发布资源由锁定的 ZCode 上游提交重新生成：

```powershell
$env:KUAIXUE_ZCODE_CLIENT_ROOT='E:/灵动ai客户端'
pnpm build:release-assets
pnpm package:win:official
```

`release-assets.lock.json` 固定上游提交和版本；资源生成后会生成 `release/release-assets-manifest.json`，包含文件清单与关键运行时哈希。CI 配置位于 `.github/workflows/ci.yml`，正式打包使用 `.github/workflows/release.yml` 的专用 Windows 发布机。

真实升级闭环通过以下门禁执行，详见 `docs/发布与更新验收.md`：

```powershell
$env:KUAIXUE_UPDATE_E2E='1'
$env:KUAIXUE_INSTALLED_EXE='C:/Program Files/快学课堂/快学课堂.exe'
$env:KUAIXUE_EXPECTED_VERSION='0.1.4'
$env:KUAIXUE_UPDATE_E2E_URL='https://staging.example/updates/kuaixue/stable'
pnpm test:e2e:update
```
