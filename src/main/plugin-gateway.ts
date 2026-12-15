/**
 * 插件经宿主打 /v1/plugins/*：只盖会话与清单 id，不编排业务、不跑买断预检。
 */

import { GatewayError } from './gateway-client.ts';
import { pluginHeaders, withoutPluginId, type HostModelsRequestInit } from './host-egress.ts';
import type { SpendBlockedPayload } from '../shared/dex-bridge.ts';
import type { HostGateway, HostGatewayRequestInit } from './types.ts';

const PLUGIN_PATH_PREFIX = '/v1/plugins/';

export interface PluginGatewayDeps {
  pluginId: string;
  request: (path: string, init: HostModelsRequestInit) => Promise<unknown>;
  onBlocked?: (payload: SpendBlockedPayload) => void;
}

export function unavailablePluginGateway(message = '网关未就绪'): HostGateway {
  return {
    request: async () => {
      throw new GatewayError('UNAUTHORIZED', message, 401);
    },
  };
}

/**
 * POST 且规范化后以 /v1/plugins/ 开头才放行。
 * 拒 %、\\、?、#、控制字符、scheme、. / .. 段，避免编码绕过打到 chat。
 */
export function assertPluginGatewayPath(rawPath: unknown): string {
  if (typeof rawPath !== 'string' || rawPath.trim() === '') {
    throw new GatewayError('INVALID_BODY', 'path 必须是非空字符串', 400);
  }
  const path = rawPath.trim();
  if (!path.startsWith('/')) {
    throw new GatewayError('INVALID_BODY', 'path 必须以 / 开头', 400);
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path)) {
    throw new GatewayError('INVALID_BODY', 'path 不得带 scheme', 400);
  }
  for (let i = 0; i < path.length; i += 1) {
    const code = path.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      throw new GatewayError('INVALID_BODY', 'path 含非法字符', 400);
    }
  }
  if (path.includes('%') || path.includes('\\') || path.includes('?') || path.includes('#')) {
    throw new GatewayError('INVALID_BODY', 'path 不得含 % \\ ? #', 400);
  }
  const segments = path.split('/');
  // path 以 / 开头时首段为空，跳过。
  for (let i = 1; i < segments.length; i += 1) {
    const seg = segments[i]!;
    if (seg === '.' || seg === '..') {
      throw new GatewayError('INVALID_BODY', 'path 不得含 . 或 .. 段', 400);
    }
    if (seg === '' && i !== segments.length - 1) {
      throw new GatewayError('INVALID_BODY', 'path 不得含空段', 400);
    }
  }
  if (!path.startsWith(PLUGIN_PATH_PREFIX)) {
    throw new GatewayError('INVALID_BODY', 'path 仅允许 /v1/plugins/ 前缀', 400);
  }
  if (path === PLUGIN_PATH_PREFIX || path === '/v1/plugins') {
    throw new GatewayError('INVALID_BODY', 'path 须落在 /v1/plugins/ 之下', 400);
  }
  return path;
}

function notifyGatewayBlocked(deps: PluginGatewayDeps, err: unknown): void {
  if (!(err instanceof GatewayError) || !deps.onBlocked) return;
  if (err.code !== 'NOT_ENTITLED' && err.code !== 'UNAUTHORIZED') return;
  try {
    deps.onBlocked({ pluginId: deps.pluginId, reason: err.code });
  } catch {
    // 壳没接上时仍把原错误交给插件。
  }
}

export function createPluginGateway(deps: PluginGatewayDeps): HostGateway {
  return {
    async request(init: HostGatewayRequestInit): Promise<unknown> {
      const method = init?.method;
      if (method !== 'POST') {
        throw new GatewayError('INVALID_BODY', 'method 只能是 POST', 400);
      }
      const path = assertPluginGatewayPath(init?.path);
      const body = init.body === undefined ? undefined : withoutPluginId(init.body);
      try {
        return await deps.request(path, {
          method: 'POST',
          body,
          headers: pluginHeaders(deps.pluginId),
        });
      } catch (err) {
        notifyGatewayBlocked(deps, err);
        throw err;
      }
    },
  };
}
