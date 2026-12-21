# Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与[语义化版本](https://semver.org/lang/zh-CN/)。英文摘要见每条标题下的 `en` 行。

## [Unreleased]

en: Fully standalone architecture (removed companion & gateway modes and upstream dependency), scoped CSS polish across all four UI surfaces, React DOM badge-style fix, and complete documentation rewrite.

### 变更（独立全量架构）

- **彻底移除 `companion` 与 `gateway` 模式及模式切换**：插件改为纯独立全量运行，安装即自动挂载内置核心，不再依赖外部 `dsh-workbuddy` 包或上游补丁链路；移除 `lib/transforms.mjs`、`lib/patch.mjs`、`lib/compat.mjs`、`lib/manifest.mjs`、`lib/gateway.mjs` 及对应测试与 CI 外部拉包步骤。
- **插件页配置卡片归属自身页面**：`plugins.bundle.config` 注册键改为 `dsh-workbuddy-kit`，卡片移除模式/兼容/补丁区块，新增核心运行状态与一键热重载；保留 `buddy-switch` JSON 批量导入导出（导入后优先在进程内热重载内置核心）。

### 修复

- **修复 7 处 React DOM 数组 `style` 缺陷**：此前多处状态/倍率/活动徽标向 React DOM 传入了 `[styles.pill, ...]` 数组样式，导致徽标在浏览器中丢失样式；现已全部改为语义化 class 渲染，并补充回归测试防止回退。
- **修复 Windows 下 `test/vendor.test.mjs` 路径解析失败**：将 `new URL('..', import.meta.url).pathname` 替换为 `fileURLToPath(new URL('..', import.meta.url))`。

### 优化

- **全面升级界面样式与交互体验**：通过 `ctx.effect` 挂载隔离在 `@layer workbuddy-kit` 中的样式表（卸载自动清理），复用宿主 `--dsw-*` 令牌与 `color-mix(in oklab, ...)` 语义浅底/边框；补齐按钮与分段控件的 `:hover:not(:disabled)` / `:active` / `:focus-visible` 反馈、危险操作视觉提示、自动签到原生滑块开关、高密度模型表可视高度（480px）与等宽数字对齐（`tabular-nums`）、细滚动条、粗指针触控高度、减弱动效与 Windows 高对比度（`forced-colors`）兼容。
- **优化插件图标**：`icon.svg` 改用 SVG `<mask>` 透明镂空徽章边缘，在亮暗主题下均无白边。
- **全面重写文档与项目介绍**：重写 `README.md`、`README.en.md`、`docs/ARCHITECTURE.md`、`NOTICE.md`，并更新 `package.json`、`locale/zh.json`、`locale/en.json`，统一独立全量产品口径。

## [1.4.2] - 2026-12-21

en: The context-tier control now really works; the thinking control stops pretending to be one.

### 修复

- **上下文档位可点**（用户圈出「这两都点不了」）：内置 provider 新增 `contextTiers` 配置与 `setModelContextTier` 动作（auto / 200k / 500k / 960k / 1m）。实测把 `hy4std` 设为 200k 后 `contextWindow` 从 1,056,000 降到 200,000，`auto` 恢复。由于这是**向下**声明，界面在降到低于当前值时会先确认——已经超过新上限的会话会在下一次请求被判溢出。
- **可关闭思考不再伪装成控件**：这个账号的 19 个国内模型全部声明 `onlyReasoning: true`（其中 16 个还 `canDisableThinking: false`），上游 1.0.24 的修复正是让 `onlyReasoning` 优先，因为发 `off` 会 400/11133、压缩直接挂。所以这一列改成文字状态（仅思考 / 不可关闭 / 可关闭但本插件不提供），不再画一个点不动的勾选框。

## [1.4.1] - 2026-12-21

en: The model table's 测试/测速 buttons now send a real request instead of calling the effort-detection probe.

### 修复

- **模型行的「测试 / 测速」点了没用**（用户反馈「你只做了样式没做点击吗」）：原先接的是 provider 的 `probe` 动作，而它只用于探测**推理档位**，对声明了档位的模型直接回 `{"state":"unavailable","reason":"model does not need detection"}`（国内模型在补 region 之前还会回 `unknown model`）。
- 内置 provider 新增 `testModel` 动作：用该区域的凭证发一次真实但极小的请求（`max_tokens: 1`），返回 `{state, ms, firstByteMs}` 或 `{state:"failed", status, reason}`；`probe` 同时支持 `region` 参数并路由到国内/国际各自的 probe service，status 也补了 `probeConsent`。
- 界面：`测试` 显示 `正常 · {ms} ms` / `失败 · {reason}`，`测速` 显示 `首字 {firstByteMs} ms · 总 {ms} ms`；批量按钮逐个发真实请求、失败继续，只有"没有凭证"才中止并提示。每次点击都会消耗少量额度，批量前有确认。

## [1.4.0] - 2026-12-21

en: Model table styled after dsh-connect-workbuddy — multipliers, promo badges, per-model image switch, probe and speed test.

### 新增

- **模型表重做**（设置节，参照用户提供的 dsh-connect-workbuddy 截图）：每行两栏——第一行 勾选启用 · 名称 · **倍率徽标**（`x0.11` / 免费）· 活动徽标（上游 `badges`）· **图片开关** · 可关闭思考（只读，标明上游是否允许）· 上下文档位（只读展示，禁用档位有说明）· 测试 / 测速；第二行灰字 `最大上下文 1M · 最大输出 128K · 推理强度: low / high / max`。
- **逐模型图片开关**：内置 provider 新增 `imagesDisabled` 配置与 `setModelImages` 控制动作——上游声明支持的模型可以单独关掉图片输入（`toPiModel` 的 `input` 会退回 `["text"]`），不影响其余模型。
- **模型探测**：`测试` 发一次真实探测请求，`测速` 额外计时；表头提供 `从 WorkBuddy 刷新`、`一键测试启用模型`、`一键测试所有模型`、`一键测速启用模型`（批量前有确认，因为每个模型都要花额度）。
- 状态文档的模型条目新增 `maxTokens` / `supportsImages` / `imagesEnabled` / `efforts` / `canDisableThinking` / `onlyReasoning`。

### 说明

- 上下文档位（200K/500K/1M）只做**只读展示**：向下声明窗口会触发 pi-ai 的静默溢出误判（本项目早前证伪过的方案），暂不提供改档。
- 内置副本因此多了一处手打补丁 `modelSurface`，已记入 `VENDOR.json`。

## [1.3.0] - 2026-12-21

en: Re-vendored upstream 1.0.27, fully dropped the dsh-workbuddy dependency, host-styled settings with model badges and a composer credits pill.

### 变更

- **重新收编上游 v1.0.27**（2026-12-20 发布）：`vendor/workbuddy-1.0.27/` 替换 1.0.23；重新打 `contextHeadroom` + `outputCap`，`hostContract` 上游已含（1.0.25 起）。上游本版修了积分行按最近到期排序、补了 DSH 0.3.x 兼容元数据与 React 19 peer、卡片新增更新检查/恢复出厂/JSON 账号导入。
- **完全脱离上游依赖**：vendor 为默认模式，`dsh-workbuddy` 包可停用或卸载；README 重写为「自足插件」口径。
- **README 语言调整**：`README.md` 改为**中文默认**，英文移到 `README.en.md`（原 `README.zh.md` 删除），包清单同步。

### 新增（UI，参照 dsh-connect-workbuddy 的观感）

- **设置节按宿主视觉规范重排**：分组容器（`--dsw-alias-bg-layer-1`、10px 圆角）、统一行高与分隔线、控件高度/禁用态对齐宿主设置页。
- **模型表加徽标**：每行显示名称 + **倍率徽标**（`x0.11` / 免费）+ 上下文（`1.1M / 1.0M`，后者为上游声明值）+ 开关；不可选模型置灰并标注。
- **输入框积分胶囊**（`conversation.input.right`，id `workbuddy-kit-credits`）：显示当前区余额，5 分钟刷新，两个区都有账号时并列 `CN … · GL …`。

## [1.2.4] - 2026-12-15

en: Sign-in is available per region even when signed in; signing out now states that it wipes every account of that region.

### 修复

- **已登录区域没有登录按钮**（用户反馈「为啥国内版只有登出 没有登录了」）：卡片此前只给"未登录"的区域渲染登录，而这个过滤是从旧卡片继承来的。查 provider 源码可确认两个动作语义完全不同——登录完成走 `store.importCredential(auth)`，按 uid **新增或更新**该账号、不影响其他账号；而 `logout(region)` 会 `records=[]` 并删除该区的 primary 与 `.accounts.json`，即**清空该区全部账号**。结果就是「想加一个账号只能先登出，而登出会删光」。现在每个区域都显示登录，已登录区域同时显示「再登录一个账号 · {区域}」与「登出」，并加一句说明登录只新增/更新该账号。

### 变更

- **登出确认量化后果**：「登出「{区域}」会删除该区全部 {count} 个账号（含导入的），不是只登出一个」，没有账号数时退化为不带数字的文案；提示只想移除单个账号时用账号行的「删除」。

## [1.2.3] - 2026-12-15

en: The current account's credits breakdown — grouped by package, expandable, with a forced refresh.

### 新增

- **积分明细**（卡片与设置节共用账号组件）：provider 的 `credits.accounts` 是逐条小包（今天这个账号是 **60 条**、合计 3839），平铺没法看，所以按 `packageName` 合并——合计 `remain/size`、取最近 `expiresAt`、按到期排序，行上显示 `余额 {total}` + `{n} 个包`；点「积分明细」展开逐组 `剩余 x/y · 日期 到期`（无到期时间的组排在最后），底部注明「共 N 个包，按包名合并」。
- **当前账号默认展开**明细并只有一个「当前」徽标；其他账号折叠，手动折叠会保持。
- **刷新积分**：按钮直接 `GET /plugins/dsh-workbuddy/status?refresh=1`（provider 用这个参数强制重拉积分），成功后原地替换整份状态文档，其他区块同步更新；失败保留旧数字并提示。provider 不可达时该按钮仍可用——这是恢复路径。

### 说明

- ≤72 小时到期提醒改为基于**合并后的组**计算，避免同一个包被拆成多条时重复告警。
- 没有 `credits` 的账号（gateway 模式、未登录区域）不渲染余额/条数/明细，不崩。

## [1.2.2] - 2026-12-15

en: The Settings section gains the account surface it was missing — sign-in, accounts, balances, import/export — and logout.

### 修复

- **设置节缺了账号面**（用户反馈：「对比 dsh-workbuddy 的设置内容少了 没有登录 导入这些」）：设置节此前只做了 provider 配置类（模型范围/开关/签到/连通/余量），账号类留在插件页卡片。现在设置节按卡片同样的顺序补回 **登录/登出 → 账号 → 导入 → 导出**，复用卡片已有的四个组件而不是另写一套，行为不会两处漂移。

### 新增

- **登出**：按区（provider `logout` 动作），带确认——它会删掉该区的凭据文件，确认文案如实说明这一点，而不是含糊说"无法使用"。
- **余额/积分**：provider 状态本来带着 `credits.total` 与每个包的 `remain/expiresAt`，此前一处都没渲染。现在账号行显示「余额 N」，并在有 remain>0 且 72 小时内到期的包时提示「{日期} 到期，剩 N」（包名放 title）。卡片与设置节共用账号组件，两边同时生效。
- 设置节在 `gateway` 模式下仍隐藏账号面（账号在 buddy-switch 里）；provider 不可达时只禁用依赖它的控件，导入/导出等写本插件存储的操作不受影响。

### 说明

- 测试仍是 72 个用例（客户端 4 个断言覆盖三处槽位、字典键对齐、组件可渲染、路由与不落盘 key）；CI 照旧拉真实 v1.0.26 产物跑全量。

## [1.2.1] - 2026-12-15

en: The Settings page gets a WorkBuddy section again — vendor mode does not ship upstream's browser half.

### 新增

- **设置节「WorkBuddy 增强包」**（`settings.section`，id `workbuddy-kit`，order 36，与上游 companion 模式的 `workbuddy-ai` 并存不冲突）：
  - 状态行：当前 mode + 每区登录态 / 账号数 / 模型范围
  - 模型范围 free/all（`setScope`）、逐模型开关（`setModelEnabled`）、全部启用/禁用（`setModelsEnabled`，按当前 scope 过滤）
  - 自动签到（`setAutoCheckin`）
  - 连通检测（`connectivity`，按区）
  - 上下文余量 0/5/10（`setContextWindowHeadroom`）
  - provider 不可达时整节降级为一句说明 + 禁用控件，只留刷新可恢复
- 每次动作后重读 provider 状态；本节的控制请求也可中断（离开页面即 abort）。

### 说明

- 为什么需要它：`vendor` 模式只搬了上游的宿主半身，浏览器半身（设置页那节、签到通知）不在本包内——一个包的 `dsh.client` 只有一个入口，本包入口是我们的卡片，所以设置节必须自己注册。
- 测试：仍是 72 个用例；客户端注册断言从两条槽位扩到三条，并钉住设置节的 id/order/locale。

## [1.2.0] - 2026-12-15

en: Self-contained by default, plus a gateway mode that hands the upstream quirks to a maintained project.

### 新增

- **三种接入方式**（`mode` 配置项）：
  - `companion`（向后兼容，默认）：沿用已安装的 `dsh-workbuddy` 包，本插件负责补丁 / 版本兼容 / 账号导入。
  - `vendor`：**把 provider 内置进本包**（`vendor/workbuddy-1.0.23`，MIT，已预打三处修复），由本行用 `ctx.plugin()` 挂载。装本插件一条命令即可，不再需要 `dsh-workbuddy`。若检测到仍有 `dsh-workbuddy` 行在跑，会拒绝挂载并在状态里说明，避免重复注册 provider 与路由。
  - `gateway`：DSH 直接指向 **buddy-switch 的本地 OpenAI 兼容网关**（默认 `http://127.0.0.1:57891/v1`）。账号轮换、token 刷新、签到、额度、以及上游的 `11128` 逐字指纹脱敏与会话头三件套都由那个项目负责——它的 `outbound/sanitize.rs` 里甚至点名处理了 DSH 自己的 `Tokens prefixed by @` 指纹。本插件只做两件事：探测 `/v1/models`，把 `workbuddy-gw` 这个 pi-ai provider 写进 `llm-pi-ai` 配置（必要时把 key 写入凭据中心），省掉手写 YAML。
- 新增模块：`lib/gateway.mjs`（探测 + provider 配置生成/写入/移除）、`lib/vendor.mjs`（内置 provider 的挂载与守卫）。
- 状态文档新增 `kit.mode`、`vendor`、`gateway` 三块；新增动作 `gatewayProbe`、`gatewayApply`（含 `remove`）。

### 说明

- `vendor` 模式不落盘、不打补丁：修复在发包时就已写进内置副本（`vendor/workbuddy-1.0.23/VENDOR.json` 记录来源、许可与三项修复）。
- 内置副本只含宿主半身；浏览器侧仍是本插件的卡片。上游 CLI 与上游客户端半身不随包分发。
- `gateway` 模式需要你自己跑 buddy-switch（Docker 或桌面端），本插件不代管账号：那条链路的账号在 buddy-switch 里。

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
