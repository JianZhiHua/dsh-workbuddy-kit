# Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与[语义化版本](https://semver.org/lang/zh-CN/)。英文摘要见每条标题下的 `en` 行。

## [1.1.0] - 2026-12-15

en: Third transform plus a manifest layer — the provider now loads on 0.3.x and reports what the loader actually did.

### 新增

- **`engines.dsh` 放宽**（`lib/manifest.mjs`）：当前 DSH 版本不被 provider 的声明接受时，替换每个分支的**上界**（0.x 用 `<0.(N+1).0-0`），**下界不动**；写前备份 `package.json.kit-backup-<ts>`，卡片可一键恢复。
- **bundle 层重组**：声明改完但装载行还不存在时，行级重载无从下手——改为关掉再打开整个 bundle 层（`setBundleEnabled`），兼容性检查才会重跑；行存在时走行级重组。动作返回 `mechanism` / `application` / 事后读回的 `row.phase` 与 `diagnostic`。
- **`hostContract` 补丁**（第三个 transform）：补 `dsh-llm-pi-ai` 自 0.2.3 起要求的 `requestImageBudgetCount` / `maxRequestImages` / `imageOffloadCountQuantum`。缺除数值时每图预算算成 `NaN`，历史里有图就整轮失败；1.0.25+ 已自带，届时自动显示「已应用」。
- **桌面端语法检查**：优先用 `DSH_NODE_EXECUTABLE`；桌面端 `process.execPath` 是 Electron 本体，拿它跑 `--check` 会启动应用。找不到真正的 node 就跳过检查并如实标注。
- **状态文档**：新增 `provider.manifest`（engines / runtime / satisfied / backups）与 `provider.row`（present / phase / diagnostic）；配置新增 `relaxEngines`（默认 true）。
- **watcher 同时盯清单**：重装会重写 `package.json`，与 `lib/index.js` 一起纳入 mtime+size 比对。

### 修复

- 只有清单变化、没有待打补丁时，动作仍会触发一次重载（否则放宽声明不生效）。
- 补丁应用失败不再连带丢掉已经提交的清单放宽：错误作为 `applied.error` 返回，卡片如实显示。
- `settle()` 的超时参数被误传成字符串导致 `NaN` 定时器的问题。

### 测试

- 59 个用例（+11）：清单放宽/恢复/幂等/拒绝不可判定范围、`compat` 动作在「无装载行」时走 bundle 重组、`restoreManifest` 回滚、`relaxEngines: false` 配置。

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
