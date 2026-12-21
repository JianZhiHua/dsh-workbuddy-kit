<h1 align="center">DSH WorkBuddy Kit</h1>

<p align="center">
  <em>把 WorkBuddy（国内版 / 国际版）接进 DeepSeek Harness 的自足插件：provider 内置在本包里，不再依赖 <code>dsh-workbuddy</code> 那个停更的上游包。</em>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d" alt="MIT"></a>
  <img src="https://img.shields.io/badge/dsh-0.2.x%20%7C%200.3.x-4f46e5" alt="DSH 0.2.x / 0.3.x">
  <img src="https://img.shields.io/badge/runtime_dependencies-zero-brightgreen" alt="zero runtime dependencies">
  <img src="https://img.shields.io/badge/provider-bundled-0ea5e9" alt="provider bundled">
</p>

<p align="center">
  <b>中文</b> · <a href="./README.en.md">English</a>
</p>

---

## 一句话

`dsh plugin --profile web add github:JianZhiHua/dsh-workbuddy-kit` —— **一条命令装完，不用再装 `dsh-workbuddy`**。provider（上游 1.0.27 的宿主半身，MIT）内置在 `vendor/` 里，由本插件挂载；账号、余额、模型开关、上下文余量、兼容补丁都由本插件负责。

## 为什么"完全脱离上游依赖"

上游 `dsh-workbuddy` 已长期停更，而且在 DSH 0.3 上会被 `engines.dsh` 挡住（整包不加载、界面无解释）。所以从 1.2 起，本插件把它的宿主半身**收编进自己的包**：

- 代码：`vendor/workbuddy-1.0.27/`（上游 v1.0.27 的 `lib/index.js` + `lib/host-heartbeat-*.js` + LICENSE + `VENDOR.json` 来源记录），MIT，保留署名；
- 挂载：本行用 `ctx.plugin()` 把它当子插件跑起来（一个目录不是包，装载行只能由自己的 bundle patch 贡献，所以这是正确机制）；
- 修复：随包预打三项（详见下节），不需要再跑任何补丁脚本，也不需要 `workbuddy-patch-guard`；
- 结果：`dsh-workbuddy` 包可以完全卸载/停用，本插件照常工作。

## 随包预打的三项修复

| 修复 | 为什么需要 |
| --- | --- |
| **上下文余量** `contextWindowHeadroom` | 每个模型的声明窗口向上放宽 0/5/10%（默认跟随配置）。DSH 按 4 字符/token 估算，中文会话会低估 3–5 倍，压缩触发太晚；向上放宽让压缩阈值落在真实容量之后，撞上游时是一个 pi-ai 认识的溢出错误，走正常压缩重试，而不是整轮失败。 |
| **输出钳制** `clampOutputTokens` | 压缩请求自带 `max_tokens`（默认 65536），而模型上限不齐（`glm-5.4` 32768 / `hy4std` 64000）。超了上游回 `11133`，pi-ai 不认为是溢出、**不重试**，压缩必挂。钳到模型自己的上限，只降不升。 |
| **宿主契约字段** `requestImageBudgetCount` 等 | `dsh-llm-pi-ai` 自 0.2.3 起要求图片预算字段；缺除数会把每图预算算成 `NaN`，历史里只要有一张图，之后每一轮都失败。（上游 1.0.25 已自行修复，1.0.27 自带。） |

另外，内置副本的 11128 处理（上游按逐字指纹拦内容时的改写/换行断点、会话头三件套）随上游代码一起在跑——这是"换掉上游"最容易丢、也最不该丢的能力。

## 三种接入方式

| mode | provider 在哪 | 额外依赖 | 适合谁 |
| --- | --- | --- | --- |
| `vendor`（**默认**） | 本包内置，`ctx.plugin()` 挂载 | 无 | 大多数场景：一条命令，零上游依赖 |
| `gateway` | buddy-switch 的本地网关（`127.0.0.1:57891/v1`） | 需自行运行其 Docker / 桌面端 | 想让账号池、签到、额度、上游指纹脱敏都由活跃项目维护 |
| `companion` | 已安装的 `dsh-workbuddy` 包，本插件在其上打补丁 + 放宽 `engines.dsh` | 需装 `dsh-workbuddy` | 已经在用那套补丁、暂时不想切换的人 |

切换方式（profile 的 `cordis.patch.yml`）：

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: vendor            # vendor | gateway | companion
    allowedHosts: ["dsh.example.com"]   # 局域网/反代打开 DSH Web 时
    # gateway:
    #   baseUrl: http://127.0.0.1:57891/v1
    #   apiKeyEnv: WORKBUDDY_GATEWAY_KEY
    #   apiKey: sk-wb-…
```

`gateway` 模式下账号在 buddy-switch 里管理，本插件的导入/导出会隐藏（写错存储比不写更糟）。

## 界面

三处，共用同一套账号/积分组件：

- **插件页 → DSH WorkBuddy**：完整卡片（模式、登录/登出、账号、余额与积分明细、导入/导出、补丁状态、上下文余量）。
- **设置 → WorkBuddy 增强包**：按宿主视觉规范排版的设置节——状态行、登录/登出、账号（版型/到期/余额/最近到期包）、导入、导出、**模型表**（勾选启用 · 倍率徽标 · 活动徽标 · 图片开关 · 思考能力（文字状态）· **上下文档位可点**（200K/500K/960K/1M/自动，降到低于当前值会先确认）· 最大输出/推理强度 · 每个模型可发真实小请求做测试/测速，表头可一键批量）、自动签到、按区连通检测、上下文余量。
- **输入框右侧积分胶囊**：显示当前区域余额，5 分钟刷新；两个区域都有账号时并列显示 `CN … · GL …`。
- **模型选择菜单**：底部一行「上下文余量」，三个档位点一下就生效。

两条账号语义（两个界面一致）：**登录**随时可点，按 uid **新增或更新**该账号、不影响其他账号；**登出**会删除该区域**全部**账号（凭据文件 + 列表），只想移除某一个请用账号行的「删除」。

## 账号导入 / 导出

导入接受三种 JSON（粘贴或选文件）：

1. buddy-switch 等工具导出的扁平数组：`{ access_token, refresh_token, uid, nickname, domain, expiresAt, … }`
2. 插件自己的 credential：`{ accessToken, refreshToken, expiresAtMs, uid, domain, … }`
3. 插件自己的账号文件：`{ version: 1, accounts: [{ id, credential }] }`

规则：区域按 `domain` 判定（`codebuddy.cn`/`copilot.tencent.com` → 国内，`workbuddy.ai` → 国际）；去重用 provider 自己的账号 id（`<region>-<sha256(uid)[0..20]>`），重复导入是**更新**；已选中的账号保持不变；备注与自动签到开关保留；导入后自动重载 provider（它把账号列表缓存在内存，不重载会用旧列表覆盖文件）。

导出为 buddy-switch 扁平格式，两个工具之间可以来回搬账号。**文件里是明文 token，注意存放。**

## 配置

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: vendor            # 见上
    relaxEngines: true      # companion 模式下自动放宽上游 engines.dsh
    autoRepair: true        # companion 模式下自动重打补丁
    autoReload: true        # 打完补丁 / 导入账号后重载 provider
    watchIntervalMs: 2500   # 轮询 mtime 的间隔
    allowedHosts: []        # 局域网/反代地址
    # pluginDir: …          # companion 模式下指定 dsh-workbuddy 目录
```

## 安全边界

两条本地路由（`/plugins/workbuddy-kit/{status,action}`）走两道闸，和 provider 自己的路由一致：**Host/Origin 白名单**（挡 DNS rebinding）+ **进程内随机 key**（`x-workbuddy-kit-key`，只有同源卡片拿得到）。status 文档不含 token；只有带 key 的 `export` 动作返回凭据。插件自身零运行时依赖，不联网（除你在 gateway 模式指定的网关）。

## 局限

- vendor 模式下**没有**上游的浏览器半身，所以它的签到通知、模型探测浮层等界面不在本包里（本插件用卡片 + 设置节覆盖账号、余额、模型、签到开关、连通检测）。
- `gateway` 模式尚未在真实网关上验证过（代码就绪：探测 `/v1/models` + 写入 `llm-pi-ai` 的 `workbuddy-gw`）。
- 上游若大改接口，内置副本需要跟着搬（`VENDOR.json` 里记了搬运方法）。

## 上游版本记录

| 上游 | 我们做了什么 |
| --- | --- |
| **v1.0.27**（2026-12-20） | 重新收编：重打 `contextHeadroom` + `outputCap`（`hostContract` 上游已含）；上游本版修复了积分按最近到期排序、补了 DSH 0.3.x 兼容元数据、React 19 peer、卡片里的更新检查与"恢复出厂"、JSON 账号导入。注意它的 `engines.dsh` 写的是 `>=0.3.0-rc.4`，比 0.3.0-rc.2 新——vendor 挂载路径不受这条限制。 |
| v1.0.25 | 补图片预算字段、识别加密桌面凭据、目录快照 + 24h 自动重拉 |
| v1.0.24 | `onlyReasoning` 优先，修掉"默认档位→11133" |

## 开发

```sh
node --test                                   # 72 个用例，纯 node:test，零依赖
WORKBUDDY_PRISTINE=/path/to/1.0.27/index.js node --test   # 对真实上游产物验锚点
node --check client.js
```

CI（GitHub Actions）每次 push 下载真实上游产物跑全量。

## 致谢

- [dsh-workbuddy](https://github.com/Faide-cyber/dsh-workbuddy)（MIT，Faide-cyber）——本包内置其宿主半身并预打三项修复。
- [qoder-trae-workbuddy-switch](https://github.com/NextAgentX/qoder-trae-workbuddy-switch)（NextAgentX）——账号导出格式、以及 gateway 模式所指向的本地网关（它实现了 11128 指纹脱敏与会话头三件套）。
- [dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy)（MIT，LaoDing）——本版 UI 的观感参照（宿主视觉规范、模型倍率徽标、输入框积分胶囊）。

## License

MIT，详见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。
