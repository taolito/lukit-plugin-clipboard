/* Shared Sticky Notes Classification, Layout Geometry, Settings & Renderer */
window.StickyShared = (function () {
  const FEATURE_CODE = "clipboard-notes";
  const EDGE_WINDOW_LABEL = FEATURE_CODE;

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

  function classifyItem(item) {
    if (item.kind === "image") return "image";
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
      featureCode: FEATURE_CODE,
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
      const raw = await window.LukitSDK.invoke("sync.read", {});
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
      await window.LukitSDK.invoke("sync.write", { data: settings });
    } catch (_) {}
  }

  async function getEdgeShortcut() {
    try {
      const res = await window.LukitSDK.invoke("shortcuts.list", {});
      const items = (res && Array.isArray(res.items)) ? res.items : [];
      const hit = items.find((it) => it.openMode === "window");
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

    const labelText = item.kind === "image"
      ? `${item.width || "?"} × ${item.height || "?"}`
      : (TYPE_META[category] ? TYPE_META[category].label : "文本");

    const text = item.text || item.preview || "";
    let bodyHtml = "";
    if (category === "image") {
      const dataUrl = imageCache.get(item.id);
      bodyHtml = `
        <div class="note-img-wrap" data-lazy-img="${escapeHtml(item.id)}">
          ${dataUrl ? `<img src="${dataUrl}" alt="剪贴板图片" />` : `<span class="note-sub" style="font-size:11px;">加载缩略图...</span>`}
        </div>
      `;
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
    const SDK = window.LukitSDK;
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
    const fallbackText = item.text || item.preview || "";

    // 图片记录或有正文的记录：优先按 ID 写入系统剪贴板（带瞬时占锁重试，避免 Windows OpenClipboard 竞态）
    if (item.kind === "image" || item.text) {
      try {
        await invokeWithRetry("clipboardHistory.copy", { id: item.id }, 3, 45);
        return true;
      } catch (err) {
        if (item.kind === "image" || !fallbackText) {
          throw err;
        }
      }
    }

    // 非图片记录回退到纯文本写入（同样带占锁重试）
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
    const SDK = window.LukitSDK;
    const isStandalone = Boolean(SDK && SDK.isStandalone);
    const keepOpen = Boolean(opts.keepOpen);
    const pasteWhileOpen = keepOpen && Boolean(opts.pasteWhileOpen);
    // 独立 WebView2 窗口关闭后 Windows 归还焦点需要约 240ms；保窗粘贴由宿主切回外部前景窗口，约 100ms 即可
    const delayMs = keepOpen ? 100 : (isStandalone ? 240 : 180);
    const fallbackText = item.text || item.preview || "";

    if (item.kind === "image") {
      try {
        const imgRes = await invokeWithRetry("clipboardHistory.getImage", { id: item.id, full: true }, 2, 40);
        if (imgRes && imgRes.dataUrl) {
          const res = await invokeWithRetry(
            "window.hideAndPaste",
            { dataUrl: imgRes.dataUrl, keepOpen, pasteWhileOpen, delayMs },
            3,
            45
          );
          return res || { ok: true, pasted: !keepOpen };
        }
      } catch (_) {}
      const res = await invokeWithRetry(
        "clipboardHistory.paste",
        { id: item.id, keepOpen, pasteWhileOpen },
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
      { id: item.id, keepOpen, pasteWhileOpen },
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
    EDGE_WINDOW_LABEL,
    COLORS,
    DEFAULT_SETTINGS,
    EDGE_META,
    TYPE_META,
    escapeHtml,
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
