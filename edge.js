/* Lukit Clipboard Sticky Notes — Independent 4-Edge Drawer Controller (Performance-Optimized) */
(function () {
  const SDK = window.LukitBridge;
  const Shared = window.StickyShared;
  const Icons = window.StickyIcons;
  const $ = (id) => document.getElementById(id);

  const PAGE_SIZE = 30;
  const label = (SDK.context && SDK.context.label) || Shared.EDGE_WINDOW_LABEL;

  const state = {
    items: [],
    filtered: [],
    renderedCount: 0,
    settings: { ...Shared.DEFAULT_SETTINGS, typeColors: { ...Shared.DEFAULT_TYPE_COLORS } },
    resolvedTheme: document.documentElement.getAttribute("data-resolved-theme") || "dark",
    edgeShortcut: "",
    query: "",
    typeFilter: "all",
    selectedIndex: 0,
    drawerPinned: false,
    clearConfirm: false,
    imageCache: new Map(),
    lastRenderSig: "",
    isBusy: false,
  };

  let clearTimer = null;
  let searchTimer = null;
  let scrollObserver = null;
  const orderCtrl = Shared.createPinnedOrderController();
  const listEl = $("edgeNotesList");
  const imgLoader = Shared.createViewportImageLoader(listEl, state.imageCache, SDK);

  function hydrateIcons() {
    $("btnEdgeSettings").innerHTML = Icons.settings(14);
    $("btnEdgeToMain").innerHTML = Icons.maximize(14);
    $("btnCloseEdge").innerHTML = Icons.x(15);
  }

  function applyColors() {
    Shared.applyTypeColorVars(state.settings.typeColors, state.resolvedTheme);
  }

  // Self-heal Windows high-DPI first-open sizing & right-edge anchoring
  async function ensureProperEdgeBounds(direction) {
    try {
      const target = Shared.computeEdgeLogicalBounds(direction);
      const dw = Math.abs((window.innerWidth || 0) - target.width);
      const dh = Math.abs((window.innerHeight || 0) - target.height);
      const dx = typeof window.screenX === "number" ? Math.abs(window.screenX - target.x) : 999;
      if (dw > 8 || dh > 8 || dx > 16) {
        await SDK.invoke("window.setBounds", {
          label,
          x: target.x,
          y: target.y,
          width: target.width,
          height: target.height,
        });
      }
    } catch (_) {}
  }

  function computeFilteredItems() {
    const q = state.query.trim().toLowerCase();
    const out = [];
    for (let i = 0; i < state.items.length; i++) {
      const item = state.items[i];
      if (state.typeFilter !== "all" && Shared.classifyItem(item) !== state.typeFilter) continue;
      if (q && !Shared.getSearchableText(item).includes(q)) continue;
      out.push(item);
    }
    return out;
  }

  function renderHeaderState() {
    const dir = Shared.EDGE_META[state.settings.edgeDirection] ? state.settings.edgeDirection : "right";
    const meta = Shared.EDGE_META[dir];
    $("edgeTitle").textContent = meta.label;

    const badge = $("edgeShortcutBadge");
    if (state.edgeShortcut) {
      badge.textContent = state.edgeShortcut;
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }

    const pinBtn = $("btnPinEdge");
    pinBtn.innerHTML = Icons.pin(state.drawerPinned, 14);
    pinBtn.classList.toggle("is-active", state.drawerPinned);
    pinBtn.title = state.drawerPinned ? "取消钉住独立窗口" : "钉住独立窗口";

    const clrBtn = $("btnClearEdge");
    clrBtn.classList.toggle("is-danger", state.clearConfirm);
    clrBtn.innerHTML = state.clearConfirm
      ? `${Icons.trash(13)}<span>确认</span>`
      : Icons.trash(14);

    listEl.className = meta.horizontal ? "notes-horizontal soft-scroll" : "notes-vertical soft-scroll";
  }

  function renderTypeColorDots() {
    const typeColors = state.settings.typeColors || Shared.DEFAULT_TYPE_COLORS;
    const allBtn = `<button class="color-dot color-dot-all ${state.typeFilter === "all" ? "is-active" : ""}" data-type="all" title="全部类型"></button>`;
    const dots = Shared.NOTE_TYPES.map((t) => {
      const hex = Shared.normalizeHex(typeColors[t], Shared.DEFAULT_TYPE_COLORS[t]);
      return `<button class="color-dot ${state.typeFilter === t ? "is-active" : ""}" data-type="${t}" style="background:${hex};" title="${Shared.TYPE_META[t].label}"></button>`;
    }).join("");
    $("edgeTypeFilters").innerHTML = allBtn + dots;
  }

  function ensureScrollObserver() {
    if (scrollObserver || typeof IntersectionObserver !== "function") return;
    scrollObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          appendNextBatch();
          break;
        }
      }
    }, { root: listEl, rootMargin: "200px" });
  }

  function appendNextBatch() {
    if (state.renderedCount >= state.filtered.length) return;
    const oldSentinel = listEl.querySelector(".load-sentinel");
    if (oldSentinel) oldSentinel.remove();

    const start = state.renderedCount;
    const end = Math.min(state.filtered.length, start + PAGE_SIZE);
    const parts = [];
    for (let i = start; i < end; i++) {
      parts.push(Shared.renderNoteCard(state.filtered[i], i, state.selectedIndex, state.imageCache));
    }
    state.renderedCount = end;

    if (end < state.filtered.length) {
      parts.push('<div class="load-sentinel"></div>');
    }
    listEl.insertAdjacentHTML("beforeend", parts.join(""));

    const newSentinel = listEl.querySelector(".load-sentinel");
    if (newSentinel) {
      ensureScrollObserver();
      if (scrollObserver) scrollObserver.observe(newSentinel);
    }
    imgLoader.observeNew();
  }

  function updateSelectionDom(prevIdx, nextIdx) {
    if (prevIdx >= 0) {
      const prevEl = listEl.querySelector(`.note-card[data-idx="${prevIdx}"]`);
      if (prevEl) prevEl.classList.remove("is-selected");
    }
    if (nextIdx >= 0) {
      while (state.renderedCount <= nextIdx && state.renderedCount < state.filtered.length) {
        appendNextBatch();
      }
      const nextEl = listEl.querySelector(`.note-card[data-idx="${nextIdx}"]`);
      if (nextEl) {
        nextEl.classList.add("is-selected");
        nextEl.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
  }

  function renderNotes(force = false) {
    const filtered = computeFilteredItems();
    state.filtered = filtered;
    if (filtered.length === 0) {
      state.selectedIndex = 0;
    } else if (state.selectedIndex >= filtered.length) {
      state.selectedIndex = Math.max(0, filtered.length - 1);
    }

    const sig = Shared.computeListSignature(filtered, `${state.typeFilter}:${state.query}`);
    if (!force && sig === state.lastRenderSig) return;
    state.lastRenderSig = sig;

    if (scrollObserver) scrollObserver.disconnect();
    imgLoader.disconnect();

    if (filtered.length === 0) {
      state.renderedCount = 0;
      listEl.innerHTML = `
        <div class="empty-state" style="padding:36px 12px;">
          ${Icons.sticky(26)}
          <div class="empty-title">${state.items.length === 0 ? "剪切板为空" : "无匹配便签"}</div>
        </div>
      `;
      return;
    }

    const firstEnd = Math.min(filtered.length, PAGE_SIZE);
    const parts = [];
    for (let i = 0; i < firstEnd; i++) {
      parts.push(Shared.renderNoteCard(filtered[i], i, state.selectedIndex, state.imageCache));
    }
    state.renderedCount = firstEnd;
    if (firstEnd < filtered.length) {
      parts.push('<div class="load-sentinel"></div>');
    }

    listEl.innerHTML = parts.join("");
    const sentinel = listEl.querySelector(".load-sentinel");
    if (sentinel) {
      ensureScrollObserver();
      if (scrollObserver) scrollObserver.observe(sentinel);
    }
    imgLoader.observeNew();
  }

  let listCtrl = null;

  async function refreshHistoryOnly(force = false) {
    if (!force && listCtrl && listCtrl.isPointerDown()) {
      listCtrl.requestDeferredRefresh();
      return;
    }
    try {
      const res = await SDK.invoke("clipboardHistory.list", { limit: 120, offset: 0 });
      if (res && Array.isArray(res.items)) {
        state.items = orderCtrl.reconcile(res.items);
      }
    } catch (_) {}
    renderNotes(force);
  }

  async function refreshAll(force = false) {
    if (!force && listCtrl && listCtrl.isPointerDown()) {
      listCtrl.requestDeferredRefresh();
      return;
    }
    state.settings = await Shared.loadSettings();
    applyColors();
    state.edgeShortcut = await Shared.getEdgeShortcut();
    try {
      const p = await SDK.invoke("window.getPinned", { target: "plugin", label });
      state.drawerPinned = Boolean(p && p.pinned);
    } catch (_) {}
    try {
      const res = await SDK.invoke("clipboardHistory.list", { limit: 120, offset: 0 });
      if (res && Array.isArray(res.items)) {
        state.items = orderCtrl.reconcile(res.items);
      }
    } catch (_) {}
    renderHeaderState();
    renderTypeColorDots();
    renderNotes(force);
  }

  async function handleCopyNote(item) {
    if (!item || state.isBusy) return;
    state.isBusy = true;
    orderCtrl.markSelfCopied(item.id, state.items, state.drawerPinned);
    try {
      await Shared.copyItemToClipboard(item);
      if (state.settings.closeOnCopy && !state.drawerPinned) {
        await SDK.invoke("window.close", { label }).catch(() => {});
      }
    } catch (_) {
    } finally {
      setTimeout(() => { state.isBusy = false; }, 120);
    }
  }

  async function handlePasteNote(item) {
    if (!item || state.isBusy) return;
    state.isBusy = true;
    orderCtrl.markSelfCopied(item.id, state.items, state.drawerPinned);
    const keepOpen = state.drawerPinned;
    try {
      await Shared.pasteItemToCursor(item, {
        keepOpen,
        pasteWhileOpen: keepOpen,
      });
    } catch (_) {
    } finally {
      setTimeout(() => { state.isBusy = false; }, 140);
    }
  }

  async function handleTogglePinItem(item) {
    try {
      await SDK.invoke("clipboardHistory.pin", { id: item.id, pinned: !item.pinned });
      orderCtrl.reset();
      await refreshHistoryOnly(true);
    } catch (_) {}
  }

  async function handleDeleteItem(item) {
    try {
      await SDK.invoke("clipboardHistory.delete", { id: item.id });
      state.imageCache.delete(item.id);
      await refreshHistoryOnly(true);
    } catch (_) {}
  }

  async function handleClear() {
    if (!state.clearConfirm) {
      state.clearConfirm = true;
      renderHeaderState();
      clearTimeout(clearTimer);
      clearTimer = setTimeout(() => {
        state.clearConfirm = false;
        renderHeaderState();
      }, 3200);
      return;
    }
    clearTimeout(clearTimer);
    state.clearConfirm = false;
    renderHeaderState();
    try {
      await SDK.invoke("clipboardHistory.clear", {
        includePinned: Boolean(state.settings.clearIncludePinned),
      });
      state.imageCache.clear();
      orderCtrl.reset();
      await refreshHistoryOnly(true);
    } catch (_) {}
  }

  // Event Bindings
  $("edgeSearchInput").addEventListener("input", (e) => {
    state.query = e.target.value || "";
    state.selectedIndex = 0;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => renderNotes(false), 45);
  });

  $("edgeTypeFilters").addEventListener("click", (e) => {
    const dot = e.target.closest(".color-dot");
    if (!dot) return;
    state.typeFilter = dot.dataset.type;
    state.selectedIndex = 0;
    renderTypeColorDots();
    renderNotes(true);
  });

  listCtrl = Shared.bindSafeListInteractions(listEl, (e) => {
    const card = e.target.closest(".note-card");
    if (!card) return;
    const id = card.dataset.id;
    const item = state.items.find((x) => x.id === id);
    if (!item) return;

    const actBtn = e.target.closest("[data-act]");
    if (actBtn) {
      e.stopPropagation();
      const act = actBtn.dataset.act;
      if (act === "paste") handlePasteNote(item);
      else if (act === "pin") handleTogglePinItem(item);
      else if (act === "delete") handleDeleteItem(item);
      return;
    }
    handleCopyNote(item);
  });

  listEl.addEventListener("sticky:deferred-refresh", () => {
    refreshHistoryOnly(false);
  });

  $("btnPinEdge").addEventListener("click", async () => {
    const next = !state.drawerPinned;
    try {
      const res = await SDK.invoke("window.setPinned", { target: "plugin", label, pinned: next });
      state.drawerPinned = res && typeof res.pinned === "boolean" ? res.pinned : next;
    } catch (_) {
      state.drawerPinned = next;
    }
    try {
      await SDK.invoke("window.setLayout", Shared.buildEdgeWindowSpec(state.settings.edgeDirection, state.drawerPinned));
    } catch (_) {}
    renderHeaderState();
  });

  $("btnClearEdge").addEventListener("click", handleClear);

  $("btnEdgeSettings").addEventListener("click", async () => {
    try {
      await SDK.invoke("window.openMain", {
        featureCode: Shared.FEATURE_CODE,
        route: "settings",
        params: { from: "edge" },
        closeSelf: true,
        label,
      });
    } catch (_) {}
  });

  $("btnEdgeToMain").addEventListener("click", async () => {
    try {
      await SDK.invoke("window.openMain", {
        featureCode: Shared.FEATURE_CODE,
        route: "notes",
        closeSelf: true,
        label,
      });
    } catch (_) {}
  });

  $("btnCloseEdge").addEventListener("click", () => {
    SDK.invoke("window.close", { label }).catch(() => {});
  });

  // Keyboard Navigation
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      SDK.invoke("window.close", { label }).catch(() => {});
      return;
    }

    const filtered = state.filtered;
    if (!filtered.length) return;

    if (e.ctrlKey && !e.altKey && !e.shiftKey && /^[1-9]$/.test(e.key)) {
      const idx = parseInt(e.key, 10) - 1;
      if (filtered[idx]) {
        e.preventDefault();
        handleCopyNote(filtered[idx]);
      }
      return;
    }

    const isHoriz = Shared.EDGE_META[state.settings.edgeDirection]?.horizontal;
    const prevKey = isHoriz ? "ArrowLeft" : "ArrowUp";
    const nextKey = isHoriz ? "ArrowRight" : "ArrowDown";
    const prev = state.selectedIndex;

    if (e.key === nextKey) {
      e.preventDefault();
      state.selectedIndex = prev < 0 ? 0 : Math.min(filtered.length - 1, prev + 1);
      updateSelectionDom(prev, state.selectedIndex);
    } else if (e.key === prevKey) {
      e.preventDefault();
      state.selectedIndex = prev < 0 ? filtered.length - 1 : Math.max(0, prev - 1);
      updateSelectionDom(prev, state.selectedIndex);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = state.selectedIndex >= 0 ? filtered[state.selectedIndex] : filtered[0];
      if (target) handleCopyNote(target);
    }
  });

  // Host SDK Events
  SDK.onTheme(({ resolvedTheme }) => {
    state.resolvedTheme = resolvedTheme || "dark";
    applyColors();
  });

  SDK.onLifecycle(({ state: lifeState, pinned }) => {
    if (typeof pinned === "boolean") {
      state.drawerPinned = pinned;
      renderHeaderState();
    }
    if (lifeState === "hidden") {
      orderCtrl.reset();
      state.selectedIndex = 0;
    } else if (lifeState === "shown") {
      orderCtrl.reset();
      state.selectedIndex = 0;
      refreshAll(true).then(() => ensureProperEdgeBounds(state.settings.edgeDirection));
    }
  });

  SDK.onPinnedChanged(({ pinned }) => {
    if (state.drawerPinned !== pinned) {
      state.drawerPinned = pinned;
      renderHeaderState();
    }
  });

  SDK.onClipboardChanged(() => {
    refreshHistoryOnly(false);
  });

  async function init() {
    hydrateIcons();
    await SDK.initTheme();
    state.resolvedTheme = document.documentElement.getAttribute("data-resolved-theme") || "dark";
    await refreshAll(true);
    await ensureProperEdgeBounds(state.settings.edgeDirection);
    requestAnimationFrame(() => ensureProperEdgeBounds(state.settings.edgeDirection));
    $("edgeSearchInput").focus();
  }

  init();
})();
