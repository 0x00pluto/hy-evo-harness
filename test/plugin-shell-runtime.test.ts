import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SHELL_RUNTIME_FILES,
  SHELL_RUNTIME_HOST,
  resolveShellRuntimeFile,
  shellRuntimeFileForUrl,
  shellRuntimeFileName,
  shellRuntimeRedirectUrl,
} from '../src/main/plugin-shell-runtime.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginId = 'app-dexbuddy-xiaohongshu-standard-editor';
const referrer = `app-plugin://${pluginId}/src/studio/static/index.html`;

test('五个精确 URL 映射到安装包文件，其它 URL 不映射', () => {
  for (const item of SHELL_RUNTIME_FILES) {
    const exact = `https://cdn.jsdelivr.net${item.pathname}`;
    const withQuery = `${exact}?v=1`;
    assert.equal(shellRuntimeFileForUrl(exact)?.fileName, item.fileName);
    assert.equal(shellRuntimeFileForUrl(withQuery)?.fileName, item.fileName);
    assert.equal(
      shellRuntimeRedirectUrl(exact, referrer),
      `app-plugin://${pluginId}/__dex_shell__/${item.fileName}`,
    );
    const local = resolveShellRuntimeFile(root, item.fileName);
    assert.equal(local, path.join(root, 'assets', 'plugin-shell-runtime', item.fileName));
    assert.ok(local);
    assert.ok(fs.statSync(local).size > 1000);
  }

  assert.equal(shellRuntimeFileForUrl('https://cdn.jsdelivr.net/npm/daisyui@5/extra'), null);
  assert.equal(shellRuntimeFileForUrl('https://cdn.jsdelivr.net/npm/daisyui@4'), null);
  assert.equal(shellRuntimeFileForUrl('http://cdn.jsdelivr.net/npm/daisyui@5'), null);
  assert.equal(shellRuntimeFileForUrl('https://evil.example/npm/daisyui@5'), null);
  assert.equal(shellRuntimeFileForUrl('https://cdn.jsdelivr.net:8443/npm/daisyui@5'), null);
  assert.equal(shellRuntimeRedirectUrl('https://example.com/npm/daisyui@5', referrer), null);
});

test('没有插件来源页时落到保留主机名，且不接受路径穿越', () => {
  assert.equal(
    shellRuntimeRedirectUrl('https://cdn.jsdelivr.net/npm/daisyui@5'),
    `app-plugin://${SHELL_RUNTIME_HOST}/__dex_shell__/daisyui.css`,
  );
  assert.equal(shellRuntimeFileName('__dex_shell__/daisyui.css'), 'daisyui.css');
  assert.equal(shellRuntimeFileName('__dex_shell__/../daisyui.css'), null);
  assert.equal(shellRuntimeFileName('index.html'), null);
  assert.equal(resolveShellRuntimeFile(root, '../secrets'), null);
  assert.equal(resolveShellRuntimeFile('/app', 'not-a-runtime-file'), null);
});

test('分区拦截只走映射，且协议实现没有清网站数据', () => {
  const protocol = fs.readFileSync(path.join(root, 'src/main/protocol.ts'), 'utf8');
  assert.match(protocol, /shellRuntimeRedirectUrl\(details\.url, details\.referrer\)/);
  assert.match(protocol, /callback\(redirectURL \? \{ redirectURL \} : \{\}\)/);
  assert.doesNotMatch(protocol, /clearStorageData/);
  assert.doesNotMatch(protocol, /clearData\s*\(/);

  const builder = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8');
  assert.match(builder, /assets\/plugin-shell-runtime\/\*\*/);

  const views = fs.readFileSync(path.join(root, 'src/renderer/plugin-views.js'), 'utf8');
  const start = views.indexOf('if (await bodyCovered(entry))');
  const end = views.indexOf('const first = !entry.loaded', start);
  assert.ok(start >= 0 && end > start);
  const branch = views.slice(start, end);
  assert.match(branch, /onStillCovered\(entry\.id\)/);
  assert.doesNotMatch(branch, /\.reload\(/);
  assert.doesNotMatch(branch, /onFailed\(/);
});
