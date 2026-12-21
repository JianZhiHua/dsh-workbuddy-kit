<h1 align="center">DSH WorkBuddy Kit</h1>

<p align="center">
  <em>dsh-workbuddy 的伴生插件：批量导入账号、多账号管理，并替上游守住两处已知缺陷。</em>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d" alt="MIT"></a>
  <img src="https://img.shields.io/badge/dsh-0.2.x-4f46e5" alt="DSH 0.2.x">
  <img src="https://img.shields.io/badge/runtime_dependencies-zero-brightgreen" alt="zero runtime dependencies">
</p>

<p align="center">
  <b>中文</b> · <a href="./README.md">English</a>
</p>

---

`dsh-workbuddy` 把 WorkBuddy 的模型接进 DeepSeek Harness，但它有四个缺口，日常用起来很别扭：

| 缺口 | 后果 | 本插件怎么补 |
| --- | --- | --- |
| 账号只能一个个人工扫码登录 | 手上有一批账号时，导入要重复点很多次 | 直接吃 WorkBuddy / buddy-switch 导出的 JSON，一次导入一批 |
| 插件页没有自己的配置卡 | 账号、余额、范围散落在设置页，看不见全貌 | 在 **插件页 → DSH WorkBuddy** 里加一张卡：区域、账号、切换、删除、导入、导出 |
| 声明的上下文窗口 = 真实上限 | 中文 1–1.5 字/token，DSH 按 4 字符/token 估算，压缩往往触发太晚，撞上游超限后整轮失败 | 把声明窗口向上放宽 0/5/10%，让压缩阈值落在真实容量之后：上游会回一个 pi-ai 认识的溢出错误，走正常的压缩重试，而不是直接失败 |
| 压缩请求带自己的 `max_tokens` | 模型上限不齐（`glm-5.4` 32768、`hy4std` 64000），超了上游回 `11133`，pi-ai 不认为是溢出，**不重试**，压缩必然失败 | 把 `max_tokens` / `max_completion_tokens` 钳到模型自己的上限，只降不升 |
| 上游停在 0.2.x 的声明里 | DSH 升到 0.3 后 `engines.dsh` 不匹配，Loader 跳过 provider 的**全部**行：插件看着装着、其实没跑，账号和模型一起消失，界面不解释 | 放宽 `engines.dsh`（保留上游写的下界，只抬上界）并重组该 bundle 层；随后报告装载行的真实状态（active / failed + 诊断） |
| 0.2.3 起 `dsh-llm-pi-ai` 要求新的图片预算字段 | 旧版 provider 不带 `requestImageBudgetCount`，除数是 `undefined` → 每图预算算成 `NaN`，只要历史里有一张图，**之后每一轮都失败** | 补 `requestImageBudgetCount` / `maxRequestImages` / `imageOffloadCountQuantum` 三个字段（上游 1.0.25 才修，旧版一律缺） |

## 三种接入方式

`mode` 配置项决定 provider 从哪来。装一次本插件，三种都能用：

| mode | provider 在哪 | 需要额外装什么 | 适合谁 |
| --- | --- | --- | --- |
| `vendor`（**推荐**，自足） | **本包内置**（`vendor/workbuddy-1.0.23`，MIT，已预打三处修复），由本行 `ctx.plugin()` 挂载 | 什么都不用 | 想一条命令装好、不再依赖上游的人 |
| `gateway`（**长期最省心**） | **buddy-switch 的本地网关**（默认 `http://127.0.0.1:57891/v1`） | 跑它的 Docker 镜像或桌面端，并在它那边登录账号 | 愿意多跑一个服务，换取"账号/刷新/签到/额度/上游指纹脱敏"都由活跃项目维护 |
| `companion`（默认，向后兼容） | 已安装的 `dsh-workbuddy` 包，本插件在其上打补丁 | `dsh-workbuddy` 包 | 已经在用那套补丁的人 |

选 `gateway` 的理由值得写清楚：和 WorkBuddy 打交道最难的两件事不是模型调用，而是①上游按**逐字指纹**拦内容（`code 11128`，其中就包括 DSH 自己的 `Tokens prefixed by @` 那句）②会话头三件套（`X-Conversation-ID` 等）与账号轮换。这两件 `qoder-trae-workbuddy-switch` 的 Rust 网关都实现了且**在持续维护**（`outbound/sanitize.rs` 里点名处理 DSH 指纹）。本插件因此只做 Harness 侧那点活：探测 `/v1/models`，把你选中的模型写成 `llm-pi-ai` 的 `workbuddy-gw` provider（必要时把 key 写进凭据中心），省掉手写 YAML。

`vendor` 模式下 provider **不是**独立的装载行，而是本行的子插件：状态接口会报 `vendor.state: mounted`，`provider.row.phase` 报 `mounted` 并注明"跑在 workbuddy-kit 行里"。实测（DSH 0.3.0-rc.2，停用 `dsh-workbuddy` 包后）：heartbeat 重新写出、`/plugins/dsh-workbuddy/{status,control}` 从 404 变为 401（已注册、要鉴权）。

`gateway` 模式下账号在 buddy-switch 里管理，本卡片的导入/导出会隐藏——写错存储比不写更糟。

```yaml
# 在 profile 的 cordis.patch.yml 里选模式（默认 companion）
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: vendor            # vendor | gateway | companion
    # gateway 模式用：
    # gateway:
    #   baseUrl: http://127.0.0.1:57891/v1
    #   apiKey: sk-wb-…        # 也可以只给 apiKeyEnv，由凭据中心提供
    #   apiKeyEnv: WORKBUDDY_GATEWAY_KEY
    allowedHosts: ["dsh.example.com"]   # 局域网打开 DSH Web 时
```

> 选 `companion` 时先装 `dsh-workbuddy`；选 `vendor` 什么都不用装；选 `gateway` 需要先跑起 buddy-switch。

## 安装

```sh
# 1. 先确保 provider 在
dsh plugin --profile web add github:Faide-cyber/dsh-workbuddy

# 2. 再装增强包
dsh plugin --profile web add github:JianZhiHua/dsh-workbuddy-kit
```

装完启动 `dsh web`，进 **插件 → DSH WorkBuddy**，卡片就在页面里。

也可以把仓库目录直接当本地包安装（开发时用）：在**插件**页点**添加插件**，选中本目录。

## 账号导入

卡片里的「导入登录信息」接受三种 JSON：

```jsonc
// 1. buddy-switch 等工具导出的扁平数组
[{ "uid": "u1", "nickname": "甲", "domain": "www.workbuddy.ai",
   "access_token": "…", "refresh_token": "…", "expiresAt": 1893456000000 }]

// 2. 插件自己的 credential 形状（单个对象或数组均可）
[{ "accessToken": "…", "refreshToken": "…", "expiresAtMs": 1893456000000, "uid": "u1", "domain": "www.codebuddy.cn" }]

// 3. 插件自己的账号文件（迁移 / 恢复用）
{ "version": 1, "accounts": [{ "id": "global-…", "credential": { "accessToken": "…" } }] }
```

规则：

- **区域**按 `domain` 判定：含 `codebuddy.cn`（或 `copilot.tencent.com`）→ 国内版，含 `workbuddy.ai` → 国际版。判不出来时卡片会让你手动选。
- **去重**用的是插件自己的账号 id：`<region>-<sha256(uid || "domain:accessToken")[0..20]>`。同一个账号重复导入是**更新**，不会出现两条。
- **已选中的账号保持不变**；只有原本选中的账号不在了，才落到列表第一个。
- **备注（note）和自动签到开关**在更新时保留。
- 导入后**自动重载** `dsh-workbuddy` 那一行：插件把账号列表缓存在内存里，不重载的话它下次刷新会用旧列表覆盖刚写进去的文件。可用 `autoReload: false` 关掉。

「导出」按 buddy-switch 的扁平格式写出 `workbuddy-accounts-<时间戳>.json`，可以在两个工具之间来回搬账号。**文件里是明文 token，注意存放。**

## 对 0.3+ 的兼容（companion 模式）

上游作者已经很久没更新了，所以「上游什么时候支持新版本」不能作为依赖。本插件把这一层自己接住：

1. **放宽声明**：read 当前运行的 DSH 版本，若 provider 的 `engines.dsh` 不接受它，就把**每个分支的上界**换成下一个 minor（0.x 用 `<0.N+1.0-0`，与 DSH 自己的写法一致），**下界一个字不动**——下界是上游对「我用的是哪套 API」的声明，向下放宽等于把插件塞进它从没支持过的 Harness。原文备份成 `package.json.kit-backup-<时间戳>`，卡片可一键恢复。
2. **重组 bundle 层**：声明改了还不够，装载行本来就没生成，行级重载无从下手。这时要关掉再打开整个 bundle 层（`setBundleEnabled` false → true），兼容性检查才会重跑。行存在时则走行级重组。
3. **报告真实结果**：动作返回 `mechanism`（`bundle` / `row`）、`application`，以及事后读回的装载行 `phase` 与 `diagnostic`。放宽声明**不等于**兼容——代码真用了被移除的 API 时，行会 `failed`，卡片如实显示。
4. **补齐契约字段**：0.3（其实 0.2.3 起）要求 profile 里有图片预算字段，旧版 provider 没有，见上表。

容器与桌面两种部署都按同一套逻辑跑，差别只在「谁来开授权页」：容器里没有浏览器，卡片把授权链接交给**你自己的浏览器**；桌面端本机有浏览器，链接照样能用。补丁落盘前的语法检查优先用 `DSH_NODE_EXECUTABLE`——桌面端 `process.execPath` 是 Electron 本体，拿它跑 `--check` 会把应用启动起来；找不到真正的 node 就跳过检查并如实标注，而不是假装验过。

## 打补丁的行为（companion 模式）

两个补丁改的是**已安装的** `dsh-workbuddy/lib/index.js`，因为这两个值都只在它自己的 bundle 内部构造，外部插件拿不到。

- **全有或全无**：应用前先确认补丁锚点在原文里各出现**恰好一次**；上游改动了锚点，就整块拒绝并在卡片里列出是哪一个锚点、出现了几次，绝不写半截文件。
- **先验证再落盘**：改写后的内容先写成同目录 `.mjs` 跑 `node --check`，不通过就丢弃，不动线上文件。
- **备份**：每次改写前复制一份 `lib/index.js.kit-backup-<时间戳>`；卡片上的「恢复备份」只认这种备份，不碰别的脚本留下的 `.orig-*`。
- **自动重打**：每 2.5 秒比对 `lib/index.js` 的 mtime+size，变了（比如 `pnpm install` 重装、升级插件）就等 1.5 秒去抖后重新打，然后重载那一行。用轮询而不是 `fs.watch`，是因为 pnpm 用 rename 替换文件，`watch` 会跟丢 inode。
- **版本适配**：锚点对着 `dsh-workbuddy@1.0.23`–`1.0.26` 的产物验证过（CI 会对真实产物跑一遍）。上游修好其中一处后，那个补丁会显示「已应用」或「不匹配」并自动跳过，不影响其他。`hostContract` 在 1.0.25+ 上本来就已应用。

## 配置

可以写在 profile 的 `cordis.patch.yml`：

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    autoRepair: true          # 检测到补丁缺失就自动重打（默认 true）
    autoReload: true          # 打完补丁 / 导入账号后重载 provider（默认 true）
    relaxEngines: true        # engines.dsh 不匹配时自动放宽（默认 true，每次改写前备份）
    watchIntervalMs: 2500     # 轮询间隔，500–60000
    allowedHosts: []          # 局域网打开 DSH Web 时，卡片要访问的 Host 写在这里
    # pluginDir: /data/dsh/profiles/web/node_modules/dsh-workbuddy   # 一般不用写，默认按 profile 推断
```

> 上下文余量（0/5/10%）不是本插件的配置项，它属于 provider：卡片通过 provider 自己的控制动作 `setContextWindowHeadroom` 修改，存在 provider 自己的设置文件里，改完即时生效，不需要重启。

## 诊断：装好了却什么都没发生

最常见的原因不是插件坏了，而是**版本不兼容**：`dsh-workbuddy` 的 `engines.dsh` 不接受当前 DSH 版本时，Loader 会跳过它贡献的**所有**行——bundle 看着是启用状态、文件都在，但 provider 根本没跑，插件页的状态接口直接 404，账号和模型一起消失，界面上一个字都不解释。

卡片会读 `dsh-workbuddy` 的 `engines.dsh` 和当前运行的 DSH 版本做判定，不兼容时写明「插件行没有被加载」并列出两边版本与范围。例如 `dsh-workbuddy@1.0.23`–`1.0.26` 声明的范围是 `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.3.0-0`，在 DSH `0.3.0-rc.2` 上就会被整包跳过。

处理方式只有两条，都需要你自己决定：升级到声明支持该 DSH 版本的 provider，或者给这一对版本加**版本豁免**（Plugin Manager 里操作，可能崩溃或丢数据，风险自担）。本插件的补丁状态、导入、导出都不依赖 provider 是否在跑，所以即使 provider 被跳过，你仍然能先把账号导进去。

## 界面位置

- **插件 → DSH WorkBuddy**：完整卡片（登录、账号、导入、导出、补丁状态、上下文余量）。
- **设置 → WorkBuddy 增强包**：与卡片同源的账号面——登录/登出、账号列表（版型/到期/余额/可展开的积分明细/最近到期包）、导入 JSON、导出；以及模型范围（仅免费 / 含付费）、逐模型开关、全部启用/禁用、自动签到、按区连通检测、上下文余量。上游浏览器半身不在 `vendor` 包里，这一节是本插件自己注册的（`settings.section` id `workbuddy-kit`，与 companion 模式下上游那节并存）。
- **模型选择菜单**：底部多一行「上下文余量」，三个档位点一下就生效（和「启用智能体团队协作」同一层）。

关于账号操作的两条语义（两个界面都一样）：**登录**按区域随时可点，完成的是"新增或更新该账号"，按 uid 合并、不动其他账号，所以多账号可以反复登录；**登出**会删除该区域**全部**账号（凭据文件 + 账号列表），只想移除某一个请用账号行上的「删除」。

## 安全边界

两条本地路由都过两道闸，和 provider 自己的路由一致：

1. **Host + Origin 白名单**：回环永远放行；局域网地址必须写进 `allowedHosts`。这条挡 DNS rebinding —— 恶意页面把域名解析到 127.0.0.1 时，Host 仍是它自己的域名。
2. **进程内随机 key**：改状态必须带 `x-workbuddy-kit-key`，值只在同源的 status 文档里给过卡片。回环本身不构成认证：本机任何进程都能伪造 `Host: 127.0.0.1`。

status 文档**不含任何 token**；只有带 key 的 `export` 动作会返回凭据。

## 局限

- 补丁是改上游产物，不是上游 API。上游大改这两个位置时补丁会失效（卡片会明说「不匹配」，不会静默）。
- 三个改动都只在本进程内可靠：`lib/index.js` 若被别的工具在运行时改写，下一次轮询会重新覆盖。
- 桌面端新版把 token 封进 `$wbEncrypted` 信封后无法解密；请改用插件自己的 OAuth 登录，或从 buddy-switch 导出扁平 JSON 再导入。
- `dsh-workbuddy` 自己的卡片/设置页仍然是模型范围、禁用模型、连通检测的入口，本插件不重复实现。

## 开发

```sh
node --test                       # 59 个用例，纯 node:test，零依赖
WORKBUDDY_PRISTINE=/path/to/dsh-workbuddy/lib/index.js node --test   # 对真实产物跑补丁
node --check client.js            # 浏览器半身语法
```

补丁逻辑与锚点：`lib/transforms.mjs`；引擎（校验、语法检查、备份、恢复）：`lib/patch.mjs`。

## 致谢

- [dsh-workbuddy](https://github.com/Faide-cyber/dsh-workbuddy)（MIT，Faide-cyber）—— provider 本体，本插件不改它的源码，只补两处产物。
- [qoder-trae-workbuddy-switch](https://github.com/NextAgentX/qoder-trae-workbuddy-switch)（NextAgentX）—— 账号导出格式与多账号语义参考。

## License

MIT
