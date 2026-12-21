/**
 * Browser half of the standalone WorkBuddy Kit bundle.
 *
 * Registers four native DSH slots with a single scoped CSS layer (`@layer workbuddy-kit`):
 *
 * 1. `plugins.bundle.config` (`key: 'dsh-workbuddy-kit'`) — configuration card
 *    on this plugin's own Plugins page (bundled provider status, sign-in/out,
 *    multi-account list & credit breakdowns, `buddy-switch` JSON import/export,
 *    and context-window headroom).
 * 2. `settings.section` (`id: 'workbuddy-kit'`) — host-styled Settings page with
 *    accounts, dense model table (multipliers, promo badges, per-model image
 *    switches, thinking state, clickable context tiers, real test/speed probes),
 *    auto check-in switch, connectivity checks, and headroom control.
 * 3. `conversation.input.right` (`id: 'workbuddy-kit-credits'`) — composer balance pill.
 * 4. `conversation.input.model.options` (`id: 'workbuddy-kit-headroom'`) — quick
 *    headroom selector inside the model menu.
 *
 * Everything visible goes through the `workbuddy-kit` dictionary; every request
 * is abortable; per-process control keys live only in component state.
 */
window.__ModuleLoader__.load({
  id: 'dsh-workbuddy-kit',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** Dictionary namespace owned by this plugin. */
    const NS = 'workbuddy-kit';
    /** Bundle whose page hosts the card. */
    const PACKAGE_NAME = 'dsh-workbuddy-kit';
    /** This kit's status route (read-only, Host/Origin fenced). */
    const KIT_STATUS_PATH = '/plugins/workbuddy-kit/status';
    /** This kit's action route; every call needs the per-process key. */
    const KIT_ACTION_PATH = '/plugins/workbuddy-kit/action';
    /** Header carrying this kit's control key. */
    const KIT_KEY_HEADER = 'x-workbuddy-kit-key';
    /** The bundled provider's read route (sign-in state, accounts, model catalog). */
    const PROVIDER_STATUS_PATH = '/plugins/dsh-workbuddy/status';
    /** The bundled provider's control route; sign-in and model actions go here. */
    const PROVIDER_CONTROL_PATH = '/plugins/dsh-workbuddy/control';
    /** Header carrying the provider's control key. */
    const PROVIDER_KEY_HEADER = 'x-workbuddy-control-key';
    /** Login completion poll interval; the Host polls upstream itself. */
    const LOGIN_POLL_MS = 3000;
    /**
     * Accounts per import request. One credential is two JWTs (~3.4 KB), so a
     * 200-account export would exceed the route's 512 KB body cap in one shot;
     * eight keeps every body small and still finishes a large export quickly.
     */
    const IMPORT_BATCH = 8;
    /** The downward context caps the provider's `setModelContextTier` accepts. */
    const MODEL_CONTEXT_TIERS = [
      { value: '200k', tokens: 200000 },
      { value: '500k', tokens: 500000 },
      { value: '960k', tokens: 960000 },
      { value: '1m', tokens: 1000000 }
    ];
    /** The headroom tiers supported by the bundled provider, as strings. */
    const HEADROOM_TIERS = ['0', '5', '10'];
    /** How often the composer credit pill re-reads the provider status. */
    const CREDITS_POLL_MS = 5 * 60 * 1000;
    /** A balance package running out within this window earns one warning line. */
    const CREDIT_WARNING_MS = 72 * 60 * 60 * 1000;
    /**
     * How long a model-menu read stays usable. The row mounts whenever the model
     * menu opens, so this cache turns repeated opens into zero requests while
     * still picking up a change made in the card within half a minute.
     */
    const MENU_CACHE_MS = 30000;

    /** Simplified Chinese copy. */
    const zh = {
      title: 'WorkBuddy 增强包',
      subtitle: '账号与模型管理',
      kitVersion: 'v{version}',
      providerVersion: '内置核心 v{version}',
      refresh: '刷新',
      retry: '重试',
      loading: '正在读取状态…',
      summaryLine: 'v{version} · {accounts} 个账号',
      summaryUnavailable: '状态不可用',
      summaryLoading: '读取中…',
      failed: '状态接口返回 HTTP {status}',
      network: '读取失败：{message}',
      regionGlobal: '国际版',
      regionCn: '国内版',
      regionOther: '区域 {region}',
      providerTitle: '运行状态',
      providerLoading: '正在读取 WorkBuddy 运行状态…',
      providerUnavailable: '读不到 WorkBuddy 服务状态（内置核心可能未就绪或正在重载）。',
      providerReload: '重载核心',
      providerReloadBusy: '正在重载…',
      providerReloadOk: 'WorkBuddy 核心已重载。',
      providerReloadFailed: '重载失败：{message}',
      vendorIdle: '未挂载',
      vendorMounted: '运行中',
      vendorSkipped: '已跳过',
      vendorFailed: '启动失败',
      vendorAt: '启动时间 {at}',
      settingsNav: 'WorkBuddy 增强包',
      settingsTitle: 'WorkBuddy 设置',
      settingsStateTitle: '状态',
      settingsUnavailable: '读不到 WorkBuddy 服务状态，依赖它的控件暂时不可用。',
      settingsUnavailableVendor: '内置核心当前状态为「{state}」，相关控件暂不可用。',
      modelsTitle: '模型',
      modelsEnabledCount: '已启用 {count} 个',
      modelRefresh: '刷新模型目录',
      modelRefreshBusy: '刷新中…',
      modelTestEnabled: '一键测试启用模型',
      modelTestAll: '一键测试所有模型',
      modelSpeedEnabled: '一键测速启用模型',
      modelBulkConfirm: '每个模型都会发一次真实请求并消耗少量额度。确定继续吗？',
      modelTest: '测试',
      modelSpeed: '测速',
      modelProbing: '测试中…',
      modelOk: '正常',
      modelTestOk: '正常 · {ms} ms',
      modelTestFailed: '失败 · {reason}',
      modelSpeedResult: '首字 {firstByteMs} ms · 总 {ms} ms',
      modelNoCredentialNotice: '当前区域没有可用凭证：{message}',
      modelMaxContext: '最大上下文 {window}',
      modelMaxOutput: '最大输出 {tokens}',
      modelEfforts: '推理强度: {list}',
      modelImages: '图片',
      modelImagesUnsupported: '该模型不支持图片输入。',
      modelThinkingLocked: '该模型不可关闭思考',
      modelOnlyReasoning: '仅思考',
      modelOnlyReasoningNote: '该模型仅支持思考模式',
      modelThinkingLockedWord: '不可关闭',
      modelThinkingOffered: '可关闭（本插件不提供）',
      modelThinkingOfferedTitle: '直接发送 off 会触发 11133 错误，因此不提供关闭开关。',
      modelThinkingAvailable: '可关闭',
      modelContextTierLabel: '上下文档位',
      modelContextTierHint: '档位用于向下封顶；自动表示跟随模型默认窗口并叠加「上下文余量」。',
      modelContextAria: '上下文 {window}',
      modelTierAuto: '自动',
      modelTierConfirm: '把「{model}」的上下文封顶到 {window}：已经超过这个长度的会话会在下一次请求时被判为溢出。确定吗？',
      settingsScopeAria: '{region} 模型范围：{scope}',
      settingsFree: '免费',
      settingsAll: '全部',
      settingsEnableAll: '全部启用',
      settingsDisableAll: '全部禁用',
      settingsModelsHint: '读不到模型列表。',
      settingsNoModels: '这个区域没有可显示的模型。',
      settingsCheckinTitle: '自动签到',
      settingsCheckinUnsupported: '这个区域不支持自动签到。',
      settingsConnectTitle: '连通检测',
      settingsConnect: '检测',
      settingsConnectBusy: '检测中…',
      settingsConnectOk: '连通正常。',
      settingsConnectFailed: '检测失败：{message}',
      settingsLatency: '延迟 {ms} ms',
      settingsHeadroomUnavailable: '当前未暴露上下文余量档位。',
      settingsModelAria: '模型 {model}',
      settingsFooter: '账号导入 / 导出与运行状态也可在「插件 → DSH WorkBuddy Kit」卡片中管理。',
      settingsActionFailed: '操作失败：{message}',
      modelRate: '倍率 {rate}',
      modelRateUnknown: '倍率 —',
      modelNotSelectable: '不可选',
      modelNotSelectableHint: '当前账号不提供这个模型。',
      creditRegionCn: 'CN',
      creditRegionGlobal: 'GL',
      creditsPillTitle: '{name}（{detail}）',
      creditsPillDetail: '{name} {date} 到期',
      logout: '登出',
      logoutConfirm: '登出「{region}」会删除该区全部 {count} 个账号（含导入的），不是只登出一个。确定吗？',
      logoutConfirmNoCount: '登出「{region}」会删除该区保存的全部账号（含导入的），不是只登出一个。确定吗？',
      logoutFailed: '登出失败：{message}',
      logoutHint: '登出按区域进行，会清空该区全部账号（含导入的）；只想移除一个账号，请点该行的「删除」。',
      accountCredits: '余额 {total}',
      accountExpiring: '{date} 到期，剩 {remain}',
      accountPackageTitle: '{name}：剩 {remain} / {size}',
      accountPackageCount: '{count} 个包',
      accountBreakdown: '积分明细',
      accountGroupLine: '{name} · 剩余 {remain}/{size}',
      accountGroupExpiry: '{name} · 剩余 {remain}/{size} · {date} 到期',
      accountFoldNote: '共 {raw} 个包，按包名合并',
      creditsRefresh: '刷新积分',
      creditsRefreshing: '正在刷新…',
      creditsRefreshFailed: '刷新积分失败：{message}',
      signedIn: '已登录',
      signedOut: '未登录',
      accountsCount: '账号 {count} 个',
      scopeFree: '仅免费模型',
      scopeAll: '含付费模型',
      scopeUnknown: '模型范围未知',
      checkin: '自动签到',
      on: '开',
      off: '关',
      loginTitle: '账号登录',
      loginHint:
        '点击下方按钮会在你的浏览器中打开授权页（无头服务器也可直接使用），服务端自动等待授权完成。',
      loginGlobal: '登录国际版',
      loginCn: '登录国内版',
      loginWaiting: '已打开授权页，等你完成授权…',
      loginPopupBlocked: '如果新标签页被浏览器拦截，点这个链接手动打开：',
      loginCopy: '复制链接',
      loginCopied: '已复制',
      loginCancel: '取消',
      loginFailed: '发起登录失败：{message}',
      loginAddAccount: '再登录一个账号',
      loginAddHint: '再登录会按 uid 新增或更新这个账号，其余账号不受影响。',
      accountsTitle: '账号',
      accountsHint: '切换立刻生效；删除会移除该账号的凭证（无法撤销）。',
      accountsEmpty: '还没有任何账号，可点击上方登录或通过下方导入 JSON。',
      accountCurrent: '当前',
      accountUse: '切换',
      accountRemove: '删除',
      accountConfirmRemove: '确定要删除账号「{name}」吗？',
      accountEditionPersonal: '个人版',
      accountEditionEducation: '教育版',
      accountEditionUnknown: '版本未知',
      accountExpires: '{date} 到期',
      accountManual: '切换和删除需要内置核心处于运行状态。',
      accountsError: '账号文件读取失败：{detail}',
      importTitle: '导入账号',
      importHint:
        '粘贴或选择 JSON 文件导入账号，直接支持 buddy-switch 导出的扁平 JSON 数组/对象，也兼容原生 credential 与账号列表格式。导入后自动重载立即生效。',
      importPlaceholder: '[{ "access_token": "…", "refresh_token": "…", "uid": "…", "nickname": "…" }]',
      importPick: '选择 JSON 文件…',
      importRegionAuto: '自动判定',
      importSubmit: '导入',
      importRunning: '正在导入…',
      importCount: '识别到 {count} 条记录',
      importBatch: '正在导入第 {index}/{total} 批…',
      importDone: '导入完成：新增 {added} 个，更新 {updated} 个。',
      importReloadOk: 'WorkBuddy 核心已重载，新账号已在内存里生效。',
      importReloadStale:
        '核心重载未完成（{detail}）。请点击上方「重载核心」或在插件页重载，避免旧缓存覆盖文件。',
      importEmpty: '没有解析出任何账号记录。',
      importBroken: 'JSON 解析失败：{message}',
      importPartial: '已导入 {count} 个后失败：{message}',
      importNoRegion: '自动判定无法确定区域（{indexes} 等 {count} 条没有域名）。请手动选择国内版或国际版。',
      importShape: '第 {index} 条不是账号对象。',
      importPosition: '第 {position} 条',
      importTokenHint: '这一条缺少 access_token。',
      importUnknownRegionHint: '自动判定失败时，请手动选择国内版或国际版再试。',
      importKeyStale: '控制密钥已失效（服务可能重启过），请刷新后重试。',
      exportTitle: '导出账号',
      exportHint: '导出为 buddy-switch 兼容的明文 JSON（含 access_token / refresh_token），请妥善保管。',
      exportSubmit: '导出 JSON',
      exportRunning: '正在导出…',
      exportDone: '已导出 {count} 个账号。',
      exportEmpty: '没有可导出的账号。',
      exportFailed: '导出失败：{message}',
      actionFailed: '操作失败：{message}',
      reloadTitle: '最近一次重载',
      reloadOk: '成功',
      reloadFailed: '失败',
      reloadLine: '{at} · {state}',
      reloadDetail: '{entry}：{application}',
      reloadNever: '还没有重载记录。',
      headroomTitle: '上下文余量',
      headroomHint:
        '在模型真实窗口之上多声明 0/5/10%，让压缩在真实容量之后触发，而不是整轮请求失败。只会调大，不会调小。',
      headroomDisabled: '内置核心就绪后可在此调整上下文余量。',
      headroomFailed: '设置失败：{message}',
      headroomOption: '{percent}%',
      headroomAria: '上下文余量 {percent}%',
      headroomSaving: '正在保存…',
      whereTitle: '模型管理与高级设置见「设置 → WorkBuddy 增强包」',
      whereBody: '模型表（倍率徽标、图片开关、上下文档位、测试/测速）、自动签到与连通检测都在设置页中完成。'
    };

    /** English copy. */
    const en = {
      title: 'WorkBuddy Kit',
      subtitle: 'Accounts & models',
      kitVersion: 'v{version}',
      providerVersion: 'Core v{version}',
      refresh: 'Refresh',
      retry: 'Retry',
      loading: 'Reading status…',
      summaryLine: 'v{version} · {accounts} account(s)',
      summaryUnavailable: 'Status unavailable',
      summaryLoading: 'Reading…',
      failed: 'The status route answered HTTP {status}',
      network: 'Could not read the status: {message}',
      regionGlobal: 'International',
      regionCn: 'Domestic',
      regionOther: 'Region {region}',
      providerTitle: 'Runtime state',
      providerLoading: 'Reading WorkBuddy runtime status…',
      providerUnavailable: 'WorkBuddy runtime status is unreachable (the bundled core may still be starting or reloading).',
      providerReload: 'Reload core',
      providerReloadBusy: 'Reloading…',
      providerReloadOk: 'WorkBuddy core reloaded.',
      providerReloadFailed: 'Reload failed: {message}',
      vendorIdle: 'Not mounted',
      vendorMounted: 'Running',
      vendorSkipped: 'Skipped',
      vendorFailed: 'Failed',
      vendorAt: 'Started at {at}',
      settingsNav: 'WorkBuddy Kit',
      settingsTitle: 'WorkBuddy settings',
      settingsStateTitle: 'State',
      settingsUnavailable: 'WorkBuddy runtime status is unreachable, so controls that depend on it are temporarily disabled.',
      settingsUnavailableVendor: 'Bundled core state is “{state}”, so runtime controls are unavailable.',
      modelsTitle: 'Models',
      modelsEnabledCount: '{count} enabled',
      modelRefresh: 'Refresh catalog',
      modelRefreshBusy: 'Refreshing…',
      modelTestEnabled: 'Test enabled models',
      modelTestAll: 'Test all models',
      modelSpeedEnabled: 'Speed-test enabled models',
      modelBulkConfirm: 'Each model sends one real request and spends a small amount of quota. Continue?',
      modelTest: 'Test',
      modelSpeed: 'Speed test',
      modelProbing: 'Testing…',
      modelOk: 'OK',
      modelTestOk: 'OK · {ms} ms',
      modelTestFailed: 'Failed · {reason}',
      modelSpeedResult: 'first byte {firstByteMs} ms · total {ms} ms',
      modelNoCredentialNotice: 'No usable credential in this region: {message}',
      modelMaxContext: 'context {window}',
      modelMaxOutput: 'output {tokens}',
      modelEfforts: 'reasoning: {list}',
      modelImages: 'Images',
      modelImagesUnsupported: 'This model does not accept image inputs.',
      modelThinkingLocked: 'Thinking cannot be disabled for this model',
      modelOnlyReasoning: 'Reasoning only',
      modelOnlyReasoningNote: 'This model only runs in reasoning mode',
      modelThinkingLockedWord: 'Cannot disable',
      modelThinkingOffered: 'Disable available (not offered)',
      modelThinkingOfferedTitle: 'Sending off triggers a 11133 error, so this switch is intentionally omitted.',
      modelThinkingAvailable: 'Can disable',
      modelContextTierLabel: 'Context tier',
      modelContextTierHint: 'Tiers cap the window downward; Auto follows the default window plus Context headroom.',
      modelContextAria: 'Context {window}',
      modelTierAuto: 'Auto',
      modelTierConfirm: 'Cap “{model}” at {window}: a session already holding more tokens will be flagged as overflow on its next request. Continue?',
      settingsScopeAria: '{region} model scope: {scope}',
      settingsFree: 'Free',
      settingsAll: 'All',
      settingsEnableAll: 'Enable all',
      settingsDisableAll: 'Disable all',
      settingsModelsHint: 'The model list is unavailable.',
      settingsNoModels: 'This region lists no models.',
      settingsCheckinTitle: 'Auto check-in',
      settingsCheckinUnsupported: 'This region does not support auto check-in.',
      settingsConnectTitle: 'Connectivity check',
      settingsConnect: 'Check',
      settingsConnectBusy: 'Checking…',
      settingsConnectOk: 'Reachable.',
      settingsConnectFailed: 'Check failed: {message}',
      settingsLatency: '{ms} ms',
      settingsHeadroomUnavailable: 'Context headroom tiers are currently unavailable.',
      settingsModelAria: 'Model {model}',
      settingsFooter: 'Account import/export and runtime status are also available on the Plugins → DSH WorkBuddy Kit card.',
      settingsActionFailed: 'The action failed: {message}',
      modelRate: 'rate {rate}',
      modelRateUnknown: 'rate —',
      modelNotSelectable: 'Not offered',
      modelNotSelectableHint: 'The current account does not offer this model.',
      creditRegionCn: 'CN',
      creditRegionGlobal: 'GL',
      creditsPillTitle: '{name} ({detail})',
      creditsPillDetail: '{name} expires {date}',
      logout: 'Sign out',
      logoutConfirm: 'Signing out of {region} deletes all {count} account(s) in that region (imported ones included) — it does not just sign one out. Continue?',
      logoutConfirmNoCount: 'Signing out of {region} deletes every stored account for that region (imported ones included) — it does not just sign one out. Continue?',
      logoutFailed: 'Could not sign out: {message}',
      logoutHint: 'Signing out is per region and clears every account there (imported ones included); to remove a single account, use Remove on its row.',
      accountCredits: 'Balance {total}',
      accountExpiring: 'expires {date}, {remain} left',
      accountPackageTitle: '{name}: {remain} of {size} left',
      accountPackageCount: '{count} package(s)',
      accountBreakdown: 'Credit details',
      accountGroupLine: '{name} · {remain}/{size} left',
      accountGroupExpiry: '{name} · {remain}/{size} left · expires {date}',
      accountFoldNote: '{raw} package(s) folded by name',
      creditsRefresh: 'Refresh credits',
      creditsRefreshing: 'Refreshing…',
      creditsRefreshFailed: 'Could not refresh credits: {message}',
      signedIn: 'Signed in',
      signedOut: 'Signed out',
      accountsCount: '{count} account(s)',
      scopeFree: 'Free models only',
      scopeAll: 'Includes paid models',
      scopeUnknown: 'Model scope unknown',
      checkin: 'Auto check-in',
      on: 'on',
      off: 'off',
      loginTitle: 'Account sign-in',
      loginHint:
        'Opens the authorization page directly in your browser (works on headless servers too) while the host waits for completion.',
      loginGlobal: 'Sign in (international)',
      loginCn: 'Sign in (domestic)',
      loginWaiting: 'Authorization page opened — waiting for you to finish…',
      loginPopupBlocked: 'If the new tab was blocked, open it manually:',
      loginCopy: 'Copy link',
      loginCopied: 'Copied',
      loginCancel: 'Cancel',
      loginFailed: 'Could not start sign-in: {message}',
      loginAddAccount: 'Sign in another account',
      loginAddHint: 'Signing in again adds or updates that account by uid; other accounts are untouched.',
      accountsTitle: 'Accounts',
      accountsHint: 'Switching applies immediately; removing deletes that account credential (cannot be undone).',
      accountsEmpty: 'No accounts yet — sign in above or import JSON below.',
      accountCurrent: 'current',
      accountUse: 'Switch',
      accountRemove: 'Remove',
      accountConfirmRemove: 'Remove the credential for “{name}”?',
      accountEditionPersonal: 'personal',
      accountEditionEducation: 'education',
      accountEditionUnknown: 'edition unknown',
      accountExpires: 'expires {date}',
      accountManual: 'Switching and removing require the bundled core to be running.',
      accountsError: 'The account file could not be read: {detail}',
      importTitle: 'Import accounts',
      importHint:
        'Paste or pick a JSON file — supports flat buddy-switch exports (array or object) as well as native credential and account-store files. Automatically reloads the core after import.',
      importPlaceholder: '[{ "access_token": "…", "refresh_token": "…", "uid": "…", "nickname": "…" }]',
      importPick: 'Choose a JSON file…',
      importRegionAuto: 'Detect automatically',
      importSubmit: 'Import',
      importRunning: 'Importing…',
      importCount: '{count} record(s) detected',
      importBatch: 'Importing batch {index}/{total}…',
      importDone: 'Import finished: {added} added, {updated} updated.',
      importReloadOk: 'WorkBuddy core reloaded — new accounts are live in memory.',
      importReloadStale:
        'Core reload did not finish ({detail}). Click “Reload core” above or reload the plugin so stale in-memory state does not overwrite the files.',
      importEmpty: 'No account record could be read from that document.',
      importBroken: 'Could not parse the JSON: {message}',
      importPartial: 'Failed after importing {count} account(s): {message}',
      importNoRegion:
        'Automatic detection cannot decide the region ({count} record(s) such as #{indexes} name no domain). Pick domestic or international manually.',
      importShape: 'Record {index} is not an account object.',
      importPosition: 'record {position}',
      importTokenHint: 'That record has no access_token.',
      importUnknownRegionHint: 'When automatic detection fails, choose domestic or international yourself and retry.',
      importKeyStale: 'The control key is stale (the server may have restarted). Refresh and try again.',
      exportTitle: 'Export accounts',
      exportHint: 'Exports a buddy-switch compatible plaintext JSON (access_token / refresh_token). Store it securely.',
      exportSubmit: 'Export JSON',
      exportRunning: 'Exporting…',
      exportDone: 'Exported {count} account(s).',
      exportEmpty: 'There is no account to export.',
      exportFailed: 'Export failed: {message}',
      actionFailed: 'The action failed: {message}',
      reloadTitle: 'Last reload',
      reloadOk: 'succeeded',
      reloadFailed: 'failed',
      reloadLine: '{at} · {state}',
      reloadDetail: '{entry}: {application}',
      reloadNever: 'No reload has happened yet.',
      headroomTitle: 'Context headroom',
      headroomHint:
        'Declare 0/5/10% more than a model’s real window so compaction fires just past true capacity instead of failing the turn. It only ever grows the window, never shrinks it.',
      headroomDisabled: 'Available once the bundled core is running.',
      headroomFailed: 'Could not save the setting: {message}',
      headroomOption: '{percent}%',
      headroomAria: 'Context headroom {percent}%',
      headroomSaving: 'Saving…',
      whereTitle: 'Models & advanced settings live in Settings → WorkBuddy Kit',
      whereBody:
        'The dense model table (multipliers, image switches, context tiers, test/speed probes), auto check-in, and connectivity checks live on the Settings page.'
    };

    /** Interpolate `{name}` placeholders. */
    function tf(t, key, vars) {
      const raw = t(key);
      if (vars === undefined) return raw;
      return String(raw).replace(/\{(\w+)\}/g, function (match, name) {
        return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match;
      });
    }

    /** Copy used before the locale service is bound (and by the smoke harness). */
    function fallbackCopy(key) {
      return zh[key] !== undefined ? zh[key] : key;
    }

    /**
     * Services captured by `apply`. Components are registered by identity, so the
     * translator is reached through this holder; the bundle-page slot supplies
     * `t` in its props, while the model-menu slot is registered without a
     * `locale` seat and reads the bound translator here.
     */
    const runtime = { locale: null };

    /** The translator for this namespace, bound through the locale service. */
    function boundCopy() {
      if (runtime.locale !== null && typeof runtime.locale.bind === 'function') return runtime.locale.bind(NS);
      return fallbackCopy;
    }

    /**
     * The active locale, as the two letters the Host's transform copy uses.
     * Falls back to Chinese, which is both the bundled primary and the reader.
     */
    function activeLang() {
      try {
        const snapshot = runtime.locale.getSnapshot();
        if (snapshot !== null && typeof snapshot.active === 'string' && snapshot.active.indexOf('zh') === 0) return 'zh';
      } catch (error) {
        /* a missing runtime or a changed snapshot shape falls back below */
      }
      return 'en';
    }

    /** Pick the copy for one language out of a `{zh, en}` pair the Host sent. */
    function localized(value, lang) {
      if (value === null || typeof value !== 'object') return '';
      const wanted = value[lang];
      if (typeof wanted === 'string' && wanted !== '') return wanted;
      const other = lang === 'zh' ? value.en : value.zh;
      return typeof other === 'string' ? other : '';
    }

    /** A value for a facts line: an em dash when the Host could not report it. */
    function shownText(value) {
      return value === null || value === undefined || value === '' ? '—' : String(value);
    }

    /** Class suffix for a vendored-provider state. */
    function vendorStateTone(state) {
      if (state === 'mounted') return 'ok';
      if (state === 'failed') return 'err';
      if (state === 'skipped') return 'warn';
      return 'muted';
    }

    /** Localized label for a vendored-provider state. */
    function vendorStateLabel(t, state) {
      if (state === 'mounted') return t('vendorMounted');
      if (state === 'skipped') return t('vendorSkipped');
      if (state === 'failed') return t('vendorFailed');
      return t('vendorIdle');
    }

    /** Scoped stylesheet id mounted into document.head for the plugin's lifetime. */
    const STYLE_TAG_ID = 'workbuddy-kit-styles';

    /**
     * Scoped CSS layer for all four WorkBuddy Kit UI surfaces.
     *
     * Inline styles cannot express :hover, :active, :focus-visible, thin
     * scrollbars, pointer: coarse target sizing, or forced-colors fallbacks.
     * Everything lives inside `@layer workbuddy-kit` and under `.wbk-root` so
     * host rules stay untouched and tokens follow DSH's light/dark theme.
     */
    const WORKBUDDY_KIT_CSS = [
      '@layer workbuddy-kit {',
      '  .wbk-root {',
      '    --wbk-bg-surface: var(--dsw-alias-bg-layer-1, transparent);',
      '    --wbk-bg-subtle: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.06));',
      '    --wbk-bg-elevated: var(--dsw-alias-bg-layer-3, rgba(127, 127, 127, 0.1));',
      '    --wbk-bg-hover: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1));',
      '    --wbk-border: var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22));',
      '    --wbk-border-strong: var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.34));',
      '    --wbk-text: var(--dsw-alias-label-primary, inherit);',
      '    --wbk-text-secondary: var(--dsw-alias-label-secondary, rgba(127, 127, 127, 0.85));',
      '    --wbk-text-muted: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.65));',
      '    --wbk-brand: var(--dsw-alias-brand-primary, #1f6feb);',
      '    --wbk-brand-fg: var(--dsw-alias-label-primary-foreground, #ffffff);',
      '    --wbk-ok: var(--dsw-alias-state-success-primary, #2da44e);',
      '    --wbk-warn: var(--dsw-alias-state-warn-primary, #b45309);',
      '    --wbk-err: var(--dsw-alias-state-error-primary, #d1242f);',
      '    --wbk-brand-soft: color-mix(in oklab, var(--wbk-brand) 12%, transparent);',
      '    --wbk-brand-border: color-mix(in oklab, var(--wbk-brand) 30%, transparent);',
      '    --wbk-ok-soft: color-mix(in oklab, var(--wbk-ok) 12%, transparent);',
      '    --wbk-ok-border: color-mix(in oklab, var(--wbk-ok) 30%, transparent);',
      '    --wbk-warn-soft: color-mix(in oklab, var(--wbk-warn) 12%, transparent);',
      '    --wbk-warn-border: color-mix(in oklab, var(--wbk-warn) 32%, transparent);',
      '    --wbk-err-soft: color-mix(in oklab, var(--wbk-err) 11%, transparent);',
      '    --wbk-err-border: color-mix(in oklab, var(--wbk-err) 30%, transparent);',
      '    --wbk-radius-sm: var(--dsw-radius-sm, 6px);',
      '    --wbk-radius-md: var(--dsw-radius-md, 8px);',
      '    --wbk-radius-lg: var(--dsw-radius-lg, 12px);',
      '    color: var(--wbk-text);',
      '    font-size: 13px;',
      '    line-height: 20px;',
      '  }',
      '  .wbk-root, .wbk-root *, .wbk-root *::before, .wbk-root *::after { box-sizing: border-box; }',
      '  .wbk-card {',
      '    display: flex; flex-direction: column; gap: 12px;',
      '    border: 1px solid var(--wbk-border-strong);',
      '    border-radius: var(--wbk-radius-lg);',
      '    background: var(--wbk-bg-surface);',
      '    padding: 14px 16px;',
      '  }',
      '  .wbk-settings { display: flex; flex-direction: column; gap: 14px; }',
      '  .wbk-section {',
      '    display: flex; flex-direction: column; gap: 10px;',
      '    border: 1px solid var(--wbk-border);',
      '    border-radius: var(--wbk-radius-lg);',
      '    background: var(--wbk-bg-surface);',
      '    padding: 14px 16px;',
      '  }',
      '  .wbk-subblock {',
      '    display: flex; flex-direction: column; gap: 8px;',
      '    border: 1px solid var(--wbk-border);',
      '    border-radius: var(--wbk-radius-md);',
      '    background: var(--wbk-bg-subtle);',
      '    padding: 10px 12px;',
      '  }',
      '  .wbk-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }',
      '  .wbk-head-spacer { margin-inline-start: auto; display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '  .wbk-title { margin: 0; font-size: 15px; font-weight: 600; line-height: 22px; letter-spacing: -0.01em; text-wrap: balance; }',
      '  .wbk-section-title { font-size: 13px; font-weight: 600; line-height: 20px; color: var(--wbk-text); }',
      '  .wbk-subtitle { color: var(--wbk-text-muted); font-size: 12px; line-height: 18px; }',
      '  .wbk-hint { color: var(--wbk-text-muted); font-size: 12px; line-height: 18px; }',
      '  .wbk-facts {',
      '    display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px;',
      '    color: var(--wbk-text-secondary); font-size: 12px; line-height: 18px;',
      '    font-variant-numeric: tabular-nums;',
      '  }',
      '  .wbk-rows { display: flex; flex-direction: column; }',
      '  .wbk-row {',
      '    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;',
      '    gap: 6px 12px; padding: 8px 4px; border-radius: var(--wbk-radius-sm);',
      '    transition: background-color 140ms ease;',
      '  }',
      '  .wbk-row:not(:first-child) { border-top: 1px solid var(--wbk-border); border-top-left-radius: 0; border-top-right-radius: 0; }',
      '  .wbk-stacked-row {',
      '    display: flex; flex-direction: column; gap: 5px; padding: 9px 6px;',
      '    border-radius: var(--wbk-radius-sm); transition: background-color 140ms ease;',
      '  }',
      '  .wbk-stacked-row:not(:first-child) { border-top: 1px solid var(--wbk-border); border-top-left-radius: 0; border-top-right-radius: 0; }',
      '  .wbk-account-row--active {',
      '    background: color-mix(in oklab, var(--wbk-brand) 6%, transparent);',
      '    padding-inline: 10px;',
      '    border-radius: var(--wbk-radius-md);',
      '  }',
      '  .wbk-model-list {',
      '    display: flex; flex-direction: column; max-height: 480px; overflow-y: auto;',
      '    border: 1px solid var(--wbk-border); border-radius: var(--wbk-radius-md);',
      '    background: var(--wbk-bg-surface); padding: 2px 6px;',
      '    scrollbar-width: thin; scrollbar-color: var(--wbk-border-strong) transparent;',
      '  }',
      '  .wbk-model-row {',
      '    display: flex; flex-direction: column; gap: 4px; padding: 8px 6px;',
      '    border-radius: var(--wbk-radius-sm); transition: background-color 140ms ease;',
      '  }',
      '  .wbk-model-row:not(:first-child) { border-top: 1px solid var(--wbk-border); border-top-left-radius: 0; border-top-right-radius: 0; }',
      '  .wbk-model-row:hover { background: var(--wbk-bg-subtle); }',
      '  .wbk-model-row--muted { opacity: 0.62; }',
      '  .wbk-model-meta {',
      '    display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px;',
      '    padding-inline-start: 22px; font-size: 11.5px; line-height: 17px;',
      '    color: var(--wbk-text-muted); font-variant-numeric: tabular-nums;',
      '  }',
      '  .wbk-row-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; }',
      '  .wbk-row-title { display: inline-flex; align-items: center; gap: 6px; font-weight: 500; min-width: 0; }',
      '  .wbk-inline { display: inline-flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; }',
      '  .wbk-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }',
      '  .wbk-model-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; justify-content: flex-end; }',
      '  .wbk-pill {',
      '    display: inline-flex; align-items: center; gap: 5px;',
      '    border: 1px solid var(--wbk-border); border-radius: 999px;',
      '    background: var(--wbk-bg-subtle); color: var(--wbk-text-secondary);',
      '    padding: 1px 8px; font-size: 11px; font-weight: 500; line-height: 17px;',
      '    white-space: nowrap; font-variant-numeric: tabular-nums;',
      '  }',
      '  .wbk-pill--ok { color: var(--wbk-ok); background: var(--wbk-ok-soft); border-color: var(--wbk-ok-border); }',
      '  .wbk-pill--warn { color: var(--wbk-warn); background: var(--wbk-warn-soft); border-color: var(--wbk-warn-border); }',
      '  .wbk-pill--err { color: var(--wbk-err); background: var(--wbk-err-soft); border-color: var(--wbk-err-border); }',
      '  .wbk-pill--brand { color: var(--wbk-brand); background: var(--wbk-brand-soft); border-color: var(--wbk-brand-border); }',
      '  .wbk-pill--muted { color: var(--wbk-text-muted); background: transparent; border-color: var(--wbk-border); }',
      '  .wbk-pill--metric { color: var(--wbk-text); background: var(--wbk-bg-subtle); border-color: var(--wbk-border-strong); font-weight: 600; }',
      '  .wbk-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }',
      '  .wbk-dot--on { background: var(--wbk-ok); }',
      '  .wbk-dot--off { background: var(--wbk-text-muted); }',
      '  .wbk-btn {',
      '    display: inline-flex; align-items: center; justify-content: center; gap: 5px;',
      '    min-block-size: 28px; padding: 0 11px;',
      '    border: 1px solid var(--wbk-border-strong); border-radius: var(--wbk-radius-md);',
      '    background: var(--wbk-bg-elevated); color: var(--wbk-text);',
      '    font: inherit; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap;',
      '    cursor: pointer; text-decoration: none; user-select: none;',
      '    transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, opacity 140ms ease, transform 100ms ease;',
      '  }',
      '  .wbk-btn:hover:not(:disabled) { background: var(--wbk-bg-hover); border-color: var(--wbk-text-muted); }',
      '  .wbk-btn:active:not(:disabled) { transform: translateY(0.5px); }',
      '  .wbk-btn:disabled { opacity: 0.5; cursor: not-allowed; }',
      '  .wbk-btn--sm { min-block-size: 24px; padding: 0 8px; font-size: 11.5px; border-radius: var(--wbk-radius-sm); }',
      '  .wbk-btn--primary {',
      '    background: var(--wbk-brand); border-color: var(--wbk-brand); color: var(--wbk-brand-fg);',
      '  }',
      '  .wbk-btn--primary:hover:not(:disabled) {',
      '    background: color-mix(in oklab, var(--wbk-brand) 88%, black);',
      '    border-color: color-mix(in oklab, var(--wbk-brand) 88%, black);',
      '  }',
      '  .wbk-btn--danger:hover:not(:disabled) {',
      '    background: var(--wbk-err-soft); border-color: var(--wbk-err-border); color: var(--wbk-err);',
      '  }',
      '  .wbk-file-label {',
      '    position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 5px;',
      '    min-block-size: 28px; padding: 0 11px;',
      '    border: 1px solid var(--wbk-border-strong); border-radius: var(--wbk-radius-md);',
      '    background: var(--wbk-bg-elevated); color: var(--wbk-text);',
      '    font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; user-select: none;',
      '    transition: background-color 140ms ease, border-color 140ms ease;',
      '  }',
      '  .wbk-file-label:hover { background: var(--wbk-bg-hover); border-color: var(--wbk-text-muted); }',
      '  .wbk-file-label:focus-within { outline: 2px solid var(--wbk-brand); outline-offset: 2px; }',
      '  .wbk-sr-only {',
      '    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;',
      '    overflow: hidden; clip-path: inset(50%); border: 0; white-space: nowrap;',
      '  }',
      '  .wbk-seg {',
      '    display: inline-flex; align-items: center; gap: 2px; padding: 2px;',
      '    border: 1px solid var(--wbk-border); border-radius: 999px;',
      '    background: var(--wbk-bg-subtle);',
      '  }',
      '  .wbk-seg-btn {',
      '    min-block-size: 24px; padding: 0 10px; border: 1px solid transparent; border-radius: 999px;',
      '    background: transparent; color: var(--wbk-text-secondary);',
      '    font: inherit; font-size: 12px; line-height: 1; white-space: nowrap; cursor: pointer;',
      '    font-variant-numeric: tabular-nums;',
      '    transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;',
      '  }',
      '  .wbk-seg-btn:hover:not(:disabled):not(.wbk-seg-active) { color: var(--wbk-text); background: var(--wbk-bg-hover); }',
      '  .wbk-seg-btn:disabled { opacity: 0.48; cursor: not-allowed; }',
      '  .wbk-seg-active {',
      '    background: var(--wbk-bg-surface); color: var(--wbk-text); font-weight: 600;',
      '    border-color: var(--wbk-border-strong); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);',
      '  }',
      '  .wbk-seg--compact .wbk-seg-btn { min-block-size: 20px; padding: 0 7px; font-size: 11px; }',
      '  .wbk-switch {',
      '    display: inline-flex; align-items: center; gap: 7px;',
      '    min-block-size: 28px; padding: 0 4px; border: none; background: transparent;',
      '    color: var(--wbk-text); font: inherit; font-size: 12px; font-weight: 500;',
      '    cursor: pointer; user-select: none; border-radius: var(--wbk-radius-sm);',
      '  }',
      '  .wbk-switch:disabled { opacity: 0.5; cursor: not-allowed; }',
      '  .wbk-switch-track {',
      '    position: relative; display: inline-flex; align-items: center;',
      '    width: 32px; height: 18px; padding: 2px; border-radius: 999px;',
      '    background: var(--wbk-border-strong);',
      '    transition: background-color 160ms ease;',
      '  }',
      '  .wbk-switch[aria-checked="true"] .wbk-switch-track { background: var(--wbk-brand); }',
      '  .wbk-switch-thumb {',
      '    width: 14px; height: 14px; border-radius: 50%; background: #ffffff;',
      '    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);',
      '    transform: translateX(0); transition: transform 160ms ease;',
      '  }',
      '  .wbk-switch[aria-checked="true"] .wbk-switch-thumb { transform: translateX(14px); }',
      '  .wbk-check {',
      '    display: inline-flex; align-items: center; gap: 5px; font-size: 12px;',
      '    color: var(--wbk-text-secondary); white-space: nowrap; cursor: pointer; user-select: none;',
      '  }',
      '  .wbk-check--disabled { opacity: 0.52; cursor: not-allowed; }',
      '  .wbk-checkbox { width: 14px; height: 14px; margin: 0; cursor: pointer; accent-color: var(--wbk-brand); flex: none; }',
      '  .wbk-checkbox:disabled { cursor: not-allowed; }',
      '  .wbk-textarea {',
      '    width: 100%; min-height: 104px; resize: vertical;',
      '    border: 1px solid var(--wbk-border-strong); border-radius: var(--wbk-radius-md);',
      '    background: var(--wbk-bg-subtle); color: var(--wbk-text);',
      '    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;',
      '    font-size: 12px; line-height: 18px; padding: 8px 10px;',
      '    transition: border-color 140ms ease, background-color 140ms ease;',
      '  }',
      '  .wbk-textarea:focus { background: var(--wbk-bg-surface); border-color: var(--wbk-brand); }',
      '  .wbk-select {',
      '    min-block-size: 28px; border: 1px solid var(--wbk-border-strong); border-radius: var(--wbk-radius-md);',
      '    background: var(--wbk-bg-surface); color: var(--wbk-text);',
      '    font: inherit; font-size: 12px; padding: 0 8px; cursor: pointer;',
      '  }',
      '  .wbk-banner {',
      '    margin: 0; padding: 8px 11px; border-radius: var(--wbk-radius-md);',
      '    border: 1px solid var(--wbk-border); background: var(--wbk-bg-subtle);',
      '    font-size: 12px; line-height: 18px; overflow-wrap: anywhere;',
      '  }',
      '  .wbk-banner--ok { color: var(--wbk-ok); background: var(--wbk-ok-soft); border-color: var(--wbk-ok-border); }',
      '  .wbk-banner--warn { color: var(--wbk-warn); background: var(--wbk-warn-soft); border-color: var(--wbk-warn-border); }',
      '  .wbk-banner--err { color: var(--wbk-err); background: var(--wbk-err-soft); border-color: var(--wbk-err-border); }',
      '  .wbk-note {',
      '    display: flex; flex-direction: column; gap: 3px;',
      '    border: 1px solid var(--wbk-border); border-radius: var(--wbk-radius-md);',
      '    background: var(--wbk-bg-subtle); padding: 9px 12px; font-size: 12px; line-height: 18px;',
      '  }',
      '  .wbk-breakdown {',
      '    display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow-y: auto;',
      '    margin-top: 2px; border: 1px solid var(--wbk-border); border-radius: var(--wbk-radius-md);',
      '    background: var(--wbk-bg-subtle); padding: 8px 10px;',
      '    scrollbar-width: thin; scrollbar-color: var(--wbk-border-strong) transparent;',
      '  }',
      '  .wbk-breakdown-row {',
      '    display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between;',
      '    gap: 4px 12px; font-size: 11.5px; line-height: 17px; color: var(--wbk-text-secondary);',
      '    font-variant-numeric: tabular-nums;',
      '  }',
      '  .wbk-breakdown-name { color: var(--wbk-text); font-weight: 500; min-width: 0; overflow-wrap: anywhere; }',
      '  .wbk-credits-pill {',
      '    display: inline-flex; align-items: center; gap: 6px; min-block-size: 24px;',
      '    border: 1px solid var(--wbk-border); border-radius: 999px;',
      '    background: var(--wbk-bg-subtle); color: var(--wbk-text-secondary);',
      '    padding: 0 9px; font-size: 11.5px; font-weight: 500; line-height: 1;',
      '    white-space: nowrap; font-variant-numeric: tabular-nums;',
      '    transition: border-color 140ms ease, color 140ms ease;',
      '  }',
      '  .wbk-credits-pill:hover { border-color: var(--wbk-border-strong); color: var(--wbk-text); }',
      '  .wbk-menu-row {',
      '    display: flex; align-items: center; justify-content: space-between; gap: 10px;',
      '    min-width: 100%; min-block-size: 36px; padding: 2px 8px;',
      '  }',
      '  .wbk-link { color: var(--wbk-brand); overflow-wrap: anywhere; font-size: 12px; text-underline-offset: 2px; }',
      '  .wbk-root :where(button, a, select, textarea, input):focus-visible {',
      '    outline: 2px solid var(--wbk-brand); outline-offset: 2px;',
      '  }',
      '  @media (pointer: coarse) {',
      '    .wbk-btn, .wbk-file-label, .wbk-select { min-block-size: 34px; }',
      '    .wbk-btn--sm, .wbk-seg-btn { min-block-size: 28px; }',
      '  }',
      '  @media (prefers-reduced-motion: reduce) {',
      '    .wbk-root, .wbk-root * { transition: none !important; }',
      '  }',
      '  @media (forced-colors: active) {',
      '    .wbk-pill, .wbk-btn, .wbk-seg, .wbk-banner, .wbk-credits-pill { border: 1px solid CanvasText; }',
      '    .wbk-seg-active { border: 2px solid Highlight; }',
      '    .wbk-dot--on, .wbk-switch[aria-checked="true"] .wbk-switch-track { background: Highlight; }',
      '    .wbk-switch-thumb { background: Canvas; border: 1px solid CanvasText; }',
      '  }',
      '}'
    ].join('\n');

    /** Mount the scoped stylesheet once in real browsers; no-op in headless tests. */
    function mountStyles() {
      if (typeof document === 'undefined' || !document || !document.head || typeof document.createElement !== 'function') {
        return function noop() {};
      }
      const existing = typeof document.getElementById === 'function' ? document.getElementById(STYLE_TAG_ID) : null;
      if (existing !== null) {
        existing.textContent = WORKBUDDY_KIT_CSS;
        return function noop() {};
      }
      const styleEl = document.createElement('style');
      styleEl.id = STYLE_TAG_ID;
      styleEl.textContent = WORKBUDDY_KIT_CSS;
      document.head.appendChild(styleEl);
      return function unmount() {
        if (typeof styleEl.remove === 'function') styleEl.remove();
      };
    }

    /** Small inline chevron for expandable credit breakdowns. */
    function chevronIcon(open) {
      return h('svg', {
        width: 11, height: 11, viewBox: '0 0 12 12', fill: 'none',
        'aria-hidden': true,
        style: { flex: 'none', transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 140ms ease' }
      }, h('path', {
        d: 'M2.5 4.25L6 7.75l3.5-3.5',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round'
      }));
    }

    const styles = {
      summary: {
        display: 'inline-flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px',
        color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', lineHeight: '18px',
        fontVariantNumeric: 'tabular-nums'
      },
      noteFact: {
        color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', lineHeight: '18px', overflowWrap: 'anywhere'
      },
      noteTitle: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      noteBody: { color: 'var(--dsw-alias-label-secondary)' },
      ok: { color: 'var(--dsw-alias-state-success-primary, #2da44e)', fontSize: '12px', lineHeight: '18px' },
      warn: { color: 'var(--dsw-alias-state-warn-primary, #b45309)', fontSize: '12px', lineHeight: '18px' },
      error: { color: 'var(--dsw-alias-state-error-primary, #d1242f)', fontSize: '12px', lineHeight: '18px' },
      problems: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px', lineHeight: '16px', overflowWrap: 'anywhere' },
      diagnostic: {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '11px', lineHeight: '16px', overflowWrap: 'anywhere',
        color: 'var(--dsw-alias-label-tertiary)'
      },
      modelNameLine: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' },
      menuLabel: { minWidth: 0, whiteSpace: 'nowrap', fontWeight: 500 }
    };

    /**
     * Read one JSON status route.
     *
     * `degrade` turns a failed or absent document into `phase: 'ready'` with
     * `data: null`: the provider can be disabled, and its status must never fail
     * the whole card.
     *
     * @param path - route path.
     * @param degrade - swallow failure into an absent document instead of an error.
     * @returns the load state plus a reload callback.
     */
    function useJson(path, degrade) {
      const [state, setState] = React.useState({ phase: 'loading', data: null, code: 0, message: '', token: 0 });
      const reload = React.useCallback(function reload() {
        setState(function bump(previous) {
          return { ...previous, phase: 'loading', token: previous.token + 1 };
        });
      }, []);
      /**
       * Replace the document in place, without a reload.
       *
       * The forced-credits read is a different request (`?refresh=1`) and lives
       * with the account block, so it hands the fresh document back here instead
       * of making this hook grow a second fetch path.
       */
      const replace = React.useCallback(function replace(next) {
        if (!asRecord(next)) return;
        setState(function applied(previous) {
          return { ...previous, phase: 'ready', data: next, code: 0, message: '' };
        });
      }, []);
      React.useEffect(
        function load() {
          let cancelled = false;
          const controller = new AbortController();
          fetch(path, { credentials: 'same-origin', headers: { accept: 'application/json' }, signal: controller.signal })
            .then(function (response) {
              if (!response.ok) {
                setState(function failed(previous) {
                  if (degrade) return { ...previous, phase: 'ready', code: response.status, message: '', data: null };
                  return { ...previous, phase: 'error', code: response.status, message: '', data: null };
                });
                return null;
              }
              return response.json();
            })
            .then(function (data) {
              if (data === null || cancelled) return;
              setState(function ready(previous) {
                return { ...previous, phase: 'ready', data: data, code: 0, message: '' };
              });
            })
            .catch(function (error) {
              if (cancelled || (error && error.name === 'AbortError')) return;
              setState(function broken(previous) {
                const message = String((error && error.message) || error);
                if (degrade) return { ...previous, phase: 'ready', code: 0, message: message, data: null };
                return { ...previous, phase: 'error', code: 0, message: message, data: null };
              });
            });
          return function cleanup() {
            cancelled = true;
            controller.abort();
          };
        },
        [state.token]
      );
      return [state, reload, replace];
    }

    /**
     * A mounted flag for async work started by a click rather than a render, so a
     * late response is dropped instead of setting state on a dead component.
     */
    function useAlive() {
      const alive = React.useRef(true);
      React.useEffect(function track() {
        alive.current = true;
        return function cleanup() {
          alive.current = false;
        };
      }, []);
      return alive;
    }

    /**
     * POST one JSON action and normalize the answer. Both routes answer JSON on
     * success and `{ error, detail, index? }` on failure, so one parser serves
     * them; `payload` is kept whole for action-specific fields.
     *
     * @returns `{ ok, status, error, detail, index, payload }`; never rejects.
     */
    function postJson(path, keyHeader, key, body, signal) {
      const headers = { 'content-type': 'application/json' };
      if (keyHeader !== null && key !== undefined) headers[keyHeader] = key;
      return fetch(path, { method: 'POST', credentials: 'same-origin', headers: headers, body: JSON.stringify(body), signal: signal })
        .then(function (response) {
          return response.text().catch(function () { return ''; }).then(function (text) {
            let parsed = null;
            if (text !== '') {
              try {
                parsed = JSON.parse(text);
              } catch (error) {
                parsed = null;
              }
            }
            const error = parsed !== null && typeof parsed.error === 'string' ? parsed.error : '';
            const detail = parsed !== null && typeof parsed.detail === 'string' ? parsed.detail : '';
            const index = parsed !== null && typeof parsed.index === 'number' ? parsed.index : undefined;
            if (!response.ok) return { ok: false, status: response.status, error: error, detail: detail, index: index };
            if (parsed === null || typeof parsed !== 'object') {
              return { ok: false, status: response.status, error: 'invalid-json', detail: '' };
            }
            return { ok: parsed.ok !== false, status: response.status, error: error, detail: detail, index: index, payload: parsed };
          });
        })
        .catch(function (error) {
          return { ok: false, status: 0, error: 'network', detail: String((error && error.message) || error) };
        });
    }

    /** POST this kit's action route. */
    function postKit(key, body, signal) {
      return postJson(KIT_ACTION_PATH, KIT_KEY_HEADER, key, body, signal);
    }

    /** POST the provider's control route. */
    function postProvider(key, body, signal) {
      return postJson(PROVIDER_CONTROL_PATH, PROVIDER_KEY_HEADER, key, body, signal);
    }

    /** One readable failure line for a route error. */
    function failureText(t, result, prefixKey) {
      const detail = result.detail !== '' ? result.detail : result.error !== '' ? result.error : 'HTTP ' + String(result.status);
      return tf(t, prefixKey, { message: detail });
    }

    /** First non-empty string among the candidates. */
    function firstText(values) {
      for (let index = 0; index < values.length; index += 1) {
        const value = values[index];
        if (typeof value === 'string' && value !== '') return value;
      }
      return undefined;
    }

    /** First finite number among the candidates. */
    function firstNumber(values) {
      for (let index = 0; index < values.length; index += 1) {
        const value = values[index];
        if (typeof value === 'number' && Number.isFinite(value)) return value;
      }
      return undefined;
    }

    /**
     * One line for a `connectivity` answer.
     *
     * The provider returns a latency/ok/error shape whose exact fields have
     * changed between releases, so this reads several plausible names and falls
     * back to a bounded JSON echo rather than assuming one schema.
     */
    function connectivityText(t, payload) {
      if (!asRecord(payload)) return t('settingsConnectOk');
      const ok = payload.ok === true || payload.state === 'ok';
      const latency = firstNumber([payload.latencyMs, payload.latency, payload.ms, payload.elapsedMs]);
      if (ok) return latency === undefined ? t('settingsConnectOk') : tf(t, 'settingsLatency', { ms: Math.round(latency) });
      const message = firstText([payload.error, payload.message, payload.detail]);
      if (message !== undefined) return tf(t, 'settingsConnectFailed', { message: message });
      let echoed = '';
      try {
        echoed = JSON.stringify(payload).slice(0, 160);
      } catch (error) {
        echoed = '';
      }
      return tf(t, 'settingsConnectFailed', { message: echoed === '' ? '—' : echoed });
    }

    /** A plain object (not an array, not null). */
    function asRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

    /**
     * Flatten every accepted container shape into raw entries, mirroring the Host
     * importer so the browser counts exactly what the Host will see. Entries are
     * sent unchanged: the Host normalizes them and owns the token rules.
     */
    function flattenEntries(payload) {
      if (Array.isArray(payload)) return payload;
      if (!asRecord(payload)) return undefined;
      if (Array.isArray(payload.accounts)) return payload.accounts;
      return [payload];
    }

    /**
     * The region a raw entry names, by the same domain rule the Host applies.
     * @returns `cn`, `global`, or undefined when the entry names no known domain.
     */
    function regionForEntry(entry) {
      if (!asRecord(entry)) return undefined;
      const source = asRecord(entry.credential) ? entry.credential : entry;
      const auth = asRecord(source.auth_raw) ? source.auth_raw : {};
      const profile = asRecord(source.profile_raw) ? source.profile_raw : {};
      const domain = firstText([source.domain, auth.domain, profile.domain]);
      if (domain === undefined) return undefined;
      const value = domain.toLowerCase();
      if (value.indexOf('codebuddy.cn') !== -1 || value.indexOf('copilot.tencent.com') !== -1) return 'cn';
      if (value.indexOf('workbuddy.ai') !== -1) return 'global';
      return undefined;
    }

    /**
     * Parse pasted or loaded text into raw entries plus a shape verdict.
     * @returns `{ entries }` or `{ failure, message?, index? }`.
     */
    function parseImportText(text) {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        return { failure: 'json', message: String((error && error.message) || error) };
      }
      const entries = flattenEntries(parsed);
      if (entries === undefined) return { failure: 'shape', index: 1 };
      for (let index = 0; index < entries.length; index += 1) {
        if (!asRecord(entries[index])) return { failure: 'shape', index: index + 1 };
      }
      if (entries.length === 0) return { failure: 'empty' };
      return { entries: entries };
    }

    /** How many entries the textarea holds, for the live counter: 0 empty, -1 broken. */
    function countEntries(text) {
      if (text.trim() === '') return 0;
      try {
        const entries = flattenEntries(JSON.parse(text));
        return entries === undefined ? -1 : entries.length;
      } catch (error) {
        return -1;
      }
    }

    /** The display name of one account row. */
    function accountName(account) {
      if (!asRecord(account)) return '';
      return firstText([account.nickname, account.uid, account.id]) || '';
    }

    /** A local date for an epoch-millisecond expiry, or undefined. */
    function expiryText(t, value) {
      if (typeof value !== 'number' || value <= 0) return undefined;
      return tf(t, 'accountExpires', { date: new Date(value).toLocaleDateString() });
    }

    /** Region label for a region id. */
    function regionLabel(t, id) {
      if (id === 'global') return t('regionGlobal');
      if (id === 'cn') return t('regionCn');
      return tf(t, 'regionOther', { region: String(id === undefined || id === null ? '' : id) });
    }

    /** Model-scope label for a scope value. */
    function scopeLabel(t, scope) {
      if (scope === 'all') return t('scopeAll');
      if (scope === 'free') return t('scopeFree');
      return t('scopeUnknown');
    }

    /** Account-edition label. */
    function editionLabel(t, edition) {
      if (edition === 'education') return t('accountEditionEducation');
      if (edition === 'personal') return t('accountEditionPersonal');
      return t('accountEditionUnknown');
    }

    /**
     * Fold an account's credit rows by package name.
     *
     * A real account carries dozens of package rows (one per purchase/refresh)
     * for the same named package, so the breakdown groups them: summed balance
     * and capacity, earliest expiry. The provider already drops used-up and
     * expired rows before reporting, so nothing is filtered here, and an entry
     * without `expiresAt` simply contributes no expiry.
     *
     * @param credits - the provider's `credits` object.
     * @returns `{ groups, raw }` — groups sorted by earliest expiry (undated last).
     */
    function creditGroups(credits) {
      const grouped = new Map();
      let raw = 0;
      if (!asRecord(credits) || !Array.isArray(credits.accounts)) return { groups: [], raw: 0 };
      credits.accounts.forEach(function each(entry) {
        if (!asRecord(entry)) return;
        raw += 1;
        const packageName = typeof entry.packageName === 'string' && entry.packageName !== '' ? entry.packageName : '—';
        const remain = typeof entry.remain === 'number' ? entry.remain : 0;
        const size = typeof entry.size === 'number' ? entry.size : 0;
        const expiresAt = typeof entry.expiresAt === 'number' && entry.expiresAt > 0 ? entry.expiresAt : undefined;
        const current = grouped.get(packageName);
        if (current === undefined) {
          grouped.set(packageName, { packageName: packageName, remain: remain, size: size, expiresAt: expiresAt });
          return;
        }
        current.remain += remain;
        current.size += size;
        if (expiresAt !== undefined && (current.expiresAt === undefined || expiresAt < current.expiresAt)) current.expiresAt = expiresAt;
      });
      const groups = [];
      grouped.forEach(function push(group) {
        groups.push(group);
      });
      groups.sort(function compare(left, right) {
        const a = left.expiresAt === undefined ? Number.MAX_SAFE_INTEGER : left.expiresAt;
        const b = right.expiresAt === undefined ? Number.MAX_SAFE_INTEGER : right.expiresAt;
        return a - b;
      });
      return { groups: groups, raw: raw };
    }

    /**
     * The first aggregated group that still carries balance and expires inside
     * CREDIT_WARNING_MS, or undefined. Groups are already expiry-sorted.
     */
    function expiringGroup(groups, now) {
      for (let index = 0; index < groups.length; index += 1) {
        const group = groups[index];
        if (group.remain <= 0 || group.expiresAt === undefined) continue;
        if (group.expiresAt > now + CREDIT_WARNING_MS) return undefined;
        return group;
      }
      return undefined;
    }

    /**
     * A token count for the model surface, the way the screenshot rounds it:
     * 1000000 and 1048576 become `1M`, 960000 becomes `960K`, 128000 `128K`.
     */
    function compactWindow(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '';
      if (value >= 1000000) {
        const millions = Math.round((value / 1000000) * 10) / 10;
        return (millions % 1 === 0 ? millions.toFixed(0) : millions.toFixed(1)) + 'M';
      }
      if (value >= 1000) return Math.round(value / 1000) + 'K';
      return String(Math.round(value));
    }

    /** A context window as a short label: 1.1M, 250K, or the plain number. */
    function windowLabel(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '';
      if (value >= 1000000) return (value / 1000000).toFixed(1) + 'M';
      if (value >= 1000) return Math.round(value / 1000) + 'K';
      return String(Math.round(value));
    }

    /**
     * The compact context line for a model row: `1.1M / 1.0M` when the headroom
     * patch reports an adjusted window above the upstream one, otherwise one
     * figure (or nothing when the provider reports none).
     */
    function contextWindowLabel(model) {
      const adjusted = windowLabel(model.contextWindow);
      const declared = windowLabel(model.contextWindowDeclared);
      if (adjusted === '') return declared;
      if (declared === '' || declared === adjusted) return adjusted;
      return adjusted + ' / ' + declared;
    }

    /** The upstream multiplier a model row carries, parsed for the free test. */
    function modelRateValue(model) {
      if (typeof model.credits !== 'string' || model.credits.trim() === '') return undefined;
      const parsed = Number(model.credits.trim().replace(/^[xX]/, ''));
      return Number.isFinite(parsed) ? parsed : undefined;
    }

    /** Free by multiplier (`x0.00`) or by the upstream `free` badge. */
    function isFreeModel(model) {
      if (model.free === true) return true;
      const rate = modelRateValue(model);
      return rate !== undefined && rate === 0;
    }

    /** Short region tag for the composer pill. */
    function regionShort(t, id) {
      return id === 'cn' ? t('creditRegionCn') : t('creditRegionGlobal');
    }

    /** One readable line for a reload report, or null when none has run. */
    function reloadText(t, reload) {
      if (!asRecord(reload) || reload.at === null || reload.at === undefined) return null;
      const state = reload.ok === true ? t('reloadOk') : t('reloadFailed');
      let line = tf(t, 'reloadLine', { at: String(reload.at), state: state });
      if (reload.ok === true && typeof reload.application === 'string' && reload.application !== '') {
        line = line + ' · ' + tf(t, 'reloadDetail', { entry: String(reload.entryId || ''), application: reload.application });
      } else if (reload.ok !== true && typeof reload.detail === 'string' && reload.detail !== '') {
        line = line + ' · ' + reload.detail;
      }
      return line;
    }

    /** `workbuddy-accounts-<timestamp>.json` without filesystem-hostile characters. */
    function exportName() {
      return 'workbuddy-accounts-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    }

    /**
     * Hand a JSON document to the browser's download machinery.
     *
     * The anchor is never attached to the document: a detached click is enough in
     * every current browser, and this file must not write to `document.body`. The
     * object URL is released on a short delay because the download reads it
     * asynchronously; that timer only frees the URL, captures no component state,
     * and therefore leaves nothing for an unmount to update or leak.
     */
    function downloadJson(records, name) {
      const blob = new Blob([JSON.stringify(records, null, 2) + '\n'], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.rel = 'noopener';
      anchor.click();
      setTimeout(function release() {
        try {
          URL.revokeObjectURL(url);
        } catch (error) {
          /* the document may already be gone */
        }
      }, 1000);
    }

    /** The one-line summary the bundle page shows for `view === 'summary'`. */
    function SummaryLine(props) {
      const t = typeof props.t === 'function' ? props.t : boundCopy();
      const state = props.state;
      if (state.phase === 'loading') return h('span', { style: styles.summary }, t('summaryLoading'));
      if (state.phase !== 'ready' || !asRecord(state.data)) {
        return h('span', { style: styles.summary }, t('summaryUnavailable'));
      }
      const data = state.data;
      const version = asRecord(data.kit) && typeof data.kit.version === 'string' ? data.kit.version : '?';
      const accounts = Array.isArray(data.accounts)
        ? data.accounts.reduce(function count(total, region) {
            return total + (asRecord(region) && Array.isArray(region.accounts) ? region.accounts.length : 0);
          }, 0)
        : 0;
      return h('span', { style: styles.summary, 'data-workbuddy-kit-summary': true },
        tf(t, 'summaryLine', { version: version, accounts: accounts }));
    }

    /**
     * The bundle's Settings page: accounts, dense model table, auto check-in,
     * connectivity tests, and context headroom.
     */
    function SettingsSection(props) {
      const t = typeof props.t === 'function' ? props.t : boundCopy();
      const kit = useJson(KIT_STATUS_PATH, true);
      const provider = useJson(PROVIDER_STATUS_PATH, true);
      const kitState = kit[0];
      const reloadKit = kit[1];
      const providerState = provider[0];
      const reloadProvider = provider[1];
      const replaceProvider = provider[2];
      const [busy, setBusy] = React.useState(null);
      const [note, setNote] = React.useState(null);
      // Per-model probe answers, keyed by model id (probing is model-scoped, not
      // region-scoped), plus the bulk run state and its consent notice.
      const [testResults, setTestResults] = React.useState({});
      const [bulkBusy, setBulkBusy] = React.useState(null);
      const [bulkNotice, setBulkNotice] = React.useState(null);
      const [refreshingModels, setRefreshingModels] = React.useState(false);
      const [tierBusy, setTierBusy] = React.useState(null);
      const alive = useAlive();
      // The forced credits/catalog read is a direct GET, so it owns its controller.
      const catalogInFlight = React.useRef(null);
      React.useEffect(function abortCatalogRefresh() {
        return function cleanup() {
          if (catalogInFlight.current !== null) {
            catalogInFlight.current.abort();
            catalogInFlight.current = null;
          }
        };
      }, []);
      // One control request at a time (the buttons disable while busy), so a single
      // controller is enough to make that request abortable when the page closes.
      const inFlight = React.useRef(null);
      React.useEffect(function abortOnUnmount() {
        return function cleanup() {
          if (inFlight.current !== null) {
            inFlight.current.abort();
            inFlight.current = null;
          }
        };
      }, []);

      const reloadAll = React.useCallback(function reloadAll() {
        reloadKit();
        reloadProvider();
      }, [reloadKit, reloadProvider]);

      const kitData = asRecord(kitState.data) ? kitState.data : null;
      const providerData = asRecord(providerState.data) ? providerState.data : null;
      const bundledState = kitData !== null && asRecord(kitData.provider) && typeof kitData.provider.state === 'string'
        ? kitData.provider.state : null;
      const key = providerData !== null && typeof providerData.controlKey === 'string' ? providerData.controlKey : undefined;
      const kitKey = kitData !== null && typeof kitData.key === 'string' ? kitData.key : undefined;
      const kitRegions = kitData !== null && Array.isArray(kitData.accounts) ? kitData.accounts : [];
      const regions = providerData !== null && Array.isArray(providerData.regions) ? providerData.regions.filter(asRecord) : [];
      const signedInRegions = regions.filter(function signed(region) { return region.signedIn === true; });
      const available = providerData !== null && key !== undefined;
      const disabled = !available || busy !== null;

      const regionIdOf = function regionIdOf(region, index) {
        return asRecord(region) && typeof region.region === 'string' ? region.region : String(index);
      };
      const scopeOf = function scopeOf(region) {
        return asRecord(region) && typeof region.scope === 'string' ? region.scope : 'free';
      };
      const modelsOf = function modelsOf(region) {
        return asRecord(region) && Array.isArray(region.models) ? region.models.filter(asRecord) : [];
      };
      const freeIdsOf = function freeIdsOf(region) {
        return asRecord(region) && Array.isArray(region.freeIds) ? region.freeIds.filter(function keep(entry) { return typeof entry === 'string'; }) : [];
      };
      // The scope decides which models a bulk toggle covers: the provider's own
      // `freeIds` when it reports them, else each model's `free` badge.
      const inScope = function inScope(region, model) {
        if (scopeOf(region) !== 'free') return true;
        // `freeIds` may be empty or partial, so the multiplier is the fallback
        // that keeps the bulk buttons covering what the badges call free.
        const ids = freeIdsOf(region);
        if (ids.length > 0 && ids.indexOf(String(model.id)) !== -1) return true;
        return isFreeModel(model);
      };

      const run = function run(body, id, after) {
        if (!available || busy !== null) return;
        setBusy(id);
        setNote(null);
        const controller = new AbortController();
        inFlight.current = controller;
        postProvider(key, body, controller.signal).then(function finished(result) {
          if (inFlight.current === controller) inFlight.current = null;
          if (!alive.current) return;
          setBusy(null);
          if (!result.ok) {
            setNote({ ok: false, text: failureText(t, result, 'settingsActionFailed') });
            reloadProvider();
            return;
          }
          if (typeof after === 'function') after(result.payload);
          // Every action rewrites provider state that the status document
          // reports, so the section re-reads it instead of assuming the write.
          reloadProvider();
        });
      };

      const connect = function connect(region) {
        run({ action: 'connectivity', region: region }, 'connect:' + region, function shown(payload) {
          const ok = asRecord(payload) && (payload.ok === true || payload.state === 'ok');
          setNote({ ok: ok === true, text: connectivityText(t, payload) });
        });
      };

      const bulk = function bulk(region, id, enabled) {
        const models = modelsOf(region).filter(function keep(model) { return inScope(region, model); });
        if (models.length === 0) return;
        run({
          action: 'setModelsEnabled',
          models: models.map(function idOf(model) { return String(model.id); }),
          enabled: enabled,
          region: id
        }, 'bulk:' + id + (enabled ? ':on' : ':off'));
      };

      const scopeControl = function scopeControl(region, id, current) {
        return h('span', { className: 'wbk-seg' }, ['free', 'all'].map(function each(scope) {
          const active = current === scope;
          return h('button', {
            key: 'scope-' + scope, type: 'button',
            className: active ? 'wbk-seg-btn wbk-seg-active' : 'wbk-seg-btn',
            'aria-pressed': active,
            'aria-label': tf(t, 'settingsScopeAria', {
              region: regionLabel(t, id),
              scope: scope === 'free' ? t('settingsFree') : t('settingsAll')
            }),
            disabled: disabled,
            onClick: function onClick() {
              run({ action: 'setScope', scope: scope, region: id }, 'scope:' + id);
            }
          }, scope === 'free' ? t('settingsFree') : t('settingsAll'));
        }));
      };

      const refreshStatus = function refreshStatus() {
        if (refreshingModels) return;
        setRefreshingModels(true);
        const controller = new AbortController();
        catalogInFlight.current = controller;
        fetch(PROVIDER_STATUS_PATH + '?refresh=1', {
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
          signal: controller.signal
        })
          .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + String(response.status));
            return response.json();
          })
          .then(function (document) {
            if (catalogInFlight.current === controller) catalogInFlight.current = null;
            if (!alive.current) return;
            setRefreshingModels(false);
            // The forced read returns the same document the section renders from,
            // so it replaces the status in place instead of triggering a second GET.
            replaceProvider(document);
          })
          .catch(function (error) {
            if (catalogInFlight.current === controller) catalogInFlight.current = null;
            if (!alive.current || (error && error.name === 'AbortError')) return;
            setRefreshingModels(false);
            setNote({ ok: false, text: tf(t, 'settingsActionFailed', { message: String((error && error.message) || error) }) });
          });
      };

      /**
       * Send one real chat request for a model (`testModel`), through that
       * region's credential. `reasoning-probe` answers used to live here, but that
       * action only detects reasoning efforts and answered "does not need
       * detection" for ordinary models, so nothing the user clicked appeared to
       * work. This one measures wall time (and first-byte time when reported).
       */
      const testOne = async function testOne(modelId, region, kind) {
        if (!available || key === undefined) return null;
        setTestResults(function mark(previous) {
          const next = { ...previous };
          next[modelId] = { tone: 'busy', text: t('modelProbing') };
          return next;
        });
        const result = await postProvider(key, { action: 'testModel', model: modelId, region: region });
        if (!alive.current) return null;
        const payload = result.payload;
        const state = asRecord(payload) && typeof payload.state === 'string' ? payload.state : '';
        const ok = result.ok === true && state === 'ok';
        const ms = asRecord(payload) && typeof payload.ms === 'number' ? payload.ms : undefined;
        const firstByteMs = asRecord(payload) && typeof payload.firstByteMs === 'number' ? payload.firstByteMs : undefined;
        let text;
        if (ok) {
          text = kind === 'speed' && firstByteMs !== undefined
            ? tf(t, 'modelSpeedResult', { firstByteMs: firstByteMs, ms: ms === undefined ? '—' : ms })
            : ms === undefined ? t('modelOk') : tf(t, 'modelTestOk', { ms: ms });
        } else {
          const reason = asRecord(payload) ? firstText([payload.reason, payload.message, payload.error]) : undefined;
          const status = asRecord(payload) && typeof payload.status === 'number' ? 'HTTP ' + String(payload.status) : undefined;
          const fallback = reason !== undefined ? reason
            : status !== undefined ? status
            : result.detail !== '' ? result.detail
            : result.error !== '' ? result.error : '—';
          text = tf(t, 'modelTestFailed', { reason: fallback });
        }
        setTestResults(function mark(previous) {
          const next = { ...previous };
          next[modelId] = { tone: ok ? 'ok' : 'bad', text: text };
          return next;
        });
        return {
          ok: ok,
          text: text,
          // A region without a credential fails identically for every model, so the
          // bulk run stops instead of burning through the whole list.
          // The provider words this as `no credential: ...` (and sometimes names
          // the credential source), so match the pattern rather than one string.
          noCredential: !ok && /\bno\b[\s\S]{0,40}credential|credential[\s\S]{0,20}(missing|not found)/i.test(text)
        };
      };

      /**
       * Bulk test: sequential (each row's answer lands as it goes), one
       * confirmation for the batch, and only a missing credential stops the loop —
       * an ordinary failure is just that row's result.
       */
      const bulkTest = async function bulkTest(which, kind) {
        if (!available || bulkBusy !== null) return;
        const targets = [];
        const seen = {};
        regions.forEach(function each(region) {
          const regionId = String(region.region || '');
          modelsOf(region).forEach(function eachModel(model) {
            if (which === 'enabled' && model.enabled === false) return;
            const key = regionId + '/' + String(model.id);
            if (seen[key] === true) return;
            seen[key] = true;
            targets.push({ model: String(model.id), region: regionId });
          });
        });
        if (targets.length === 0) return;
        if (!window.confirm(t('modelBulkConfirm'))) return;
        setBulkBusy(kind);
        setBulkNotice(null);
        for (let index = 0; index < targets.length; index += 1) {
          if (!alive.current) break;
          const outcome = await testOne(targets[index].model, targets[index].region, kind);
          if (outcome === null) break;
          if (outcome.noCredential) {
            if (alive.current) setBulkNotice(tf(t, 'modelNoCredentialNotice', { message: outcome.text }));
            break;
          }
        }
        if (alive.current) setBulkBusy(null);
      };

      const modelRow = function modelRow(region, id, model) {
        const modelId = String(model.id);
        const enabled = model.enabled !== false;
        const selectable = model.selectable !== false;
        const name = typeof model.name === 'string' && model.name !== '' ? model.name : modelId;
        const badges = [];
        if (isFreeModel(model)) {
          badges.push(h('span', { key: 'free', className: 'wbk-pill wbk-pill--ok' }, t('settingsFree')));
        } else if (typeof model.credits === 'string' && model.credits.trim() !== '') {
          badges.push(h('span', { key: 'rate', className: 'wbk-pill' }, tf(t, 'modelRate', { rate: model.credits.trim() })));
        } else {
          badges.push(h('span', { key: 'rate', className: 'wbk-pill wbk-pill--muted' }, t('modelRateUnknown')));
        }
        const promo = Array.isArray(model.badges)
          ? model.badges.filter(function keep(label) { return typeof label === 'string' && label !== ''; })
          : [];
        promo.forEach(function eachPromo(label) {
          badges.push(h('span', { key: 'promo-' + label, className: 'wbk-pill wbk-pill--brand' }, label));
        });
        if (!selectable) {
          badges.push(h('span', { key: 'off', className: 'wbk-pill wbk-pill--muted' }, t('modelNotSelectable')));
        }

        const declared = typeof model.contextWindowDeclared === 'number' && model.contextWindowDeclared > 0
          ? model.contextWindowDeclared
          : typeof model.contextWindow === 'number' && model.contextWindow > 0 ? model.contextWindow : null;
        // The effective window, not the declaration: a tier cap and the headroom
        // both show through `contextWindow`, so this is what the row really runs.
        const effective = typeof model.contextWindow === 'number' && model.contextWindow > 0 ? model.contextWindow : declared;
        const maxOutput = typeof model.maxTokens === 'number' && model.maxTokens > 0 ? compactWindow(model.maxTokens) : '';
        const efforts = Array.isArray(model.efforts)
          ? model.efforts.filter(function keep(entry) { return typeof entry === 'string' && entry !== ''; })
          : [];
        const facts = [
          effective === null ? null : tf(t, 'modelMaxContext', { window: compactWindow(effective) }),
          maxOutput === '' ? null : tf(t, 'modelMaxOutput', { tokens: maxOutput }),
          efforts.length === 0 ? null : tf(t, 'modelEfforts', { list: efforts.join(' / ') })
        ].filter(function keep(value) { return value !== null; });
        const result = testResults[modelId];
        const rowBusy = disabled || bulkBusy !== null;

        // Context tiers are downward caps: choosing one below the model's declared
        // window can overflow a session that already holds more, so that case asks
        // first. `auto` only returns to the declaration and never asks.
        const currentTier = typeof model.contextTier === 'string' && model.contextTier !== '' ? model.contextTier : 'auto';
        const chooseTier = function chooseTier(tier) {
          if (disabled || tierBusy !== null || tier === currentTier) return;
          const option = MODEL_CONTEXT_TIERS.filter(function same(entry) { return entry.value === tier; })[0];
          if (option !== undefined && declared !== null && option.tokens < declared) {
            if (!window.confirm(tf(t, 'modelTierConfirm', { model: name, window: compactWindow(option.tokens) }))) return;
          }
          setTierBusy(modelId);
          postProvider(key, { action: 'setModelContextTier', model: modelId, tier: tier }).then(function applied(result) {
            if (!alive.current) return;
            setTierBusy(null);
            if (!result.ok) {
              setNote({ ok: false, text: failureText(t, result, 'settingsActionFailed') });
              return;
            }
            // The tier rewrites the model's window, so the section re-reads status.
            reloadProvider();
          });
        };

        // Thinking is a declared capability, not something this account can toggle:
        // the catalog answers onlyReasoning for every CN model, and offering `off`
        // is exactly the 11133 trap upstream fixed. Render state, never a control.
        const thinkingNode = (function thinkingState() {
          const only = model.onlyReasoning === true;
          const can = model.canDisableThinking === true;
          if (only && can) {
            return h('span', { key: 'thinking', className: 'wbk-pill wbk-pill--muted', title: t('modelThinkingOfferedTitle') }, t('modelThinkingOffered'));
          }
          if (only) {
            return h('span', { key: 'thinking', className: 'wbk-pill wbk-pill--brand', title: t('modelOnlyReasoningNote') }, t('modelOnlyReasoning'));
          }
          if (!can) {
            return h('span', { key: 'thinking', className: 'wbk-pill wbk-pill--muted', title: t('modelThinkingLocked') }, t('modelThinkingLockedWord'));
          }
          return h('span', { key: 'thinking', className: 'wbk-pill wbk-pill--muted' }, t('modelThinkingAvailable'));
        })();

        const imagesDisabled = disabled || model.supportsImages !== true;

        return h('div', {
          key: 'model-' + id + '-' + modelId,
          className: enabled && selectable ? 'wbk-model-row' : 'wbk-model-row wbk-model-row--muted'
        },
          h('div', { className: 'wbk-row-head' },
            h('span', { style: styles.modelNameLine },
              h('input', {
                key: 'enabled', type: 'checkbox',
                className: 'wbk-checkbox',
                checked: enabled,
                disabled: disabled || !selectable,
                title: tf(t, 'settingsModelAria', { model: name }),
                'aria-label': tf(t, 'settingsModelAria', { model: name }),
                onChange: function onChange() {
                  run({ action: 'setModelEnabled', model: modelId, enabled: !enabled, region: id }, 'model:' + id + ':' + modelId);
                }
              }),
              h('span', { className: 'wbk-row-title' }, name),
              badges),
            h('span', { className: 'wbk-model-controls' },
              h('label', {
                key: 'images',
                className: imagesDisabled ? 'wbk-check wbk-check--disabled' : 'wbk-check',
                title: model.supportsImages === true ? undefined : t('modelImagesUnsupported')
              },
                h('input', {
                  type: 'checkbox',
                  className: 'wbk-checkbox',
                  checked: model.imagesEnabled === true,
                  disabled: imagesDisabled,
                  title: model.supportsImages === true ? t('modelImages') : t('modelImagesUnsupported'),
                  onChange: function onChange() {
                    run({ action: 'setModelImages', model: modelId, enabled: model.imagesEnabled !== true }, 'images:' + modelId);
                  }
                }),
                h('span', null, t('modelImages'))),
              thinkingNode,
              h('span', {
                key: 'context', className: 'wbk-seg wbk-seg--compact',
                role: 'radiogroup',
                title: t('modelContextTierHint'),
                'aria-label': t('modelContextTierLabel')
              },
                MODEL_CONTEXT_TIERS.map(function eachTier(option) {
                  const active = currentTier === option.value;
                  const blocked = disabled || tierBusy !== null;
                  return h('button', {
                    key: 'tier-' + option.value, type: 'button', role: 'radio',
                    'aria-checked': active,
                    'aria-label': tf(t, 'modelContextAria', { window: compactWindow(option.tokens) }),
                    disabled: blocked,
                    className: active ? 'wbk-seg-btn wbk-seg-active' : 'wbk-seg-btn',
                    onClick: function onClick() { chooseTier(option.value); }
                  }, compactWindow(option.tokens));
                }),
                h('button', {
                  key: 'tier-auto', type: 'button', role: 'radio',
                  'aria-checked': currentTier === 'auto',
                  'aria-label': t('modelTierAuto'),
                  disabled: disabled || tierBusy !== null,
                  className: currentTier === 'auto' ? 'wbk-seg-btn wbk-seg-active' : 'wbk-seg-btn',
                  onClick: function onClick() { chooseTier('auto'); }
                }, t('modelTierAuto'))),
              h('button', {
                key: 'test', type: 'button',
                className: 'wbk-btn wbk-btn--sm',
                disabled: rowBusy,
                onClick: function onClick() { testOne(modelId, id, 'test'); }
              }, t('modelTest')),
              h('button', {
                key: 'speed', type: 'button',
                className: 'wbk-btn wbk-btn--sm',
                disabled: rowBusy,
                onClick: function onClick() { testOne(modelId, id, 'speed'); }
              }, t('modelSpeed')))),
          facts.length === 0 && result === undefined ? null : h('div', { className: 'wbk-model-meta' },
            facts.length === 0 ? null : h('span', null, facts.join(' · ')),
            result === undefined
              ? null
              : h('span', {
                  className: result.tone === 'ok'
                    ? 'wbk-pill wbk-pill--ok'
                    : result.tone === 'busy'
                      ? 'wbk-pill wbk-pill--brand'
                      : 'wbk-pill wbk-pill--err'
                }, result.text)),
          selectable ? null : h('span', { style: { ...styles.problems, paddingInlineStart: '22px' } }, t('modelNotSelectableHint')));
      };

      // Offered+enabled first, then disabled-but-offered, then models the current
      // account cannot use; the upstream order is preserved inside each group.
      const orderedModels = function orderedModels(region) {
        const rank = function rank(model) {
          const selectable = model.selectable !== false;
          if (!selectable) return 2;
          return model.enabled === false ? 1 : 0;
        };
        return modelsOf(region)
          .map(function wrap(model, index) { return { model: model, index: index, rank: rank(model) }; })
          .sort(function compare(left, right) {
            return left.rank === right.rank ? left.index - right.index : left.rank - right.rank;
          })
          .map(function unwrap(entry) { return entry.model; });
      };

      const checkinOn = providerData !== null && typeof providerData.autoCheckin === 'boolean'
        ? providerData.autoCheckin
        : regions.some(function on(region) { return asRecord(region.checkin) && region.checkin.enabled === true; });
      const checkinSupported = regions.some(function on(region) { return asRecord(region.checkin) && region.checkin.supported === true; });

      const headroomTier = providerData !== null && typeof providerData.contextWindowHeadroom === 'string' ? providerData.contextWindowHeadroom : null;
      const headroomReady = headroomTier !== null;
      const tiers = providerData !== null && Array.isArray(providerData.contextWindowHeadroomTiers)
        ? providerData.contextWindowHeadroomTiers.filter(function keep(tier) { return HEADROOM_TIERS.indexOf(tier) !== -1; })
        : [];
      const headroomTiers = tiers.length > 0 ? tiers : HEADROOM_TIERS;

      let unavailable = null;
      if (!available) {
        if (bundledState !== null && bundledState !== 'mounted') {
          unavailable = tf(t, 'settingsUnavailableVendor', { state: vendorStateLabel(t, bundledState) });
        } else {
          unavailable = t('settingsUnavailable');
        }
      }

      const stateLines = regions.map(function each(region, index) {
        const id = regionIdOf(region, index);
        const signedIn = region.signedIn === true;
        return h('div', { key: 'state-' + id, className: 'wbk-row' },
          h('span', { className: 'wbk-row-title' }, regionLabel(t, id)),
          h('span', { className: 'wbk-inline' },
            h('span', { className: signedIn ? 'wbk-pill wbk-pill--ok' : 'wbk-pill wbk-pill--muted' },
              h('span', { className: signedIn ? 'wbk-dot wbk-dot--on' : 'wbk-dot wbk-dot--off', 'aria-hidden': true }),
              signedIn ? t('signedIn') : t('signedOut')),
            h('span', { className: 'wbk-facts' },
              tf(t, 'accountsCount', { count: Array.isArray(region.accounts) ? region.accounts.length : 0 }) + ' · ' +
              scopeLabel(t, typeof region.scope === 'string' ? region.scope : undefined))));
      });

      // "已启用 {n} 个" counts distinct model ids, because the two regions share a
      // catalog and the same model must not be counted twice.
      const enabledModelCount = (function countEnabled() {
        const seen = {};
        let count = 0;
        regions.forEach(function each(region) {
          modelsOf(region).forEach(function eachModel(model) {
            if (model.enabled === false) return;
            const id = String(model.id);
            if (seen[id] === true) return;
            seen[id] = true;
            count += 1;
          });
        });
        return count;
      })();

      const modelBlocks = regions.map(function each(region, index) {
        const id = regionIdOf(region, index);
        const models = orderedModels(region);
        const enabledHere = models.filter(function on(model) { return model.enabled !== false; }).length;
        return h('div', { key: 'models-' + id, className: 'wbk-stacked-row' },
          h('div', { className: 'wbk-row-head' },
            h('span', { style: styles.modelNameLine },
              h('span', { className: 'wbk-row-title' }, regionLabel(t, id)),
              h('span', { className: 'wbk-pill' }, tf(t, 'modelsEnabledCount', { count: enabledHere }))),
            scopeControl(region, id, scopeOf(region))),
          models.length === 0
            ? h('span', { className: 'wbk-hint' }, t('settingsNoModels'))
            : h('div', { className: 'wbk-model-list' }, models.map(function row(model) { return modelRow(region, id, model); })),
          h('div', { className: 'wbk-actions' },
            h('button', {
              type: 'button', className: 'wbk-btn wbk-btn--sm', disabled: disabled,
              onClick: function onClick() { bulk(region, id, true); }
            }, t('settingsEnableAll')),
            h('button', {
              type: 'button', className: 'wbk-btn wbk-btn--sm', disabled: disabled,
              onClick: function onClick() { bulk(region, id, false); }
            }, t('settingsDisableAll'))));
      });

      // Without a provider there are no configured regions, but the two the
      // provider supports are known, so the check buttons still render disabled
      // rather than the section collapsing into a single line.
      const connectIds = regions.length > 0
        ? regions.map(function idOf(region, index) { return regionIdOf(region, index); })
        : available ? [] : ['global', 'cn'];

      return h('div', { className: 'wbk-root wbk-settings', 'data-workbuddy-kit-settings': true },
        h('div', { className: 'wbk-head' },
          h('h3', { className: 'wbk-title' }, t('settingsTitle')),
          h('span', { className: 'wbk-head-spacer' },
            h('button', { type: 'button', className: 'wbk-btn', onClick: reloadAll }, t('refresh')))),
        unavailable === null ? null : h('p', { className: 'wbk-banner wbk-banner--warn', role: 'status' }, unavailable),
        stateLines.length === 0 ? null : h('div', { className: 'wbk-section' },
          h('span', { key: 'title', className: 'wbk-section-title' }, t('settingsStateTitle')),
          h('div', { key: 'lines', className: 'wbk-rows' }, stateLines)),
        key !== undefined && regions.length > 0
          ? h(LoginBlock, {
              key: 'login', t: t, controlKey: key,
              regions: regions, signedInRegions: signedInRegions,
              onChanged: reloadAll
            })
          : null,
        h(AccountsBlock, {
          key: 'accounts', t: t, regions: kitRegions, providerKey: key,
          providerRegions: regions, onStatusRefresh: replaceProvider, onChanged: reloadAll
        }),
        h(ImportBlock, { key: 'import', t: t, kitKey: kitKey, onChanged: reloadAll }),
        h(ExportBlock, { key: 'export', t: t, kitKey: kitKey }),
        h('div', { className: 'wbk-section' },
          h('div', { key: 'title-row', className: 'wbk-head' },
            h('span', { key: 'title', className: 'wbk-section-title' }, t('modelsTitle')),
            h('span', { key: 'count', className: 'wbk-pill wbk-pill--metric' }, tf(t, 'modelsEnabledCount', { count: enabledModelCount })),
            h('span', { key: 'actions', className: 'wbk-head-spacer' },
              h('button', {
                key: 'refresh', type: 'button', className: 'wbk-btn wbk-btn--sm',
                disabled: refreshingModels, onClick: refreshStatus
              }, refreshingModels ? t('modelRefreshBusy') : t('modelRefresh')),
              h('button', {
                key: 'test-enabled', type: 'button', className: 'wbk-btn wbk-btn--sm',
                disabled: disabled || bulkBusy !== null,
                onClick: function onClick() { bulkTest('enabled', 'test'); }
              }, bulkBusy === null ? t('modelTestEnabled') : t('modelProbing')),
              h('button', {
                key: 'test-all', type: 'button', className: 'wbk-btn wbk-btn--sm',
                disabled: disabled || bulkBusy !== null,
                onClick: function onClick() { bulkTest('all', 'test'); }
              }, t('modelTestAll')),
              h('button', {
                key: 'speed-enabled', type: 'button', className: 'wbk-btn wbk-btn--sm',
                disabled: disabled || bulkBusy !== null,
                onClick: function onClick() { bulkTest('enabled', 'speed'); }
              }, bulkBusy === 'speed' ? t('modelProbing') : t('modelSpeedEnabled')))),
          bulkNotice === null ? null : h('p', { key: 'notice', className: 'wbk-banner wbk-banner--warn', role: 'status' }, bulkNotice),
          modelBlocks.length === 0
            ? h('span', { key: 'hint', className: 'wbk-hint' }, t('settingsModelsHint'))
            : h('div', { key: 'rows', className: 'wbk-rows' }, modelBlocks)),
        h('div', { className: 'wbk-section' },
          h('div', { key: 'head', className: 'wbk-head' },
            h('span', { key: 'title', className: 'wbk-section-title' }, t('settingsCheckinTitle')),
            h('span', { key: 'spacer', className: 'wbk-head-spacer' },
              h('button', {
                key: 'switch', type: 'button', role: 'switch',
                'aria-checked': checkinOn,
                className: 'wbk-switch',
                disabled: disabled || !checkinSupported,
                onClick: function onClick() {
                  run({ action: 'setAutoCheckin', enabled: !checkinOn }, 'checkin');
                }
              },
                h('span', { className: 'wbk-switch-track', 'aria-hidden': true },
                  h('span', { className: 'wbk-switch-thumb' })),
                h('span', null, checkinOn ? t('on') : t('off'))))),
          regions.length > 0 && !checkinSupported
            ? h('span', { key: 'unsupported', className: 'wbk-hint' }, t('settingsCheckinUnsupported'))
            : null),
        h('div', { className: 'wbk-section' },
          h('span', { key: 'title', className: 'wbk-section-title' }, t('settingsConnectTitle')),
          h('div', { key: 'actions', className: 'wbk-actions' }, connectIds.map(function each(id) {
            const busyHere = busy === 'connect:' + id;
            return h('button', {
              key: 'connect-' + id, type: 'button',
              className: 'wbk-btn',
              disabled: disabled,
              onClick: function onClick() { connect(id); }
            }, regionLabel(t, id) + ' · ' + (busyHere ? t('settingsConnectBusy') : t('settingsConnect')));
          }))),
        h('div', { className: 'wbk-section' },
          h('span', { key: 'title', className: 'wbk-section-title' }, t('headroomTitle')),
          h('span', { key: 'hint', className: 'wbk-hint' }, t('headroomHint')),
          h('div', { key: 'control', className: 'wbk-actions', role: 'group', 'aria-label': t('headroomTitle') },
            h('span', { className: 'wbk-seg' }, headroomTiers.map(function each(tier) {
              const active = headroomTier === tier;
              return h('button', {
                key: 'tier-' + tier, type: 'button',
                className: active ? 'wbk-seg-btn wbk-seg-active' : 'wbk-seg-btn',
                'aria-pressed': active,
                'aria-label': tf(t, 'headroomAria', { percent: tier }),
                disabled: disabled || !headroomReady,
                onClick: function onClick() {
                  run({ action: 'setContextWindowHeadroom', tier: tier }, 'headroom');
                }
              }, tf(t, 'headroomOption', { percent: tier }));
            }))),
          available && !headroomReady
            ? h('span', { key: 'unavailable', style: styles.warn }, t('settingsHeadroomUnavailable'))
            : null),
        note === null ? null : h('p', { key: 'note', role: 'status', className: note.ok ? 'wbk-banner wbk-banner--ok' : 'wbk-banner wbk-banner--err' }, note.text),
        h('span', { key: 'footer', className: 'wbk-hint' }, t('settingsFooter')));
    }

    /**
     * Runtime state: bundled provider lifecycle, manual reload, and per-region summary.
     */
    function ProviderSection(props) {
      const t = props.t;
      const status = props.status;
      const provider = props.provider;
      const bundled = asRecord(props.bundled) ? props.bundled : {};
      const reloadInfo = props.reload;
      const key = props.kitKey;
      const changed = props.onChanged;
      const [reloading, setReloading] = React.useState(false);
      const [reloadMsg, setReloadMsg] = React.useState(null);
      const alive = useAlive();

      const triggerReload = function triggerReload() {
        if (key === undefined || reloading) return;
        setReloading(true);
        setReloadMsg(null);
        postKit(key, { action: 'reload' }).then(function finished(result) {
          if (!alive.current) return;
          setReloading(false);
          if (!result.ok) {
            setReloadMsg({ ok: false, text: failureText(t, result, 'providerReloadFailed') });
            return;
          }
          setReloadMsg({ ok: true, text: t('providerReloadOk') });
          changed();
        });
      };

      const mountState = typeof bundled.state === 'string' ? bundled.state : 'idle';
      const title = h('div', { className: 'wbk-head' },
        h('span', { className: 'wbk-section-title' }, t('providerTitle')),
        h('span', { className: 'wbk-pill wbk-pill--' + vendorStateTone(mountState) }, vendorStateLabel(t, mountState)),
        provider === null ? null
          : h('span', { className: provider.status === 'signed-in' ? 'wbk-pill wbk-pill--ok' : 'wbk-pill wbk-pill--muted' },
              h('span', { className: provider.status === 'signed-in' ? 'wbk-dot wbk-dot--on' : 'wbk-dot wbk-dot--off', 'aria-hidden': true }),
              provider.status === 'signed-in' ? t('signedIn') : t('signedOut')),
        h('span', { className: 'wbk-head-spacer' },
          h('button', {
            type: 'button', className: 'wbk-btn wbk-btn--sm',
            disabled: key === undefined || reloading,
            onClick: triggerReload
          }, reloading ? t('providerReloadBusy') : t('providerReload'))));

      const meta = [];
      if (typeof bundled.at === 'string' && bundled.at !== '') {
        meta.push(h('span', { key: 'started', className: 'wbk-facts' }, tf(t, 'vendorAt', { at: bundled.at })));
      }
      if (typeof bundled.note === 'string' && bundled.note !== '') {
        meta.push(h('p', { key: 'note', className: 'wbk-banner wbk-banner--warn', role: 'status' }, bundled.note));
      }
      if (typeof bundled.error === 'string' && bundled.error !== '') {
        meta.push(h('p', { key: 'error', className: 'wbk-banner wbk-banner--err', role: 'status' }, bundled.error));
      }
      const reloadLine = reloadText(t, reloadInfo);
      if (reloadLine !== null) {
        meta.push(h('span', { key: 'last-reload', className: 'wbk-hint' }, t('reloadTitle') + '：' + reloadLine));
      }
      if (reloadMsg !== null) {
        meta.push(h('p', {
          key: 'reload-msg', role: 'status',
          className: reloadMsg.ok ? 'wbk-banner wbk-banner--ok' : 'wbk-banner wbk-banner--err'
        }, reloadMsg.text));
      }

      if (status.phase === 'loading') {
        return h('div', { key: 'provider', className: 'wbk-section' }, title, meta,
          h('span', { className: 'wbk-hint' }, t('providerLoading')));
      }
      if (provider === null) {
        const detail = status.code > 0
          ? tf(t, 'failed', { status: status.code })
          : status.message !== '' ? tf(t, 'network', { message: status.message }) : '';
        return h('div', { key: 'provider', className: 'wbk-section' }, title, meta,
          h('p', { className: 'wbk-banner wbk-banner--warn', role: 'status' }, t('providerUnavailable')),
          detail === '' ? null : h('span', { style: styles.problems }, detail));
      }

      const regions = Array.isArray(provider.regions) ? provider.regions : [];
      const scope = typeof provider.scope === 'string' ? provider.scope : undefined;
      const rows = regions.map(function each(region, index) {
        const id = asRecord(region) && typeof region.region === 'string' ? region.region : String(index);
        const signedIn = asRecord(region) && region.signedIn === true;
        const count = asRecord(region) && Array.isArray(region.accounts) ? region.accounts.length : 0;
        const regionScope = asRecord(region) && typeof region.scope === 'string' ? region.scope : scope;
        const checkinOn = asRecord(region) && asRecord(region.checkin) && region.checkin.enabled === true;
        const facts = [signedIn ? tf(t, 'accountsCount', { count: count }) : null, scopeLabel(t, regionScope),
          t('checkin') + ' ' + (checkinOn ? t('on') : t('off'))].filter(function keep(value) { return value !== null; });
        return h('div', { key: 'region-' + id, className: 'wbk-row' },
          h('span', { className: 'wbk-row-title' }, regionLabel(t, id)),
          h('span', { className: 'wbk-inline' },
            h('span', { className: signedIn ? 'wbk-pill wbk-pill--ok' : 'wbk-pill wbk-pill--muted' },
              h('span', { className: signedIn ? 'wbk-dot wbk-dot--on' : 'wbk-dot wbk-dot--off', 'aria-hidden': true }),
              signedIn ? t('signedIn') : t('signedOut')),
            h('span', { className: 'wbk-facts' }, facts.join(' · '))));
      });
      return h('div', { key: 'provider', className: 'wbk-section', 'data-workbuddy-kit-provider': true },
        title, meta, regions.length === 0 ? null : h('div', { className: 'wbk-rows' }, rows));
    }

    /**
     * Sign-in controls: start a login, surface the authorization URL, poll until
     * the Host reports completion. Ported from the original card unchanged — the
     * headless-host reason still applies.
     */
    function LoginBlock(props) {
      const t = props.t;
      const key = props.controlKey;
      const regions = props.regions;
      const changed = props.onChanged;
      const signedInRegions = Array.isArray(props.signedInRegions) ? props.signedInRegions : [];
      const [pending, setPending] = React.useState(null);
      const [failure, setFailure] = React.useState(null);
      const [copied, setCopied] = React.useState(false);
      const [logoutBusy, setLogoutBusy] = React.useState(null);
      const [logoutNote, setLogoutNote] = React.useState(null);
      const alive = useAlive();

      React.useEffect(
        function poll() {
          if (pending === null || key === undefined) return undefined;
          let cancelled = false;
          const timer = setInterval(function tick() {
            postProvider(key, { action: 'loginPoll', region: pending.region }).then(function (result) {
              if (cancelled || !alive.current) return;
              if (!result.ok) {
                setFailure(result.detail !== '' ? result.detail : result.error);
                setPending(null);
                return;
              }
              // `pending: true` means the upstream has not answered yet; keep polling.
              if (result.payload !== undefined && result.payload.pending === true) return;
              setPending(null);
              setFailure(null);
              changed();
            });
          }, LOGIN_POLL_MS);
          return function stop() {
            cancelled = true;
            clearInterval(timer);
          };
        },
        [pending, key, changed]
      );

      const start = function start(region) {
        if (key === undefined) return;
        setFailure(null);
        setCopied(false);
        // Open the blank tab while the click is still the trusted gesture; a tab
        // opened after an await would be blocked by every popup blocker.
        let opened = null;
        try {
          opened = window.open('about:blank', '_blank');
        } catch (error) {
          opened = null;
        }
        postProvider(key, { action: 'loginStart', region: region }).then(function (result) {
          if (!alive.current) return;
          const authUrl = result.ok && result.payload !== undefined && typeof result.payload.authUrl === 'string' && result.payload.authUrl !== ''
            ? result.payload.authUrl : undefined;
          if (authUrl === undefined) {
            if (opened !== null) {
              try {
                opened.close();
              } catch (error) {
                /* the blank tab is already gone */
              }
            }
            setFailure(result.detail !== '' ? result.detail : result.error !== '' ? result.error : 'HTTP ' + String(result.status));
            return;
          }
          if (opened !== null) {
            try {
              opened.location.replace(authUrl);
            } catch (error) {
              /* a blocked or closed tab falls back to the link below */
            }
          }
          setPending({ region: region, url: authUrl });
        });
      };

      const signOut = function signOut(region, count) {
        if (key === undefined || logoutBusy !== null) return;
        // The provider deletes every credential of the region, imported accounts
        // included, so the confirm names how many rows that is when it is known.
        const confirmText = typeof count === 'number' && count > 0
          ? tf(t, 'logoutConfirm', { region: regionLabel(t, region), count: count })
          : tf(t, 'logoutConfirmNoCount', { region: regionLabel(t, region) });
        if (!window.confirm(confirmText)) return;
        setLogoutBusy(region);
        setLogoutNote(null);
        setFailure(null);
        postProvider(key, { action: 'logout', region: region }).then(function finished(result) {
          if (!alive.current) return;
          setLogoutBusy(null);
          if (!result.ok) {
            const detail = result.detail !== '' ? result.detail : result.error !== '' ? result.error : 'HTTP ' + String(result.status);
            setLogoutNote({ ok: false, text: tf(t, 'logoutFailed', { message: detail }) });
            return;
          }
          // The provider deletes the region's credential files, so both documents
          // change: the caller reloads the provider status and the kit store.
          changed();
        });
      };

      const copy = function copy(url) {
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') return;
        navigator.clipboard.writeText(url).then(
          function done() { if (alive.current) setCopied(true); },
          function failed() { if (alive.current) setCopied(false); }
        );
      };

      // Signing in again is not destructive: the provider imports the credential
      // into the multi-account store keyed by uid, adding or updating that one
      // account, so every region keeps a login button even while signed in.
      const signedInCount = regions.filter(function isSignedIn(region) {
        return asRecord(region) && region.signedIn === true;
      }).length;
      const buttons = regions.map(function each(region) {
        const id = String((region && region.region) || '');
        const alreadySignedIn = asRecord(region) && region.signedIn === true;
        const label = alreadySignedIn
          ? t('loginAddAccount') + ' · ' + regionLabel(t, id)
          : id === 'cn' ? t('loginCn') : t('loginGlobal');
        return h('button', {
          key: 'login-' + id, type: 'button', className: 'wbk-btn wbk-btn--primary',
          disabled: key === undefined || pending !== null,
          onClick: function onClick() { start(id); }
        }, label);
      });

      const body = [
        h('span', { key: 'login-title', className: 'wbk-section-title' }, t('loginTitle')),
        h('span', { key: 'login-hint', className: 'wbk-hint' }, t('loginHint'))
      ];
      if (pending === null) {
        body.push(h('div', { key: 'login-actions', className: 'wbk-actions' }, buttons));
        if (signedInCount > 0) {
          body.push(h('span', { key: 'login-add-hint', className: 'wbk-facts' }, t('loginAddHint')));
        }
      } else {
        body.push(h('span', { key: 'login-waiting', className: 'wbk-hint' }, t('loginWaiting')));
        body.push(h('span', { key: 'login-popup', className: 'wbk-hint' }, t('loginPopupBlocked')));
        body.push(h('a', { key: 'login-link', href: pending.url, target: '_blank', rel: 'noopener noreferrer', className: 'wbk-link' }, pending.url));
        body.push(h('div', { key: 'login-actions', className: 'wbk-actions' },
          h('button', { type: 'button', className: 'wbk-btn', onClick: function onClick() { copy(pending.url); } },
            copied ? t('loginCopied') : t('loginCopy')),
          h('button', { type: 'button', className: 'wbk-btn', onClick: function onClick() { setPending(null); } },
            t('loginCancel'))));
      }
      if (signedInRegions.length > 0) {
        body.push(h('span', { key: 'logout-hint', className: 'wbk-facts' }, t('logoutHint')));
        body.push(h('div', { key: 'logout-actions', className: 'wbk-actions' }, signedInRegions.map(function each(region) {
          const id = String((region && region.region) || region || '');
          const count = asRecord(region) && Array.isArray(region.accounts) ? region.accounts.length : 0;
          return h('button', {
            key: 'logout-' + id, type: 'button',
            className: 'wbk-btn wbk-btn--danger',
            disabled: key === undefined || logoutBusy !== null || pending !== null,
            onClick: function onClick() { signOut(id, count); }
          }, t('logout') + ' · ' + regionLabel(t, id));
        })));
      }
      if (failure !== null) {
        body.push(h('p', { key: 'login-error', className: 'wbk-banner wbk-banner--err', role: 'status' }, tf(t, 'loginFailed', { message: failure })));
      }
      if (logoutNote !== null) {
        body.push(h('p', { key: 'logout-note', className: logoutNote.ok ? 'wbk-banner wbk-banner--ok' : 'wbk-banner wbk-banner--err', role: 'status' }, logoutNote.text));
      }
      return h('div', { key: 'login', className: 'wbk-section' }, body);
    }

    /**
     * Accounts: what the kit's own store holds, with switch/remove driven through
     * the provider's control route.
     *
     * The list comes from the kit status document rather than the provider's: it
     * carries `expiresAtMs` and the per-account `note` the provider's document
     * drops, and it still renders when the provider itself is disabled. Both read
     * the same two files, so they agree once a reload settles.
     */
    function AccountsBlock(props) {
      const t = props.t;
      const regions = props.regions;
      const controlKey = props.providerKey;
      const changed = props.onChanged;
      // The kit store carries no balances; the provider's own document does, so
      // the two are joined on the account id (already region-prefixed by both).
      const providerRegions = Array.isArray(props.providerRegions) ? props.providerRegions : [];
      const creditsById = {};
      providerRegions.forEach(function eachRegion(region) {
        if (!asRecord(region) || !Array.isArray(region.accounts)) return;
        const regionId = String(region.region || '');
        region.accounts.forEach(function eachAccount(account) {
          if (asRecord(account) && typeof account.id === 'string') creditsById[regionId + '/' + account.id] = account;
        });
      });
      const now = Date.now();
      const [busy, setBusy] = React.useState(null);
      const [failure, setFailure] = React.useState(null);
      // Per-account disclosure state, keyed region/id. A key that is absent means
      // "default": the selected account opens, every other account stays folded.
      const [expanded, setExpanded] = React.useState({});
      const [refreshing, setRefreshing] = React.useState(false);
      const [creditsError, setCreditsError] = React.useState(null);
      const alive = useAlive();
      // The forced refresh is a direct GET (the status hook cannot ask for
      // refresh=1), so it owns its controller and aborts it on unmount.
      const refreshInFlight = React.useRef(null);
      React.useEffect(function abortOnUnmount() {
        return function cleanup() {
          if (refreshInFlight.current !== null) {
            refreshInFlight.current.abort();
            refreshInFlight.current = null;
          }
        };
      }, []);

      const refreshCredits = function refreshCredits() {
        if (refreshing) return;
        setRefreshing(true);
        setCreditsError(null);
        const controller = new AbortController();
        refreshInFlight.current = controller;
        fetch(PROVIDER_STATUS_PATH + '?refresh=1', {
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
          signal: controller.signal
        })
          .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + String(response.status));
            return response.json();
          })
          .then(function (document) {
            if (refreshInFlight.current === controller) refreshInFlight.current = null;
            if (!alive.current) return;
            setRefreshing(false);
            // Replacing the caller's status keeps the forced numbers and every
            // other section in sync; the old numbers stay if this never runs.
            if (typeof props.onStatusRefresh === 'function') props.onStatusRefresh(document);
          })
          .catch(function (error) {
            if (refreshInFlight.current === controller) refreshInFlight.current = null;
            if (!alive.current || (error && error.name === 'AbortError')) return;
            setRefreshing(false);
            setCreditsError(String((error && error.message) || error));
          });
      };

      const act = function act(body, id) {
        if (controlKey === undefined || busy !== null) return;
        setBusy(id);
        setFailure(null);
        postProvider(controlKey, body).then(function done(result) {
          if (!alive.current) return;
          setBusy(null);
          if (!result.ok) {
            setFailure(result.detail !== '' ? result.detail : result.error !== '' ? result.error : 'HTTP ' + String(result.status));
            return;
          }
          changed();
        });
      };

      const rows = [];
      const regionErrors = [];
      regions.forEach(function eachRegion(region) {
        if (!asRecord(region)) return;
        const regionId = String(region.region || '');
        if (typeof region.error === 'string' && region.error !== '') {
          regionErrors.push(h('p', { key: 'region-error-' + regionId, className: 'wbk-banner wbk-banner--err', role: 'status' },
            tf(t, 'accountsError', { detail: region.error })));
        }
        const list = Array.isArray(region.accounts) ? region.accounts : [];
        list.forEach(function eachAccount(account, index) {
          if (!asRecord(account)) return;
          const accountId = String(account.id || '');
          const selected = account.selected === true;
          const name = accountName(account);
          const facts = [regionLabel(t, regionId), editionLabel(t, account.edition)];
          const expiry = expiryText(t, account.expiresAtMs);
          if (expiry !== undefined) facts.push(expiry);
          const providerAccount = creditsById[regionId + '/' + accountId];
          const credits = asRecord(providerAccount) && asRecord(providerAccount.credits) ? providerAccount.credits : null;
          const folded = credits === null ? { groups: [], raw: 0 } : creditGroups(credits);
          const creditPill = credits === null
            ? null
            : h('span', { key: 'credits-badge', className: 'wbk-pill wbk-pill--metric' },
                tf(t, 'accountCredits', { total: typeof credits.total === 'number' ? credits.total : '—' }));
          if (credits !== null && folded.groups.length > 0) {
            facts.push(tf(t, 'accountPackageCount', { count: folded.groups.length }));
          }
          const expiring = folded.groups.length === 0 ? undefined : expiringGroup(folded.groups, now);
          const rowKey = regionId + '/' + accountId;
          const hasBreakdown = folded.groups.length > 0;
          const open = Object.prototype.hasOwnProperty.call(expanded, rowKey)
            ? expanded[rowKey] === true
            : selected && hasBreakdown;
          const actions = [];
          if (!selected) {
            actions.push(h('button', {
              key: 'use', type: 'button',
              className: 'wbk-btn wbk-btn--sm',
              disabled: controlKey === undefined || busy !== null,
              onClick: function onClick() { act({ action: 'selectAccount', region: regionId, accountId: accountId }, accountId); }
            }, t('accountUse')));
          }
          actions.push(h('button', {
            key: 'remove', type: 'button',
            className: 'wbk-btn wbk-btn--sm wbk-btn--danger',
            disabled: controlKey === undefined || busy !== null,
            onClick: function onClick() {
              if (!window.confirm(tf(t, 'accountConfirmRemove', { name: name }))) return;
              act({ action: 'removeAccount', region: regionId, accountId: accountId }, accountId);
            }
          }, t('accountRemove')));
          // Only the selected row carries the 当前 marker; the name stays plain so
          // the badge is the single indicator.
          if (hasBreakdown) {
            actions.push(h('button', {
              key: 'breakdown', type: 'button',
              'aria-expanded': open,
              className: 'wbk-btn wbk-btn--sm',
              onClick: function onClick() {
                setExpanded(function toggle(previous) {
                  const next = { ...previous };
                  next[rowKey] = !open;
                  return next;
                });
              }
            }, t('accountBreakdown'), chevronIcon(open)));
          }
          rows.push(h('div', {
            key: 'account-' + regionId + '/' + accountId + '/' + index,
            className: selected ? 'wbk-stacked-row wbk-account-row--active' : 'wbk-stacked-row'
          },
            h('div', { className: 'wbk-row-head' },
              h('span', { className: 'wbk-row-title' }, name,
                selected ? h('span', { className: 'wbk-pill wbk-pill--brand' }, t('accountCurrent')) : null,
                creditPill),
              h('span', { className: 'wbk-inline' },
                h('span', { className: 'wbk-facts' }, facts.join(' · ')),
                h('span', { className: 'wbk-actions' }, actions))),
            typeof account.note === 'string' && account.note !== ''
              ? h('span', { style: styles.noteFact }, account.note) : null,
            expiring === undefined ? null
              : h('span', {
                  className: 'wbk-pill wbk-pill--warn',
                  style: { alignSelf: 'flex-start' },
                  title: tf(t, 'accountPackageTitle', {
                    name: expiring.packageName === '' ? '—' : expiring.packageName,
                    remain: expiring.remain,
                    size: expiring.size
                  })
                }, tf(t, 'accountExpiring', {
                  date: new Date(expiring.expiresAt).toLocaleDateString(),
                  remain: expiring.remain
                })),
            open ? h('div', { key: 'breakdown-body', className: 'wbk-breakdown' },
              folded.groups.map(function eachGroup(group, groupIndex) {
                return h('span', { key: 'group-' + groupIndex, className: 'wbk-breakdown-row', title: group.packageName },
                  group.expiresAt === undefined
                    ? tf(t, 'accountGroupLine', { name: group.packageName, remain: group.remain, size: group.size })
                    : tf(t, 'accountGroupExpiry', {
                        name: group.packageName, remain: group.remain, size: group.size,
                        date: new Date(group.expiresAt).toLocaleDateString()
                      }));
              }),
              h('span', { key: 'fold-note', style: styles.problems }, tf(t, 'accountFoldNote', { raw: folded.raw })))
              : null));
        });
      });

      const body = [h('div', { key: 'title-row', className: 'wbk-head' },
        h('span', { key: 'title', className: 'wbk-section-title' }, t('accountsTitle')),
        h('span', { key: 'credits', className: 'wbk-head-spacer' },
          h('button', {
            type: 'button',
            className: 'wbk-btn wbk-btn--sm',
            disabled: refreshing,
            onClick: refreshCredits
          }, refreshing ? t('creditsRefreshing') : t('creditsRefresh'))))];
      if (rows.length === 0) {
        body.push(h('span', { key: 'empty', className: 'wbk-hint' }, t('accountsEmpty')));
      } else {
        body.push(h('div', { key: 'rows', className: 'wbk-rows' }, rows));
        body.push(h('span', { key: 'hint', className: 'wbk-hint' }, t('accountsHint')));
      }
      if (controlKey === undefined) body.push(h('span', { key: 'manual', style: styles.warn }, t('accountManual')));
      regionErrors.forEach(function push(node) { body.push(node); });
      if (failure !== null) body.push(h('p', { key: 'error', className: 'wbk-banner wbk-banner--err', role: 'status' }, tf(t, 'actionFailed', { message: failure })));
      if (creditsError !== null) {
        body.push(h('p', { key: 'credits-error', className: 'wbk-banner wbk-banner--err', role: 'status' }, tf(t, 'creditsRefreshFailed', { message: creditsError })));
      }
      return h('div', { key: 'accounts', className: 'wbk-section', 'data-workbuddy-kit-accounts': true }, body);
    }

    /**
     * Turn one failed import response into a sentence. The Host is the authority
     * on why an entry is bad, so its `detail` leads; the batch offset maps its
     * request-local `index` back to the pasted list.
     */
    function importErrorText(t, result, offset) {
      const detail = result.detail !== '' ? result.detail : result.error !== '' ? result.error : 'HTTP ' + String(result.status);
      let message = detail;
      if (typeof result.index === 'number' && result.index >= 0) {
        message = message + ' · ' + tf(t, 'importPosition', { position: offset + result.index + 1 });
      }
      if (result.error === 'unknown-region') message = message + ' ' + t('importUnknownRegionHint');
      if (result.error === 'missing-token') message = message + ' ' + t('importTokenHint');
      if (result.error === 'control-key-required') message = message + ' ' + t('importKeyStale');
      return message;
    }

    /**
     * Import block: paste or pick login JSON, validate its shape in the browser,
     * then hand raw entries to the Host in batches.
     *
     * The browser parses the document only to count and shape-check it and to cut
     * it into batches; each entry is sent exactly as pasted because the Host's
     * normalizer is the one authority over token fields and regions.
     */
    function ImportBlock(props) {
      const t = props.t;
      const key = props.kitKey;
      const changed = props.onChanged;
      const [text, setText] = React.useState('');
      const [region, setRegion] = React.useState('auto');
      const [busy, setBusy] = React.useState(false);
      const [progress, setProgress] = React.useState(null);
      const [failure, setFailure] = React.useState(null);
      const [done, setDone] = React.useState(null);
      const alive = useAlive();
      const detected = React.useMemo(function count() { return countEntries(text); }, [text]);

      const submit = function submit() {
        if (key === undefined || busy) return;
        setFailure(null);
        setDone(null);
        setProgress(null);
        const parsed = parseImportText(text);
        if (parsed.failure !== undefined) {
          if (parsed.failure === 'json') setFailure(tf(t, 'importBroken', { message: parsed.message }));
          else if (parsed.failure === 'shape') setFailure(tf(t, 'importShape', { index: parsed.index }));
          else setFailure(t('importEmpty'));
          return;
        }
        const entries = parsed.entries;
        // Automatic detection must be settled up front: a batch failing half-way
        // would leave the accounts written by earlier batches behind, so an entry
        // the Host cannot place is refused before the first request.
        if (region === 'auto') {
          const undecided = [];
          entries.forEach(function each(entry, index) {
            if (regionForEntry(entry) === undefined) undecided.push(index + 1);
          });
          if (undecided.length > 0) {
            setFailure(tf(t, 'importNoRegion', {
              indexes: undecided.slice(0, 5).map(function hash(value) { return '#' + String(value); }).join('、'),
              count: undecided.length
            }));
            return;
          }
        }
        const totalBatches = Math.ceil(entries.length / IMPORT_BATCH);
        setBusy(true);
        setProgress({ batch: 1, total: totalBatches });
        let chain = Promise.resolve();
        let addedCount = 0;
        let updatedCount = 0;
        let reload = null;
        for (let offset = 0; offset < entries.length; offset += IMPORT_BATCH) {
          const batchIndex = Math.floor(offset / IMPORT_BATCH) + 1;
          const batch = entries.slice(offset, offset + IMPORT_BATCH);
          chain = chain.then(function run() {
            if (!alive.current) return undefined;
            setProgress({ batch: batchIndex, total: totalBatches });
            const body = { action: 'import', entries: batch };
            // `auto` sends no region: the Host groups the batch by each entry's own
            // domain. A manual choice forces every entry of the batch.
            if (region !== 'auto') body.region = region;
            return postKit(key, body).then(function imported(result) {
              if (!result.ok) {
                const error = new Error(importErrorText(t, result, offset));
                error.imported = addedCount + updatedCount;
                throw error;
              }
              const payload = result.payload;
              const results = payload !== undefined && Array.isArray(payload.results) ? payload.results : [];
              results.forEach(function eachRegion(entry) {
                if (!asRecord(entry)) return;
                if (Array.isArray(entry.added)) addedCount += entry.added.length;
                if (Array.isArray(entry.updated)) updatedCount += entry.updated.length;
              });
              if (payload !== undefined && payload.reload !== undefined) reload = payload.reload;
            });
          });
        }
        chain.then(
          function finished() {
            if (!alive.current) return;
            setBusy(false);
            setProgress(null);
            setDone({ added: addedCount, updated: updatedCount, reload: reload });
            setText('');
            changed();
          },
          function failed(error) {
            if (!alive.current) return;
            setBusy(false);
            setProgress(null);
            setFailure(tf(t, 'importPartial', {
              count: (error && error.imported) || 0,
              message: String((error && error.message) || error)
            }));
            // An earlier batch may already have written accounts, so refresh the list.
            changed();
          }
        );
      };

      const pick = function pick(event) {
        const file = event.target.files !== null && event.target.files.length > 0 ? event.target.files[0] : undefined;
        if (file === undefined) return;
        file.text().then(function loaded(content) {
          if (!alive.current) return;
          setText(content);
          setFailure(null);
          setDone(null);
        });
        // Reset so picking the same file twice still fires a change event.
        event.target.value = '';
      };

      const body = [
        h('span', { key: 'title', className: 'wbk-section-title' }, t('importTitle')),
        h('span', { key: 'hint', className: 'wbk-hint' }, t('importHint')),
        h('textarea', {
          key: 'text', className: 'wbk-textarea', value: text, placeholder: t('importPlaceholder'), spellCheck: false,
          'aria-label': t('importTitle'),
          onChange: function onChange(event) { setText(event.target.value); }
        })
      ];
      if (detected > 0) body.push(h('span', { key: 'count', className: 'wbk-pill wbk-pill--brand', style: { alignSelf: 'flex-start' } }, tf(t, 'importCount', { count: detected })));
      body.push(h('div', { key: 'actions', className: 'wbk-actions' },
        h('label', { className: 'wbk-file-label' }, t('importPick'),
          h('input', { type: 'file', accept: 'application/json,.json', className: 'wbk-sr-only', onChange: pick })),
        h('select', { className: 'wbk-select', value: region, 'aria-label': t('importRegionAuto'), onChange: function onChange(event) { setRegion(event.target.value); } },
          h('option', { value: 'auto' }, t('importRegionAuto')),
          h('option', { value: 'cn' }, t('regionCn')),
          h('option', { value: 'global' }, t('regionGlobal'))),
        h('button', {
          type: 'button', className: 'wbk-btn wbk-btn--primary', disabled: key === undefined || busy || text.trim() === '', onClick: submit
        }, busy ? t('importRunning') : t('importSubmit'))));
      if (progress !== null) {
        body.push(h('span', { key: 'batch', className: 'wbk-facts' }, tf(t, 'importBatch', { index: progress.batch, total: progress.total })));
      }
      if (done !== null) {
        body.push(h('p', { key: 'done', className: 'wbk-banner wbk-banner--ok', role: 'status' },
          tf(t, 'importDone', { added: done.added, updated: done.updated })));
        // Why this warning matters: after writing the files the provider still
        // caches the previous account list in memory and persists it on its next
        // refresh, so without the reload the fresh accounts can be overwritten by
        // the stale list — which looks exactly like a broken import.
        const reloadNote = done.reload === null || done.reload === undefined
          ? tf(t, 'importReloadStale', { detail: '' })
          : done.reload.ok === true
            ? t('importReloadOk')
            : tf(t, 'importReloadStale', { detail: String(done.reload.detail || '') });
        body.push(h('p', {
          key: 'reload', role: 'status',
          className: done.reload !== null && done.reload !== undefined && done.reload.ok === true ? 'wbk-banner wbk-banner--ok' : 'wbk-banner wbk-banner--warn'
        }, reloadNote));
      }
      if (failure !== null) body.push(h('p', { key: 'error', className: 'wbk-banner wbk-banner--err', role: 'status' }, failure));
      return h('div', { key: 'import', className: 'wbk-section', 'data-workbuddy-kit-import': true }, body);
    }

    /** Export: fetch the token-bearing account array and hand it to the browser. */
    function ExportBlock(props) {
      const t = props.t;
      const key = props.kitKey;
      const [busy, setBusy] = React.useState(false);
      const [failure, setFailure] = React.useState(null);
      const [done, setDone] = React.useState(null);
      const alive = useAlive();

      const run = function run() {
        if (key === undefined || busy) return;
        setBusy(true);
        setFailure(null);
        setDone(null);
        postKit(key, { action: 'export' }).then(function finished(result) {
          if (!alive.current) return;
          setBusy(false);
          if (!result.ok) {
            setFailure(failureText(t, result, 'exportFailed'));
            return;
          }
          const payload = result.payload;
          const records = payload !== undefined && Array.isArray(payload.accounts) ? payload.accounts : [];
          if (records.length === 0) {
            setDone(t('exportEmpty'));
            return;
          }
          downloadJson(records, exportName());
          setDone(tf(t, 'exportDone', { count: records.length }));
        });
      };

      const body = [
        h('span', { key: 'title', className: 'wbk-section-title' }, t('exportTitle')),
        h('span', { key: 'hint', style: styles.warn }, t('exportHint')),
        h('div', { key: 'actions', className: 'wbk-actions' },
          h('button', { type: 'button', className: 'wbk-btn', disabled: key === undefined || busy, onClick: run },
            busy ? t('exportRunning') : t('exportSubmit')))
      ];
      if (done !== null) body.push(h('p', { key: 'done', className: 'wbk-banner wbk-banner--ok', role: 'status' }, done));
      if (failure !== null) body.push(h('p', { key: 'error', className: 'wbk-banner wbk-banner--err', role: 'status' }, failure));
      return h('div', { key: 'export', className: 'wbk-section', 'data-workbuddy-kit-export': true }, body);
    }

    /**
     * Context-window headroom: a three-way control over the bundled provider's
     * `setContextWindowHeadroom` action.
     */
    function HeadroomBlock(props) {
      const t = props.t;
      const applied = props.applied === true;
      const providerKey = props.providerKey;
      const current = HEADROOM_TIERS.indexOf(props.tier) === -1 ? '0' : props.tier;
      const [busy, setBusy] = React.useState(false);
      const [failure, setFailure] = React.useState(null);
      const alive = useAlive();
      const disabled = !applied || providerKey === undefined;

      const choose = function choose(tier) {
        if (disabled || busy || tier === current) return;
        setBusy(true);
        setFailure(null);
        postProvider(providerKey, { action: 'setContextWindowHeadroom', tier: tier }).then(function finished(result) {
          if (!alive.current) return;
          setBusy(false);
          if (!result.ok) {
            setFailure(failureText(t, result, 'headroomFailed'));
            return;
          }
          // The tier lives in the provider's config, so re-read the provider
          // status instead of pretending the write succeeded.
          props.onChanged();
        });
      };

      const body = [
        h('div', { key: 'head', className: 'wbk-head' },
          h('span', { className: 'wbk-section-title' }, t('headroomTitle')),
          busy ? h('span', { className: 'wbk-facts' }, t('headroomSaving')) : null),
        h('span', { key: 'hint', className: 'wbk-hint' }, t('headroomHint')),
        h('div', { key: 'control', className: 'wbk-actions', role: 'group', 'aria-label': t('headroomTitle') },
          h('span', { className: 'wbk-seg' },
            HEADROOM_TIERS.map(function each(tier) {
              const active = tier === current;
              return h('button', {
                key: 'tier-' + tier, type: 'button',
                className: active ? 'wbk-seg-btn wbk-seg-active' : 'wbk-seg-btn',
                'aria-pressed': active,
                'aria-label': tf(t, 'headroomAria', { percent: tier }),
                disabled: disabled || busy,
                onClick: function onClick() { choose(tier); }
              }, tf(t, 'headroomOption', { percent: tier }));
            })))
      ];
      if (!applied) body.push(h('span', { key: 'disabled', style: styles.warn }, t('headroomDisabled')));
      if (failure !== null) body.push(h('p', { key: 'error', className: 'wbk-banner wbk-banner--err', role: 'status' }, failure));
      return h('div', { key: 'headroom', className: 'wbk-section', 'data-workbuddy-kit-headroom': true }, body);
    }

    /** The bundle-page configuration card. */
    function BundleConfigCard(props) {
      const t = typeof props.t === 'function' ? props.t : boundCopy();
      const kit = useJson(KIT_STATUS_PATH, false);
      const provider = useJson(PROVIDER_STATUS_PATH, true);
      const kitState = kit[0];
      const reloadKit = kit[1];
      const providerState = provider[0];
      const reloadProvider = provider[1];
      const replaceProvider = provider[2];

      // One refresh callback for every child: an import or a patch changes both
      // documents at once, so a status reload always re-reads both.
      const reloadAll = React.useCallback(function reloadAll() {
        reloadKit();
        reloadProvider();
      }, [reloadKit, reloadProvider]);

      if (props.view === 'summary') return h(SummaryLine, { t: t, state: kitState });

      const data = asRecord(kitState.data) ? kitState.data : null;
      const providerData = asRecord(providerState.data) ? providerState.data : null;
      const kitInfo = data !== null && asRecord(data.kit) ? data.kit : {};
      const bundledInfo = data !== null && asRecord(data.provider) ? data.provider : {};
      const kitVersion = typeof kitInfo.version === 'string' ? kitInfo.version : '?';
      const providerVersion = typeof bundledInfo.version === 'string' ? bundledInfo.version : null;
      const kitKey = data !== null && typeof data.key === 'string' ? data.key : undefined;
      const providerKey = providerData !== null && typeof providerData.controlKey === 'string' ? providerData.controlKey : undefined;
      const regions = data !== null && Array.isArray(data.accounts) ? data.accounts : [];
      const providerRegions = providerData !== null && Array.isArray(providerData.regions) ? providerData.regions : [];
      const signedRegions = providerRegions.filter(function signedRegion(region) {
        return asRecord(region) && region.signedIn === true;
      });
      const headroomApplied = providerData !== null && typeof providerData.contextWindowHeadroom === 'string';
      const headroomTier = headroomApplied ? providerData.contextWindowHeadroom : '0';

      const children = [
        h('div', { key: 'head', className: 'wbk-head' },
          h('h3', { key: 'title', className: 'wbk-title' }, t('title')),
          h('span', { key: 'subtitle', className: 'wbk-subtitle' }, t('subtitle')),
          h('span', { key: 'versions', className: 'wbk-inline wbk-subtitle' },
            h('span', { className: 'wbk-pill' }, tf(t, 'kitVersion', { version: kitVersion })),
            providerVersion !== null
              ? h('span', { className: 'wbk-pill wbk-pill--muted' }, tf(t, 'providerVersion', { version: providerVersion }))
              : null),
          h('span', { key: 'refresh', className: 'wbk-head-spacer' },
            h('button', { type: 'button', className: 'wbk-btn', disabled: kitState.phase === 'loading', onClick: reloadAll },
              t('refresh'))))
      ];

      if (data === null && kitState.phase === 'loading') {
        children.push(h('div', { key: 'loading', className: 'wbk-facts' }, t('loading')));
      } else if (data === null && kitState.phase === 'error') {
        children.push(h('div', { key: 'error', style: { display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-start' } },
          h('p', { className: 'wbk-banner wbk-banner--err', role: 'status' },
            kitState.code > 0 ? tf(t, 'failed', { status: kitState.code }) : tf(t, 'network', { message: kitState.message })),
          h('button', { type: 'button', className: 'wbk-btn', onClick: reloadAll }, t('retry'))));
      } else if (data === null) {
        children.push(h('div', { key: 'empty', style: { display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-start' } },
          h('p', { className: 'wbk-banner wbk-banner--err', role: 'status' }, t('summaryUnavailable')),
          h('button', { type: 'button', className: 'wbk-btn', onClick: reloadAll }, t('retry'))));
      } else {
        children.push(h(ProviderSection, {
          key: 'provider', t: t, status: providerState, provider: providerData,
          bundled: bundledInfo, reload: data.reload, kitKey: kitKey, onChanged: reloadAll
        }));
        if (providerKey !== undefined && providerRegions.length > 0) {
          children.push(h(LoginBlock, {
            key: 'login', t: t, controlKey: providerKey,
            regions: providerRegions, signedInRegions: signedRegions, onChanged: reloadAll
          }));
        }
        children.push(h(AccountsBlock, {
          key: 'accounts', t: t, regions: regions, providerKey: providerKey,
          providerRegions: providerRegions, onStatusRefresh: replaceProvider, onChanged: reloadAll
        }));
        children.push(h(ImportBlock, { key: 'import', t: t, kitKey: kitKey, onChanged: reloadAll }));
        children.push(h(ExportBlock, { key: 'export', t: t, kitKey: kitKey }));
        children.push(h(HeadroomBlock, {
          key: 'headroom', t: t, applied: headroomApplied, tier: headroomTier,
          providerKey: providerKey, onChanged: reloadProvider
        }));
      }

      children.push(h('div', { key: 'where', className: 'wbk-note' },
        h('span', { style: styles.noteTitle }, t('whereTitle')),
        h('span', { style: styles.noteBody }, t('whereBody'))));

      return h('div', { className: 'wbk-root wbk-card', 'data-workbuddy-kit-card': true }, children);
    }

    /**
     * The cached menu snapshot. Deliberately holds no control key: the key lives
     * only in component state, so a cache hit cannot skip a per-click key read.
     * @type {{at:number, tier:string, applied:boolean, providerOk:boolean}|null}
     */
    let menuCache = null;

    /** GET one route and parse it; a failed route resolves to null. */
    function getJson(path, signal) {
      return fetch(path, { credentials: 'same-origin', headers: { accept: 'application/json' }, signal: signal })
        .then(function (response) {
          if (!response.ok) return null;
          return response.json().catch(function () { return null; });
        });
    }

    /** Reduce the provider status document to what the menu row needs. */
    function menuSnapshot(provider) {
      const ok = asRecord(provider);
      const tier = ok && typeof provider.contextWindowHeadroom === 'string'
        && HEADROOM_TIERS.indexOf(provider.contextWindowHeadroom) !== -1
        ? provider.contextWindowHeadroom : '0';
      const applied = ok && typeof provider.contextWindowHeadroom === 'string';
      return { at: Date.now(), tier: tier, applied: applied, providerOk: ok };
    }

    /**
     * Model-menu row: label plus a three-way headroom picker.
     */
    function ModelMenuHeadroom(props) {
      const t = typeof props.t === 'function' ? props.t : boundCopy();
      const [snap, setSnap] = React.useState(function initial() {
        if (menuCache !== null && Date.now() - menuCache.at < MENU_CACHE_MS) return menuCache;
        return null;
      });
      const [key, setKey] = React.useState(undefined);
      const [busy, setBusy] = React.useState(false);
      const [failure, setFailure] = React.useState(null);
      const alive = useAlive();

      React.useEffect(
        function load() {
          if (snap !== null) return undefined;
          let cancelled = false;
          const controller = new AbortController();
          getJson(PROVIDER_STATUS_PATH, controller.signal).then(
            function ready(provider) {
              if (cancelled) return;
              const next = menuSnapshot(provider);
              menuCache = next;
              setSnap(next);
              if (asRecord(provider) && typeof provider.controlKey === 'string') setKey(provider.controlKey);
            },
            function broken(error) {
              if (cancelled || (error && error.name === 'AbortError')) return;
              setFailure(String((error && error.message) || error));
            }
          );
          return function cleanup() {
            cancelled = true;
            controller.abort();
          };
        },
        [snap]
      );

      const current = snap !== null && HEADROOM_TIERS.indexOf(snap.tier) !== -1 ? snap.tier : '0';
      const disabled = props.locked === true || busy || snap === null || snap.applied !== true;

      const choose = function choose(tier) {
        if (disabled || tier === current) return;
        setBusy(true);
        setFailure(null);
        const ready = key !== undefined ? Promise.resolve(key) : getJson(PROVIDER_STATUS_PATH).then(function picked(provider) {
          return asRecord(provider) && typeof provider.controlKey === 'string' ? provider.controlKey : undefined;
        });
        ready
          .then(function change(controlKey) {
            if (controlKey === undefined) throw new Error('no-control-key');
            return postProvider(controlKey, { action: 'setContextWindowHeadroom', tier: tier }).then(function applied(result) {
              if (!result.ok) {
                throw new Error(result.detail !== '' ? result.detail : result.error !== '' ? result.error : 'HTTP ' + String(result.status));
              }
              return controlKey;
            });
          })
          .then(
            function done(controlKey) {
              if (!alive.current) return;
              setBusy(false);
              setKey(controlKey);
              const next = { at: Date.now(), tier: tier, applied: true, providerOk: true };
              menuCache = next;
              setSnap(next);
              if (typeof props.dismiss === 'function') props.dismiss();
            },
            function failed(error) {
              if (!alive.current) return;
              setBusy(false);
              const message = tf(t, 'headroomFailed', { message: String((error && error.message) || error) });
              if (typeof props.reportFailure === 'function') props.reportFailure(message);
              else setFailure(message);
            }
          );
      };

      const buttons = HEADROOM_TIERS.map(function each(tier) {
        const active = tier === current;
        return h('button', {
          key: 'tier-' + tier, type: 'button', role: 'menuitemradio',
          'aria-checked': active,
          'aria-label': tf(t, 'headroomAria', { percent: tier }),
          disabled: disabled,
          className: active ? 'wbk-seg-btn wbk-seg-active' : 'wbk-seg-btn',
          onClick: function onClick() { choose(tier); }
        }, tf(t, 'headroomOption', { percent: tier }));
      });

      return h('div', { className: 'wbk-root wbk-menu-row', 'data-workbuddy-kit-menu': true },
        h('span', { style: styles.menuLabel }, t('headroomTitle')),
        h('span', { className: 'wbk-seg wbk-seg--compact' }, buttons),
        failure === null ? null : h('span', { style: styles.error }, failure));
    }

    /**
     * Composer credit pill (slot `conversation.input.right`).
     *
     * It reports the selected account's balance for every signed-in region. It
     * never guesses a region from the session's model: the composer input store
     * (`useInput()`) carries no model field, and reading `remote.models` to
     * derive one is out of scope for this round — so with two signed-in regions
     * the pill simply shows both, tagged CN/GL.
     *
     * Reads on mount and every CREDITS_POLL_MS; each read is abortable and the
     * cleanup clears the timer and aborts the last request.
     */
    function CreditsPill(props) {
      const t = typeof props.t === 'function' ? props.t : boundCopy();
      const [status, setStatus] = React.useState(null);

      React.useEffect(function poll() {
        let cancelled = false;
        let controller = null;
        const load = function load() {
          if (controller !== null) controller.abort();
          controller = new AbortController();
          fetch(PROVIDER_STATUS_PATH, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
            signal: controller.signal
          })
            .then(function (response) {
              if (!response.ok) return null;
              return response.json().catch(function () { return null; });
            })
            .then(function (data) {
              if (cancelled) return;
              setStatus(asRecord(data) ? data : null);
            })
            .catch(function (error) {
              if (cancelled || (error && error.name === 'AbortError')) return;
              setStatus(null);
            });
        };
        load();
        const timer = setInterval(load, CREDITS_POLL_MS);
        return function cleanup() {
          cancelled = true;
          clearInterval(timer);
          if (controller !== null) controller.abort();
        };
      }, []);

      const provider = asRecord(status) ? status : null;
      const regions = provider !== null && Array.isArray(provider.regions) ? provider.regions.filter(asRecord) : [];
      const entries = [];
      regions.forEach(function each(region) {
        if (region.signedIn !== true) return;
        const accounts = Array.isArray(region.accounts) ? region.accounts.filter(asRecord) : [];
        const selected = accounts.filter(function chosen(account) { return account.selected === true; })[0] || accounts[0];
        const credits = asRecord(selected) && asRecord(selected.credits) ? selected.credits : null;
        if (credits === null || typeof credits.total !== 'number') return;
        entries.push({
          region: String(region.region || ''),
          total: credits.total,
          account: selected,
          credits: credits
        });
      });

      // Domestic first, matching the plugin's primary audience, so the two-region
      // form reads CN … · GL … regardless of the order the provider reports.
      entries.sort(function domesticFirst(left, right) {
        return (left.region === 'cn' ? 0 : 1) - (right.region === 'cn' ? 0 : 1);
      });
      if (entries.length === 0) {
        // Nothing signed in (or the provider is unreachable): render nothing
        // visible. The element itself stays non-null so a slot owner that renders
        // entries unconditionally still receives a node.
        return h('span', { style: { display: 'none' }, 'data-workbuddy-kit-credits': 'hidden' });
      }

      const single = entries.length === 1;
      const label = entries.map(function each(entry) {
        return single
          ? tf(t, 'accountCredits', { total: entry.total })
          : regionShort(t, entry.region) + ' ' + String(entry.total);
      }).join(' · ');
      const title = entries.map(function eachTitle(entry) {
        const account = entry.account;
        const name = asRecord(account) && typeof account.nickname === 'string' && account.nickname !== '' ? account.nickname : '—';
        const groups = creditGroups(entry.credits).groups;
        const next = groups.filter(function usable(group) {
          return group.remain > 0 && group.expiresAt !== undefined;
        })[0];
        if (next === undefined) return name;
        return tf(t, 'creditsPillTitle', {
          name: name,
          detail: tf(t, 'creditsPillDetail', {
            name: next.packageName,
            date: new Date(next.expiresAt).toLocaleDateString()
          })
        });
      }).join(' · ');

      return h('span', { className: 'wbk-root wbk-credits-pill', title: title, 'data-workbuddy-kit-credits': true },
        h('span', { className: 'wbk-dot wbk-dot--on', 'aria-hidden': true }),
        h('span', null, label));
    }

    return {
      inject: ['slots', 'locale'],
      apply: function apply(ctx) {
        // Everything this plugin keeps alive beyond one render is a dictionary or
        // a slot cell, so it is registered inside ctx.effect and disposed with the
        // plugin. Render-scoped work (requests, the login poll interval) is owned
        // by component effects that abort or clear it on unmount.
        runtime.locale = ctx.locale;
        ctx.effect(mountStyles, 'workbuddy-kit: styles');
        ctx.effect(
          function dictionaries() {
            return ctx.locale.register(NS, { zh: zh, en: en });
          },
          'workbuddy-kit: dictionaries'
        );
        ctx.slots.inject('plugins.bundle.config', function registerCard() {
          return ctx.slots.register({ name: 'plugins.bundle.config', key: PACKAGE_NAME, locale: NS }, BundleConfigCard);
        });
        ctx.slots.inject('conversation.input.model.options', function registerMenu() {
          return ctx.slots.register(
            { name: 'conversation.input.model.options', id: 'workbuddy-kit-headroom', order: 40 },
            ModelMenuHeadroom
          );
        });
        // Settings page: the only way to configure the provider in `vendor` mode,
        // where upstream's browser half is not mounted. The label thunk is re-read
        // on every projection, so it follows the active locale without
        // re-registering; `locale: NS` seats `t` on the component the same way the
        // bundle card gets it.
        // Composer pill: one compact balance chip, refreshed every five minutes.
        // Clicking it does nothing and opens no pane.
        ctx.slots.inject('conversation.input.right', function registerCreditsPill() {
          return ctx.slots.register(
            { name: 'conversation.input.right', id: 'workbuddy-kit-credits', order: 20, locale: NS },
            CreditsPill
          );
        });
        ctx.slots.inject('settings.section', function registerSettings() {
          const translate = boundCopy();
          return ctx.slots.register(
            {
              name: 'settings.section',
              id: 'workbuddy-kit',
              order: 36,
              label: function label() {
                return translate('settingsNav');
              },
              locale: NS
            },
            SettingsSection
          );
        });
      }
    };
  }
});
