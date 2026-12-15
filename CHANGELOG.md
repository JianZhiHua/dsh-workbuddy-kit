# Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与[语义化版本](https://semver.org/lang/zh-CN/)。英文摘要见每条标题下的 `en` 行。

## [1.0.0] - 2026-12-15

en: First release — account import/export, multi-account card, and two guarded upstream patches.

### 新增

- **账号导入**：吃 buddy-switch 扁平导出、插件自己的 credential、插件自己的账号文件三种形状；按 domain 判定区域，按插件自己的账号 id 去重，导入是更新而非重复；更新时保留备注与自动签到开关。导入后自动重载 `dsh-workbuddy` 那一行，避免它的内存缓存覆盖文件。
- **账号导出**：按 buddy-switch 的扁平格式写出（含 token），可在两个工具之间往返；测试覆盖 export → import 的 id 一致性。
- **插件页卡片**：登录（浏览器侧打开授权页，服务端只等结果）、按区域列出账号并切换/删除、导入、导出、补丁状态与修复、上下文余量选择。
- **模型菜单一行**：上下文余量 0/5/10% 直接切换，改完即时生效（走 provider 自己的控制动作）。
- **两个补丁**：`contextHeadroom`（声明窗口向上 0/5/10%，并暴露 `setContextWindowHeadroom` 控制动作）、`outputCap`（`max_tokens` 钳到模型上限）。
- **补丁引擎**：锚点各须出现恰好一次，全有或全无；落盘前 `node --check`；每次改写前备份 `index.js.kit-backup-<ts>`；可恢复备份；mtime+size 轮询自动重打并重载。
- **两条本地路由**：`GET /plugins/workbuddy-kit/status`、`POST /plugins/workbuddy-kit/action`，沿用 provider 的 Host/Origin 白名单 + 进程内随机 key 两道闸；status 不含 token。
- **零运行时依赖**：只用 `node:` 与同目录文件，兼容 profile 里 `link:` 安装（没有依赖树）的情形。

### 说明

- 锚点对着 `dsh-workbuddy@1.0.23`–`1.0.26` 的真实产物验证；上游改动锚点后补丁报「不匹配」并跳过，不会写坏文件。
- 旧的 `importAccounts` 补丁与控制路由 4 KiB 体积上限补丁**不再需要**：导入由本插件自己的路由完成，body 上限 512 KiB 由本插件控制。
