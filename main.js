/* Lukit Clipboard Sticky Notes — Main Window Controller (Performance-Optimized) */
(function () {
  if (window.__LUKIT_STANDALONE__) {
    window.location.replace("edge.html");
    return;
  }
  const SDK = window.LukitBridge;
  const Shared = window.StickyShared;
  const Icons = window.StickyIcons;
  const $ = (id) => document.getElementById(id);

  const PAGE_SIZE = 30;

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
    subView: "notes",
    openedSettingsFromEdge: false,
    mainPinned: false,
    clearConfirm: false,
    isRecordingShortcut: false,
    imageCache: new Map(),
    lastRenderSig: "",
    isBusy: false,
  };

  let clearTimer = null;
  let searchTimer = null;
  let scrollObserver = null;
  const orderCtrl = Shared.createPinnedOrderController();
  const gridEl = $("notesGrid");
  const imgLoader = Shared.createViewportImageLoader(gridEl, state.imageCache, SDK);

  function hydrateStaticIcons() {
    $("btnNewSticky").innerHTML = `${Icons.plus(13)}<span>新建便签</span>`;
    $("btnOpenEdge").innerHTML = Icons.panelRight(15);
    $("btnOpenSettings").innerHTML = Icons.settings(15);
    $("btnBackFromSettings").innerHTML = `${Icons.arrowLeft(13)}<span>返回</span>`;
    $("btnCloseNewNote").innerHTML = Icons.x(15);
    $("btnClearShortcut").innerHTML = Icons.x(13);

    $("icoCloseOnCopy").innerHTML = Icons.checkCircle(16);
    $("icoEdgeDir").innerHTML = Icons.panelRight(16);
    $("icoShortcut").innerHTML = Icons.keyboard(16);
    $("icoClearPinned").innerHTML = Icons.pinOff(16);
    $("icoTypeColors").innerHTML = Icons.palette(16);
  }

  function applyColors() {
    Shared.applyTypeColorVars(state.settings.typeColors, state.resolvedTheme);
  }

  function computeFilteredItems() {
    const q = state.query.trim().toLowerCase();
    const out = [];
    for (let i = 0; i < state.items.length; i++) {
      const item = state.items[i];
      if (state.typeFilter === "pin") {
        if (!item.pinned) continue;
      } else if (state.typeFilter !== "all") {
        if (Shared.classifyItem(item) !== state.typeFilter) continue;
      }
      if (q && !Shared.getSearchableText(item).includes(q)) continue;
      out.push(item);
    }
    return out;
  }

  function renderFilters() {
    const typeKeys = ["all", "pin", "text", "code", "link", "color", "image", "file"];
    $("typeFilters").innerHTML = typeKeys.map((k) => `
      <button class="filter-pill ${state.typeFilter === k ? "is-active" : ""}" data-type="${k}">
        ${Shared.TYPE_META[k].label}
      </button>
    `).join("");
  }

  let listCtrl = null;

  async function refreshHistory(force = false) {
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

  function renderToolbarState() {
    const pinBtn = $("btnPinMain");
    pinBtn.innerHTML = Icons.pin(state.mainPinned, 15);
    pinBtn.classList.toggle("is-active", state.mainPinned);
    pinBtn.title = state.mainPinned ? "取消钉住主界面" : "钉住主界面";

    const clrBtn = $("btnClearMain");
    clrBtn.classList.toggle("is-danger", state.clearConfirm);
    clrBtn.innerHTML = state.clearConfirm
      ? `${Icons.trash(14)}<span>确认清空</span>`
      : Icons.trash(15);

    const pill = $("shortcutStatusPill");
    pill.textContent = state.edgeShortcut
      ? `独立窗口：${state.edgeShortcut}`
      : "独立窗口快捷键：未设置";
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
    }, { root: gridEl, rootMargin: "240px" });
  }

  function appendNextBatch() {
    if (state.renderedCount >= state.filtered.length) return;
    const oldSentinel = gridEl.querySelector(".load-sentinel");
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
    gridEl.insertAdjacentHTML("beforeend", parts.join(""));

    const newSentinel = gridEl.querySelector(".load-sentinel");
    if (newSentinel) {
      ensureScrollObserver();
      if (scrollObserver) scrollObserver.observe(newSentinel);
    }
    imgLoader.observeNew();
  }

  function updateSelectionDom(prevIdx, nextIdx) {
    if (prevIdx >= 0) {
      const prevEl = gridEl.querySelector(`.note-card[data-idx="${prevIdx}"]`);
      if (prevEl) prevEl.classList.remove("is-selected");
    }
    if (nextIdx >= 0) {
      while (state.renderedCount <= nextIdx && state.renderedCount < state.filtered.length) {
        appendNextBatch();
      }
      const nextEl = gridEl.querySelector(`.note-card[data-idx="${nextIdx}"]`);
      if (nextEl) {
        nextEl.classList.add("is-selected");
        nextEl.scrollIntoView({ block: "nearest" });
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

    $("countLabel").textContent = `共 ${filtered.length} 张便签`;

    const sig = Shared.computeListSignature(filtered, `${state.typeFilter}:${state.query}`);
    if (!force && sig === state.lastRenderSig) return;
    state.lastRenderSig = sig;

    if (scrollObserver) scrollObserver.disconnect();
    imgLoader.disconnect();

    if (filtered.length === 0) {
      state.renderedCount = 0;
      gridEl.innerHTML = `
        <div class="empty-state">
          ${Icons.sticky(30)}
          <div class="empty-title">${state.items.length === 0 ? "剪切板还是空的" : "没有匹配的便签"}</div>
          <div style="font-size:12px;">${state.items.length === 0 ? "复制内容后会以彩色便签呈现" : "尝试切换分类或清空搜索词"}</div>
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

    gridEl.innerHTML = parts.join("");
    const sentinel = gridEl.querySelector(".load-sentinel");
    if (sentinel) {
      ensureScrollObserver();
      if (scrollObserver) scrollObserver.observe(sentinel);
    }
    imgLoader.observeNew();
  }

  function renderTypeColorsSettings() {
    const grid = $("typeColorsGrid");
    if (!grid) return;
    const typeColors = state.settings.typeColors || Shared.DEFAULT_TYPE_COLORS;
    grid.innerHTML = Shared.NOTE_TYPES.map((t) => {
      const hex = Shared.normalizeHex(typeColors[t], Shared.DEFAULT_TYPE_COLORS[t]);
      const isDefault = hex === Shared.DEFAULT_TYPE_COLORS[t];
      const iconHtml = Icons[t] ? Icons[t](13) : Icons.text(13);
      return `
        <div class="type-color-item" data-color-type="${t}">
          <div class="type-color-meta">
            ${iconHtml}
            <span>${Shared.TYPE_META[t].label}</span>
          </div>
          <div class="type-color-controls">
            <label class="color-picker-wrap" title="自定义${Shared.TYPE_META[t].label}便签颜色">
              <span class="color-picker-swatch" style="background:${hex};"></span>
              <span class="color-picker-hex">${hex}</span>
              <input class="color-picker-input" type="color" value="${hex}" data-color-input="${t}" />
            </label>
            <button class="type-reset-btn ${isDefault ? "is-hidden" : ""}" type="button" data-color-reset="${t}" title="恢复默认">
              ${Icons.rotateCcw(12)}
            </button>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderSettingsView() {
    $("toggleCloseOnCopy").classList.toggle("is-on", Boolean(state.settings.closeOnCopy));
    $("toggleClearIncludePinned").classList.toggle("is-on", Boolean(state.settings.clearIncludePinned));

    const dirs = ["top", "right", "bottom", "left"];
    $("edgeDirGroup").innerHTML = dirs.map((d) => `
      <button class="edge-seg-btn ${state.settings.edgeDirection === d ? "is-active" : ""}" data-dir="${d}">
        ${Shared.EDGE_META[d].short}
      </button>
    `).join("");

    const recBtn = $("btnRecordShortcut");
    const clrBtn = $("btnClearShortcut");
    recBtn.classList.toggle("is-recording", state.isRecordingShortcut);
    if (state.isRecordingShortcut) {
      recBtn.textContent = "请按下组合键...";
      clrBtn.classList.add("hidden");
    } else if (state.edgeShortcut) {
      recBtn.textContent = state.edgeShortcut;
      clrBtn.classList.remove("hidden");
    } else {
      recBtn.textContent = "未设置，点击录制";
      clrBtn.classList.add("hidden");
    }

    renderTypeColorsSettings();
  }

  function switchSubView(view, fromEdge = false) {
    state.subView = view;
    state.openedSettingsFromEdge = Boolean(fromEdge);
    state.isRecordingShortcut = false;
    $("notesView").classList.toggle("hidden", view !== "notes");
    $("settingsView").classList.toggle("hidden", view !== "settings");
    if (view === "settings") {
      renderSettingsView();
    } else {
      renderToolbarState();
      renderNotes(true);
    }
  }

  async function handleCopyNote(item) {
    if (!item || state.isBusy) return;
    state.isBusy = true;
    orderCtrl.markSelfCopied(item.id, state.items, state.mainPinned);
    try {
      await Shared.copyItemToClipboard(item);
      if (state.settings.closeOnCopy && !state.mainPinned) {
        await SDK.invoke("window.hide", {}).catch(() => SDK.escape());
      }
    } catch (_) {
    } finally {
      setTimeout(() => { state.isBusy = false; }, 120);
    }
  }

  async function handlePasteNote(item) {
    if (!item || state.isBusy) return;
    state.isBusy = true;
    orderCtrl.markSelfCopied(item.id, state.items, state.mainPinned);
    const keepOpen = state.mainPinned;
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
      await refreshHistory(true);
    } catch (_) {}
  }

  async function handleDeleteItem(item) {
    try {
      await SDK.invoke("clipboardHistory.delete", { id: item.id });
      state.imageCache.delete(item.id);
      await refreshHistory(true);
    } catch (_) {}
  }

  async function handleClear() {
    if (!state.clearConfirm) {
      state.clearConfirm = true;
      renderToolbarState();
      clearTimeout(clearTimer);
      clearTimer = setTimeout(() => {
        state.clearConfirm = false;
        renderToolbarState();
      }, 3200);
      return;
    }
    clearTimeout(clearTimer);
    state.clearConfirm = false;
    renderToolbarState();
    try {
      await SDK.invoke("clipboardHistory.clear", {
        includePinned: Boolean(state.settings.clearIncludePinned),
      });
      state.imageCache.clear();
      orderCtrl.reset();
      await refreshHistory(true);
    } catch (_) {}
  }

  async function openEdgeDrawer() {
    const spec = Shared.buildEdgeWindowSpec(state.settings.edgeDirection, false);
    try {
      await SDK.invoke("window.setLayout", spec);
      await SDK.invoke("window.open", spec);
    } catch (_) {}
  }

  function openNewNoteModal() {
    $("newNoteInput").value = "";
    $("newNoteModal").classList.remove("hidden");
    setTimeout(() => $("newNoteInput").focus(), 20);
  }

  function closeNewNoteModal() {
    $("newNoteModal").classList.add("hidden");
  }

  async function saveNewNote() {
    const val = $("newNoteInput").value.trim();
    if (!val) return;
    try {
      await SDK.invoke("clipboard.write", { text: val });
      closeNewNoteModal();
      setTimeout(() => refreshHistory(true), 220);
    } catch (_) {}
  }

  // Event Bindings
  $("typeFilters").addEventListener("click", (e) => {
    const btn = e.target.closest(".filter-pill");
    if (!btn) return;
    state.typeFilter = btn.dataset.type;
    state.selectedIndex = 0;
    renderFilters();
    renderNotes(true);
  });

  listCtrl = Shared.bindSafeListInteractions(gridEl, (e) => {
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

  gridEl.addEventListener("sticky:deferred-refresh", () => {
    refreshHistory(false);
  });

  $("btnNewSticky").addEventListener("click", openNewNoteModal);
  $("btnCloseNewNote").addEventListener("click", closeNewNoteModal);
  $("btnCancelNewNote").addEventListener("click", closeNewNoteModal);
  $("btnSaveNewNote").addEventListener("click", saveNewNote);

  $("btnPinMain").addEventListener("click", async () => {
    const next = !state.mainPinned;
    try {
      const res = await SDK.invoke("window.setPinned", { target: "main", pinned: next });
      state.mainPinned = res && typeof res.pinned === "boolean" ? res.pinned : next;
    } catch (_) {
      state.mainPinned = next;
    }
    renderToolbarState();
  });

  $("btnOpenEdge").addEventListener("click", openEdgeDrawer);
  $("btnClearMain").addEventListener("click", handleClear);
  $("btnOpenSettings").addEventListener("click", () => switchSubView("settings", false));
  $("btnBackFromSettings").addEventListener("click", () => {
    if (state.openedSettingsFromEdge) {
      switchSubView("notes", false);
      openEdgeDrawer();
    } else {
      switchSubView("notes", false);
    }
  });

  $("toggleCloseOnCopy").addEventListener("click", async () => {
    state.settings.closeOnCopy = !state.settings.closeOnCopy;
    renderSettingsView();
    await Shared.saveSettings(state.settings);
  });

  $("toggleClearIncludePinned").addEventListener("click", async () => {
    state.settings.clearIncludePinned = !state.settings.clearIncludePinned;
    renderSettingsView();
    await Shared.saveSettings(state.settings);
  });

  $("edgeDirGroup").addEventListener("click", async (e) => {
    const btn = e.target.closest(".edge-seg-btn");
    if (!btn) return;
    state.settings.edgeDirection = btn.dataset.dir;
    renderSettingsView();
    await Shared.saveSettings(state.settings);
    try {
      await SDK.invoke("window.setLayout", Shared.buildEdgeWindowSpec(state.settings.edgeDirection, false));
    } catch (_) {}
  });

  // Per-type custom color picker & reset
  let colorSaveTimer = null;
  $("typeColorsGrid").addEventListener("input", (e) => {
    const input = e.target.closest("[data-color-input]");
    if (!input) return;
    const type = input.dataset.colorInput;
    const hex = Shared.normalizeHex(input.value, Shared.DEFAULT_TYPE_COLORS[type]);
    state.settings.typeColors[type] = hex;
    applyColors();
    const row = input.closest(".type-color-item");
    if (row) {
      const sw = row.querySelector(".color-picker-swatch");
      const hx = row.querySelector(".color-picker-hex");
      const rst = row.querySelector("[data-color-reset]");
      if (sw) sw.style.background = hex;
      if (hx) hx.textContent = hex;
      if (rst) rst.classList.toggle("is-hidden", hex === Shared.DEFAULT_TYPE_COLORS[type]);
    }
    clearTimeout(colorSaveTimer);
    colorSaveTimer = setTimeout(() => {
      Shared.saveSettings(state.settings);
    }, 180);
  });

  $("typeColorsGrid").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-color-reset]");
    if (!btn) return;
    const type = btn.dataset.colorReset;
    state.settings.typeColors[type] = Shared.DEFAULT_TYPE_COLORS[type];
    applyColors();
    renderTypeColorsSettings();
    await Shared.saveSettings(state.settings);
  });

  $("btnResetAllColors").addEventListener("click", async () => {
    state.settings.typeColors = { ...Shared.DEFAULT_TYPE_COLORS };
    applyColors();
    renderTypeColorsSettings();
    await Shared.saveSettings(state.settings);
  });

  $("btnRecordShortcut").addEventListener("click", () => {
    state.isRecordingShortcut = !state.isRecordingShortcut;
    renderSettingsView();
  });

  $("btnClearShortcut").addEventListener("click", async () => {
    try {
      await SDK.invoke("shortcuts.unbind", { featureCode: Shared.EDGE_PAGE_ID });
      SDK.invoke("shortcuts.unbind", { featureCode: Shared.FEATURE_CODE, openMode: "window" }).catch(() => {});
      state.edgeShortcut = "";
      state.isRecordingShortcut = false;
      renderSettingsView();
      renderToolbarState();
    } catch (_) {}
  });

  // Global Keyboard Navigation & Shortcut Recording
  window.addEventListener("keydown", async (e) => {
    if (!$("newNoteModal").classList.contains("hidden")) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeNewNoteModal();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        saveNewNote();
      }
      return;
    }

    if (state.subView === "settings" && state.isRecordingShortcut) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        state.isRecordingShortcut = false;
        renderSettingsView();
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        try {
          await SDK.invoke("shortcuts.unbind", { featureCode: Shared.EDGE_PAGE_ID });
          SDK.invoke("shortcuts.unbind", { featureCode: Shared.FEATURE_CODE, openMode: "window" }).catch(() => {});
          state.edgeShortcut = "";
        } catch (_) {}
        state.isRecordingShortcut = false;
        renderSettingsView();
        renderToolbarState();
        return;
      }
      const combo = Shared.formatShortcutFromEvent(e);
      if (!combo || (!e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey)) return;
      try {
        await SDK.invoke("window.setLayout", Shared.buildEdgeWindowSpec(state.settings.edgeDirection, false));
        await SDK.invoke("shortcuts.bind", {
          hotkey: combo,
          featureCode: Shared.EDGE_PAGE_ID,
        });
        state.edgeShortcut = combo;
        state.isRecordingShortcut = false;
        renderSettingsView();
        renderToolbarState();
      } catch (_) {}
      return;
    }

    if (e.key === "Escape") {
      if (state.subView === "settings") {
        e.preventDefault();
        if (state.openedSettingsFromEdge) {
          switchSubView("notes", false);
          openEdgeDrawer();
        } else {
          switchSubView("notes", false);
        }
      } else {
        SDK.escape();
      }
      return;
    }

    if (state.subView !== "notes") return;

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

    const cols = 3;
    const prev = state.selectedIndex;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      state.selectedIndex = prev < 0 ? 0 : Math.min(filtered.length - 1, prev + 1);
      updateSelectionDom(prev, state.selectedIndex);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      state.selectedIndex = prev < 0 ? filtered.length - 1 : Math.max(0, prev - 1);
      updateSelectionDom(prev, state.selectedIndex);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      state.selectedIndex = prev < 0 ? 0 : Math.min(filtered.length - 1, prev + cols);
      updateSelectionDom(prev, state.selectedIndex);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      state.selectedIndex = prev < 0 ? filtered.length - 1 : Math.max(0, prev - cols);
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

  SDK.onInput((val) => {
    state.query = val || "";
    if (state.query && state.subView === "settings") {
      switchSubView("notes", false);
    }
    state.selectedIndex = 0;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => renderNotes(false), 45);
  });

  SDK.onRoute(({ route, params, pageId }) => {
    if (route === "settings" || pageId === "settings") {
      switchSubView("settings", Boolean(params && params.from === "edge"));
    } else {
      orderCtrl.reset();
      state.selectedIndex = 0;
      switchSubView("notes", false);
      refreshHistory(true);
    }
  });

  SDK.onLifecycle(({ state: lifeState, pinned }) => {
    if (typeof pinned === "boolean") {
      state.mainPinned = pinned;
      renderToolbarState();
    }
    if (lifeState === "hidden") {
      orderCtrl.reset();
      state.selectedIndex = 0;
    } else if (lifeState === "shown") {
      orderCtrl.reset();
      state.selectedIndex = 0;
      refreshHistory(true);
    }
  });

  SDK.onPinnedChanged(({ pinned }) => {
    if (state.mainPinned !== pinned) {
      state.mainPinned = pinned;
      renderToolbarState();
    }
  });

  SDK.onClipboardChanged(() => {
    if (state.subView === "notes") {
      refreshHistory(false);
    }
  });

  async function init() {
    hydrateStaticIcons();
    await SDK.initTheme();
    state.resolvedTheme = document.documentElement.getAttribute("data-resolved-theme") || "dark";
    state.settings = await Shared.loadSettings();
    applyColors();
    state.edgeShortcut = await Shared.getEdgeShortcut();
    SDK.invoke(
      "window.setLayout",
      Shared.buildEdgeWindowSpec(state.settings.edgeDirection, false)
    ).catch(() => {});
    try {
      const p = await SDK.invoke("window.getPinned", { target: "main" });
      state.mainPinned = Boolean(p && p.pinned);
    } catch (_) {}
    renderFilters();
    renderToolbarState();
    await refreshHistory(true);
  }

  init();
})();
