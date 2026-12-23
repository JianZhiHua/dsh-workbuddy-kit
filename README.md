<p align="center">
  <img src="./icon.svg" width="64" height="64" alt="DSH WorkBuddy Kit">
</p>

<h1 align="center">DSH WorkBuddy Kit</h1>

<p align="center">
  <strong>面向 DeepSeek Harness 的独立全量 WorkBuddy（国内版 / 国际版）插件</strong><br>
  <em>一条命令即装即用 · 无上游依赖 · 兼容 buddy-switch JSON 导入导出 · 宿主风格高密度模型表 · 零运行时依赖</em>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/DSH-0.2.x%20%7C%200.3.x-4f46e5" alt="DSH 0.2.x | 0.3.x">
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-0f766e" alt="Node >=22.19">
  <img src="https://img.shields.io/badge/dependencies-zero-16a34a" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/standalone-all--in--one-0ea5e9" alt="Standalone All-in-One">
</p>

<p align="center">
  <b>中文</b> · <a href="./README.en.md">English</a> · <a href="./docs/ARCHITECTURE.md">架构文档</a> · <a href="./CHANGELOG.md">更新日志</a>
</p>

---

## 项目简介

**DSH WorkBuddy Kit** 是专为 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai) 打造的 **WorkBuddy（国内版 `codebuddy.cn` / 国际版 `workbuddy.ai`）独立全量接入插件**。

它无需构建步骤、**零运行时依赖、不依赖任何外部上游插件包**，安装后直接启动全量内置核心，原生适配 DSH 0.2.x 与 0.3.x，提供从账号迁移到日常模型调优的完整体验：

- **全量内置，装完即用**：不区分模式、无需额外安装其他 WorkBuddy 插件，一条命令装完直接提供完整模型与对话能力。
- **内置压缩与稳定性增强**：默认集成上下文余量放宽（`0% / 5% / 10%`）、输出 `max_tokens` 按模型上限向下钳制（防 `11133` 压缩失败）、图片预算契约字段以及 `11128` 指纹改写与会话头处理。
- **多账号与 `buddy-switch` JSON 导入导出**：支持在浏览器直接完成授权登录（无头服务器同样可用），并直接支持粘贴或选择 **`buddy-switch` 导出的 JSON** 批量导入与导出，按 `uid` 自动去重并即时重载生效。
- **四处宿主原生风格界面**：涵盖插件配置卡片、设置页高密度模型表（倍率徽标、逐模型图片开关、可点上下文档位、单模型真实测试/测速与批量操作）、输入框右侧积分胶囊、模型菜单上下文余量控制。

---

## 核心能力一览

| 维度 | 说明 |
| --- | --- |
| **独立全量运行** | 内置完整 WorkBuddy 核心，无模式切换、无外部插件依赖、零第三方运行时依赖 |
| **多账号与积分视图** | 按区多账号登录/切换/删除、可展开按包名合并的积分明细、≤72h 临期提醒、强制刷新积分、输入框实时积分胶囊 |
| **JSON 批量导入 / 导出** | 直接兼容 `buddy-switch` 扁平 JSON 数组/对象（同时兼容原生 credential 与账号列表文件），导入后自动重载内存缓存 |
| **高密度模型表** | 启用勾选、免费/倍率徽标（如 `x0.11`）、活动徽标、逐模型图片开关、思考能力状态、可点击上下文档位（`200K / 500K / 960K / 1M / 自动`）、真实单请求测试与首字测速 |
| **上下文与输出稳定性** | `0% / 5% / 10%` 上下文余量调节、输出 `max_tokens` 向下钳制、自动签到与按区连通检测 |
| **安全边界** | 本地接口具备 Host/Origin 白名单 + 进程内随机密钥双闸校验；状态接口永不返回明文 token |

---

## 快速开始

### 1. 安装插件

```sh
# 方式一（推荐，不依赖 git）：
dsh plugin --profile web add https://codeload.github.com/JianZhiHua/dsh-workbuddy-kit/tar.gz/refs/heads/main

# 锁定某个提交（把 <commit> 换成完整 sha，例：cafda8416bfa697a44380f11257b081165aafe1a）：
dsh plugin --profile web add https://codeload.github.com/JianZhiHua/dsh-workbuddy-kit/tar.gz/<commit>

# 方式二（需要本机有 git）：github: 简写等价于 git clone，没装 git 会直接失败。
```

安装完成后插件会自动注册并启动内置核心，无需额外配置模式。

> 为什么不用 `github:JianZhiHua/dsh-workbuddy-kit`：那是 pnpm 的 git 简写，要求本机有 `git` 可执行文件（Windows 上很常见没装，报 `'git' 不是内部或外部命令` 或 `Failed to resolve git dependency`）。上面两条 tarball URL 走 HTTPS 直接下载源码包，不需要 git，也不需要构建脚本。
>
> 还没有发布到 npm（`dsh-workbuddy-kit` 在 npm 上未被占用），所以不能只写包名。

> 如果此前机器上曾安装过旧版 `dsh-workbuddy`，请先将其停用或卸载，以免重复注册相同路由。

### 2. 可选配置（局域网 / 反向代理访问）

默认情况下仅允许本机回环地址访问插件接口。若通过局域网或反向代理打开 DSH Web，可在 profile 的 `cordis.patch.yml` 中配置 `allowedHosts`：

```yaml
- id: workbuddy-kit
  name: dsh-workbuddy-kit
  config:
    allowedHosts: ["dsh.example.com"]
```

---

## 四处界面入口

插件在 DSH 前端注册了 4 个原生插槽，自动跟随宿主亮暗主题（`--dsw-*` 语义令牌）与中英文语言设置：

1. **插件页 → DSH WorkBuddy Kit（配置卡片）**
   查看内置核心运行状态与手动重载、按区登录/登出、多账号切换/删除与可展开积分明细、`buddy-switch` JSON 导入/导出、上下文余量调节。
2. **设置 → WorkBuddy 增强包（设置节）**
   日常操作一站式工作台：
   - 分区登录状态、登录/登出、账号与积分明细、导入/导出；
   - **高密度模型表**：启用勾选 · 免费/倍率徽标 · 活动徽标 · **逐模型图片开关** · 思考能力状态（仅思考 / 不可关闭 / 可关闭）· **可点击上下文档位**（`200K / 500K / 960K / 1M / 自动`，向下封顶前二次确认）· 最大输出与推理强度信息 · 单模型真实 `测试` / `测速` 与表头一键批量操作；
   - 自动签到开关、按区连通检测、上下文余量切换。
3. **对话输入框右侧 → 积分胶囊**
   显示当前选中账号的积分余额，每 5 分钟静默刷新；同时登录国内版与国际版时并列展示 `CN … · GL …`，悬停查看账号名与最近到期积分包。
4. **模型选择菜单 → 上下文余量**
   在模型下拉菜单底部一键切换 `0% / 5% / 10%` 上下文余量，即时生效。

### 账号操作语义

- **登录 / 再登录一个账号**：随时可点，按 `uid` **新增或更新**该账号，不影响同区其他账号；授权页在用户当前浏览器中打开，无头服务器同样可用。
- **登出**：按区域执行，会清空该区域**全部**已保存账号（含导入账号）。若只需移除单个账号，请点击该账号行右侧的「删除」。

---

## 账号导入与导出（兼容 `buddy-switch`）

支持直接粘贴文本或选择 `.json` 文件，自动识别以下格式：

1. **`buddy-switch` 扁平 JSON**（数组或单对象）：`{ access_token, refresh_token, uid, nickname, domain, expiresAt, … }`
2. **原生凭据对象**：`{ accessToken, refreshToken, expiresAtMs, uid, domain, … }`
3. **原生账号列表文件**：`{ version: 1, accounts: [{ id, credential }] }`

**合并规则**：
- **自动识别区域**：根据 `domain` 自动归类（`codebuddy.cn` / `copilot.tencent.com` → 国内版，`workbuddy.ai` → 国际版），缺少域名时可手动选择国内版或国际版；
- **幂等去重**：按 `<region>-<sha256(uid)[0..20]>` 生成稳定账号 ID，重复导入原地更新并保留当前选中项、备注与签到状态；
- **自动热重载**：写入磁盘后自动重载内置核心，使新账号立即在内存中生效，避免旧缓存回写覆盖。

导出采用与 `buddy-switch` 兼容的扁平 JSON 格式，方便在工具间双向迁移。**注意：导出文件包含明文 token，请妥善保管。**

---

## 内置增强特性说明

| 能力 | 解决的问题 |
| --- | --- |
| **上下文余量**（`0% / 5% / 10%`） | DSH 按 4 字符/token 估算，中文对话容易低估导致压缩触发过晚。适当向上声明余量可让溢出走正常的压缩重试流程，避免整轮请求直接失败。 |
| **输出上限钳制**（`max_tokens`） | 压缩请求默认携带较高 `max_tokens`，超过部分模型上限（如 `glm-5.4` 32768、`hy4std` 64000）会触发 `11133` 且不重试。本插件按各模型真实上限向下钳制，只降不升。 |
| **逐模型图片开关** | 对声明支持多模态的模型可单独关闭图片输入，不影响其他模型使用。 |
| **可点击上下文档位** | 支持按模型手动封顶上下文至 `200K / 500K / 960K / 1M` 或恢复 `自动`（向下封顶前会弹窗确认）。 |
| **真实测试与测速** | 每个模型发送极小真实请求（`max_tokens: 1`），返回真实连通结果、首字延迟与总耗时。 |

---

## 配置参考

所有配置均为可选项，位于 profile 的 `cordis.patch.yml` 中 `workbuddy-kit` 行的 `config` 下：

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `allowedHosts` | `string[]` | `[]` | 局域网或反向代理访问 DSH Web 时放行的额外 `Host` 名 |
| `autoReload` | `boolean` | `true` | 导入账号后自动重载内置核心以同步内存账号列表 |
| `bodyLimitBytes` | `number` | `524288` | 本地 action 接口单次请求体大小上限（范围 `64 KiB–4 MiB`） |
| `dshHome` | `string` | `''` | 手动指定 `$DSH_HOME` 目录路径（留空自动解析） |
| `provider` | `object` | `{}` | 透传给内置核心的附加配置对象 |

---

## 安全边界

- **双闸校验**：两条本地路由（`GET /plugins/workbuddy-kit/status`、`POST /plugins/workbuddy-kit/action`）统一经过 **Host / Origin 白名单**（防 DNS rebinding）与**进程内随机控制密钥**（`x-workbuddy-kit-key`，仅驻留组件内存、永不写入 `localStorage` / `sessionStorage`）。
- **最小凭据暴露**：状态接口只返回脱敏摘要，绝不包含明文 token；仅带有效密钥的 `export` 请求返回凭据。
- **零外部依赖**：不引入任何第三方 npm 运行时依赖，全部逻辑基于 Node.js 标准库与同仓代码。

---

## 开发与测试

无构建步骤，直接使用 Node.js 内置测试运行器（`node:test`）：

```sh
# 语法检查 + 全部测试
npm run check
node --check client.js
```

模块划分、请求数据流与前端插槽设计详见 [架构文档 (docs/ARCHITECTURE.md)](./docs/ARCHITECTURE.md)。

---

## 致谢与许可

- 本项目采用 MIT 许可，详见 [LICENSE](./LICENSE) 与第三方归属说明 [NOTICE.md](./NOTICE.md)。
- 账号 JSON 导出/导入格式兼容 [qoder-trae-workbuddy-switch](https://github.com/NextAgentX/qoder-trae-workbuddy-switch)；设置页宿主风格与模型表交互参照 [dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy)。
