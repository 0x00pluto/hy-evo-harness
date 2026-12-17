import { selectEvictions } from './view-quota.js';
import { CLOAK_PROBE, STYLESHEET_PROBE, bodyStillCovered, stylesheetReady } from './page-ready.js';
import { formatBootLayoutSize } from './plugin-diagnostics.js';

const ABORTED = -3;

/** @param {ElectronWebviewElement} webview */
function measureBootLayout(webview) {
  try {
    const rect = webview.getBoundingClientRect();
    return formatBootLayoutSize(rect.width, rect.height);
  } catch {
    return '（未知）';
  }
}

/**
 * @typedef {{
 *   id: string;
 *   webview: ElectronWebviewElement;
 *   state: string;
 *   loaded: boolean;
 *   lastHotAt: number;
 *   closing: boolean;
 *   reopen: boolean;
 *   styleRetried: boolean;
 * }} ViewEntry
 */

/** @param {ElectronWebviewElement} webview */
function contentsId(webview) {
  if (typeof webview.getWebContentsId !== 'function') return null;
  try {
    const id = webview.getWebContentsId();
    return typeof id === 'number' ? id : null;
  } catch {
    return null;
  }
}

async function readAvailableBytes() {
  try {
    const result = await window.dex.availableMemory();
    if (!result || result.ok !== true || typeof result.bytes !== 'number') return null;
    if (!Number.isFinite(result.bytes) || result.bytes < 0) return null;
    return result.bytes;
  } catch {
    return null;
  }
}

/** @param {ElectronWebviewElement} webview */
function parked(webview) {
  return webview.classList.contains('is-parked');
}

/**
 * @param {ViewEntry} entry
 * @returns {Promise<boolean>}
 */
async function stylesheetsReady(entry) {
  if (typeof entry.webview.executeJavaScript !== 'function') return true;
  try {
    const report = /** @type {{ total?: unknown; loaded?: unknown }} */ (
      await entry.webview.executeJavaScript(STYLESHEET_PROBE, true)
    );
    return stylesheetReady(report).ok;
  } catch {
    return false;
  }
}

/**
 * 探针抛错不当成盖住。只在报告明确 cloaked 时留下遮罩。
 *
 * @param {ViewEntry} entry
 */
async function bodyCovered(entry) {
  if (typeof entry.webview.executeJavaScript !== 'function') return false;
  try {
    const report = /** @type {{ cloaked?: unknown }} */ (
      await entry.webview.executeJavaScript(CLOAK_PROBE, true)
    );
    return bodyStillCovered(report);
  } catch {
    return false;
  }
}

/**
 * @param {{
 *   viewportHost: HTMLElement;
 *   onReopened: () => void;
 *   onLoaded: (id: string) => void;
 *   onFailed: (id: string, message: string) => void;
 *   onStillCovered?: (id: string) => void;
 *   onBootLayout?: (id: string, layout: { during: string; after: string }) => void;
 *   onConsoleMessage?: (id: string, entry: { level: number; message: string; sourceId?: string; line?: number }) => void;
 *   onGuestGone?: (id: string, reason: string) => void;
 * }} opts
 */
export function mountPluginViews({
  viewportHost,
  onReopened,
  onLoaded,
  onFailed,
  onStillCovered = () => {},
  onBootLayout = () => {},
  onConsoleMessage = () => {},
  onGuestGone = () => {},
}) {
  /** @type {Map<string, ViewEntry>} */
  const views = new Map();
  const evicted = new Set();
  let quotaSeq = 0;

  function residents() {
    return [...views.values()].map((entry) => ({ id: entry.id, lastHotAt: entry.lastHotAt }));
  }

  /** @param {ViewEntry} entry */
  async function applyThrottle(entry) {
    const id = contentsId(entry.webview);
    if (id == null) return;
    // 先去掉隐藏再取消节流，先藏起再打开节流。不换父节点，否则 Electron 会拆掉访客页并重新加载。
    const throttle = parked(entry.webview);
    try {
      await window.dex.setViewThrottling(id, throttle);
    } catch {
      // 附着前读不到 guest。默认仍是「隐藏时节流」，热界面在显示后会再试一次。
    }
  }

  /**
   * @param {string} id
   * @param {string} reason
   */
  function drop(id, reason) {
    const entry = views.get(id);
    if (reason === 'evict') evicted.add(id);
    else if (reason === 'force' || (reason === 'fail' && !entry?.reopen)) evicted.delete(id);
    if (!entry) return;
    entry.closing = true;
    entry.webview.remove();
    views.delete(id);
  }

  function parkHot() {
    const now = Date.now();
    let parkedId = null;
    for (const entry of views.values()) {
      if (parked(entry.webview)) continue;
      entry.lastHotAt = now;
      entry.state = entry.loaded ? 'warm' : 'loading';
      entry.webview.classList.add('is-parked');
      void applyThrottle(entry);
      parkedId = entry.id;
    }
    return parkedId;
  }

  /** @param {string} id */
  function present(id) {
    const entry = views.get(id);
    if (!entry) return false;
    entry.webview.classList.remove('is-parked');
    // 未就绪时保持 is-booting：真实尺寸 + pointer-events none，由 Lottie 遮罩盖住。
    entry.webview.classList.toggle('is-booting', !entry.loaded);
    entry.state = entry.loaded ? 'hot' : 'loading';
    entry.lastHotAt = Date.now();
    void applyThrottle(entry);
    return true;
  }

  /**
   * @param {ViewEntry} entry
   */
  async function finishLoad(entry) {
    if (entry.closing || views.get(entry.id) !== entry) return;
    const ready = await stylesheetsReady(entry);
    if (entry.closing || views.get(entry.id) !== entry) return;
    if (!ready) {
      if (!entry.styleRetried && typeof entry.webview.reload === 'function') {
        entry.styleRetried = true;
        // 保持 is-booting，不调用 onLoaded，避免露出裸页。
        entry.webview.reload();
        return;
      }
      drop(entry.id, 'fail');
      onFailed(entry.id, '插件页面样式未加载');
      return;
    }

    if (await bodyCovered(entry)) {
      if (entry.closing || views.get(entry.id) !== entry) return;
      // 不 reload、不 onFailed：遮罩留下，标题栏重新加载会拆掉再开。
      onStillCovered(entry.id);
      return;
    }

    const first = !entry.loaded;
    entry.loaded = true;
    const during = measureBootLayout(entry.webview);
    entry.webview.classList.remove('is-booting');
    const after = measureBootLayout(entry.webview);
    onBootLayout(entry.id, { during, after });
    entry.state = parked(entry.webview) ? 'warm' : 'hot';
    void applyThrottle(entry);
    onLoaded(entry.id);
    if (first && entry.reopen) {
      entry.reopen = false;
      evicted.delete(entry.id);
      onReopened();
    }
  }

  /**
   * @param {PluginSummary} plugin
   * @param {PreparePluginResult} prepared
   */
  function mount(plugin, prepared) {
    if (views.has(plugin.id)) drop(plugin.id, 'force');
    const reopen = evicted.has(plugin.id);
    const webview = document.createElement('webview');
    webview.setAttribute('partition', prepared.partition);
    webview.setAttribute('preload', prepared.preloadUrl);
    webview.setAttribute('webpreferences', 'contextIsolation=yes,nodeIntegration=no,sandbox=yes');
    webview.setAttribute('src', plugin.uiUrl || '');
    webview.classList.add('is-booting');
    /** @type {ViewEntry} */
    const entry = {
      id: plugin.id,
      webview,
      state: 'loading',
      loaded: false,
      lastHotAt: Date.now(),
      closing: false,
      reopen,
      styleRetried: false,
    };
    views.set(plugin.id, entry);

    const syncThrottle = () => {
      if (entry.closing || views.get(entry.id) !== entry) return;
      void applyThrottle(entry);
    };
    webview.addEventListener('did-attach', syncThrottle);
    webview.addEventListener('did-start-loading', syncThrottle);
    webview.addEventListener('did-finish-load', () => {
      void finishLoad(entry);
    });
    webview.addEventListener('did-fail-load', (raw) => {
      const event = /** @type {ElectronDidFailLoadEvent} */ (raw);
      if (entry.closing || views.get(entry.id) !== entry) return;
      // 子资源失败不走这里（Electron 主文档事件）；资源 404 由主进程协议 / webRequest 推送。
      if (event.isMainFrame === false) return;
      if (event.errorCode === ABORTED) return;
      drop(entry.id, 'fail');
      const message = typeof event.errorDescription === 'string' && event.errorDescription
        ? event.errorDescription
        : '打开插件失败';
      onFailed(entry.id, message);
    });
    webview.addEventListener('console-message', (raw) => {
      const event = /** @type {ElectronConsoleMessageEvent} */ (raw);
      if (entry.closing || views.get(entry.id) !== entry) return;
      onConsoleMessage(entry.id, {
        level: event.level,
        message: typeof event.message === 'string' ? event.message : String(event.message ?? ''),
        sourceId: typeof event.sourceId === 'string' ? event.sourceId : undefined,
        line: typeof event.line === 'number' ? event.line : undefined,
      });
    });
    webview.addEventListener('render-process-gone', (raw) => {
      const event = /** @type {ElectronRenderProcessGoneEvent} */ (raw);
      if (entry.closing || views.get(entry.id) !== entry) return;
      const reason = typeof event.reason === 'string' && event.reason
        ? event.reason
        : 'crashed';
      onGuestGone(entry.id, `插件页面进程退出（${reason}）`);
    });

    viewportHost.appendChild(webview);
    return entry;
  }

  /** @param {string | null | undefined} protectedId */
  async function enforceQuota(protectedId) {
    const seq = ++quotaSeq;
    const availableBytes = await readAvailableBytes();
    if (seq !== quotaSeq) return;
    const dropIds = selectEvictions({
      residents: residents(),
      protectedId,
      availableBytes,
    });
    if (seq !== quotaSeq) return;
    for (const id of dropIds) drop(id, 'evict');
  }

  return {
    /** @param {string} id */
    has(id) {
      return views.has(id);
    },
    /** @param {string} id */
    isShowing(id) {
      const entry = views.get(id);
      return !!entry && !parked(entry.webview);
    },
    /** @param {string} id */
    isLoaded(id) {
      return !!views.get(id)?.loaded;
    },
    ids() {
      return [...views.keys()];
    },
    parkHot,
    present,
    mount,
    drop,
    enforceQuota,
  };
}
