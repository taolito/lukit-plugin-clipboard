/* Shared Sticky Notes Classification, Layout Geometry, Settings & Renderer */
window.StickyShared = (function () {
  const FEATURE_CODE = "clipboard-notes";
  const EDGE_PAGE_ID = "edge";
  const EDGE_WINDOW_LABEL = EDGE_PAGE_ID;

  const COLORS = [
    { id: "yellow", label: "柠黄", dot: "#E6BF4A" },
    { id: "pink", label: "樱粉", dot: "#EA85A3" },
    { id: "mint", label: "薄荷", dot: "#5AD3A2" },
    { id: "blue", label: "晴蓝", dot: "#68C6F8" },
    { id: "lavender", label: "薰衣草", dot: "#B89EF8" },
    { id: "peach", label: "暖杏", dot: "#F2A66B" },
  ];

  const DEFAULT_SETTINGS = {
    closeOnCopy: true,
    pasteOnCopy: true,
    edgeDirection: "right",
    clearIncludePinned: false,
    autoColor: true,
    colorMap: {},
  };

  const EDGE_META = {
    top: { label: "顶部便签栏", short: "顶部", horizontal: true },
    right: { label: "右侧便签贴", short: "右侧", horizontal: false },
    bottom: { label: "底部便签栏", short: "底部", horizontal: true },
    left: { label: "左侧便签贴", short: "左侧", horizontal: false },
  };

  const TYPE_META = {
    all: { label: "全部", defaultColor: "yellow" },
    pin: { label: "已置顶", defaultColor: "pink" },
    text: { label: "文本", defaultColor: "yellow" },
    code: { label: "代码", defaultColor: "mint" },
    link: { label: "链接", defaultColor: "blue" },
    color: { label: "色值", defaultColor: "lavender" },
    image: { label: "图片", defaultColor: "lavender" },
    file: { label: "文件", defaultColor: "peach" },
  };

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  const IMAGE_EXTS = new Set([
    "jpg", "jpeg", "png", "webp", "gif", "bmp", "svg", "ico", "avif", "tif", "tiff", "heic", "heif", "jfif"
  ]);

  function isFilesItem(item) {
    return Boolean(item && (item.kind === "files" || (Array.isArray(item.files) && item.files.length > 0)));
  }

  function isImageFileEntry(entry) {
    if (!entry || entry.isDir) return false;
    const ext = String(entry.ext || "").replace(/^\./, "").toLowerCase();
    if (ext && IMAGE_EXTS.has(ext)) return true;
    const name = String(entry.name || entry.path || "");
    const m = name.match(/\.([a-zA-Z0-9]{2,5})$/);
    return Boolean(m && IMAGE_EXTS.has(m[1].toLowerCase()));
  }

  function isImageFilesItem(item) {
    if (!isFilesItem(item) || !Array.isArray(item.files) || !item.files.length) return false;
    return item.files.every(isImageFileEntry);
  }

  function hasPreviewImage(item) {
    return Boolean(item && (item.kind === "image" || isImageFilesItem(item) || item.thumbFile || item.imageFile));
  }

  function formatFileSize(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function getParentDir(path) {
    if (!path) return "";
    const norm = String(path).replace(/[\\/]+$/, "");
    const idx = Math.max(norm.lastIndexOf("\\"), norm.lastIndexOf("/"));
    return idx > 0 ? norm.slice(0, idx) : "";
  }

  function getSearchableText(item) {
    if (!item) return "";
    const parts = [item.text || "", item.preview || ""];
    if (Array.isArray(item.files) && item.files.length) {
      for (const f of item.files) {
        if (f && f.name) parts.push(f.name);
        if (f && f.path) parts.push(f.path);
        if (f && f.ext) parts.push(f.ext);
      }
    }
    return parts.join(" ").toLowerCase();
  }

  function classifyItem(item) {
    if (item.kind === "image" || isImageFilesItem(item)) return "image";
    if (isFilesItem(item)) return "file";
    const text = (item.text || item.preview || "").trim();
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(text) || /^rgba?\([^)]+\)$/i.test(text)) {
      return "color";
    }
    if (/^https?:\/\/\S+$/i.test(text)) return "link";
    if (/^([a-zA-Z]:\\|\/|~\/).+\.[a-zA-Z0-9]{1,8}$/.test(text)) return "file";
    if (
      (text.startsWith("{") && text.endsWith("}")) ||
      (text.startsWith("[") && text.endsWith("]")) ||
      /\b(fn |function |const |let |import |SELECT |cargo |npm |git |tauri::)\b/.test(text) ||
      (text.includes("\n") && /[;{}()=>]/.test(text))
    ) {
      return "code";
    }
    return "text";
  }

  function resolveColor(item, settings) {
    const key = item.contentHash || item.id;
    if (settings.colorMap && settings.colorMap[key]) {
      return settings.colorMap[key];
    }
    if (!settings.autoColor) return "yellow";
    const category = classifyItem(item);
    return (TYPE_META[category] && TYPE_META[category].defaultColor) || "yellow";
  }

  function formatRelativeTime(ts) {
    if (!ts) return "";
    const ms = ts > 1e12 ? ts : ts * 1000;
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return "刚刚";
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

  async function loadSettings() {
    try {
      const raw = await window.LukitBridge.invoke("sync.read", {});
      if (raw && typeof raw === "object") {
        return {
          ...DEFAULT_SETTINGS,
          ...raw,
          colorMap: raw.colorMap && typeof raw.colorMap === "object" ? raw.colorMap : {},
        };
      }
    } catch (_) {}
    return { ...DEFAULT_SETTINGS, colorMap: {} };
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
    const key = e.key;
    if (["Control", "Alt", "Shift", "Meta"].includes(key)) return null;
    const norm = key === " " ? "Space" : (key.length === 1 ? key.toUpperCase() : key);
    parts.push(norm);
    return parts.join("+");
  }

  function renderNoteCard(item, index, opts) {
    const { settings, selectedIndex, openColorMenuId, imageCache } = opts;
    const category = classifyItem(item);
    const color = resolveColor(item, settings);
    const isSelected = index === selectedIndex;
    const Icons = window.StickyIcons;

    const iconHtml = item.pinned
      ? Icons.pin(true, 12)
      : category === "code" ? Icons.code(12)
      : category === "link" ? Icons.link(12)
      : category === "image" ? Icons.image(12)
      : category === "file" ? Icons.file(12)
      : category === "color" ? Icons.palette(12)
      : Icons.text(12);

    const filesList = isFilesItem(item) && Array.isArray(item.files) ? item.files : [];
    let labelText = TYPE_META[category] ? TYPE_META[category].label : "文本";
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
          ${dataUrl ? `<img src="${dataUrl}" alt="剪贴板图片" />` : `<span class="note-sub" style="font-size:11px;">${cached === "__ERR__" ? "暂无预览" : "加载缩略图..."}</span>`}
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
                ? `<img src="${cached}" alt="${escapeHtml(f0.name)}" />`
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
            ${extra > 0 ? `<div class="note-sub note-file-sub">另有 ${extra} 项…</div>` : ""}
          </div>
        `;
      }
    } else if (category === "color") {
      bodyHtml = `
        <div class="note-swatch-row">
          <div class="note-swatch" style="background:${escapeHtml(text)};"></div>
          <div style="min-width:0;">
            <div style="font-family:var(--font-mono);font-size:13px;font-weight:600;">${escapeHtml(text)}</div>
            <div class="note-sub" style="font-size:11px;">点击复制色值</div>
          </div>
        </div>
      `;
    } else if (category === "code") {
      bodyHtml = `<pre class="note-code">${escapeHtml(text)}</pre>`;
    } else if (category === "link") {
      bodyHtml = `<div class="note-link">${escapeHtml(text)}</div>`;
    } else {
      bodyHtml = `<p class="note-text">${escapeHtml(text)}</p>`;
    }

    const paletteHtml = openColorMenuId === item.id ? `
      <div class="note-palette-bar" data-stop-prop="true">
        ${COLORS.map((c) => `
          <button class="color-dot ${color === c.id ? "is-active" : ""}"
                  data-action="set-color" data-id="${escapeHtml(item.id)}" data-color="${c.id}"
                  style="background:${c.dot};" title="${c.label}"></button>
        `).join("")}
      </div>
    ` : "";

    return `
      <div class="sticky-note note-${color} ${isSelected ? "is-selected" : ""}"
           data-note-id="${escapeHtml(item.id)}" data-note-index="${index}">
        <div class="note-inner">
          <div class="note-head">
            <div class="note-meta">
              ${iconHtml}
              <span class="note-sub note-meta-label">${escapeHtml(labelText)}</span>
            </div>
            <div class="note-actions">
              <button class="note-action-btn" data-action="color-menu" data-id="${escapeHtml(item.id)}" title="更换便签纸颜色">${Icons.palette(13)}</button>
              <button class="note-action-btn" data-action="pin" data-id="${escapeHtml(item.id)}" title="${item.pinned ? "取消置顶" : "置顶便签"}">${Icons.pin(Boolean(item.pinned), 13)}</button>
              <button class="note-action-btn" data-action="delete" data-id="${escapeHtml(item.id)}" title="删除">${Icons.trash(13)}</button>
            </div>
          </div>
          ${paletteHtml}
          <div class="note-body">${bodyHtml}</div>
          <div class="note-foot">
            <span class="note-sub">${formatRelativeTime(item.updatedAt || item.createdAt)}</span>
            <span class="note-sub note-kbd">${index < 9 ? `Ctrl+${index + 1}` : ""}</span>
          </div>
        </div>
      </div>
    `;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    const txt = document.getElementById("toastText");
    if (!el || !txt) return;
    txt.textContent = msg;
    el.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-show"), 2200);
  }


  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function invokeWithRetry(action, payload, attempts = 3, delayMs = 45) {
    const SDK = window.LukitBridge;
    let lastErr = null;
    for (let i = 0; i < attempts; i++) {
      try {
        return await SDK.invoke(action, payload);
      } catch (err) {
        lastErr = err;
        if (i < attempts - 1) {
          await sleep(delayMs * (i + 1));
        }
      }
    }
    throw lastErr;
  }

  async function copyItemToClipboard(item) {
    if (!item || !item.id) {
      throw new Error("无效的剪切板记录");
    }
    const isRich = item.kind === "image" || isFilesItem(item);
    const fallbackText = item.text || item.preview || "";

    // 统一优先通过宿主 clipboardHistory.copy 还原文本、图片与 CF_HDROP 文件列表
    if (isRich || item.text) {
      try {
        await invokeWithRetry("clipboardHistory.copy", { id: item.id }, 3, 45);
        return true;
      } catch (err) {
        if (isRich || !fallbackText) {
          throw err;
        }
      }
    }

    // 仅文本类记录允许回退到纯文本写入
    if (fallbackText) {
      await invokeWithRetry("clipboard.write", { text: fallbackText }, 3, 45);
      return true;
    }

    throw new Error("该条记录没有可复制的内容");
  }


  async function pasteItemToCursor(item, opts = {}) {
    if (!item || !item.id) {
      throw new Error("无效的剪切板记录");
    }
    const SDK = window.LukitBridge;
    const isStandalone = Boolean(SDK && SDK.isStandalone);
    const keepOpen = Boolean(opts.keepOpen);
    const pasteWhileOpen = keepOpen && Boolean(opts.pasteWhileOpen);
    // 独立 WebView2 窗口关闭后 Windows 归还焦点需要约 240ms；保窗粘贴由宿主切回外部前景窗口，约 100ms 即可
    const delayMs = keepOpen ? 100 : (isStandalone ? 240 : 180);
    const isRich = item.kind === "image" || isFilesItem(item);
    const fallbackText = item.text || item.preview || "";

    // 图片与文件列表直接走宿主 clipboardHistory.paste（原生还原 CF_HDROP / DIB+PNG，零 base64 往返开销）
    if (isRich) {
      const res = await invokeWithRetry(
        "clipboardHistory.paste",
        { id: item.id, keepOpen, pasteWhileOpen, delayMs },
        3,
        45
      );
      return res || { ok: true, pasted: !keepOpen };
    }

    if (fallbackText) {
      try {
        const res = await invokeWithRetry(
          "window.hideAndPaste",
          { text: fallbackText, keepOpen, pasteWhileOpen, delayMs },
          3,
          45
        );
        return res || { ok: true, pasted: !keepOpen };
      } catch (_) {}
    }

    const res = await invokeWithRetry(
      "clipboardHistory.paste",
      { id: item.id, keepOpen, pasteWhileOpen, delayMs },
      3,
      45
    );
    return res || { ok: true, pasted: !keepOpen };
  }
  function createPinnedOrderController() {
    let frozenIds = null;
    const selfCopiedIds = new Set();
    const seenUpdatedAt = new Map();

    function stamp(item) {
      return String(item.updatedAt || item.createdAt || "");
    }

    function recordSnapshot(items) {
      items.forEach((it) => seenUpdatedAt.set(it.id, stamp(it)));
    }

    function markSelfCopied(id, currentItems) {
      if (!frozenIds) {
        frozenIds = currentItems.map((it) => it.id);
      }
      selfCopiedIds.add(id);
    }

    function reset() {
      frozenIds = null;
      selfCopiedIds.clear();
    }

    function reconcile(incomingItems) {
      // 一旦本次打开期间在钉住状态下点击过便签（frozenIds != null），
      // 即使中途解除钉住也不立刻重排，直到下次重新打开窗口调用 reset() 才恢复最新排序
      if (!frozenIds) {
        recordSnapshot(incomingItems);
        return incomingItems;
      }

      const byId = new Map();
      incomingItems.forEach((it) => byId.set(it.id, it));

      const promotedIds = [];
      for (const it of incomingItems) {
        const prevTs = seenUpdatedAt.get(it.id);
        const curTs = stamp(it);
        const isKnown = frozenIds.includes(it.id);

        if (selfCopiedIds.has(it.id)) {
          // 窗口内点击复制触发的变动：保持原位，不提到最上面
          if (prevTs !== undefined && curTs !== prevTs) {
            seenUpdatedAt.set(it.id, curTs);
            selfCopiedIds.delete(it.id);
          }
        } else if (!isKnown || (prevTs !== undefined && curTs !== prevTs)) {
          // 其他应用新复制的内容（全新记录或外部再次复制）：实时提到最上面
          promotedIds.push(it.id);
        }
      }

      const promotedSet = new Set(promotedIds);
      const nextOrder = [
        ...promotedIds,
        ...frozenIds.filter((id) => byId.has(id) && !promotedSet.has(id)),
      ];
      const nextSet = new Set(nextOrder);
      for (const it of incomingItems) {
        if (!nextSet.has(it.id)) nextOrder.push(it.id);
      }

      frozenIds = nextOrder;
      recordSnapshot(incomingItems);
      return nextOrder.map((id) => byId.get(id)).filter(Boolean);
    }

    return { markSelfCopied, reconcile, reset };
  }
  function computeListSignature(filtered, opts) {
    const { settings, selectedIndex, openColorMenuId, totalCount } = opts;
    const rows = filtered.map((item) => {
      const color = resolveColor(item, settings);
      return `${item.id}|${item.updatedAt || item.createdAt || ""}|${item.pinned ? 1 : 0}|${color}`;
    });
    return `${totalCount}::${selectedIndex}::${openColorMenuId || ""}::${rows.join(";")}`;
  }

  function bindSafeListInteractions(container, handlers) {
    let pointerDown = false;
    let deferredRefresh = false;
    let deferredTimer = null;
    let actionBusy = false;

    const releasePointer = () => {
      if (!pointerDown) return;
      pointerDown = false;
      if (deferredRefresh) {
        deferredRefresh = false;
        clearTimeout(deferredTimer);
        // 延后 140ms 再执行挂起刷新，确保紧随 pointerup 的 click 完整执行不被 DOM 重建打断
        deferredTimer = setTimeout(() => {
          if (!pointerDown && typeof handlers.onDeferredRefresh === "function") {
            handlers.onDeferredRefresh();
          }
        }, 140);
      }
    };

    container.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      pointerDown = true;
      clearTimeout(deferredTimer);
    });

    window.addEventListener("pointerup", releasePointer);
    window.addEventListener("pointercancel", releasePointer);
    window.addEventListener("blur", releasePointer);

    container.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-action]");
      if (act) {
        e.preventDefault();
        e.stopPropagation();
        const action = act.getAttribute("data-action");
        const id = act.getAttribute("data-id");
        const color = act.getAttribute("data-color");
        if (typeof handlers.onAction === "function") {
          await handlers.onAction({ action, id, color });
        }
        return;
      }

      if (e.target.closest("[data-stop-prop='true']")) {
        e.stopPropagation();
        return;
      }

      const card = e.target.closest("[data-note-id]");
      if (!card) return;
      const targetId = card.getAttribute("data-note-id");
      const index = Number(card.getAttribute("data-note-index"));
      if (!targetId || actionBusy) return;

      // 就地切换选中态，避免重建列表 DOM
      container.querySelectorAll(".sticky-note.is-selected").forEach((el) => {
        if (el !== card) el.classList.remove("is-selected");
      });
      card.classList.add("is-selected");

      actionBusy = true;
      try {
        card.classList.add("is-copied");
        if (typeof handlers.onCardSelect === "function") {
          await handlers.onCardSelect({ id: targetId, index, card });
        }
      } finally {
        setTimeout(() => card.classList.remove("is-copied"), 220);
        actionBusy = false;
      }
    });

    return {
      isPointerDown: () => pointerDown,
      requestDeferredRefresh: () => {
        deferredRefresh = true;
      },
    };
  }

  return {
    FEATURE_CODE,
    EDGE_PAGE_ID,
    EDGE_WINDOW_LABEL,
    COLORS,
    DEFAULT_SETTINGS,
    EDGE_META,
    TYPE_META,
    escapeHtml,
    isFilesItem,
    hasPreviewImage,
    getSearchableText,
    classifyItem,
    resolveColor,
    buildEdgeWindowSpec,
    loadSettings,
    saveSettings,
    getEdgeShortcut,
    formatShortcutFromEvent,
    renderNoteCard,
    showToast,
    copyItemToClipboard,
    pasteItemToCursor,
    createPinnedOrderController,
    computeListSignature,
    bindSafeListInteractions,
  };
})();
