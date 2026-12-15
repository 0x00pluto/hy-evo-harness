---
name: prd-00025-plugin-gateway-egress
sequence: 25
description: 插件主进程经宿主白名单出口打 /v1/plugins/*：只盖会话 Bearer 与清单 X-Plugin-Id，不编排小红书填入业务，不跑本地买断预检。
status: accepted
created: 2026-12-15T07:41:38Z
last_accepted_at: 2026-12-15T08:04:56Z
accepted_commit: 2918365
accepted_branch: prd/00025-plugin-gateway-egress
accepted_scope: R0
---

# PRD: 插件网关盖章出口

| 属性 | 值 |
|---|---|
| 状态 | 工程：accepted。见文末「工程验收状态」章 |
| 范围 | Electron 宿主为插件主进程增加与 `ctx.models` 分开的网关盖章出口；SDK / standalone 同契约；白名单限 `/v1/plugins/` 下 POST。不改网关，不改小红书插件仓业务编排 |
| 关联文档 | `docs/plugin-development/models.md`、`docs/plugin-development/snippets/`、`specs/prds/prd-00012-host-gateway-session.md`、`specs/prds/prd-00014-host-chat-egress.md`、`specs/prds/prd-00015-plugin-access-check.md` |
| 兄弟仓依据 | 网关 OpenAPI `https://www.dexbuddy.app/openapi.json`（`POST /v1/plugins/xiaohongshu/fills`、`POST /v1/plugins/xiaohongshu/fills/{resourceToken}/ready`）；网关 `docs/memo/xiaohongshu-fill-integration.md`、网关 `specs/prds/prd-00018-xiaohongshu-fill.md` |
| 本仓 00018 | **不是**本文依据。本仓 `prd-00018-first-open-plugin-ready` 讲首次打开样式 |

## 1. 背景与问题

网关已落地小红书填入：create 发上传凭证，插件直传七牛，ready 才签发公网短链。买断与频控在网关判。插件页面不能自己拿会话打公网 `/v1`；烧模型已经走宿主盖 `X-Plugin-Id` 的出口。

若宿主再实现 `xiaohongshuFills.createFill`（读图、直传、拼短链），就把填入业务锁进宿主，和「宿主不编排业务、只盖会话」相反。若做成任意 `/v1` 代理且不跑模型闸门，插件又能绕过报价与买断去打 chat / files。

本文要的是第三条：与发模型同类的**盖章转发**，路径收成插件命名空间白名单；填入字段与上传编排留在插件主进程。

## 2. 目标与非目标

### 目标

- 插件主进程经宿主出口调用网关 `/v1/plugins/` 下允许的 POST（验收样例为两条小红书 fills）。
- 每次自动盖：`Authorization: Bearer <access>`（工作台会话；独立跑为 `DEX_BUDDY_API_KEY`）与 `X-Plugin-Id: <当前清单 id>`。
- 不信任插件传入的 `Authorization` / `X-Plugin-Id` / Cookie；JSON 对象顶层 `pluginId` 丢掉。
- 不调用 `assertEntitled`；买断由网关判。与烧模型闸门分开。
- 渲染进程与预加载不新增直连公网 `/v1` 的桥；页面仍只 `window.dex.call` 插件自己的服务。
- 独立跑同一组 URL 与路径规则，只鉴权盖章，不封装填入字段。
- 响应 JSON 原样交回插件主进程。

### 非目标

- 宿主实现 `xiaohongshuFills.createFill` 或任何填入业务方法。
- 宿主读图、直传七牛、拼短链 / 二维码 / `xhsdiscover://`。
- 对填入请求再跑本地 `assertEntitled` 或第二套买断预检。
- 任意 `/v1` 代理；插件自选路径打 chat / billing / files / images。
- 改网关路由或 OpenAPI；改小红书插件仓产品本体。
- Python 子进程模型代理（`handleProxy`）放开 fills 路径。
- Release 1 及更高版本占位。

### 成功标准

- 插件（或临时脚本）经宿主出口：create →（插件自己上传）→ ready 能通（联调）；宿主 diff 无标题 / 标签 / 封面等业务字段处理。
- 发出请求带当前清单 `X-Plugin-Id` 与 Bearer；body 无顶层 `pluginId`。
- 白名单外路径（含编码绕过）不发请求。
- 未登录最终失败：`UNAUTHORIZED`，可弹现有「需要登录」；未买断网关返回：`NOT_ENTITLED`，可弹「需要购买插件」；不因 fills 弹出「积分不够」。
- 本仓单测用假 `fetch` 覆盖盖章、剥 `pluginId`、路径拒绝、不调 `assertEntitled`、弹层时机。

## 3. 术语

| 术语 | 含义 |
|---|---|
| 盖章出口 | 宿主主进程代发：补会话 Bearer + 清单 `X-Plugin-Id`，转发 JSON，不编排业务 |
| 插件网关出口 | 本文新增、与 `ctx.models` 分开的出口（建议 `ctx.gateway.request`） |
| 清单 id | `plugin.manifest.json` 的 `id`，盖到 `X-Plugin-Id` |
| 路径白名单 | 仅 `/v1/plugins/` 前缀下、经规范化后的 POST 路径 |
| resourceToken | create 返回的中间态 id；不是公网短链 path |
| 填入编排 | create → 读图直传七牛 → ready；由**插件**主进程完成 |
| 烧模型闸门 | `assertEntitled` + 报价；仅 `ctx.models` 文案 / 生图 |

## 4. 已拍板规则 / 取舍

| 项 | 状态 | 决定 |
|---|---|---|
| 出口形态 | 已定 | 通用盖章转发 + `/v1/plugins/` 白名单；不是按业务封装的 fills API |
| 方法 | 已定 | 仅 `POST`。无 GET 填入契约；不开放 GET 带会话扫目录 |
| 路径校验 | 已定 | 拒绝 `%`、`\`、`?`、`#`、控制字符、scheme；按 `/` 分段后任一段为 `.` 或 `..` 则拒绝；规范化后仍须以 `/v1/plugins/` 开头。失败则**不发**请求 |
| 盖章 | 已定 | 宿主用当前插件清单 id；插件传入鉴权头无效；顶层 `pluginId` 丢掉；其余 body 字段不解析 |
| 买断 | 已定 | 不调用 `assertEntitled`；网关判 |
| 弹层 | 已定 | 仅对离开 `authorizedJson`（含 401 刷新重试）后的**最终**错误：`NOT_ENTITLED` → 购买插件；`UNAUTHORIZED` → 登录。`RATE_LIMITED` 等原样回插件。fills **不**映 `INSUFFICIENT_CREDITS` |
| 上传 | 已定 | 插件主进程对 `uploads[].uploadUrl` 直传；宿主不碰凭证语义 |
| 独立跑回落 | 已定 | 仅完全无宿主 ctx 时走 `DEX_BUDDY_API_KEY`。工作台已有 `models` / `requireEntitlement` 但缺 `gateway.request` 时**直接失败**，不改扣开发者 Key |
| 宿主硬编码插件 id | 已定 | 不写死 `app-dexbuddy-xiaohongshu-standard-editor`；id 不对由网关 403 |
| SDK | 已定 | 作者经 `bindGateway(ctx)`（名称可微调，契约同义）；契约变则升 `SDK_VERSION` / `STANDALONE_VERSION` |

### 与网关备忘录的分歧

网关 `docs/memo/xiaohongshu-fill-integration.md`「宿主仓要做的」曾建议宿主读图、直传七牛，并封装 `xiaohongshuFills.createFill` 一次走到 ready。

**本 PRD 明确不采纳该编排。** 宿主只代发盖章后的 JSON：

- `POST /v1/plugins/xiaohongshu/fills`
- `POST /v1/plugins/xiaohongshu/fills/{resourceToken}/ready`

读图、向 `uploadUrl` 提交 FormData、保存 `resourceToken`、再调 ready，均在**插件**主进程。备忘录仍成立的部分：页面只 `dex.call`；不自己 `fetch` 公网 `/v1`；不拼 `xhsdiscover://`。验收按 create → 插件上传 → ready **三段**，不按一次 `createFill`。

## 5. 用户与角色

| 角色 | 目标 |
|---|---|
| 插件作者（小红书等） | 经安全出口打 fills，自己编排上传与 UI |
| 工作台使用者 | 已登录且已买断时能完成填入；失败看到现有登录 / 购买弹层 |
| 宿主工程 | 盖章层可测、可复用，不背业务字段 |
| 网关 | 继续判买断、频控、签发短链；不依赖宿主预检 |

## 6. 功能域

| 域 | 指引 |
|---|---|
| 宿主注入 | `createContext` 按清单 id 注入 `gateway.request`（或等价）；底层复用 `authorizedJson` + 盖章头 |
| 路径门闩 | 发请求前做白名单规范化；非法路径本地错误，不触网 |
| SDK | `bindGateway`：有宿主出口用宿主；纯独立跑用 standalone 同规则 `request` |
| 壳弹层 | 复用 `spend-gate` 的登录 / 买断两态；不新增积分态给 fills |
| 文档 | `docs/plugin-development/` 补盖章出口说明；与 models 出口对照写清闸门差异 |

## 7. 用户故事地图与版本切片

### 7.1 旅程主干

| 步 | 节点 | 说明 |
|---|---|---|
| Entry | 使用者打开已装插件，页面调插件服务 | 不直连网关 |
| 1 | 插件服务组 create body（标题等由插件拼） | 宿主不读字段语义 |
| 2 | `gateway.request` POST fills | 宿主盖章转发 |
| 3 | 插件按 `uploads[]` 直传七牛 | 不经宿主、不经网关字节 |
| 4 | `gateway.request` POST ready | 宿主盖章转发 |
| 5 | 插件展示短链 / 二维码 | 宿主不拼 |
| Exit | 使用者复制或扫码；Teardown 无宿主侧填入状态机 | resourceToken 生命周期在插件 / 网关 |

### 7.2 用户故事地图（含验收要点）

| 阶段 | 目标 | 故事 | 验收要点 |
|---|---|---|---|
| 盖章 | 安全代发 | 作为插件作者，我想经宿主 POST `/v1/plugins/...`，以便不碰会话 token | 请求含 Bearer 与清单 `X-Plugin-Id`；传入鉴权头被忽略 |
| 盖章 | 防冒充 | 作为平台，我想丢掉 body 顶层 `pluginId`，以便扣费与闸门认清单 | 发出 body 无顶层 `pluginId` |
| 白名单 | 不绕模型闸 | 作为宿主，我想拒绝白名单外路径，以便 fills 出口打不到 chat | `/v1/chat/completions`、含 `%` 或 `..` 段的路径不发请求 |
| 买断 | 网关为准 | 作为使用者，我想未买断时在网关被拒并看到购买框，以便不依赖本机目录是否拉到 | 宿主未调 `assertEntitled`；最终 `NOT_ENTITLED` 可弹购买 |
| 登录 | 会话失效 | 作为使用者，我想未登录或刷新后仍 401 时看到登录框 | 仅最终 `UNAUTHORIZED` 弹登录；重试前不误弹 |
| 编排 | 插件自管 | 作为插件，我想自己上传再 ready，以便宿主 diff 无业务字段 | 宿主无 title/tags/封面处理；上传在插件进程 |
| 独立跑 | 同 URL | 作为作者，我想用 API Key 打同一组路径做联调 | standalone 同白名单；无宿主字段时不静默改走 Key |
| 页面 | 禁直连 | 作为安全边界，我想页面不能新增公网 `/v1` 桥 | 预加载 / 渲染无新直连；仍 `dex.call` |

### 7.3 Release 切片

**Release 0（MVP，本期全部）**

- 宿主盖章出口 + `/v1/plugins/` POST 白名单 + 路径规范化拒绝。
- SDK / standalone `bindGateway`（或同义）与版本号规则。
- 最终 `NOT_ENTITLED` / `UNAUTHORIZED` 接现有弹层；不映积分不足。
- 本仓假 `fetch` 单测；文档对照 models 出口。
- 联调：真 create → 插件上传 → ready（不挡本仓单测验收）。

**本期不做（写入非目标，无 Release 1）**

- 填入业务封装、七牛代传、短链 UI、改网关、改 0007 插件仓、Python proxy 放开 fills。

## 8. 核心流程与状态机图

### 8.1 主流程（Happy Path / 分支 / 逆向）

```mermaid
flowchart TD
  start[插件服务发起 request] --> validate{路径与方法合法?}
  validate -->|否| localFail[本地错误 不发网]
  validate -->|是| stamp[盖 Bearer 与 X-Plugin-Id]
  stamp --> strip[丢掉顶层 pluginId]
  strip --> send[authorizedJson]
  send --> ok{HTTP 成功?}
  ok -->|是| returnBody[原样返回 JSON]
  ok -->|401 可刷新| retry[refresh 再试一次]
  retry --> ok2{仍失败?}
  ok2 -->|UNAUTHORIZED| gateLogin[弹需要登录]
  ok2 -->|其它| passErr[错误回插件]
  gateLogin --> passErr
  ok -->|NOT_ENTITLED| gateBuy[弹需要购买]
  gateBuy --> passErr
  ok -->|RATE_LIMITED 等| passErr
  returnBody --> pluginUpload[插件直传七牛]
  pluginUpload --> ready[再 request ready]
  ready --> stamp
```

### 8.2 出口调用状态（无宿主侧 draft 实体）

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Validating: gateway.request
  Validating --> Rejected: 白名单失败
  Validating --> InFlight: 已盖章发出
  InFlight --> Succeeded: 2xx JSON
  InFlight --> AuthRetry: 401 且可刷新
  AuthRetry --> InFlight: 重试
  AuthRetry --> FailedFinal: 仍 UNAUTHORIZED
  InFlight --> FailedFinal: NOT_ENTITLED 或其它错误
  Succeeded --> Idle: 交回插件
  FailedFinal --> Idle: 弹层可选后交回插件
  Rejected --> Idle: 本地错误交回
```

死胡同预警：不要在宿主为 `resourceToken` 建会话状态机；过期与重传策略在插件与网关。不要在 AuthRetry 中途弹登录。

## 9. 数据与 API 衔接

| 路径 | 宿主职责 | 插件职责 |
|---|---|---|
| `POST /v1/plugins/xiaohongshu/fills` | 盖章转发 body | 组 `title`/`body`/`tags`/`images[]`；保存 `resourceToken`/`uploads` |
| 七牛 `uploadUrl` | 不参与 | FormData：`token`/`key`/`file` |
| `POST /v1/plugins/xiaohongshu/fills/{resourceToken}/ready` | 盖章转发（可无 body） | 展示返回的 `url`/`expiresAt` |

契约形状以线上 OpenAPI 为准。宿主不校验填入 schema。

建议调用形态（实现名可微调，语义冻结）：

```js
await bindGateway(ctx).request({
  method: 'POST',
  path: '/v1/plugins/xiaohongshu/fills',
  body: { /* 插件自组，宿主不解释 */ },
});
```

## 10. 假设与待确认 / 开放项

| ID | 项 | 备注 |
|---|---|---|
| A1 | 线上 fills 已部署且与 OpenAPI 一致 | 联调依赖 |
| A2 | 插件仓接受「三段式」而非一次 `createFill` | 需与 0007 / 备忘录读者对齐 |
| O1 | `ctx.gateway` 字段名 vs 挂在其它命名空间 | 工程选定，PRD 认「与 models 分开」 |
| O2 | 是否在文档索引登记对接说明短文 | 实现时按需 |
| O3 | 网关备忘录是否回写「宿主只盖章」 | 兄弟仓事务，本仓 PRD 已声明分歧 |

## 11. 修订记录

| 日期 | 说明 |
|---|---|
| 2026-12-15 | 初稿：盖章出口 + `/v1/plugins/` POST 白名单；明确与网关备忘录编排分歧；路径编码拒绝；弹层仅最终 NOT_ENTITLED / UNAUTHORIZED |
| 2026-12-15 | 工程落地 R0：共享贴头、`ctx.gateway` / `bindGateway`、standalone 对等；`/team:prd-accept` 关闭（accepted） |
| 2026-12-15 | `/team:prd-accept` 正式关闭：复验 `pnpm test` 291；小红书业务 E2E 确认属插件仓遗留 |

## 12. 工程验收状态

> 由 `/team:prd-accept` 维护；勿手工编造「通过」。最后更新：2026-12-15T08:04:56Z，prd/00025-plugin-gateway-egress@2918365（工作区含未提交实现），范围：R0。

### 总览

- 工程状态：`accepted`
- 验收判定：Release 0 范围内能力均有仓库证据且无「未实现」；本期无 Release 1（标范围外）→ 关闭为 accepted
- 最近验收：2026-12-15T08:04:56Z
- 代码提交：分支 `prd/00025-plugin-gateway-egress`；基线 `2918365`；实现仍为工作区未 commit 变更
- 摘要：
  - `src/main/plugin-gateway.ts`：POST `/v1/plugins/` 白名单 + 路径规范化；复用导出的 `pluginHeaders` / `withoutPluginId`
  - `registry.setHostGateway` → `ctx.gateway.request`；不跑 `assertEntitled`；最终 `NOT_ENTITLED` / `UNAUTHORIZED` 接 spend-gate
  - SDK `bindGateway`（1.0.5）+ standalone（1.0.4）对等；半成品宿主不回落 Key；可 `bindGateway(null)` 脱离宿主仓调试
  - 文档 `models.md` / `doc_index` / snippets 已同步；本轮复验 `pnpm test` 291 通过
  - 测试工程师确认：本仓无小红书填入 UI，工作台窗口 E2E 不适用；真 create→上传→ready 属插件仓联调

### Release 交付

| Release | 状态 | 说明 |
|---|---|---|
| Release 0 | 通过 | 盖章出口 + 白名单 + SDK/standalone + 单测 + 文档 |
| Release 1 | 范围外 | PRD 声明本期无 R1 / 非目标 |

### 功能验收清单（Agent 优先读此表）

| ID | 能力摘要 | Release | 状态 | 证据 |
|---|---|---|---|---|
| S2-1 | 合法 POST 共享贴头、剥 pluginId | R0 | 通过 | `src/main/plugin-gateway.ts`；`test/plugin-gateway.test.ts` |
| S2-2 | 白名单外与编码绕过不发网 | R0 | 通过 | `assertPluginGatewayPath`；同测试 |
| S2-3 | 无 assertEntitled；两码弹层，无积分态 | R0 | 通过 | `createPluginGateway` + blocked 测；源码无 assertEntitled |
| S2-4 | 无宿主 standalone；半成品不回落 Key；API 仅 request | R0 | 通过 | `test/dex-buddy-sdk.test.ts`；snippets `bindGateway` |
| S2-5 | 预加载无新公网 /v1 桥 | R0 | 通过 | `src/preload/host.cts` 仅既有会话 IPC |
| S2-6 | 宿主无填入业务封装 / 硬编码业务插件 id | R0 | 通过 | rg +「宿主文件无填入业务字段处理」测 |
| R0-docs | 作者文档含盖章出口与独立调试 | R0 | 通过 | `docs/plugin-development/models.md`；`docs/doc_index.md` |
| R1-* | （无） | R1 | 范围外 | PRD 非目标 / 无 R1 切片 |

### 未完成与遗留

- 真网关联调 create → 插件上传七牛 → ready：留给 0007 插件仓 / 手工（§非目标：不改小红书插件仓）；不挡本仓 R0 关闭
- 窗口内登录/买断弹层人眼抽检：可选，非本 PRD 北极星
- 网关备忘录「宿主编排 createFill」分歧：兄弟仓自行回写（开放项 O3）
- 分支上实现尚未 git commit（关闭 PRD 不要求 commit）

### 质量检查

| 检查项 | 状态 |
|---|---|
| pnpm test | 通过（291，本轮复验） |
| 文档同步（models / doc_index / snippets） | 通过 |

---
统计：通过 7 / 部分 0 / 未实现 0 / 范围外 1
