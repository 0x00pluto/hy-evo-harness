# PRD 索引

产品经理写入新 PRD 后在此追加一行。文件名：`prd-{五位序号}-{feature-slug}.md`。本文件不计入序号。

## Index

- `specs/prds/prd-00001-plugin-settings.md`：00001，插件在设置页用 configSchema 声明配置，写入用户数据目录，并注入子进程环境变量。界面参考图在 `specs/prds/images/prd-00001-plugin-settings/`（`01-sidebar-settings-entry.png` 侧栏齿轮入口，`02-settings-page.png` 左导航右卡片）。工程 accepted
- `specs/prds/prd-00002-workbench-chrome.md`：00002，工作台壳改为图标轨与宽侧栏互斥，标题栏提供后退、前进和收起，设置页改为可拖分栏，图标用 Lucide。界面参考图在 `specs/prds/images/prd-00002-workbench-chrome/`（`01` 标题栏，`02` 收起，`03` 图标轨与弹出层，`04`–`05` 设置分栏）。工程 partial
- `specs/prds/prd-00003-plugins-page.md`：00003，图标轨拼图打开插件页（已安装列表、拖放安装台、详情与卸载），工作区去掉插件顶栏并由标题栏正中显示插件名，manifest 增加可选目录信息。界面参考图在 `specs/prds/images/prd-00003-plugins-page/`（`01` 图标轨加号，`02` 插件页，`03` 详情，`04` 卸载菜单，`05` 标题栏名称）。工程 accepted
- `specs/prds/prd-00004-plugin-market.md`：00004，左栏增加插件市场，右栏改为分类卡片货架，压缩包收进加号，目录补上图标和分类。界面参考图在 `specs/prds/images/prd-00004-plugin-market/`（`01` 货架，`02` 安装中与 toast，`03` 卡片菜单，`04` 路径提示）。工程 backlog
- `specs/prds/prd-00005-system-settings.md`：00005，设置页左栏在插件列表之上增加「个人设置 / 通用设置」，右侧只读展示产品名、版本和本机用户，并可检查更新、打开用户数据目录与已安装插件目录。工程 backlog
- `specs/prds/prd-00006-mac-dmg-quit-after-open.md`：00006，macOS 在 dmg 安装盘成功打开后立即退出进程，便于拖入「应用程序」覆盖；有进行中任务则不下载、不退出。工程 accepted
- `specs/prds/prd-00007-load-unpacked-plugin.md`：00007，已安装的 Dex Buddy 可从插件页加载本地插件目录；本地实例按目录路径生成独立 id，配置与数据与线上插件隔离；另可按插件中心规则做发布预览。工程 partial
- `specs/prds/prd-00008-unbundle-example-plugins.md`：00008，安装包不再带 `plugins/` 里的两份示例；只有未打包的 `pnpm start` 才加载，界面标为示例，并在升级时按条件清掉样品设置。工程 accepted
- `specs/prds/prd-00009-plugin-view-keepalive.md`：00009，侧栏互切以及从插件页或设置页回来时保持插件界面；隐藏页降频，硬上限 5 再按可用内存缩到 3 或 1，最久未用的隐藏页被拆掉。工程 accepted
- `specs/prds/prd-00010-plugin-silent-update.md`：00010，从插件市场安装的插件在启动时和每 6 小时静默更新；正在看的那个离开后再装。手动更新仍留在市场菜单。工程 accepted
- `specs/prds/prd-00011-plugin-external-tools.md`：00011，插件用 externalTools 声明本机 CLI；修订后宿主只查 PATH，缺了弹出可复制给编程助手的安装说明（初稿曾写静默代装）。工程 backlog
- `specs/prds/prd-00012-host-gateway-session.md`：00012，宿主对接网关登录：dexbuddy:// PKCE、设备码、safeStorage、图标轨与设置账号页展示 whoami/wallet 与退出。工程 partial
- `specs/prds/prd-00013-prod-gateway-base.md`：00013，线上默认域名与会话复验：未打包与安装包默认 `https://www.dexbuddy.app`，退役旧域名，用线上复验现有 PKCE。工程 accepted
- `specs/prds/prd-00014-host-chat-egress.md`：00014，插件经宿主调用线上模型：OpenAI 文案、Replicate input 生图、清单 id 盖章与有限买断拦截；积分页已购插件与购买积分。工程 accepted
- `specs/prds/prd-00015-plugin-access-check.md`：00015，插件 SDK（dex-buddy-sdk.js，1.0.0）无参买断校验：工作台先登录再买断，不在商城则默认放行，独立跑直接通过；文案/生图未买断弹框作兜底。工程 accepted
- `specs/prds/prd-00016-stale-installed-plugin.md`：00016，市场装过且当前插件中心目录没有这个 id 的本机目录是孤儿；插件页标出并可删除该目录，新 id 安装与云端已购不动。工程 backlog
- `specs/prds/prd-00017-plugin-settings-navigate.md`：00017，插件用 `navigate(dex://settings/self[#FIELD])` 打开自己的设置并可落到字段；页面与后端都能发；买断与检测不迁入协议。工程 accepted
- `specs/prds/prd-00018-first-open-plugin-ready.md`：00018，Windows 首次安装后第一次点开界面插件不得露出丢样式裸页；未就绪则准备中，失败仍「环境未就绪」。来源飞书 `20261106_0006`。界面参考图在 `specs/prds/images/prd-00018-first-open-plugin-ready/`。工程 accepted
- `specs/prds/prd-00019-insufficient-credits-prompt.md`：00019，积分不够时工作台弹出「购买积分」并打开 `/shop`；必验用模型试玩「演示积分不够」；来源飞书 `20261112_0020`。工程 accepted
- `specs/prds/prd-00020-plugin-python-index-fallback.md`：00020，已安装插件装 Python 依赖时默认镜像 403 / 下载失败则同一次改官方源；失败首层说真话；来源飞书 `20261110_0011`。工程 accepted
- `specs/prds/prd-00021-plugin-update-stale-ui.md`：00021，市场插件更新后必须呈现新包界面；退出再开与重新加载仍对新版，不依赖卸载重装；来源飞书 `20261118_0024`。界面参考图在 `specs/prds/images/prd-00021-plugin-update-stale-ui/`。工程 accepted
- `specs/prds/prd-00022-plugin-page-diagnostics.md`：00022，界面插件资源 404 或脚本报错时用 Electron 现成事件给出说明并可复制诊断；不用 did-fail-load 捕子资源、不做空页探针。来源飞书 `20261120_0027`。界面参考图在 `specs/prds/images/prd-00022-plugin-page-diagnostics/`。工程 accepted
- `specs/prds/prd-00023-plugin-boot-blank-repaint.md`：00023，零诊断可复制启动布局；冷启动 webview 真实尺寸 + Lottie，尝试避免 0×0 不补画。来源飞书 `20261125_0029`。界面参考图在 `specs/prds/images/prd-00023-plugin-boot-blank-repaint/`。工程 accepted
- `specs/prds/prd-00024-rail-update-tooltip.md`：00024，图标轨蓝色下载钮悬停或聚焦时显示「有可用更新」；抽出与目录 tip 共用的深色悬停提示。界面参考图在 `specs/prds/images/prd-00024-rail-update-tooltip/`。工程 accepted
- `specs/prds/prd-00025-plugin-gateway-egress.md`：00025，插件主进程经宿主白名单出口打 `/v1/plugins/*`：只盖会话 Bearer 与清单 `X-Plugin-Id`，不编排小红书填入、不跑本地买断预检。工程 accepted
- `specs/prds/prd-00026-plugin-cdn-shell-blank.md`：00026，小红书写笔记页不靠 jsDelivr 才画出来；整页仍被 x-cloak 盖住时宿主不报样式已通过；不清分区数据、不删 plugin-data。来源飞书 `20261215_0035`（并 `20261208_0032`、`20261209_0034`）。界面参考图在 `specs/prds/images/prd-00026-plugin-cdn-shell-blank/`。工程 accepted
