---
name: prd-00026-plugin-cdn-shell-blank
sequence: 26
description: 小红书写笔记页在 jsDelivr 不可用时仍要画出带样式的界面；宿主在整页仍被 x-cloak 盖住时不得报样式已通过；不清分区数据，不删 plugin-data。
status: accepted
last_accepted_at: 2026-12-17T07:05:23Z
accepted_branch: prd/00026-plugin-cdn-shell-blank
accepted_scope: R0
created: 2026-12-17T06:39:29Z
demand_id: "20261215_0035"
demand_record_id: "reczz28lmGbsCF5p"
demand_source: feishu-demand-pool
---

# PRD: 插件界面不要靠 jsDelivr 才画出来

| 属性 | 值 |
|---|---|
| 状态 | 工程：accepted。见文末「工程验收状态」章 |
| 范围 | 小红书增长引擎写笔记页的首屏：样式和交互运行时打进插件包；宿主在整页仍被 `x-cloak` 盖住时不得把这次打开写成成功。不清任何用户数据 |
| 来源需求 | 飞书需求池表 `1.0.DexBuddy-需求收集管理`。主溯源 `20261215_0035`（record `reczz28lmGbsCF5p`，产品类型「Dexbuddy客户端」）。同一故障另两张：`20261208_0032`（record `reczz28ixWBN1icg`，产品类型「Dexbuddy客户端」）、`20261209_0034`（record `reczz28jHyB3J0Hz`，产品类型「DX-小红书增长引擎」，提出人按宿主诊断与同一页面结构并入本仓） |
| 关联文档 | `specs/prds/prd-00018-first-open-plugin-ready.md`、`specs/prds/prd-00021-plugin-update-stale-ui.md`、`specs/prds/prd-00022-plugin-page-diagnostics.md`、`specs/prds/prd-00023-plugin-boot-blank-repaint.md`、`docs/faqs/plugin-page-blank-no-error.md` |
| 关联实现（现状） | 宿主样式门闩 `src/renderer/page-ready.js`；挂载 `src/renderer/plugin-views.js` `finishLoad`；分区只清 HTTP 缓存 `src/main/protocol.ts` `clearPluginPartitionCache`。小红书页面不在本仓 `plugins/` |
| 界面参考 | `specs/prds/images/prd-00026-plugin-cdn-shell-blank/` |
| 本期交付 | **只落本 PRD**。插件包改资源、宿主改「仍被盖住不算成功」，另开工程任务，不在本篇撰写阶段改代码 |

## 1. 背景与问题

三张缺陷是同一次复发。插件都是 `app-dexbuddy-xiaohongshu-standard-editor`。宿主已经把打开当成成功：复制出来的诊断都是「主帧与样式已通过」，遮罩收起前后布局都是非 0 且相同，资源失败无，控制台无。卸载再安装之后仍然是坏的。

| 需求 | 环境 | 现场 |
|---|---|---|
| `20261208_0032` | Mac，宿主 0.23.0，插件 0.16.2，提出人梦幻 | 更新 App 后工作区全白 |
| `20261209_0034` | Windows，宿主 0.23.0，插件 0.16.2，提出人小草 | 卸装后仍全白；重启后字和按钮挤在一起；再重装仍这样 |
| `20261215_0035` | Mac，宿主 0.24.0，插件 0.17.0，提出人梦幻 | 更新后全白，卸装仍全白；第二天页面自己转圈刷新后可以写笔记 |

`20261208_0032`，侧栏选中小红书 0.16.2，标题栏已是插件名，工作区全白。同侧栏漫剧显示「环境未就绪」，那是另一个插件的运行时状态，不并进本篇的修法。

![Mac 0.16.2 工作区全白](images/prd-00026-plugin-cdn-shell-blank/01-mac-0162-blank.jpeg)

`20261209_0034` 先是同一块全白：

![Windows 0.16.2 工作区全白](images/prd-00026-plugin-cdn-shell-blank/02-win-0162-blank.jpg)

重启后字和按钮还在，但是浏览器默认控件挤在左上角，能读到「写笔记」「菜单」「要发什么」：

![Windows 0.16.2 未套上工具类](images/prd-00026-plugin-cdn-shell-blank/03-win-0162-unstyled.png)

`20261215_0035`，插件已是 0.17.0，工作区仍是全白：

![Mac 0.17.0 工作区全白](images/prd-00026-plugin-cdn-shell-blank/04-mac-0170-blank.png)

### 页面实际怎么画

核对了两份入口 `src/studio/static/index.html`：

- 本机开发版已安装的 **0.16.2**（对得上 `0032` / `0034`）。
- 插件目录上的 **0.17.0** 压缩包（对得上 `0035`，包约 1.6MB，入口 HTML 9724 字节）。

两份的头部都是同一组外链，`body` 都带 `x-cloak`：

- `https://cdn.jsdelivr.net/npm/daisyui@5`（唯一的 `<link rel="stylesheet">`）
- `https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4`
- `https://cdn.jsdelivr.net/npm/alpinejs@3.14.8/dist/cdn.min.js`（`defer`）
- 同页还有 iconify 与 lottie-player，也在 `cdn.jsdelivr.net`

同页样式写了 `[x-cloak] { display: none !important; }`。Alpine 没跑起来时，整页不显示，工作区就是参考图里的全白。Alpine 跑了、Tailwind 没把 `flex` / `h-dvh` / `drawer` 这些工具类注上时，字和按钮还在，布局就是参考图里挤在一起的那张。

核对时本机安装包用户目录里的 **0.18.0** 入口仍是这组外链。`0.17.0` 没有把运行时收进包，之后也还没有拿掉。

`shell.js` 写进 `localStorage` 的只有侧栏收起键 `xhs-studio-nav-collapsed`。笔记经 `dex.call` 落在 `plugin-data/`，不在网页分区里。`0035` 第二天自己恢复时，笔记还在。

### 为何前四次修复对不上这三张单

宿主 `0.22.0` 已包含冷启动不再把 webview 收成 0×0（`b8e9ab5`）。这三张单发生在 **0.23.0** 和 **0.24.0**。`0.23.0` 只改了更新按钮的悬停提示，`0.24.0` 只改了插件网关出口。加载插件页的代码没变。诊断里的布局也是非 0，例如 `1052x835`。

| 已验收 | 它挡住的情况 | 这三张单 |
|---|---|---|
| `prd-00018` 样式门闩 | 样式表链接读不到 `sheet` 时不撤遮罩 | 门闩只数 `link[rel~="stylesheet"]`（`src/renderer/page-ready.js`）。daisyUI 这一条外链读得到，就报通过。它不看 Tailwind 脚本，也不看 `x-cloak` 还在不在 |
| `prd-00021` 更新后清 HTTP 缓存 | 分区缓存了旧的 `app-plugin://` 正文 | 卸载会 `clearPluginPartitionCache()`，只 `session.clearCache()`。页面 HTML 仍指向 jsDelivr，重装换的是本地包 |
| `prd-00022` 诊断 | 协议 404、脚本/样式网络错误、控制台 warning/error | 三份复制文本这些都是「无」 |
| `prd-00023` 真实尺寸启动 | 冷启动 0×0 放大后不补画 | 诊断布局前后都是真实尺寸 |

所以诊断会写成「主帧与样式已通过」，同时使用者看到全白或挤在一起。

## 2. 目标与非目标

### 目标

- jsDelivr 打不开时，小红书写笔记页仍然画出带样式的界面。入口页使用包内的样式和脚本。
- 整页仍带 `x-cloak`（计算样式为 `display: none`）时，宿主不收起冷启动遮罩，也不把这次打开写成「样式已通过」。使用者用标题栏现有的「重新加载」再开一次。
- 打开、失败、重新加载、卸载、覆盖安装，都不读、不改、不删该插件的网页分区数据和 `plugin-data/`。

### 非目标

- 不调用 `session.clearData` / `clearStorageData`。不清 `localStorage`、IndexedDB、cookies、Cache Storage、Service Worker。
- 不删 `plugin-data/`，不清插件设置，不因为卸载或任何「重置页面」丢掉笔记、登录或侧栏收起状态。
- 不在每次打开后自动再加载，不做会循环刷新的重试，不用「页面 DOM 是不是空的」来决定删数据。
- 不重做 `prd-00018`、`prd-00021`、`prd-00022`、`prd-00023` 已经落地的门闩、HTTP 缓存、诊断和 0×0 布局。
- 不把漫剧「环境未就绪」并进本篇。
- 不在本篇回写飞书「需求状态」。
- 本仓 `plugins/` 不存放、不演进小红书插件源码。
- 禁止定义 Release 2+。

### 成功标准

- 断网或拦截 `cdn.jsdelivr.net` 后，打开小红书 0.17.0 及之后的包，工作区出现带样式的写笔记页，而不是参考图的全白或挤在一起的默认控件。
- 在 Alpine 尚未拿掉 `x-cloak` 的窗口里，遮罩还在，诊断不得写「主帧与样式已通过」。
- 上述路径结束后，该插件 `plugin-data/` 仍在，侧栏收起状态仍在，分区里原有的网站数据仍在。

## 3. 术语

| 术语 | 含义 |
|---|---|
| 入口页 | 插件清单 `uiEntry` 指向的 `src/studio/static/index.html` |
| 外链运行时 | 入口页从 `cdn.jsdelivr.net` 加载的 daisyUI 样式、Tailwind browser、Alpine，以及同页的 iconify、lottie-player |
| `x-cloak` | 入口页写在 `body` 上的属性；同页 CSS 把它设为 `display: none !important`。Alpine 启动后才会拿掉 |
| 全白 | 参考图 `01` / `02` / `04`：宿主壳正常，工作区没有插件的字和按钮 |
| 挤在一起 | 参考图 `03`：字和原生控件都在，没有工具类布局 |
| 样式已通过 | 诊断句「主帧与样式已通过（遮罩已收起）」。今天表示样式表链接的 `sheet` 能读到 |
| 网页分区数据 | `persist:hyplugin-<id>` 里的 localStorage、IndexedDB、cookies、Cache Storage、Service Worker。与 `plugin-data/` 不是同一处 |

## 4. 已拍板规则 / 取舍

| 项 | 决定 |
|---|---|
| 三张单是否同一篇 | **是**。0.16.2 与 0.17.0 的入口都是 jsDelivr + `x-cloak`。截图是全白，或全白之后挤在一起 |
| `20261209_0034` 的产品类型 | 表上是「DX-小红书增长引擎」。诊断文本来自宿主，页面结构与另外两张相同，本篇一并收录 |
| 让界面出现的改动 | **插件包**自带样式和脚本。本仓不把小红书源码放进 `plugins/` |
| 宿主这一篇要改的行为 | 仅：`body` 仍是 `x-cloak` 时不得收起遮罩并写成样式已通过。失败后用现有重新加载 |
| 用户数据 | **保持不动**。卸载、覆盖安装、重新加载都不清网页分区数据，不删 `plugin-data/` |
| 前四篇 | 保持原验收。本篇不回头改它们的实现来「再试一次」 |
| Release | 仅 Release 0 |

### 取舍说明

界面要画出来，靠的是包内已经有 daisyUI、Tailwind 和 Alpine。宿主若只多报一句「还在等外链」，jsDelivr 不通时页面仍然出不来。宿主若改去清分区，`0035` 已经证明数据还在时页面可以自己恢复，清数据修不好白屏，还会动到侧栏状态和任何放在分区里的登录信息；笔记在 `plugin-data/`，更不能删。

## 5. 用户与角色

| 角色 | 目标 |
|---|---|
| 终端使用者（Mac / Windows） | 更新宿主或插件后点开小红书就能写笔记，不必卸装，也不必等到第二天自己刷新 |
| 支持 | 全白或挤在一起时，能区分「外链运行时没起来」和前四篇已经挡住的本地缓存 / 0×0 |
| 小红书插件工程 | 把入口页的外链运行时打进发布包 |
| 宿主工程 | 只收紧「仍被 `x-cloak` 盖住不算成功」；不新增清数据路径 |

## 6. 功能域

### 6.1 插件包自带运行时

- 入口页不再引用 `cdn.jsdelivr.net`。daisyUI、Tailwind browser、Alpine、iconify、lottie-player 从插件包内加载，协议仍是现有 `app-plugin://`。
- 写笔记页的布局类（如 `flex`、`drawer`、`btn`）在包内资源生效后出现，不依赖浏览器在运行时再去外网编译。
- 包内资源替换外链之后，`plugin-data/` 与网页分区数据保持原样。升级插件不清这两处。

### 6.2 宿主：仍被盖住不算成功

- `finishLoad` 在样式表链接可读之后，还要看 `body` 是否仍带 `x-cloak` 且计算样式为 `display: none`。
- 仍被盖住：遮罩不收，诊断不写「主帧与样式已通过」。使用者点标题栏「重新加载」（现有 `reloadActive`：拆掉 webview 再打开）。不自动连刷。
- 这个判断只决定遮罩和诊断句。它不读取笔记内容，不写入分区，不删除任何存储。

### 6.3 与卸载、更新的边界

- 卸载、覆盖安装、静默更新继续只按今天的方式处理目录、运行环境和 HTTP 缓存（`clearCache`）。
- 不把 `clearData` 加进这些路径。

## 7. 用户故事地图与版本切片

### 7.1 旅程主干

| 步骤 | 节点 | 说明 |
|---|---|---|
| Entry | 侧栏打开小红书增长引擎 | 宿主挂上 webview，冷启动遮罩盖住 |
| 1 | 加载入口页 | 样式和脚本来自插件包 |
| 2 | 运行时 | Alpine 拿掉 `x-cloak`，工具类已生效 → 收起遮罩。仍被盖住 → 遮罩留下，诊断不报成功 |
| 3 | 写笔记 | 使用者看到带样式的写笔记页 |
| Exit(Teardown) | 切走、卸载或退出 | 保活与卸载按现有路径；网页分区数据与 `plugin-data/` 仍在 |

### 7.2 用户故事地图

| 阶段 | 目标 | 故事 | 验收要点 |
|---|---|---|---|
| 打开 | 断网也能写 | 作为使用者，我想在 jsDelivr 打不开时点开小红书就看到带样式的写笔记页，以便不用等网络自己好 | 拦截 `cdn.jsdelivr.net` 后，工作区不是参考图 `01`–`04`；写笔记页的布局类生效 |
| 打开 | 全白不要被当成成功 | 作为使用者，我想在整页还被盖住时继续看到打开中的遮罩，以便知道这次还没好 | `body` 仍是 `x-cloak` 且 `display: none` 时遮罩不收；诊断不写「主帧与样式已通过」 |
| 恢复 | 用现有重新加载 | 作为使用者，我想遮罩不走时点标题栏重新加载再开一次，以便有一个不删数据的出口 | 重新加载只拆 webview 再打开；分区数据与 `plugin-data/` 还在 |
| 更新 | 升级不丢笔记 | 作为使用者，我想更新或卸载重装之后笔记还在，以便修界面时不丢稿 | 覆盖安装与卸载都不删 `plugin-data/`，也不清 localStorage / IndexedDB / cookies |
| 对照 | 和旧白屏分开 | 作为支持，我想这三张单有自己的原因说明，以便不再按缓存或 0×0 重做一遍 | PRD 写明外链运行时与 `x-cloak`；不要求改 00018 / 00021 / 00022 / 00023 的已验收行为 |

### 7.3 Release 切片

#### Release 0（MVP）

可验收结果：

- 小红书入口页不再引用 `cdn.jsdelivr.net`。daisyUI、Tailwind browser、Alpine、iconify、lottie-player 从包内加载。
- 拦截该域名后打开写笔记页，界面带样式，不是全白，也不是挤在一起的默认控件。
- `body` 仍是 `x-cloak`（`display: none`）时，宿主不收起遮罩，诊断不报「样式已通过」。再开只走现有标题栏重新加载，不自动连刷。
- 全程不读写、不删除网页分区数据和 `plugin-data/`。侧栏收起键 `xhs-studio-nav-collapsed` 还在。

本期不做：清分区、重置页面数据、自动重试循环、空 DOM 探针、改前四篇已验收实现、把漫剧环境未就绪并进来。无 Release 1。

## 8. 核心流程与状态机图

```mermaid
flowchart TD
  entryNode["Entry_侧栏打开小红书"]
  maskOn["冷启动遮罩盖住"]
  loadPkg["从插件包加载样式和脚本"]
  cloak{"body 仍是 x-cloak"}
  stayMask["遮罩留下_不报样式已通过"]
  reload["标题栏重新加载"]
  styled["写笔记页带样式"]
  leave["Exit_切走卸载或退出"]
  dataKept["分区数据与 plugin-data 仍在"]

  entryNode --> maskOn --> loadPkg --> cloak
  cloak -->|是| stayMask --> reload --> loadPkg
  cloak -->|否| styled --> leave --> dataKept
```

```mermaid
stateDiagram-v2
  [*] --> Masked: 打开入口页
  Masked --> Masked: body 仍是 x-cloak
  Masked --> Styled: 运行时已画出写笔记页
  Masked --> Reloading: 使用者点重新加载
  Reloading --> Masked: 再次从插件包加载
  Styled --> [*]: 切走或退出
```

`Masked` 不能写成诊断里的「样式已通过」。从 `Masked` 到 `Styled` 的路径不经过删除分区或 `plugin-data`。没有「清完数据才恢复」的状态。

## 9. 数据与 API 衔接

- 不新增飞书表字段。frontmatter 主溯源为 `20261215_0035` / `reczz28lmGbsCF5p` / `feishu-demand-pool`。`20261208_0032`、`20261209_0034` 写在正文来源表。
- 不新增 IPC。宿主若实现 §6.2，只在现有 `finishLoad` 上多看 `x-cloak`，不新开清存储通道。
- 插件包资源仍走 `app-plugin://`。不改 `clearPluginPartitionCache()` 的范围（仍只 `clearCache`）。
- 笔记继续落在现有 `plugin-data/`。本篇不规定笔记文件格式。

## 10. 假设与待确认 / 开放项

| 项 | 状态 |
|---|---|
| 0.16.2 与 0.17.0 入口是否都依赖 jsDelivr 且 `body` 带 `x-cloak` | **已核对**。两份 HTML 头部外链与 `x-cloak` 一致。截图与这两种画面一致 |
| 0.18.0 是否已经拿掉外链 | **已核对本机安装包**。入口仍是同一组外链。本篇验收从含 0.17.0 的后续包算起 |
| `0034` 是否由本仓写进同一篇 | **已定**。产品类型是小红书插件，现象与页面结构和另外两张相同 |
| 全白是否还有一层客区没补画 | 开放，且不作为本篇修法。诊断布局已是非 0；`0034` 的挤在一起说明字已经画出来了，缺的是工具类。先按外链运行时验收 |
| 飞书「需求状态」回写开工 | 待本 PRD 落盘后另行办理。本篇撰写不改表 |

## 11. 修订记录

| 日期 | 说明 |
|---|---|
| 2026-12-17 | 初稿。三张飞书单并成一篇。Release 0：入口页不依赖 jsDelivr；`x-cloak` 未摘时宿主不报成功；不清分区、不删 `plugin-data` |
| 2026-12-17 | 工程：宿主安装包供入口页点名的五个 jsDelivr 文件；仍被盖住时不收遮罩。插件仓库未改 |
| 2026-12-17 | `/team:prd-accept` 关闭：验收人确认 Dex Buddy Dev 上写笔记页可以。`status=accepted` |

## 12. 工程验收状态

> 由 `/team:prd-accept` 维护；勿手工编造「通过」。最后更新：2026-12-17T07:05:23Z，prd/00026-plugin-cdn-shell-blank@1bcf058（工作区含未提交实现），范围：R0。

### 总览

- 工程状态：`accepted`
- 验收判定：Release 0 纳入范围内均无「未实现」「部分」。断网后写笔记页由验收人于 2026-12-17 确认可以。Release 1 为范围外
- 最近验收：2026-12-17T07:05:23Z
- 代码提交：分支 `prd/00026-plugin-cdn-shell-blank`；基线 `1bcf058`；实现仍为工作区未 commit 变更。未写 `accepted_commit`
- 摘要：
  - 五个精确 URL 的副本在 `assets/plugin-shell-runtime/`，安装包 `files` 含该目录
  - `protocol.ts` 只把这五个 URL 指到安装包副本，不调用 `clearData` / `clearStorageData`
  - `body` 仍被 `x-cloak` 盖住时不收遮罩、不写「样式已通过」、不自动重新加载
  - 验收人在 Dex Buddy Dev 上确认写笔记页可以。插件仓库未改，不挡关闭（非目标：本仓不演进小红书源码）

### Release 交付

| Release | 状态 | 说明 |
|---|---|---|
| Release 0 | 通过 | 宿主供五个文件、盖住门闩、不清用户数据；窗口由验收人确认 |
| Release 1 | 范围外 | PRD 声明本期无 R1 |

### 功能验收清单（Agent 优先读此表）

| ID | 能力摘要 | Release | 状态 | 证据 |
|---|---|---|---|---|
| S2-1 | 五个精确 URL 映射到本地文件，其它 URL 不映射 | R0 | 通过 | `src/main/plugin-shell-runtime.ts`；`test/plugin-shell-runtime.test.ts` |
| S2-2 | 分区拦截只走该映射，且没有 `clearStorageData` / `clearData` | R0 | 通过 | `src/main/protocol.ts`；同测试读源码 |
| S2-3 | 安装包 `files` 包含副本目录 | R0 | 通过 | `electron-builder.yml`；同测试 |
| S2-4 | 仍被盖住时诊断不含「样式已通过」，该分支不 `reload`、不 `onFailed` | R0 | 通过 | `src/renderer/plugin-views.js`；`plugin-diagnostics.js`；`test/page-ready.test.ts`；`test/plugin-diagnostics.test.ts` |
| R0-docs | FAQ 写明宿主供这五个文件，且不清用户数据 | R0 | 通过 | `docs/faqs/plugin-page-blank-no-error.md`；`docs/doc_index.md` |
| R0-window | 断网后写笔记页带样式，不是全白或挤在一起 | R0 | 通过 | 验收人 2026-12-17 在 Dex Buddy Dev 上确认可以 |
| R1-* | （无） | R1 | 范围外 | PRD 非目标 / 无 R1 切片 |

### 未完成与遗留

- 入口 HTML 仍写着那五个 jsDelivr 地址。宿主认这五个精确 URL 后改供本地文件。别的版本、别的路径仍走网络。不挡关闭
- 图标字形仍可能向 iconify 自己的接口要图
- 插件作者把外链改成相对路径：本轮没做
- 分支上实现尚未 git commit

### 质量检查

| 检查项 | 状态 |
|---|---|
| pnpm test | 通过（296，本轮复验） |
| 文档同步（FAQ / docs/doc_index.md） | 通过 |

统计：通过 6 / 部分 0 / 未实现 0 / 范围外 1
