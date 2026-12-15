# 经宿主调用模型

[返回目录](README.md)

插件不要自己请求网关，也不要在页面里 `fetch` 模型接口。文案和生图写在 `index.js` 或 Python 脚本里。页面只调自己的服务：`window.dex.call`。

开发用你的 Key，上线扣使用者的积分。业务代码不用改。

1. 把接口层 [dex-buddy-sdk.js](snippets/dex-buddy-sdk.js) 拷到插件 `lib/`。用 Python 时再拷 [dex_buddy_sdk.py](snippets/dex_buddy_sdk.py)。不必克隆宿主仓。
2. **只在工作台跑**：拷接口层即可。宿主升级参考图上传、幂等等实现细节时，不必跟拷。`SDK_VERSION`（Python `__version__`）只表示对外契约；契约没变就不要整文件再拷接口。工作台不提示过期。
3. **本机独立跑**（`DEX_BUDDY_API_KEY`）：同目录再拷 [dex-buddy-standalone.js](snippets/dex-buddy-standalone.js)（Python [dex_buddy_standalone.py](snippets/dex_buddy_standalone.py)）。独立跑实现变更看 `STANDALONE_VERSION`，与接口版本分开；不必为了 standalone 去升接口 `SDK_VERSION`。
4. 本机环境变量 `DEX_BUDDY_API_KEY`（在 dexbuddy.app 账号里创建，`dbh_sk_` 开头）。可选 `DEX_GATEWAY_BASE_URL`。SDK **不读** `.env` 文件，自己 `export` 或 `load_dotenv`。不要提交 Key，不要写进 `configSchema`。
5. `index.js` 里从 SDK 调 `requireEntitlement(ctx)`、`navigate(ctx, href)`、`bindModels(ctx)` 和需要时的 `bindGateway(ctx)`，不要直接碰 `ctx.models` / `ctx.gateway` / `ctx.requireEntitlement` / `ctx.navigate`（独立跑没有它们；`navigate` 独立跑静默成功）。
6. 拉起 Python 时必须先 `await requireEntitlement(ctx)`，再 `spawn(..., { env: await childEnv(ctx, env) })`。同一份 `.py` 不用写 `if dex`。
7. 打包会丢掉 `.env`，见 [打包](pack.md)。装进 Dex Buddy 后 SDK 走登录会话，宿主用清单 `id` 盖 `X-Plugin-Id`。独立跑时 standalone 会读上一级或同级的 `plugin.manifest.json`，自己盖同一个头；读不到就不盖。参数和 JSON 体里都不要传 `pluginId`。谁打开插件，扣谁的积分。
8. Python `urllib` 默认等 600 秒。环境变量 `DEX_BUDDY_HTTP_TIMEOUT` 改成秒数；`0` 或负数表示不设超时。超时会变成 `DexModelsError`，文案是「网关读取超时（已等待 N 秒）」。JavaScript `fetch` 没有超时。

```js
const { bindModels, requireEntitlement, navigate, SDK_VERSION } = require('./lib/dex-buddy-sdk');

ctx.registerService('myTool', {
  async draft(params) {
    await requireEntitlement(ctx);
    const models = bindModels(ctx);
    return models.chat.completions.create({
      model: 'dexbuddy-chat',
      messages: [{ role: 'user', content: params.prompt }],
    });
  },
});
```

把校验放在自己的服务方法里、烧模型或其它要买断的步骤之前。无参，不要传 `pluginId`。页面只 `window.dex.call`。这个函数不看积分；积分仍在后来的 `chat` / `images`。失败时不要自己画登录 / 购买文案，工作台会弹框。打开插件时不要自动调用。

独立跑时同一行直接通过，不打 entitlements，也不要求登录。

Python 脚本本身：

```python
from dex_buddy_sdk import bind_models, require_entitlement

def pick_model(listed, kind, fallback):
    data = listed.get("data") if isinstance(listed, dict) else None
    if not isinstance(data, list):
        data = []
    for item in data:
        if isinstance(item, dict) and item.get("kind") == kind and isinstance(item.get("id"), str):
            return item["id"]
    return fallback

require_entitlement()
models = bind_models()
listed = models.list()
body = models.chat.completions.create({
    "model": pick_model(listed, "chat", "dexbuddy-chat"),
    "messages": [{"role": "user", "content": prompt}],
})
```

`require_entitlement()` 始终直接返回。工作台真校验写在 Node 的 `index.js`：先 `await requireEntitlement(ctx)` 再 `spawn`。

工作台里由 Node 注入环境，同一份 `.py` 不必分支：

```js
const { spawn } = require('node:child_process');
const { childEnv, requireEntitlement } = require('./lib/dex-buddy-sdk');

await requireEntitlement(ctx);
const env = await childEnv(ctx, { ...process.env, ...(ctx.pluginEnv ? ctx.pluginEnv() : {}) });
spawn(pythonBin, [script], { cwd: __dirname, env });
```

对照例子在仓库 `plugins/models-playground/`（只在 `pnpm start` 出现）。试玩页「门禁演示 → 演示积分不够」会带 `forceInsufficientCredits: true` 调文案出口：宿主只对清单 id `models-playground` 认这个选项，跳过真实报价并通知工作台弹「积分不够」，用来验收弹层，不扣真积分；其它插件传入无效。当前接口母版 `SDK_VERSION` 是 `1.0.5`；独立跑默认实现 `STANDALONE_VERSION` 为 `1.0.4`。

## 插件网关盖章出口（`/v1/plugins/*`）

与烧模型分开：这里**不**跑本机 `assertEntitled`、**不**先报价。宿主只盖会话 Bearer 与清单 `X-Plugin-Id`，把 JSON 原样转发。买断由网关判；页面仍只 `window.dex.call`。

作者对外只学一个入口，以后白名单里加新路径通常只改 `path` 和自己的 body，不必跟新的业务方法名：

```js
const { bindGateway } = require('./lib/dex-buddy-sdk');

const gateway = bindGateway(ctx);
const created = await gateway.request({
  method: 'POST',
  path: '/v1/plugins/xiaohongshu/fills',
  body: { title, body, tags, images },
});
// 插件自己按 uploads[] 直传七牛，再：
await gateway.request({
  method: 'POST',
  path: `/v1/plugins/xiaohongshu/fills/${created.resourceToken}/ready`,
});
```

- 仅允许 `POST`，路径须落在 `/v1/plugins/` 下；编码绕过（`%`、`..` 等）本地拒绝，不发网。
- 不要实现 `xiaohongshuFills.createFill` 一类业务封装；读图、七牛、短链 / 二维码 / `xhsdiscover://` 都在插件自己进程里做。
- 工作台：`bindGateway(ctx)` 走宿主。独立调试**不必**克隆宿主仓、不必 `pnpm start`：同目录有 standalone 时 `bindGateway(null)` + `DEX_BUDDY_API_KEY` 即可打同一组 URL。
- 旧工作台有 `models` 却没有 `gateway.request` 时 SDK 会直接失败，不会偷偷改扣你的 API Key；请升级工作台，或离开工作台用独立跑。
- Python：`bind_gateway()` 走 standalone；本机模型代理（`DEX_BUDDY_MODELS_URL`）**不**转发 fills。

接口层与 standalone 只用标准库（Node `http` / Python `urllib`）。不声明 `runtime.python`，工作台会走 PATH 上的 `python3`。只有脚本要装 pip 包时才在清单里声明 `runtime`，写法见 [运行](runtime.md)。

参考图幂等、上传细节、报价回放等**实现**以宿主 `host-egress` 为准（工作台）；独立跑以 standalone 为准。作者继续只传成图 `idempotencyKey` 与本地 `input_images` 路径，不要自己拼文件键。

提示词仍由插件在本机拼好。模型 id 用 `list()` 返回的渠道 Model ID，按 `kind` 选用；目录为空时回退 `dexbuddy-chat`（文案）或 `dexbuddy-image`（生图）。不要写供应商的模型路径或 URL。不要用 OpenAI 官方 Key 打我们的网关。

下面例子里的 `pickModel` 按 `kind` 从 `list()` 里选渠道 Model ID：

```js
function pickModel(list, kind, fallback) {
  const data = list && Array.isArray(list.data) ? list.data : [];
  const found = data.find((item) => item && item.kind === kind && typeof item.id === 'string');
  return found ? found.id : fallback;
}
```

## 四个方法

下面的 `models` 都来自 `bindModels(ctx)`。名字跟网关路径对应。请求体字段保持 OpenAI / Replicate 的习惯写法。

### `list()`

对应 `GET /v1/models`。真正请求前先列出，再按 `kind` 选用。

```js
const models = bindModels(ctx);
const { data } = await models.list();
// data[].id 是渠道 Model ID
// data[].kind 为 'chat' 或 'image'
const model = pickModel({ data }, 'chat', 'dexbuddy-chat');
```

### `billing.quote(body)`

对应 `POST /v1/billing/quote`。生成前看这次大概扣多少、余额够不够。不替代真正的补全或生图。

文案传入 `model` 与 `messages`。生图传入生图渠道的 `model` 即可。

```js
const models = bindModels(ctx);
const listed = await models.list();
const quote = await models.billing.quote({
  model: pickModel(listed, 'chat', 'dexbuddy-chat'),
  messages: [{ role: 'user', content: prompt }],
});
if (!quote.enough) {
  throw new Error('积分不足');
}
```

### `chat.completions.create(body, options?)`

对应 `POST /v1/chat/completions`。非流式。`body` 就是 OpenAI 补全请求：`model`、`messages`、`temperature`、`max_tokens`、`response_format`、`top_p`、`stop`、`n`。成功体原样交回，含 `choices`，没有顶层账单。`stream: true` 网关会拒绝。

识图走同一条接口，在 `messages[].content` 里放 `image_url`。

可选 `options.idempotencyKey` 会变成 `Idempotency-Key` 头，例如稿 id 加步骤名。不要把它写进 `body`。

宿主在打上游前会先报价，余额不够就不转发。

```js
const models = bindModels(ctx);
const listed = await models.list();
const body = await models.chat.completions.create({
  model: pickModel(listed, 'chat', 'dexbuddy-chat'),
  messages: [{ role: 'user', content: prompt }],
  response_format: { type: 'json_object' },
  temperature: 0.7,
}, { idempotencyKey: 'draft-1:copy' });

const text = body.choices[0].message.content;
```

### `images.generate({ model, input, outputPath }, options?)`

`input` 用 Replicate 已经在用的字段：`prompt`、`aspect_ratio`、`input_images`。`input_images` 是本机文件路径，不是供应商 URL。

宿主自己申请上传凭证、上传字节、再按张生图，把结果写到 `outputPath`（必须是绝对路径）。返回：

```js
{ status: 'succeeded', output: outputPath, model }
```

`output` 是本地路径。插件看不到上传凭证、预测地址和下载地址，也不自己轮询。

有参考图时，可选 `options.referenceUpload`：

- 默认或不写：`signed`。直传后把 `/v1/files` 返回的签名下载链作为 `fileUrls` 提交。
- `direct`：直传后提交 `fileIds`。

没有参考图时忽略这个选项。页面仍然不接触网关。

务必传 `options.idempotencyKey`（会变成成图请求的 `Idempotency-Key` 头；不要写进 body）。SDK 不替你记 key，也不在失败后自动重试。发请求前自己把字符串落盘（`ctx.dirs.data` 或自己的库）。建议格式：`{业务实体id}:{槽位}:gen-{n}`，例如 `note-42:slot-1:gen-1`。

同 key 再调 = 网关已结算时重签原图、**不再扣费**。用户点「再抽一张」才把 `gen-{n}` 加一。收到 `OUTPUT_EXPIRED`（成图对象约 90 天后删掉）也须换新 key。不传该选项时网关用内部 `srv_…`，客户端无法回放。

参考图上传（`POST /v1/files`）的幂等键由宿主（或独立跑 SDK）按**文件字节**算：`ref:{sha256(文件字节)}`。同一份字节在未过期期内回放旧行，不新占名额。作者不要自己拼 `:file:`，也不要用路径当键；`input_images` 继续传本地路径即可。内容变了哈希就变，会新签一条。

断网后取回原图（伪代码；「记下」是作者自己的存储，不是 SDK 函数）：

```text
key = "note-42:slot-1:gen-1"
在发请求之前把 key 记下来

第一次：
  image = images.generate(..., idempotencyKey = key)
  网关已经出图并扣费，响应在半路丢了，作者没拿到文件

网络恢复后，不要把 gen-1 改成 gen-2：
  image = images.generate(..., idempotencyKey = 记下来的同一把 key)
  image.output 是刚才那张图的本地路径，不会再扣费，也不会出一张新图

用户点「再抽一张」时，作者自己写成 "note-42:slot-1:gen-2" 再调用
原图对象已删（OUTPUT_EXPIRED）时，同样换一把新 key 才能再出一张
```

生图可能要几分钟。宿主这一侧是一个 Promise。页面按 [运行](runtime.md) 的长任务写法：`dex.call` 先交回任务 id，在 `index.js` 里等待 `images.generate`，完成后再用另一个方法读 `output`。

```js
const models = bindModels(ctx);
const listed = await models.list();
const image = await models.images.generate({
  model: pickModel(listed, 'image', 'dexbuddy-image'),
  input: {
    prompt,
    aspect_ratio: '3:4',
    input_images: [referencePath],
  },
  outputPath,
}, { idempotencyKey: 'note-42:slot-1:gen-1' });

await models.images.generate({
  model: pickModel(listed, 'image', 'dexbuddy-image'),
  input: { prompt, input_images: [referencePath] },
  outputPath,
}, { idempotencyKey: 'note-42:slot-1:gen-1', referenceUpload: 'direct' });
```

## 错误码

方法抛错，错误上有稳定 `code`。`requireEntitlement`、`chat.completions.create` 和 `images.generate` 被拦住时，工作台自己弹框；插件不要再画购买、登录或充值提示，也不要把错误码贴到页面上。调用仍然失败，生成停住。用户买完或登完，再点一次生成。

| code | 何时 | 工作台 |
|---|---|---|
| `UNAUTHORIZED` | 未登录，或会话失效 | 弹「需要登录」 |
| `NOT_ENTITLED` | 这个清单 id 在商城里卖，当前账号还没买断，平台也未限免 | 弹「需要购买插件」 |
| `INSUFFICIENT_CREDITS` | 报价认为余额不够，或网关返回 402。只出现在文案 / 生图 | 弹「积分不够」 |
| 其它 | 网关 `ErrorBody.code` 或 Chat Completions 的 `error.code` 原样映射 | 插件自己处理 |

工作台两条路径都是：未登录 → 未买断 →（仅模型出口）积分不够。`requireEntitlement` 不看积分，不会出现 `INSUFFICIENT_CREDITS`。

`list` 与 `quote` 不拦未买断，也不弹框。文案和生图仍会兜底查买断。

不在商城里的清单 id（自己做的插件，或把官方 id 改成了普通 id）买断视为通过，登录仍要过，烧模型仍报价。平台把目录里的插件标为限免时，两条路径都跳过买断，登录仍要。单机插件打开时不拦。

## 清单 id

仍是小写字母、数字和连字符，见 [清单](manifest.md)。官方新插件建议用 `app-dexbuddy-` 开头，例如 `app-dexbuddy-xiaohongshu`。这只是命名。宿主盖的是文件里写的那个 id。

## 发给用户的包

不要在 `configSchema` 里向终端用户要 `DEX_BUDDY_API_KEY`、DeepSeek 或 Replicate Key。独立跑的 Key 只留在作者本机。装进 Dex Buddy 之后助手走宿主会话，谁用谁付钱。

## 小红书对照（插件仓另改）

本仓不改小红书源码。接到 `bindModels(ctx)` 时：

- `src/llm/client.js` 继续把字符串或 `{ system, user }` 收成 `messages`，然后 `chat.completions.create`。从 `choices[0].message.content` 取文本。原来发给 DeepSeek 的 JSON 字段不用改名。
- 识图仍走 `chat.completions.create`，内容块保持 `image_url`。
- `src/image/generate.js` 不再请求 Replicate，也不轮询。`input.prompt`、`input.aspect_ratio`、`input.input_images` 保持字段名；`input_images` 改为本地路径；`model` 改为 `list()` 里的渠道 Model ID。按上文规则自己落盘并传入 `idempotencyKey`：同 key 重试取回原图，再抽才换 `gen-{n}`。
