# 快学课堂 Vibe 任务持久化 0.1.5 发布回执

2026-12-03 19:50（北京时间）

## 发布内容

- 修复退出 VibeCoding 课堂后重新进入，任务列表变为“暂无任务”的问题。
- 本机任务索引只在会话数据协议明确不兼容时隔离，不再因为应用升级或 runtime 文件变化整体清空。
- 在线宿主任务 profile 使用持久目录，避免容器重建后任务索引丢失。
- 课程服务候选包纳入宿主 provision 脚本，便于后续宿主侧升级。
- 版本号升级至 `0.1.5`。

## 源码

```text
commit: faf6bdd
message: fix: preserve Vibe tasks across runtime updates
branch: codex/kuaixue-multicategory-20261126
```

## 验证结果

```text
pnpm test: 183 passed / 0 failed
pnpm test:e2e: 1 passed / 1 skipped（更新 E2E 需安装版专用环境）
pnpm audit --audit-level high: No known vulnerabilities found
pnpm audit:electron: all checks passed
pnpm verify:release-assets: passed
pnpm verify:update-feed: SHA-512 verified
```

新增回归覆盖：

- runtime 文件变化但会话协议不变时，任务索引和任务行保留。
- 只有显式协议升级或旧 profile 无标记时才隔离任务索引。
- 在线宿主 `/home/node` 使用持久目录，并兼容旧 tmpfs 容器迁移路径。

## Windows 稳定版

安装包：

```text
https://aicyld.com.cn/updates/kuaixue/stable/Kuaixue-0.1.5-x64.exe
size: 189438948
SHA-256: 8dc564c23223dd62aa1b24639babbd50c4938bbc2369ba6ccad357d363ff6523
```

更新清单：

```text
https://aicyld.com.cn/updates/kuaixue/stable/latest.yml
version: 0.1.5
sha512: LablghR9aggfBzs4DknyUosktv8me9BzhHeahPrpFNvNCKy/trmarmeOfQxHdVVoeD7hhXEfwsnBBwKQThn7oA==
```

版本归档：

```text
/srv/aicyld/admin-prod/public-updates/kuaixue/0.1.5-vibe-task-persistence-20261203/
```

本地产物归档：

```text
E:\快学课堂\release-artifacts\kuaixue-client-vibe-task-persistence-0.1.5-20261203
```

`downloads.json` 已切换到 `0.1.5`，stable `latest.yml` 已切换，旧 `0.1.4` 安装包和
`latest.yml.before-0.1.5` 保留用于回滚。

## 课程服务候选包

```text
E:\快学课堂\release-artifacts\kuaixue-service-vibe-task-persistence-20261203\kuaixue-service-release.tar.gz
SHA-256: 38e67f562fef0008b170383cc6b75395d434313dfbd91f881a33933f2000ed49
```

本次桌面修复不要求重启现有课程服务。生产宿主当前 `kx-vibe-*` 容器已将
`/home/node` 挂载到对应 `profile` 目录；本次候选包确保后续重新 provision 时继续使用持久目录。

## 回滚

```text
/srv/aicyld/admin-prod/public-updates/kuaixue/stable/latest.yml.before-0.1.5
/srv/aicyld/admin-prod/public-updates/kuaixue/downloads.json.before-0.1.5
```

回滚时恢复上述两个文件，并保留已上传的 `0.1.5` 文件作为审计记录。

## 已知边界

- `0.1.5` 之前已经移入 `legacy-task-index` 的旧会话不会自动恢复，避免重新触发旧协议内容错误。
- 从 `0.1.5` 起，正常退出重进、后续应用升级及宿主容器重建应保留任务列表。
- 安装包仍未签名，可能触发 SmartScreen 或企业策略提示。
