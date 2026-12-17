import path from 'node:path';

/**
 * 小红书入口页写死的 jsDelivr 运行时。只认这五个 pathname，query 忽略。
 * 副本是 2026-12-17 从这些 URL 取下的：daisyUI 5.8.3、Tailwind browser 4.3.5、
 * Alpine 3.14.8，以及同页的 iconify-icon 与 lottie-player。
 * 不代理整个 cdn.jsdelivr.net。
 */
export const SHELL_RUNTIME_HOST = 'shell_runtime';
export const SHELL_RUNTIME_PREFIX = '__dex_shell__';

export interface ShellRuntimeFile {
  pathname: string;
  fileName: string;
  contentType: string;
}

export const SHELL_RUNTIME_FILES: readonly ShellRuntimeFile[] = [
  {
    pathname: '/npm/daisyui@5',
    fileName: 'daisyui.css',
    contentType: 'text/css; charset=utf-8',
  },
  {
    pathname: '/npm/@tailwindcss/browser@4',
    fileName: 'tailwind-browser.js',
    contentType: 'text/javascript; charset=utf-8',
  },
  {
    pathname: '/npm/alpinejs@3.14.8/dist/cdn.min.js',
    fileName: 'alpine.min.js',
    contentType: 'text/javascript; charset=utf-8',
  },
  {
    pathname: '/npm/iconify-icon@2/dist/iconify-icon.min.js',
    fileName: 'iconify-icon.min.js',
    contentType: 'text/javascript; charset=utf-8',
  },
  {
    pathname: '/npm/@lottiefiles/lottie-player@2.0.12/dist/lottie-player.js',
    fileName: 'lottie-player.js',
    contentType: 'text/javascript; charset=utf-8',
  },
];

const PLUGIN_HOST = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function shellRuntimeFileForUrl(raw: string): ShellRuntimeFile | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.jsdelivr.net' || url.port !== '') {
    return null;
  }
  return SHELL_RUNTIME_FILES.find((item) => item.pathname === url.pathname) ?? null;
}

/** webRequest 过滤器。回调里仍用 shellRuntimeFileForUrl 再验一次。 */
export function shellRuntimeRequestFilters(): string[] {
  return SHELL_RUNTIME_FILES.flatMap((item) => [
    `https://cdn.jsdelivr.net${item.pathname}`,
    `https://cdn.jsdelivr.net${item.pathname}?*`,
  ]);
}

/**
 * 样式门闩要读 link.sheet。跨源样式表读不到，会被当成没加载并退回欢迎页。
 * 有 app-plugin 来源页时，重定向回同一主机名。
 */
export function pluginHostFromReferrer(referrer: string | undefined): string | null {
  if (!referrer) return null;
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return null;
  }
  if (url.protocol !== 'app-plugin:') return null;
  const host = url.hostname;
  if (!PLUGIN_HOST.test(host) || host === SHELL_RUNTIME_HOST) return null;
  return host;
}

export function shellRuntimeRedirectUrl(requestUrl: string, referrer?: string): string | null {
  const file = shellRuntimeFileForUrl(requestUrl);
  if (!file) return null;
  const host = pluginHostFromReferrer(referrer) ?? SHELL_RUNTIME_HOST;
  return `app-plugin://${host}/${SHELL_RUNTIME_PREFIX}/${file.fileName}`;
}

export function shellRuntimeFileName(relativePath: string): string | null {
  if (!relativePath.startsWith(`${SHELL_RUNTIME_PREFIX}/`)) return null;
  const fileName = relativePath.slice(SHELL_RUNTIME_PREFIX.length + 1);
  if (!SHELL_RUNTIME_FILES.some((item) => item.fileName === fileName)) return null;
  return fileName;
}

export function shellRuntimeContentType(fileName: string): string | null {
  return SHELL_RUNTIME_FILES.find((item) => item.fileName === fileName)?.contentType ?? null;
}

/** 只接受表内文件名，落在 appPath/assets/plugin-shell-runtime/ 下。 */
export function resolveShellRuntimeFile(appPath: string, fileName: string): string | null {
  if (!SHELL_RUNTIME_FILES.some((item) => item.fileName === fileName)) return null;
  const base = path.resolve(appPath, 'assets', 'plugin-shell-runtime');
  const target = path.resolve(base, fileName);
  const relative = path.relative(base, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return target;
}
