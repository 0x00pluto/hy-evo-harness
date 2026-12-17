import { mountIcons } from './icons.js';
import { mountPluginViews } from './plugin-views.js';
import { mountPluginBoot } from './plugin-boot.js';
import { showShellToast } from './shell-toast.js';
import { byId } from './dom.js';
import {
  diagnoseStatus,
  diagnosticFingerprint,
  formatDiagnosticText,
  hasBootLayoutReport,
  pushAssetFailure,
  pushConsoleRing,
} from './plugin-diagnostics.js';

/**
 * @typedef {{
 *   openFailure: string | null;
 *   guestGone: string | null;
 *   assetFailures: Array<{ url: string; kind?: string; resourceType?: string; error?: string }>;
 *   consoleEntries: Array<{ level: number; message: string; sourceId?: string; line?: number }>;
 *   bootLayoutDuring: string | null;
 *   bootLayoutAfter: string | null;
 *   stillCovered: boolean;
 * }} PluginDiagSession
 */

/**
 * @param {{
 *   shell: { plugins: PluginSummary[]; activeId: string | null; settingsMode: boolean };
 *   setStatus: (message: string, kind?: string) => void;
 *   settings: { dismissSurface: () => void; onPluginsChanged: () => Promise<void> | void };
 *   onClearNavigation?: () => void;
 *   onOpenPluginSettings?: (pluginId: string) => void;
 *   onOpenMarket?: () => void;
 *   onWorkspaceChanged?: () => void;
 *   onListChanged?: () => void;
 *   onUnavailable?: (pluginId: string) => void;
 * }} opts
 */
export function mountPlugins({
  shell,
  setStatus,
  settings,
  onClearNavigation = () => {},
  onOpenPluginSettings = (/** @type {string} */ _pluginId) => {},
  onOpenMarket = () => {},
  onWorkspaceChanged = () => {},
  onListChanged = () => {},
  onUnavailable = (/** @type {string} */ _pluginId) => {},
}) {
  const nav = byId('plugin-nav', 'nav');
  const welcome = byId('welcome-screen', 'section');
  const headless = byId('headless-screen', 'section');
  const viewportHost = byId('viewport-host', 'div');
  const diagBanner = byId('plugin-diag-banner', 'div');
  const diagBannerCopy = byId('plugin-diag-banner-copy', 'button');
  const diagBannerClose = byId('plugin-diag-banner-close', 'button');
  let openSeq = 0;
  /** @type {Map<string, PluginDiagSession>} */
  const diagnostics = new Map();
  /** @type {Map<string, string>} */
  const dismissedFingerprints = new Map();
  /** 欢迎页失败后 activeId 已清空，仍用这个 id 复制诊断。 */
  /** @type {string | null} */
  let diagFocusId = null;
  /** @type {string} */
  let hostVersionCache = '';
  const boot = mountPluginBoot(viewportHost);
  const views = mountPluginViews({
    viewportHost,
    onReopened() {
      showShellToast('已重新打开', 'ok');
    },
    onLoaded(id) {
      const session = diagnostics.get(id);
      if (session) session.stillCovered = false;
      boot.hide(id);
      syncDiagnosticsUi(id);
      onListChanged();
    },
    onStillCovered(id) {
      const session = ensureDiag(id);
      session.stillCovered = true;
      syncDiagnosticsUi(id);
    },
    onBootLayout(id, layout) {
      const session = ensureDiag(id);
      session.bootLayoutDuring = layout.during;
      session.bootLayoutAfter = layout.after;
    },
    onFailed(id, message) {
      handleViewFailed(id, message);
    },
    onConsoleMessage(id, entry) {
      const session = ensureDiag(id);
      session.consoleEntries = pushConsoleRing(session.consoleEntries, entry);
      syncDiagnosticsUi(id);
    },
    onGuestGone(id, reason) {
      const session = ensureDiag(id);
      session.guestGone = reason;
      syncDiagnosticsUi(id);
    },
  });
  const openMarket = byId('open-market', 'button');
  const headlessTitle = byId('headless-title', 'h1');
  const pluginPane = byId('plugin-pane', 'div');
  const previewStrip = byId('preview-strip', 'div');
  const previewStripEnd = byId('preview-strip-end', 'button');
  /** @type {HTMLElement | null} */
  let hoverCard = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let hideHoverTimer = null;
  nav.addEventListener('scroll', () => clearHoverCard());

  /** @param {PluginSummary | null | undefined} plugin */
  function isPreviewMount(plugin) {
    return !!plugin && plugin.mount === 'preview' && !plugin.runtimeError && !plugin.previewError;
  }

  function syncPreviewStrip() {
    const plugin = shell.activeId
      ? shell.plugins.find((/** @type {PluginSummary} */ item) => item.id === shell.activeId)
      : null;
    const show = workspaceOpen() && isPreviewMount(plugin);
    previewStrip.hidden = !show;
    if (show) mountIcons(previewStrip);
  }

  function clearHoverCard() {
    if (hideHoverTimer != null) {
      clearTimeout(hideHoverTimer);
      hideHoverTimer = null;
    }
    if (hoverCard) hoverCard.remove();
    hoverCard = null;
  }

  function scheduleHideHover() {
    if (hideHoverTimer != null) clearTimeout(hideHoverTimer);
    hideHoverTimer = setTimeout(clearHoverCard, 80);
  }

  /** @param {HTMLElement} anchor */
  function placeHoverCard(anchor) {
    if (!hoverCard) return;
    const rect = anchor.getBoundingClientRect();
    const box = hoverCard.getBoundingClientRect();
    let left = rect.right + 8;
    if (left + box.width > window.innerWidth - 8) left = Math.max(8, rect.left - 8 - box.width);
    let top = rect.top;
    const maxTop = window.innerHeight - box.height - 8;
    top = Math.max(8, Math.min(top, maxTop));
    hoverCard.style.left = `${left}px`;
    hoverCard.style.top = `${top}px`;
  }

  /** @param {string | undefined} rootPath */
  function displayPath(rootPath) {
    if (!rootPath) return '';
    const home = rootPath.match(/^\/Users\/[^/]+/);
    if (home && rootPath.startsWith(home[0])) return `~${rootPath.slice(home[0].length)}` || '~';
    return rootPath;
  }

  /** @param {string} name */
  function hoverIcon(name) {
    const icon = document.createElement('i');
    icon.dataset.lucide = name;
    return icon;
  }

  /**
   * @param {string} iconName
   * @param {string} text
   */
  function hoverRow(iconName, text) {
    const row = document.createElement('div');
    row.className = 'nav-hover-row';
    const label = document.createElement('span');
    label.textContent = text;
    row.append(hoverIcon(iconName), label);
    return row;
  }

  function hoverRule() {
    const rule = document.createElement('div');
    rule.className = 'nav-hover-rule';
    rule.setAttribute('role', 'separator');
    return rule;
  }

  /**
   * @param {HTMLElement} anchor
   * @param {PluginSummary} plugin
   */
  function showHoverCard(anchor, plugin) {
    clearHoverCard();
    const card = document.createElement('div');
    card.className = 'nav-hover-card';
    const name = hoverRow('puzzle', plugin.displayName);
    name.classList.add('nav-hover-name');
    const status = hoverRow('tag', plugin.version || '');
    status.classList.add('nav-hover-muted');
    const pathText = displayPath(plugin.rootPath);
    const pathLine = document.createElement('button');
    pathLine.type = 'button';
    pathLine.className = 'nav-hover-row nav-hover-muted nav-hover-path';
    const pathLabel = document.createElement('span');
    pathLabel.textContent = pathText;
    const jump = hoverIcon('arrow-up-right');
    jump.classList.add('nav-hover-jump');
    pathLine.append(hoverIcon('folder'), pathLabel, jump);
    pathLine.title = plugin.rootPath || '';
    pathLine.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!plugin.rootPath) return;
      void window.dex.openPluginFolder(plugin.rootPath);
    });
    card.append(name, status, hoverRule());
    if (hasDiagnostics(plugin.id)) {
      const copyDiag = document.createElement('button');
      copyDiag.type = 'button';
      copyDiag.className = 'nav-hover-row nav-hover-copy-diagnostics';
      const copyIcon = hoverIcon('triangle-alert');
      copyIcon.setAttribute('aria-hidden', 'true');
      const copyLabel = document.createElement('span');
      copyLabel.textContent = '一键复制错误信息';
      copyDiag.append(copyIcon, copyLabel);
      copyDiag.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        clearHoverCard();
        void copyDiagnostics(plugin.id);
      });
      card.append(copyDiag);
    }
    const source = hoverSource(plugin);
    if (source) {
      const sourceRow = hoverRow(source.icon, source.text);
      sourceRow.classList.add('nav-hover-muted');
      card.append(sourceRow);
    }
    card.append(pathLine);
    if (plugin.hasSettings) {
      const gear = document.createElement('button');
      gear.type = 'button';
      gear.className = 'nav-hover-row nav-hover-settings';
      const label = document.createElement('span');
      label.textContent = '插件设置';
      gear.append(hoverIcon('settings'), label);
      gear.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        clearHoverCard();
        onOpenPluginSettings(plugin.id);
      });
      card.append(hoverRule(), gear);
    }
    card.addEventListener('pointerenter', () => {
      if (hideHoverTimer != null) {
        clearTimeout(hideHoverTimer);
        hideHoverTimer = null;
      }
    });
    card.addEventListener('pointerleave', scheduleHideHover);
    document.body.appendChild(card);
    mountIcons(card);
    hoverCard = card;
    placeHoverCard(anchor);
  }

  /** @param {PluginSummary} plugin */
  function hoverSource(plugin) {
    if (plugin.source === 'bundled') return { icon: 'boxes', text: '来自示例' };
    if (plugin.source === 'local' || plugin.source === 'dev') {
      const text = isPreviewMount(plugin) ? '开发版 · 预览中' : '开发版';
      return { icon: 'code', text };
    }
    if (plugin.originChannel === 'market') return { icon: 'store', text: '来自市场' };
    if (plugin.source === 'installed') return { icon: 'file-archive', text: '来自压缩包' };
    return null;
  }

  function navGlyph() {
    const icon = document.createElement('i');
    icon.dataset.lucide = 'puzzle';
    return icon;
  }

  /** @param {PluginSummary} plugin */
  function navMark(plugin) {
    const mark = document.createElement('span');
    mark.className = 'plugin-mark plugin-mark-nav';
    if (plugin.iconUrl) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = plugin.iconUrl;
      img.addEventListener('error', () => {
        img.replaceWith(navGlyph());
        mountIcons(mark);
      });
      mark.appendChild(img);
    } else {
      mark.appendChild(navGlyph());
    }
    return mark;
  }

  function renderNav() {
    clearHoverCard();
    nav.replaceChildren();
    if (shell.plugins.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-nav';
      empty.textContent = '还没有可用插件';
      nav.appendChild(empty);
      return;
    }

    for (const plugin of shell.plugins) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'nav-item';
      if (plugin.id === shell.activeId) button.classList.add('active');
      button.setAttribute('aria-current', plugin.id === shell.activeId ? 'true' : 'false');

      const text = document.createElement('span');
      text.className = 'nav-text';
      const title = document.createElement('span');
      title.className = 'nav-title';
      title.textContent = plugin.displayName;
      const meta = document.createElement('span');
      meta.className = 'nav-meta';
      if (plugin.runtimeError || plugin.previewError) {
        meta.textContent = '环境未就绪';
        meta.classList.add('is-danger');
      } else if (isPreviewMount(plugin)) {
        meta.textContent = '预览中';
        meta.classList.add('is-preview');
      } else {
        meta.textContent = plugin.version;
      }
      text.append(title, meta);

      button.append(navMark(plugin), text);
      button.addEventListener('pointerenter', () => {
        if (hideHoverTimer != null) {
          clearTimeout(hideHoverTimer);
          hideHoverTimer = null;
        }
        showHoverCard(button, plugin);
      });
      button.addEventListener('pointerleave', (event) => {
        if (hoverCard && event.relatedTarget instanceof Node && hoverCard.contains(event.relatedTarget)) return;
        scheduleHideHover();
      });
      button.addEventListener('click', () => {
        clearHoverCard();
        // 从宽侧栏打开插件会打断「回到插件详情」和前进。
        onClearNavigation();
        void openPlugin(plugin);
      });
      nav.appendChild(button);
    }
    mountIcons(nav);
  }

  function workspaceOpen() {
    return document.body.dataset.surface === 'workspace' && !pluginPane.hidden;
  }

  /** @param {PluginSummary} plugin */
  function isUi(plugin) {
    return plugin.type === 'ui' && !!plugin.uiUrl;
  }

  function revealViewport() {
    welcome.hidden = true;
    headless.hidden = true;
    viewportHost.hidden = false;
  }

  function showWelcome() {
    openSeq += 1;
    boot.hide();
    views.parkHot();
    shell.activeId = null;
    welcome.hidden = false;
    headless.hidden = true;
    viewportHost.hidden = true;
    settings.dismissSurface();
    renderNav();
    syncPreviewStrip();
    onWorkspaceChanged();
    void views.enforceQuota(null);
  }

  function hideDiagBanner() {
    diagBanner.hidden = true;
  }

  function clearStatusAndDiagUi() {
    setStatus('');
    hideDiagBanner();
  }

  /** @param {string} id */
  function ensureDiag(id) {
    let session = diagnostics.get(id);
    if (!session) {
      session = {
        openFailure: null,
        guestGone: null,
        assetFailures: [],
        consoleEntries: [],
        bootLayoutDuring: null,
        bootLayoutAfter: null,
        stillCovered: false,
      };
      diagnostics.set(id, session);
    }
    return session;
  }

  /** @param {string} id */
  function clearDiag(id) {
    diagnostics.delete(id);
    dismissedFingerprints.delete(id);
    if (diagFocusId === id) diagFocusId = null;
    if (shell.activeId === id || !shell.activeId) {
      hideDiagBanner();
    }
  }

  /**
   * @param {string} id
   */
  function hasDiagnostics(id) {
    const session = diagnostics.get(id);
    return !!(session && diagnoseStatus(session));
  }

  /**
   * 遮罩收起后已有启动布局，零诊断时仍可复制给支持。
   *
   * @param {string} id
   */
  function hasBootReport(id) {
    const session = diagnostics.get(id);
    return !!(session && (session.stillCovered || hasBootLayoutReport(session)));
  }

  /**
   * @param {string} [id]
   */
  function syncDiagnosticsUi(id) {
    const targetId = id || shell.activeId || diagFocusId;
    if (!targetId) return;
    if (shell.activeId && shell.activeId !== targetId) return;
    if (!shell.activeId && diagFocusId !== targetId) return;
    const session = diagnostics.get(targetId);
    if (!session) {
      hideDiagBanner();
      return;
    }
    const status = diagnoseStatus(session);
    if (!status) {
      hideDiagBanner();
      return;
    }
    diagFocusId = targetId;
    const fingerprint = diagnosticFingerprint(session);
    const dismissed = dismissedFingerprints.get(targetId);
    if (dismissed && dismissed !== fingerprint) {
      dismissedFingerprints.delete(targetId);
    }
    const ignored = dismissedFingerprints.get(targetId) === fingerprint;
    if (ignored) {
      hideDiagBanner();
      return;
    }
    diagBanner.hidden = false;
    mountIcons(diagBanner);
  }

  /** @param {string} id */
  function dismissDiagBanner(id) {
    const session = diagnostics.get(id);
    if (!session || !diagnoseStatus(session)) return;
    dismissedFingerprints.set(id, diagnosticFingerprint(session));
    hideDiagBanner();
  }

  /**
   * @param {string} id
   */
  async function copyDiagnostics(id) {
    if (!id) return;
    const session = diagnostics.get(id);
    if (!session) return;
    const hasError = Boolean(diagnoseStatus(session));
    if (!hasError && !session.stillCovered && !hasBootLayoutReport(session)) return;
    const plugin = shell.plugins.find((/** @type {PluginSummary} */ item) => item.id === id);
    if (!hostVersionCache) {
      try {
        const info = await window.dex.generalSettings();
        if (info && typeof info.version === 'string') hostVersionCache = info.version;
      } catch {
        // 复制仍继续，版本写未知。
      }
    }
    const text = formatDiagnosticText(
      {
        hostVersion: hostVersionCache,
        system: typeof navigator !== 'undefined' ? (navigator.platform || navigator.userAgent || '') : '',
        pluginId: id,
        pluginVersion: plugin ? plugin.version : '',
        pluginSource: plugin ? plugin.source : '',
      },
      session,
    );
    try {
      const result = await window.dex.copyText(text);
      if (!result || !result.ok) {
        setStatus('无法复制', 'error');
        return;
      }
      showShellToast(hasError ? '已复制诊断' : '已复制启动信息', 'ok');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : '无法复制', 'error');
    }
  }

  async function copyActiveDiagnostics() {
    const id = shell.activeId || diagFocusId;
    if (id) await copyDiagnostics(id);
  }

  /**
   * @param {string} id
   * @param {string} message
   */
  function handleViewFailed(id, message) {
    const session = ensureDiag(id);
    session.openFailure = message || '打开插件失败';
    diagFocusId = id;
    if (shell.activeId !== id || !workspaceOpen()) {
      syncDiagnosticsUi(id);
      return;
    }
    showWelcome();
    // 主帧/样式失败回欢迎页；说明走粉红条，不再写长句到 #status。
    syncDiagnosticsUi(id);
  }

  /** @param {PluginSummary} plugin */
  async function openPlugin(plugin) {
    if (plugin.runtimeError || plugin.previewError) {
      setStatus('');
      onUnavailable(plugin.id);
      return;
    }
    const seq = ++openSeq;
    pluginPane.hidden = false;
    shell.activeId = plugin.id;
    diagFocusId = plugin.id;
    if (!views.has(plugin.id)) {
      clearDiag(plugin.id);
      diagFocusId = plugin.id;
      clearStatusAndDiagUi();
    } else {
      const existing = diagnostics.get(plugin.id);
      if (existing && diagnoseStatus(existing)) {
        setStatus('');
        syncDiagnosticsUi(plugin.id);
      } else {
        clearStatusAndDiagUi();
      }
    }
    settings.dismissSurface();
    renderNav();

    if (!isUi(plugin)) {
      boot.hide();
      views.parkHot();
      welcome.hidden = true;
      viewportHost.hidden = true;
      headless.hidden = false;
      headlessTitle.textContent = plugin.displayName;
      syncPreviewStrip();
      onWorkspaceChanged();
      await views.enforceQuota(null);
      return;
    }

    if (views.isShowing(plugin.id)) {
      boot.hide();
      revealViewport();
      syncPreviewStrip();
      onWorkspaceChanged();
      return;
    }

    views.parkHot();

    if (views.has(plugin.id)) {
      if (views.isLoaded(plugin.id)) boot.hide();
      else boot.show(plugin.id);
      try {
        await window.dex.preparePlugin(plugin.id);
      } catch {
        // 页面还在。partition 上次打开时已经准备过，这次失败不换节点。
      }
      if (seq !== openSeq || !workspaceOpen()) return;
      revealViewport();
      views.present(plugin.id);
      syncPreviewStrip();
      onWorkspaceChanged();
      await views.enforceQuota(plugin.id);
      return;
    }

    boot.show(plugin.id);
    revealViewport();
    try {
      const prepared = await window.dex.preparePlugin(plugin.id);
      if (seq !== openSeq || !workspaceOpen()) return;
      views.mount(plugin, prepared);
      syncPreviewStrip();
      onWorkspaceChanged();
      await views.enforceQuota(plugin.id);
    } catch (err) {
      if (seq !== openSeq) return;
      showWelcome();
      setStatus(err instanceof Error ? err.message : '打开插件失败', 'error');
    }
  }

  function forgetWorkspacePlugin() {
    openSeq += 1;
    boot.hide();
    shell.activeId = null;
    welcome.hidden = false;
    headless.hidden = true;
    viewportHost.hidden = true;
    renderNav();
    syncPreviewStrip();
    onWorkspaceChanged();
  }

  /** @param {PluginSummary[]} [nextPlugins] */
  async function refresh(nextPlugins) {
    shell.plugins = nextPlugins || (await window.dex.listPlugins());
    const live = new Set(shell.plugins.map((/** @type {PluginSummary} */ plugin) => plugin.id));
    for (const id of views.ids()) {
      if (!live.has(id)) {
        views.drop(id, 'force');
        clearDiag(id);
      }
    }
    renderNav();
    syncPreviewStrip();
    onListChanged();
    if (shell.settingsMode) {
      await settings.onPluginsChanged();
      return;
    }
    if (shell.activeId && !shell.plugins.some((/** @type {PluginSummary} */ plugin) => plugin.id === shell.activeId)) {
      if (document.body.dataset.surface === 'workspace') showWelcome();
      else forgetWorkspacePlugin();
    }
  }

  function suspend() {
    const shown = views.parkHot();
    const protectedId = views.has(shell.activeId || '') ? shell.activeId : shown;
    boot.hide();
    pluginPane.hidden = true;
    welcome.hidden = true;
    headless.hidden = true;
    viewportHost.hidden = true;
    syncPreviewStrip();
    void views.enforceQuota(protectedId);
  }

  async function endActivePreview() {
    const pluginId = shell.activeId;
    if (!pluginId) return;
    const plugin = shell.plugins.find((/** @type {PluginSummary} */ item) => item.id === pluginId);
    if (!isPreviewMount(plugin)) return;
    views.drop(pluginId, 'force');
    try {
      const result = await window.dex.endPreview(pluginId);
      if (result.plugins) await refresh(result.plugins);
      if (!result.ok) {
        showShellToast(result.message || '结束预览失败', 'error');
        reopenIfWatching(pluginId);
        return;
      }
      showShellToast('已回到源码目录', 'ok');
      reopenIfWatching(pluginId);
    } catch (err) {
      showShellToast(err instanceof Error ? err.message : '结束预览失败', 'error');
      reopenIfWatching(pluginId);
    }
  }

  /** @param {string | null | undefined} pluginId */
  function resume(pluginId) {
    pluginPane.hidden = false;
    const plugin = shell.plugins.find((/** @type {PluginSummary} */ item) => item.id === pluginId);
    if (plugin) void openPlugin(plugin);
    else showWelcome();
  }

  /** @param {string} id */
  function releaseView(id) {
    views.drop(id, 'force');
    clearDiag(id);
  }

  /** @param {string | null | undefined} id */
  function reopenIfWatching(id) {
    if (!id || !workspaceOpen() || shell.activeId !== id) return;
    const plugin = shell.plugins.find((/** @type {PluginSummary} */ item) => item.id === id);
    if (!plugin) return;
    void openPlugin(plugin);
  }

  async function reloadActive() {
    if (!workspaceOpen()) return;
    const plugin = shell.plugins.find((/** @type {PluginSummary} */ item) => item.id === shell.activeId);
    if (!plugin || !isUi(plugin)) return;
    if (plugin.source === 'local' || plugin.source === 'bundled') {
      try {
        const result = plugin.source === 'local'
          ? await window.dex.reloadUnpacked(plugin.id)
          : await window.dex.reloadBundled(plugin.id);
        if (result.plugins) await refresh(result.plugins);
        if (!result.ok) {
          setStatus(result.message || '重新加载失败', 'error');
          return;
        }
        setStatus('已重新加载', 'ok');
      } catch (err) {
        setStatus(err instanceof Error ? err.message : '重新加载失败', 'error');
        return;
      }
      views.drop(plugin.id, 'force');
      const next = shell.plugins.find((/** @type {PluginSummary} */ item) => item.id === plugin.id);
      if (next) await openPlugin(next);
      return;
    }
    clearDiag(plugin.id);
    views.drop(plugin.id, 'force');
    await openPlugin(plugin);
  }

  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => event.preventDefault());
  openMarket.addEventListener('click', () => onOpenMarket());
  previewStripEnd.addEventListener('click', () => {
    void endActivePreview();
  });
  diagBannerCopy.addEventListener('click', () => {
    void copyActiveDiagnostics();
  });
  diagBannerClose.addEventListener('click', () => {
    const id = shell.activeId || diagFocusId;
    if (id) dismissDiagBanner(id);
  });

  if (window.dex.onRuntimeProgress) {
    window.dex.onRuntimeProgress((event) => {
      if (!event || event.id !== shell.activeId) return;
      if (!workspaceOpen()) return;
      const bin = typeof event.bin === 'string' && event.bin ? `（${event.bin}）` : '';
      setStatus(`正在准备运行环境${bin}`);
    });
  }

  if (window.dex.onPluginAssetError) {
    window.dex.onPluginAssetError((event) => {
      if (!event || typeof event.pluginId !== 'string' || typeof event.url !== 'string') return;
      const session = ensureDiag(event.pluginId);
      session.assetFailures = pushAssetFailure(session.assetFailures, {
        url: event.url,
        kind: event.kind,
        resourceType: event.resourceType,
        error: event.error,
      });
      syncDiagnosticsUi(event.pluginId);
    });
  }

  return {
    refresh,
    suspend,
    resume,
    openPlugin,
    showWelcome,
    releaseView,
    reopenIfWatching,
    reloadActive,
    syncPreviewStrip,
    parkHot: () => views.parkHot(),
    /** @param {string} id */
    present: (id) => views.present(id),
    hasDiagnostics,
    hasBootReport,
    copyDiagnostics,
  };
}
