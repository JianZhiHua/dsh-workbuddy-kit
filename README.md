<p align="center">
  <img src="./icon.svg" width="64" height="64" alt="DSH WorkBuddy Kit">
</p>

<h1 align="center">DSH WorkBuddy Kit</h1>

<p align="center">
  <strong>面向 DeepSeek Harness 的 WorkBuddy（国内版 / 国际版）全功能增强与接入套件</strong><br>
  <em>内置修补版 Provider · 三种接入模式 · 多账号 JSON 导入导出 · 宿主风格高密度模型表 · 零运行时依赖</em>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/DSH-0.2.x%20%7C%200.3.x-4f46e5" alt="DSH 0.2.x | 0.3.x">
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-0f766e" alt="Node >=22.19">
  <img src="https://img.shields.io/badge/dependencies-zero-16a34a" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/bundled_provider-v1.0.27-0ea5e9" alt="Bundled Provider v1.0.27">
</p>

<p align="center">
  <b>中文</b> · <a href="./README.en.md">English</a> · <a href="./docs/ARCHITECTURE.md">架构文档</a> · <a href="./CHANGELOG.md">更新日志</a>
</p>

---

## 项目简介

**DSH WorkBuddy Kit** 是专为 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai) 打造的 WorkBuddy（国内版 `codebuddy.cn` / 国际版 `workbuddy.ai`）一体化接入与增强插件。

它无需构建步骤、**零运行时外部依赖**，可直接在 DSH 0.2.x 与 0.3.x 上运行，并一次性解决 WorkBuddy 接入 DSH 时的几类核心痛点：

- **开箱自足，兼容全版本 DSH**：内置上游 `dsh-workbuddy@1.0.27` 的宿主半身（MIT 许可，预打增强补丁），开启 `vendor` 模式后不再依赖单独安装 `dsh-workbuddy`，也不受其 `engines.dsh >=0.3.0-rc.4` 的版本门槛限制。
- **修复上游压缩与图片预算缺陷**：预置上下文余量放宽（`contextHeadroom`）、输出 `max_tokens` 钳制（`outputCap`）与图片预算契约字段（`hostContract`），同时保留上游针对 `11128` 拦截的指纹改写与会话头处理。
- **高效多账号管理与批量迁移**：支持在浏览器直接完成远程/无头服务器授权登录，支持粘贴或选择文件批量导入导出 JSON（兼容 `buddy-switch` 与原生凭据格式），自动去重并重载内存缓存。
- **宿主原生风格交互体验**：提供四处界面入口——插件配置卡片、设置页高密度模型表（倍率徽标、逐模型图片开关、可点上下文档位、真实测试/测速）、输入框积分胶囊与模型菜单上下文余量调节。

---

## 核心能力一览

| 维度 | 说明 |
| --- | --- |
| **三种接入模式** | `vendor`（推荐，内置 provider 零额外安装）/ `companion`（默认向后兼容，自动修补并放宽已有 `dsh-workbuddy`）/ `gateway`（对接 `buddy-switch` 本地 OpenAI 兼容网关） |
| **四项核心补丁与增强** | `contextHeadroom`（0/5/10% 上下文余量）、`outputCap`（`max_tokens` 向下钳制防 `11133`）、`hostContract`（0.2.3+ 图片预算字段）、`modelSurface`（逐模型图片开关、上下文档位封顶、真实测试与测速） |
| **多账号与积分视图** | 按区多账号切换/删除、可展开按包名合并的积分明细、≤72h 临期提醒、强制刷新积分、输入框实时积分胶囊 |
| **批量导入 / 导出** | 识别 `buddy-switch` 扁平数组、provider 单条 credential、provider 账号文件三种 JSON；导入后自动重载 provider 避免旧缓存回写 |
| **安全与轻量** | 零第三方运行时依赖；本地路由具备 Host/Origin 白名单 + 进程内随机密钥双闸；状态接口永不泄露明文 token |

---

## 快速开始

### 1. 安装插件

```sh
dsh plugin --profile web add github:JianZhiHua/dsh-workbuddy-kit
```

### 2. 选择接入模式（推荐 `vendor`）

在对应 profile 的 `cordis.patch.yml` 中配置 `workbuddy-kit` 行：

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: vendor # 推荐：使用本包内置的 v1.0.27 宿主半身，无需安装 dsh-workbuddy
    # allowedHosts: ["dsh.example.com"] # 通过局域网或反向代理访问 DSH Web 时填写
```

> **提示**：为了向后兼容已有安装，未显式配置 `mode` 时默认回退到 `companion` 模式。若你没有单独安装 `dsh-workbuddy`，建议直接将 `mode` 设为 `vendor`（并停用/卸载旧的 `dsh-workbuddy` 以避免路由冲突）。

### 三种接入模式对比

| 模式 | Provider 运行位置 | 额外安装 | 适用场景 |
| --- | --- | --- | --- |
| `vendor`（**推荐**） | 内置在本包 `vendor/workbuddy-1.0.27/`，通过 `ctx.plugin()` 挂载 | 无 | 绝大多数用户：零额外依赖、跨 DSH 0.2.x/0.3.x 直接可用、预置全部增强功能 |
| `companion`（默认回退） | 已安装的 `dsh-workbuddy` 包，由本插件自动打补丁并放宽 `engines.dsh` | 需安装 `dsh-workbuddy` | 已有 `dsh-workbuddy` 配置、暂时希望保留伴生修补链路的用户 |
| `gateway` | `buddy-switch` 本地网关（默认 `http://127.0.0.1:57891/v1`） | 需运行 `buddy-switch` 桌面端或 Docker | 希望账号池、自动签到、配额和上游指纹脱敏完全交由 `buddy-switch` 维护 |

`gateway` 模式示例配置：

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    mode: gateway
    gateway:
      baseUrl: http://127.0.0.1:57891/v1
      apiKeyEnv: WORKBUDDY_GATEWAY_KEY
      # apiKey: sk-wb-… # 可选，也可通过同名环境变量提供
```

> `gateway` 模式下账号完全归 `buddy-switch` 管理，本插件会自动隐藏登录与账号导入/导出面板，避免误写存储。

---

## 四处界面入口

插件在 DSH 前端注册了 4 个原生插槽，自动跟随宿主亮暗主题（`--dsw-*` 语义令牌）与中英文界面：

1. **插件页 → DSH WorkBuddy（配置卡片）**
   查看接入模式、版本兼容与装载行诊断、按区登录/登出、多账号管理与积分明细、JSON 导入/导出、补丁引擎（`companion` 模式）与上下文余量。
2. **设置 → WorkBuddy 增强包（设置节）**
   面向日常操作的一站式工作台：
   - 分区登录状态、登录/登出、账号与积分明细、导入/导出；
   - **高密度模型表**：启用勾选 · 免费/倍率徽标（如 `x0.11`）· 上游活动徽标 · **逐模型图片开关** · 思考能力状态（仅思考 / 不可关闭 / 可关闭）· **可点击上下文档位**（`200K / 500K / 960K / 1M / 自动`，向下封顶前会二次确认）· 最大输出与推理强度信息 · 单模型真实 `测试` / `测速` 与表头一键批量操作；
   - 自动签到开关、按区连通检测与上下文余量切换。
3. **对话输入框右侧 → 积分胶囊**
   展示当前选中账号的积分余额，每 5 分钟静默刷新；同时登录国内版与国际版时并列展示 `CN … · GL …`，悬停可查看账号名与最近到期积分包。
4. **模型选择菜单 → 上下文余量**
   菜单底部一键切换 `0% / 5% / 10%` 上下文余量，即时生效。

### 账号操作语义说明

- **登录 / 再登录一个账号**：随时可用，按 `uid` **新增或更新**对应账号，不会影响同区其他已保存账号；在无头服务器上也会在用户当前浏览器中打开授权页。
- **登出**：按区域执行，会清空该区域**全部**已保存账号（含导入账号）。若只想移除单个账号，请点击该账号行右侧的「删除」。

---

## 内置修复与增强

| 项目 | 作用范围 | 解决的问题 |
| --- | --- | --- |
| **上下文余量** `contextHeadroom` | `vendor` & `companion` | DSH 按 4 字符/token 估算，中文对话会低估 3–5 倍导致压缩过晚。向上放宽声明窗口 `0% / 5% / 10%` 让溢出由上游显式报错并进入 pi-ai 正常压缩重试流程，而不是整轮失败。 |
| **输出上限钳制** `outputCap` | `vendor` & `companion` | 压缩请求默认携带较高 `max_tokens`（如 65536），超过部分模型实际上限（如 `glm-5.4` 32768、`hy4std` 64000）会触发上游 `11133` 且不重试。本补丁按模型自身上限向下钳制，只降不升。 |
| **宿主契约字段** `hostContract` | `companion`（`1.0.25+` 上游已含） | 补齐 `dsh-llm-pi-ai >=0.2.3` 所需的 `requestImageBudgetCount` 等图片预算字段，避免带图历史计算每图预算时出现 `NaN` 导致后续每轮失败。 |
| **模型表与交互增强** `modelSurface` | `vendor` 内置版 | 暴露模型 `maxTokens` / `efforts` / `supportsImages` / `onlyReasoning` 等完整字段；新增逐模型图片开关（`setModelImages`）、按区真实测试与首字测速（`testModel`）以及可点上下文档位封顶（`setModelContextTier`）。 |

此外，内置副本完整保留了上游的 `11128` 指纹改写/换行断点与会话头三件套逻辑。

---

## 账号导入与导出

支持粘贴文本或选择 `.json` 文件，自动识别以下三种结构：

1. **`buddy-switch` 扁平格式**（数组或单对象）：`{ access_token, refresh_token, uid, nickname, domain, expiresAt, … }`
2. **Provider 原生凭据**：`{ accessToken, refreshToken, expiresAtMs, uid, domain, … }`
3. **Provider 账号列表文件**：`{ version: 1, accounts: [{ id, credential }] }`

**合并规则**：
- **区域识别**：根据 `domain` 自动判定（`codebuddy.cn` / `copilot.tencent.com` → 国内版，`workbuddy.ai` → 国际版），无域名时可手动指定区域；
- **幂等去重**：使用与 provider 一致的账号 ID（`<region>-<sha256(uid)[0..20]>`），重复导入为原地更新，保留当前选中项、备注与自动签到设置；
- **内存同步**：写入磁盘后自动重载 provider，防止其内存中的旧列表在下一次刷新时覆盖新导入的账号。

导出采用 `buddy-switch` 扁平 JSON 格式，便于双向迁移。**注意：导出文件包含明文 token，请妥善保管，切勿上传到公开仓库。**

---

## 配置参考

所有配置项位于 profile 的 `cordis.patch.yml` 中 `workbuddy-kit` 行的 `config` 字段下：

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `mode` | `'vendor' \| 'companion' \| 'gateway'` | `'companion'` | 接入模式；新装零依赖用户推荐设为 `'vendor'` |
| `allowedHosts` | `string[]` | `[]` | 局域网或反代访问 DSH Web 时需放行的额外 `Host` 名 |
| `relaxEngines` | `boolean` | `true` | `companion` 模式下自动放宽不满足当前 DSH 版本的 `engines.dsh` 上界（写前自动备份） |
| `autoRepair` | `boolean` | `true` | `companion` 模式下检测到上游文件变更时自动重打补丁 |
| `autoReload` | `boolean` | `true` | 补丁应用或账号导入后自动重载 provider 行 / bundle 层 |
| `watchIntervalMs` | `number` | `2500` | 轮询监听上游入口文件与 `package.json` 变更的间隔（范围 `500–60000` ms） |
| `bodyLimitBytes` | `number` | `524288` | 本地 action 接口单次请求体大小上限（范围 `64 KiB–4 MiB`） |
| `pluginDir` | `string` | `''` | `companion` 模式下手动指定 `dsh-workbuddy` 目录路径 |
| `dshHome` | `string` | `''` | 手动指定 `$DSH_HOME` 目录路径（留空自动解析） |
| `provider` | `object` | `{}` | `vendor` 模式下透传给内置 provider 的配置对象 |
| `gateway.baseUrl` | `string` | `'http://127.0.0.1:57891/v1'` | `gateway` 模式下本地网关地址 |
| `gateway.apiKeyEnv` | `string` | `'WORKBUDDY_GATEWAY_KEY'` | `gateway` 模式下读取网关密钥的环境变量名 |
| `gateway.apiKey` | `string` | `''` | `gateway` 模式下直接配置的网关密钥（可选） |

---

## 安全边界

- **双闸校验**：两条本地路由（`GET /plugins/workbuddy-kit/status`、`POST /plugins/workbuddy-kit/action`）统一经过 **Host / Origin 白名单**（防 DNS rebinding）与**进程内随机控制密钥**（`x-workbuddy-kit-key`，仅同源页面读取、永不持久化到 `localStorage`/`sessionStorage`）。
- **最小凭据暴露**：状态接口只返回脱敏摘要（不含任何 token）；仅带有效密钥的 `export` 动作会返回明文凭据。
- **零外部联网**：本插件自身零运行时依赖，除 `gateway` 模式下访问你显式配置的网关地址外，不发起任何对外网络请求。

---

## 上游版本追踪与已知局限

### 内置上游记录

| 上游版本 | 收编与变更说明 |
| --- | --- |
| **v1.0.27**（2026-12-20） | 当前内置版本（`vendor/workbuddy-1.0.27/`）：预打 `contextHeadroom` + `outputCap` + `modelSurface`（`hostContract` 已由上游内置）。上游本版修复积分按最近到期排序，新增 DSH 0.3.x 元数据、React 19 peer、更新检查与恢复出厂等能力。其声明的 `engines.dsh >=0.3.0-rc.4` 不会限制本包 `vendor` 挂载路径。 |
| v1.0.25 | 上游补齐图片预算契约字段、加密桌面凭据识别、目录快照与 24h 自动刷新。 |
| v1.0.24 | 上游确立 `onlyReasoning` 优先级，修复默认推理档位触发 `11133` 的问题。 |

### 已知局限

- `vendor` 模式仅内置上游的**宿主半身**，不包含上游浏览器侧（如其自带签到通知浮层或 CLI）；核心设置与模型管理均由本包的卡片与设置节承接。
- `gateway` 模式已完成 `/v1/models` 探测与 `llm-pi-ai` 配置写入逻辑并覆盖单元测试，但尚未在完整实机 `buddy-switch` 网关环境下做端到端回归。
- 若上游 `dsh-workbuddy` 后续重构内部结构，内置副本需随之上游同步迁移（迁移步骤记录在 [`vendor/workbuddy-1.0.27/VENDOR.json`](./vendor/workbuddy-1.0.27/VENDOR.json)）。

---

## 开发与测试

本项目无构建步骤，直接使用 Node.js 内置测试运行器（`node:test`）：

```sh
# 运行全部单元测试与客户端沙箱检查
npm test

# 语法检查 + 测试
npm run check
node --check client.js

# 对着真实未修补的上游 dsh-workbuddy/lib/index.js 验证补丁锚点
WORKBUDDY_PRISTINE=/path/to/dsh-workbuddy/lib/index.js npm test
```

更多模块职责、请求数据流与故障策略请参阅 [架构文档 (docs/ARCHITECTURE.md)](./docs/ARCHITECTURE.md)。

---

## 致谢

- [dsh-workbuddy](https://github.com/Faide-cyber/dsh-workbuddy)（MIT，Faide-cyber）—— 本包内置其宿主半身并基于其账号文档协议与控制接口扩展。
- [qoder-trae-workbuddy-switch](https://github.com/NextAgentX/qoder-trae-workbuddy-switch)（NextAgentX）—— 提供跨工具账号导出格式规范与 `gateway` 模式所对接的本地网关能力。
- [dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy)（MIT，LaoDing）—— 本包设置页宿主视觉规范、模型倍率徽标与输入框积分胶囊的观感参照。

## License

MIT — 详见 [LICENSE](./LICENSE) 与第三方声明 [NOTICE.md](./NOTICE.md)。
