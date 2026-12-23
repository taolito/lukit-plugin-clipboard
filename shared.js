/* Shared Sticky Notes Classification, Type Color Engine, Layout Geometry, Settings & Renderer */
window.StickyShared = (function () {
  const FEATURE_CODE = "clipboard-notes";
  const EDGE_PAGE_ID = "edge";
  const EDGE_WINDOW_LABEL = EDGE_PAGE_ID;

  const NOTE_TYPES = ["text", "code", "link", "color", "image", "file"];

  const DEFAULT_TYPE_COLORS = {
    text: "#E6BF4A",
    code: "#5AD3A2",
    link: "#68C6F8",
    color: "#B89EF8",
    image: "#EA85A3",
    file: "#F2A66B",
  };

  const DEFAULT_SETTINGS = {
    closeOnCopy: true,
    edgeDirection: "right",
    clearIncludePinned: false,
    typeColors: { ...DEFAULT_TYPE_COLORS },
  };

  const EDGE_META = {
    top: { label: "顶部便签栏", short: "顶部", horizontal: true },
    right: { label: "右侧便签贴", short: "右侧", horizontal: false },
    bottom: { label: "底部便签栏", short: "底部", horizontal: true },
    left: { label: "左侧便签贴", short: "左侧", horizontal: false },
  };

  const TYPE_META = {
    all: { label: "全部" },
    pin: { label: "已置顶" },
    text: { label: "文本" },
    code: { label: "代码" },
    link: { label: "链接" },
    color: { label: "色值" },
    image: { label: "图片" },
    file: { label: "文件" },
  };

  const HEX_RE = /^#[0-9a-fA-F]{6}$/;

  function normalizeHex(hex, fallback) {
    if (typeof hex === "string" && HEX_RE.test(hex.trim())) {
      return hex.trim().toUpperCase();
    }
    return fallback;
  }

  function hexToRgb(hex) {
    const clean = hex.replace("#", "");
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  function mixRgb(a, b, ratio) {
    return [
      Math.round(a[0] * (1 - ratio) + b[0] * ratio),
      Math.round(a[1] * (1 - ratio) + b[1] * ratio),
      Math.round(a[2] * (1 - ratio) + b[2] * ratio),
    ];
  }

  function rgbToHex(rgb) {
    return "#" + rgb.map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0")).join("").toUpperCase();
  }

  function applyTypeColorVars(typeColors, resolvedTheme) {
    const isLight = resolvedTheme === "light";
    const rootStyle = document.documentElement && document.documentElement.style;
    if (!rootStyle) return;
    const baseSurface = isLight ? [255, 255, 255] : [32, 33, 38];
    const baseText = isLight ? [26, 28, 34] : [250, 250, 252];

    for (const t of NOTE_TYPES) {
      const hex = normalizeHex(typeColors && typeColors[t], DEFAULT_TYPE_COLORS[t]);
      const rgb = hexToRgb(hex);
      const bg = rgbToHex(mixRgb(baseSurface, rgb, isLight ? 0.16 : 0.15));
      const textRgb = mixRgb(baseText, rgb, isLight ? 0.24 : 0.14);
      const textHex = rgbToHex(textRgb);
      const borderAlpha = isLight ? 0.22 : 0.26;
      const foldAlpha = isLight ? 0.28 : 0.24;

      rootStyle.setProperty(`--type-${t}-bg`, bg);
      rootStyle.setProperty(`--type-${t}-top`, hex);
      rootStyle.setProperty(`--type-${t}-border`, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${borderAlpha})`);
      rootStyle.setProperty(`--type-${t}-fold`, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${foldAlpha})`);
      rootStyle.setProperty(`--type-${t}-text`, textHex);
      rootStyle.setProperty(`--type-${t}-sub`, `rgba(${textRgb[0]}, ${textRgb[1]}, ${textRgb[2]}, 0.64)`);
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const IMAGE_EXTS = new Set([
    "jpg", "jpeg", "png", "webp", "gif", "bmp", "svg", "ico", "avif", "heic", "heif", "tif", "tiff", "jfif",
  ]);

  function isImageFileEntry(f) {
    if (!f || f.isDir) return false;
    const ext = String(f.ext || "").replace(/^\./, "").toLowerCase();
    if (ext && IMAGE_EXTS.has(ext)) return true;
    const name = String(f.name || f.path || "");
    const m = name.match(/\.([a-z0-9]+)$/i);
    return Boolean(m && IMAGE_EXTS.has(m[1].toLowerCase()));
  }

  function isFilesItem(item) {
    return Boolean(item && (item.kind === "files" || (Array.isArray(item.files) && item.files.length > 0)));
  }

  function isImageFilesItem(item) {
    if (!isFilesItem(item)) return false;
    const files = Array.isArray(item.files) ? item.files : [];
    return files.length > 0 && files.every((f) => isImageFileEntry(f));
  }

  function hasPreviewImage(item) {
    if (!item) return false;
    if (item.kind === "image") return true;
    if (isImageFilesItem(item)) return true;
    return false;
  }

  // Per-item classification & searchable-text caches to avoid repeated regex work
  const classifyCache = new Map();
  const searchTextCache = new Map();

  function cacheKeyFor(item) {
    return `${item.id}:${item.updatedAt || 0}:${item.kind || ""}`;
  }

  function classifyItem(item) {
    if (!item) return "text";
    const key = cacheKeyFor(item);
    const cached = classifyCache.get(key);
    if (cached) return cached;

    let result = "text";
    if (item.kind === "image") {
      result = "image";
    } else if (isFilesItem(item)) {
      result = isImageFilesItem(item) ? "image" : "file";
    } else {
      const raw = (item.text || item.preview || "").trim();
      if (/^(#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\([^)]+\)|hsla?\([^)]+\))$/.test(raw)) {
        result = "color";
      } else if (/^https?:\/\/\S+$/i.test(raw)) {
        result = "link";
      } else if (
        /^([A-Za-z]:\\|\\\\|\/(Users|home|etc|var|opt|tmp|Applications)\/)/.test(raw) &&
        !raw.includes("\n") &&
        raw.length < 260
      ) {
        result = "file";
      } else if (
        (raw.startsWith("{") && raw.endsWith("}")) ||
        (raw.startsWith("[") && raw.endsWith("]")) ||
        /\b(const|let|var|function|async|await|import|export|return|class|interface|struct|fn|pub|def|SELECT|INSERT|UPDATE|DELETE|CREATE)\b/.test(raw) ||
        /[;{}()=>]{2,}/.test(raw) ||
        (raw.includes("\n") && /^\s{2,}/m.test(raw))
      ) {
        result = "code";
      }
    }

    if (classifyCache.size > 400) classifyCache.clear();
    classifyCache.set(key, result);
    return result;
  }

  function getSearchableText(item) {
    if (!item) return "";
    const key = cacheKeyFor(item);
    const cached = searchTextCache.get(key);
    if (cached !== undefined) return cached;

    let text;
    if (isFilesItem(item)) {
      const files = Array.isArray(item.files) ? item.files : [];
      const parts = [item.preview || "", item.text || ""];
      for (const f of files) {
        if (f && f.name) parts.push(f.name);
        if (f && f.path) parts.push(f.path);
        if (f && f.ext) parts.push(f.ext);
      }
      text = parts.join(" ").toLowerCase();
    } else {
      text = String(item.text || item.preview || "").toLowerCase();
    }

    if (searchTextCache.size > 400) searchTextCache.clear();
    searchTextCache.set(key, text);
    return text;
  }

  function formatFileSize(bytes) {
    const n = Number(bytes || 0);
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function getParentDir(fullPath) {
    if (!fullPath) return "";
    const trimmed = String(fullPath).replace(/[\\/]+$/, "");
    const idx = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
    return idx > 0 ? trimmed.slice(0, idx) : "";
  }

  function formatRelativeTime(ts) {
    if (!ts) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 45) return "刚刚";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
    return `${Math.floor(diffSec / 86400)} 天前`;
  }

  function buildEdgeWindowSpec(direction, pinned = false) {
    const dir = EDGE_META[direction] ? direction : "right";
    const isHoriz = EDGE_META[dir].horizontal;
    const base = {
      pageId: EDGE_PAGE_ID,
      featureCode: EDGE_PAGE_ID,
      mode: "custom",
      entry: "edge.html",
      label: EDGE_WINDOW_LABEL,
      title: `剪切板 · ${EDGE_META[dir].label}`,
      anchor: dir,
      margin: 12,
      transparent: true,
      alwaysOnTop: true,
      hideOnBlur: !pinned,
      hideMainWindow: true,
      decorations: false,
      resizable: false,
      skipTaskbar: true,
      reusable: true,
    };
    if (isHoriz) {
      return { ...base, widthPercent: 94, height: 268 };
    }
    return { ...base, width: 356, heightPercent: 86 };
  }

  function computeEdgeLogicalBounds(direction) {
    const dir = EDGE_META[direction] ? direction : "right";
    const isHoriz = EDGE_META[dir].horizontal;
    const scr = window.screen || {};
    const availLeft = Number.isFinite(scr.availLeft) ? scr.availLeft : 0;
    const availTop = Number.isFinite(scr.availTop) ? scr.availTop : 0;
    const availW = Number.isFinite(scr.availWidth) && scr.availWidth > 320 ? scr.availWidth : 1920;
    const availH = Number.isFinite(scr.availHeight) && scr.availHeight > 240 ? scr.availHeight : 1040;
    const margin = 12;

    if (isHoriz) {
      const width = Math.max(320, Math.round(availW * 0.94));
      const height = 268;
      const x = Math.round(availLeft + (availW - width) / 2);
      const y = dir === "top"
        ? Math.round(availTop + margin)
        : Math.round(availTop + availH - height - margin);
      return { x, y, width, height };
    }
    const width = 356;
    const height = Math.max(360, Math.round(availH * 0.86));
    const x = dir === "left"
      ? Math.round(availLeft + margin)
      : Math.round(availLeft + availW - width - margin);
    const y = Math.round(availTop + (availH - height) / 2);
    return { x, y, width, height };
  }

  async function loadSettings() {
    try {
      const raw = await window.LukitBridge.invoke("sync.read", {});
      if (raw && typeof raw === "object") {
        const mergedColors = { ...DEFAULT_TYPE_COLORS };
        if (raw.typeColors && typeof raw.typeColors === "object") {
          for (const t of NOTE_TYPES) {
            mergedColors[t] = normalizeHex(raw.typeColors[t], DEFAULT_TYPE_COLORS[t]);
          }
        }
        return {
          closeOnCopy: typeof raw.closeOnCopy === "boolean" ? raw.closeOnCopy : DEFAULT_SETTINGS.closeOnCopy,
          edgeDirection: EDGE_META[raw.edgeDirection] ? raw.edgeDirection : DEFAULT_SETTINGS.edgeDirection,
          clearIncludePinned: Boolean(raw.clearIncludePinned),
          typeColors: mergedColors,
        };
      }
    } catch (_) {}
    return { ...DEFAULT_SETTINGS, typeColors: { ...DEFAULT_TYPE_COLORS } };
  }

  async function saveSettings(settings) {
    try {
      await window.LukitBridge.invoke("sync.write", { data: settings });
    } catch (_) {}
  }

  async function getEdgeShortcut() {
    try {
      const res = await window.LukitBridge.invoke("shortcuts.list", {});
      const items = (res && Array.isArray(res.items)) ? res.items : [];
      const hit = items.find((it) => it.featureCode === EDGE_PAGE_ID) || items.find((it) => it.openMode === "window");
      return hit ? hit.hotkey || "" : "";
    } catch (_) {
      return "";
    }
  }

  function formatShortcutFromEvent(e) {
    const parts = [];
    if (e.ctrlKey) parts.push("Ctrl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    if (e.metaKey) parts.push("Super");
    const ignore = new Set(["Control", "Alt", "Shift", "Meta"]);
    if (ignore.has(e.key)) return null;
    let key = e.key;
    if (key === " ") key = "Space";
    else if (key.length === 1) key = key.toUpperCase();
    parts.push(key);
    return parts.join("+");
  }

  function renderNoteCard(item, idx, selectedIndex, imageCache) {
    const type = classifyItem(item);
    const Icons = window.StickyIcons;
    const isSel = selectedIndex >= 0 && idx === selectedIndex;

    let typeIcon = Icons.text(12);
    if (type === "code") typeIcon = Icons.code(12);
    else if (type === "link") typeIcon = Icons.link(12);
    else if (type === "image") typeIcon = Icons.image(12);
    else if (type === "file") typeIcon = Icons.file(12);
    else if (type === "color") typeIcon = Icons.color(12);

    const filesList = isFilesItem(item) && Array.isArray(item.files) ? item.files : [];
    let labelText = TYPE_META[type] ? TYPE_META[type].label : "文本";
    if (item.kind === "image") {
      const sz = formatFileSize(item.sizeBytes);
      labelText = `${item.width || "?"} × ${item.height || "?"}${sz ? ` · ${sz}` : ""}`;
    } else if (filesList.length === 1) {
      const f0 = filesList[0];
      const sz = formatFileSize(f0.size || item.sizeBytes);
      const isImgFile = isImageFileEntry(f0);
      const kindLabel = f0.isDir
        ? "文件夹"
        : (f0.ext ? `${f0.ext.toUpperCase()} ${isImgFile ? "图片" : "文件"}` : (isImgFile ? "图片" : "文件"));
      labelText = sz ? `${kindLabel} · ${sz}` : kindLabel;
    } else if (filesList.length > 1) {
      const sz = formatFileSize(item.sizeBytes);
      const unit = isImageFilesItem(item) ? "张图片" : "个文件";
      labelText = `${filesList.length} ${unit}${sz ? ` · ${sz}` : ""}`;
    }

    const text = item.text || item.preview || "";
    let bodyHtml = "";
    if (item.kind === "image") {
      const cached = imageCache.get(item.id);
      const dataUrl = cached && cached !== "__ERR__" ? cached : "";
      bodyHtml = `
        <div class="note-img-wrap" data-lazy-img="${escapeHtml(item.id)}">
          ${dataUrl ? `<img src="${dataUrl}" alt="剪贴板图片" decoding="async" />` : `<span class="note-sub" style="font-size:11px;">${cached === "__ERR__" ? "暂无预览" : "加载中..."}</span>`}
        </div>
      `;
    } else if (filesList.length > 0) {
      if (isImageFilesItem(item) || (filesList.length === 1 && hasPreviewImage(item))) {
        const f0 = filesList[0];
        const cached = imageCache.get(item.id);
        const hasValidImg = Boolean(cached && cached !== "__ERR__");
        const pathLabel = filesList.length > 1
          ? `${f0.path} 等 ${filesList.length} 张`
          : (f0.path || f0.name || "");
        const extBadge = (f0.ext || "IMG").toUpperCase();
        bodyHtml = `
          <div class="note-img-file-wrap">
            <div class="note-img-wrap note-img-wrap-compact" data-lazy-img="${escapeHtml(item.id)}">
              ${hasValidImg
                ? `<img src="${cached}" alt="${escapeHtml(f0.name)}" decoding="async" />`
                : `<span class="note-img-placeholder">${Icons.image(15)}<span>${escapeHtml(extBadge)}</span></span>`}
            </div>
            <div class="note-sub note-img-path" title="${escapeHtml(pathLabel)}">${escapeHtml(pathLabel)}</div>
          </div>
        `;
      } else if (filesList.length === 1) {
        const f0 = filesList[0];
        const badge = f0.isDir ? "DIR" : (f0.ext ? f0.ext.slice(0, 5).toUpperCase() : "FILE");
        const parent = getParentDir(f0.path);
        bodyHtml = `
          <div class="note-file-list">
            <div class="note-file-row">
              <span class="note-file-ext">${escapeHtml(badge)}</span>
              <span class="note-file-name" title="${escapeHtml(f0.path)}">${escapeHtml(f0.name)}</span>
            </div>
            ${parent ? `<div class="note-sub note-file-sub" title="${escapeHtml(parent)}">${escapeHtml(parent)}</div>` : ""}
          </div>
        `;
      } else {
        const shown = filesList.slice(0, 2);
        const extra = filesList.length - shown.length;
        bodyHtml = `
          <div class="note-file-list">
            ${shown.map((f) => {
              const badge = f.isDir ? "DIR" : (f.ext ? f.ext.slice(0, 4).toUpperCase() : "FILE");
              return `
                <div class="note-file-row">
                  <span class="note-file-ext">${escapeHtml(badge)}</span>
                  <span class="note-file-name" title="${escapeHtml(f.path)}">${escapeHtml(f.name)}</span>
                </div>
              `;
            }).join("")}
            ${extra > 0 ? `<div class="note-sub note-file-sub">另有 ${extra} 项</div>` : ""}
          </div>
        `;
      }
    } else if (type === "color") {
      bodyHtml = `
        <div class="note-color-chip">
          <div class="note-swatch" style="background:${escapeHtml(text.trim())};"></div>
          <div style="min-width:0;">
            <div class="note-color-hex">${escapeHtml(text.trim())}</div>
            <div class="note-sub">点击复制色值</div>
          </div>
        </div>
      `;
    } else if (type === "code") {
      bodyHtml = `<div class="note-code">${escapeHtml(text)}</div>`;
    } else if (type === "link") {
      bodyHtml = `<div class="note-link">${escapeHtml(text)}</div>`;
    } else if (type === "file") {
      const parts = text.trim().split(/[\\/]/);
      const name = parts[parts.length - 1] || text.trim();
      bodyHtml = `<div class="note-text" style="font-weight:600;">${escapeHtml(name)}</div><div class="note-sub">${escapeHtml(text.trim())}</div>`;
    } else {
      bodyHtml = `<div class="note-text">${escapeHtml(text)}</div>`;
    }

    return `
      <div class="note-card ${isSel ? "is-selected" : ""} ${item.pinned ? "is-pinned" : ""}"
           data-note-type="${type}" data-id="${escapeHtml(item.id)}" data-idx="${idx}">
        <div class="note-head">
          <span class="note-badge">${typeIcon}<span>${escapeHtml(labelText)}</span></span>
          <div class="note-actions">
            <button class="note-mini-btn" data-act="paste" title="直接输入到光标处">${Icons.pasteInput(13)}</button>
            <button class="note-mini-btn ${item.pinned ? "is-pinned" : ""}" data-act="pin" title="${item.pinned ? "取消置顶" : "置顶便签"}">${Icons.pin(item.pinned, 13)}</button>
            <button class="note-mini-btn" data-act="delete" title="删除">${Icons.trash(13)}</button>
          </div>
        </div>
        <div class="note-body">${bodyHtml}</div>
        <div class="note-foot">
          <span>${formatRelativeTime(item.updatedAt)}</span>
          ${idx < 9 ? `<span class="note-kbd">Ctrl+${idx + 1}</span>` : ""}
        </div>
      </div>
    `;
  }

  async function copyItemToClipboard(item) {
    const SDK = window.LukitBridge;
    const isRich = item.kind === "image" || isFilesItem(item);
    try {
      await SDK.invoke("clipboardHistory.copy", { id: item.id });
      return true;
    } catch (err) {
      if (!isRich && (item.text || item.preview)) {
        try {
          await SDK.invoke("clipboard.write", { text: item.text || item.preview });
          return true;
        } catch (_) {}
      }
      throw err;
    }
  }

  async function pasteItemToCursor(item, options = {}) {
    const SDK = window.LukitBridge;
    const keepOpen = Boolean(options.keepOpen);
    const pasteWhileOpen = Boolean(options.pasteWhileOpen);
    const isRich = item.kind === "image" || isFilesItem(item);
    try {
      await SDK.invoke("clipboardHistory.paste", {
        id: item.id,
        keepOpen,
        pasteWhileOpen,
      });
      return true;
    } catch (err) {
      if (!isRich && (item.text || item.preview)) {
        const text = item.text || item.preview;
        if (!keepOpen) {
          try {
            await SDK.invoke("window.hideAndPaste", { text });
            return true;
          } catch (_) {}
        }
        await SDK.invoke("clipboard.write", { text });
        return true;
      }
      throw err;
    }
  }

  function createPinnedOrderController() {
    let lockedOrder = null;
    const suppressedIds = new Set();

    return {
      reset() {
        lockedOrder = null;
        suppressedIds.clear();
      },
      markSelfCopied(id, currentItems, isPinnedWindow) {
        if (!isPinnedWindow || !id) return;
        suppressedIds.add(id);
        if (!lockedOrder && Array.isArray(currentItems) && currentItems.length > 0) {
          lockedOrder = currentItems.map((it) => it.id);
        }
      },
      reconcile(serverItems) {
        if (!Array.isArray(serverItems)) return [];
        if (!lockedOrder) return serverItems;

        const byId = new Map(serverItems.map((it) => [it.id, it]));
        const knownSet = new Set(lockedOrder);
        const newExternal = [];
        for (const it of serverItems) {
          if (!knownSet.has(it.id)) newExternal.push(it);
        }

        const existingOrdered = [];
        for (const id of lockedOrder) {
          if (byId.has(id)) existingOrdered.push(byId.get(id));
        }

        const externalBumped = [];
        const serverIndexMap = new Map(serverItems.map((it, idx) => [it.id, idx]));
        const firstNonPinnedServerIdx = serverItems.findIndex((it) => !it.pinned);
        for (const it of existingOrdered) {
          if (suppressedIds.has(it.id)) continue;
          const sIdx = serverIndexMap.get(it.id);
          const lIdx = lockedOrder.indexOf(it.id);
          if (
            (it.pinned && sIdx === 0 && lIdx > 0) ||
            (!it.pinned && sIdx === firstNonPinnedServerIdx && lIdx > firstNonPinnedServerIdx)
          ) {
            externalBumped.push(it);
          }
        }

        const bumpedSet = new Set(externalBumped.map((it) => it.id));
        const pinnedFinal = [];
        const normalFinal = [];
        for (const it of [...newExternal, ...externalBumped, ...existingOrdered.filter((x) => !bumpedSet.has(x.id))]) {
          if (it.pinned) pinnedFinal.push(it);
          else normalFinal.push(it);
        }

        const merged = [...pinnedFinal, ...normalFinal];
        lockedOrder = merged.map((it) => it.id);
        return merged;
      },
    };
  }

  function computeListSignature(items, extras = "") {
    if (!Array.isArray(items) || items.length === 0) return `0|${extras}`;
    const parts = [String(items.length), String(extras)];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      parts.push(`${it.id}:${it.pinned ? 1 : 0}:${it.updatedAt || 0}`);
    }
    return parts.join("|");
  }

  function bindSafeListInteractions(container, onInvoke) {
    let pointerDown = false;
    let deferredRefresh = false;

    container.addEventListener("pointerdown", () => {
      pointerDown = true;
    }, true);

    const releasePointer = () => {
      if (!pointerDown) return;
      pointerDown = false;
      if (deferredRefresh) {
        deferredRefresh = false;
        container.dispatchEvent(new CustomEvent("sticky:deferred-refresh"));
      }
    };
    window.addEventListener("pointerup", releasePointer, true);
    window.addEventListener("pointercancel", releasePointer, true);

    container.addEventListener("click", (e) => {
      onInvoke(e);
    });

    return {
      isPointerDown: () => pointerDown,
      requestDeferredRefresh: () => { deferredRefresh = true; },
    };
  }

  // Viewport-only IntersectionObserver image loader with concurrency cap
  function createViewportImageLoader(container, imageCache, sdk) {
    let observer = null;
    let inFlight = 0;
    const MAX_CONCURRENT = 3;
    const queue = [];
    const queuedIds = new Set();

    function pump() {
      while (inFlight < MAX_CONCURRENT && queue.length > 0) {
        const id = queue.shift();
        if (imageCache.has(id)) {
          queuedIds.delete(id);
          continue;
        }
        inFlight += 1;
        sdk.invoke("clipboardHistory.getImage", { id, full: false })
          .then((res) => {
            if (res && res.dataUrl) {
              imageCache.set(id, res.dataUrl);
              const slot = container.querySelector(`[data-lazy-img="${CSS.escape(id)}"]`);
              if (slot) slot.innerHTML = `<img src="${res.dataUrl}" alt="剪贴板图片" decoding="async" />`;
            } else {
              imageCache.set(id, "__ERR__");
            }
          })
          .catch(() => {
            imageCache.set(id, "__ERR__");
          })
          .finally(() => {
            inFlight -= 1;
            queuedIds.delete(id);
            pump();
          });
      }
    }

    function ensureObserver() {
      if (observer || typeof IntersectionObserver !== "function") return;
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          const id = el.getAttribute("data-lazy-img");
          observer.unobserve(el);
          if (!id || imageCache.has(id) || queuedIds.has(id)) continue;
          queuedIds.add(id);
          queue.push(id);
        }
        pump();
      }, { root: container, rootMargin: "160px" });
    }

    return {
      observeNew() {
        const slots = container.querySelectorAll("[data-lazy-img]");
        if (!slots.length) return;
        ensureObserver();
        if (!observer) {
          slots.forEach((el) => {
            const id = el.getAttribute("data-lazy-img");
            if (id && !imageCache.has(id) && !queuedIds.has(id)) {
              queuedIds.add(id);
              queue.push(id);
            }
          });
          pump();
          return;
        }
        slots.forEach((el) => {
          const id = el.getAttribute("data-lazy-img");
          if (id && !imageCache.has(id) && !el.querySelector("img")) {
            observer.observe(el);
          }
        });
      },
      disconnect() {
        if (observer) observer.disconnect();
        queue.length = 0;
        queuedIds.clear();
      },
    };
  }

  return {
    FEATURE_CODE,
    EDGE_PAGE_ID,
    EDGE_WINDOW_LABEL,
    NOTE_TYPES,
    DEFAULT_TYPE_COLORS,
    DEFAULT_SETTINGS,
    EDGE_META,
    TYPE_META,
    normalizeHex,
    applyTypeColorVars,
    escapeHtml,
    isFilesItem,
    hasPreviewImage,
    getSearchableText,
    classifyItem,
    buildEdgeWindowSpec,
    computeEdgeLogicalBounds,
    loadSettings,
    saveSettings,
    getEdgeShortcut,
    formatShortcutFromEvent,
    renderNoteCard,
    copyItemToClipboard,
    pasteItemToCursor,
    createPinnedOrderController,
    computeListSignature,
    bindSafeListInteractions,
    createViewportImageLoader,
  };
})();
