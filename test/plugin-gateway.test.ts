import assert from 'node:assert/strict';
import test from 'node:test';
import { GatewayError } from '../src/main/gateway-client.ts';
import { pluginHeaders, withoutPluginId, type HostModelsRequestInit } from '../src/main/host-egress.ts';
import {
  assertPluginGatewayPath,
  createPluginGateway,
  type PluginGatewayDeps,
} from '../src/main/plugin-gateway.ts';
import type { SpendBlockedPayload } from '../src/shared/dex-bridge.ts';

const PLUGIN_ID = 'app-dexbuddy-example-plugin';
const FILL_CREATE = '/v1/plugins/xiaohongshu/fills';
const FILL_READY = '/v1/plugins/xiaohongshu/fills/abcdefghijklmnopqrstuvwxyz012345/ready';

function makeGateway(overrides: Partial<PluginGatewayDeps> = {}) {
  const calls: { path: string; init: HostModelsRequestInit }[] = [];
  const blocked: SpendBlockedPayload[] = [];
  const deps: PluginGatewayDeps = {
    pluginId: overrides.pluginId ?? PLUGIN_ID,
    request: async (path, init) => {
      calls.push({ path, init });
      if (overrides.request) return overrides.request(path, init);
      return { ok: true, path };
    },
    onBlocked:
      overrides.onBlocked
      ?? ((payload) => {
        blocked.push(payload);
      }),
  };
  return { gateway: createPluginGateway(deps), calls, blocked, deps };
}

test('合法 create 盖共享 X-Plugin-Id 并剥顶层 pluginId', async () => {
  const { gateway, calls } = makeGateway();
  const body = {
    title: 't',
    body: 'b',
    pluginId: 'spoof-id',
    images: [{ contentType: 'image/png', contentLength: 1 }],
  };
  await gateway.request({ method: 'POST', path: FILL_CREATE, body });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.path, FILL_CREATE);
  assert.deepEqual(calls[0]!.init.headers, pluginHeaders(PLUGIN_ID));
  assert.deepEqual(calls[0]!.init.body, withoutPluginId(body));
  assert.ok(calls[0]!.init.body && typeof calls[0]!.init.body === 'object');
  assert.equal('pluginId' in (calls[0]!.init.body as object), false);
});

test('合法 ready 无 body 也能转发', async () => {
  const { gateway, calls } = makeGateway();
  await gateway.request({ method: 'POST', path: FILL_READY });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.path, FILL_READY);
  assert.equal(calls[0]!.init.body, undefined);
  assert.deepEqual(calls[0]!.init.headers, pluginHeaders(PLUGIN_ID));
});

test('白名单外与编码绕过不发网', async () => {
  const cases = [
    '/v1/chat/completions',
    '/v1/plugins/%2e%2e/chat/completions',
    '/v1/plugins/../chat/completions',
    '/v1/plugins/./fills',
    'https://evil.example/v1/plugins/x',
    '/v1/plugins/x?q=1',
    '/v1/plugins/x#y',
    '/v1/plugins/',
    '/v1/plugins',
  ];
  for (const path of cases) {
    const { gateway, calls } = makeGateway();
    await assert.rejects(
      () => gateway.request({ method: 'POST', path }),
      (err: unknown) => err instanceof GatewayError && err.code === 'INVALID_BODY',
    );
    assert.equal(calls.length, 0, path);
  }
});

test('GET 拒绝且不发网', async () => {
  const { gateway, calls } = makeGateway();
  await assert.rejects(
    () =>
      gateway.request({
        method: 'GET' as 'POST',
        path: FILL_CREATE,
      }),
    (err: unknown) => err instanceof GatewayError && err.code === 'INVALID_BODY',
  );
  assert.equal(calls.length, 0);
});

test('assertPluginGatewayPath 导出与 create 一致', () => {
  assert.equal(assertPluginGatewayPath(FILL_CREATE), FILL_CREATE);
  assert.throws(() => assertPluginGatewayPath('/v1/files'), GatewayError);
});

test('共享贴头与 withoutPluginId 行为', () => {
  assert.deepEqual(pluginHeaders('abc'), { 'X-Plugin-Id': 'abc' });
  assert.deepEqual(pluginHeaders('abc', { idempotencyKey: ' k ' }), {
    'X-Plugin-Id': 'abc',
    'Idempotency-Key': 'k',
  });
  assert.deepEqual(withoutPluginId({ a: 1, pluginId: 'x' }), { a: 1 });
  assert.deepEqual(withoutPluginId([1, 2]), [1, 2]);
});

test('NOT_ENTITLED 最终错误弹购买且未预检', async () => {
  const { gateway, calls, blocked } = makeGateway({
    request: async () => {
      throw new GatewayError('NOT_ENTITLED', '尚未买断该插件', 403);
    },
  });
  await assert.rejects(
    () => gateway.request({ method: 'POST', path: FILL_CREATE, body: { title: 't' } }),
    (err: unknown) => err instanceof GatewayError && err.code === 'NOT_ENTITLED',
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(blocked, [{ pluginId: PLUGIN_ID, reason: 'NOT_ENTITLED' }]);
});

test('UNAUTHORIZED 最终错误弹登录', async () => {
  const { gateway, blocked } = makeGateway({
    request: async () => {
      throw new GatewayError('UNAUTHORIZED', '未登录', 401);
    },
  });
  await assert.rejects(
    () => gateway.request({ method: 'POST', path: FILL_CREATE, body: {} }),
    (err: unknown) => err instanceof GatewayError && err.code === 'UNAUTHORIZED',
  );
  assert.deepEqual(blocked, [{ pluginId: PLUGIN_ID, reason: 'UNAUTHORIZED' }]);
});

test('RATE_LIMITED 与 INSUFFICIENT_CREDITS 不弹层', async () => {
  for (const code of ['RATE_LIMITED', 'INSUFFICIENT_CREDITS'] as const) {
    const { gateway, blocked } = makeGateway({
      request: async () => {
        throw new GatewayError(code, code, code === 'RATE_LIMITED' ? 429 : 402);
      },
    });
    await assert.rejects(() => gateway.request({ method: 'POST', path: FILL_CREATE, body: {} }));
    assert.deepEqual(blocked, []);
  }
});

test('宿主文件无填入业务字段处理', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = path.join(process.cwd(), 'src/main/plugin-gateway.ts');
  const src = fs.readFileSync(root, 'utf8');
  assert.equal(src.includes('createFill'), false);
  assert.equal(src.includes('xhsdiscover'), false);
  assert.equal(src.includes('app-dexbuddy-xiaohongshu-standard-editor'), false);
  assert.equal(src.includes('assertEntitled'), false);
});
