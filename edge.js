/* Lukit Clipboard Sticky Notes — Independent 4-Edge Drawer Controller */
(function () {
  const SDK = window.LukitBridge;
  const Shared = window.StickyShared;
  const Icons = window.StickyIcons;
  const $ = (id) => document.getElementById(id);

  const label = (SDK.context && SDK.context.label) || Shared.EDGE_WINDOW_LABEL;

  const state = {
    items: [],
    settings: { ...Shared.DEFAULT_SETTINGS, colorMap: {} },
    edgeShortcut: "",
    query: "",
    colorFilter: "all",
    selectedIndex: 0,
    openColorMenuId: null,
    drawerPinned: false,
    clearConfirm: false,
    imageCache: new Map(),
    lastRenderSig: "",
    isCopying: false,
  };

  let clearTimer = null;
  const orderCtrl = Shared.createPinnedOrderController();

  function hydrateIcons() {
    $("btnEdgeSettings").innerHTML = Icons.settings(14);
    $("btnEdgeToMain").innerHTML = Icons.maximize(14);
    $("btnCloseEdge").innerHTML = Icons.x(15);
  }

  function getFilteredItems() {
    const q = state.query.trim().toLowerCase();
    return state.items
      .filter((item) => {
        if (state.colorFilter !== "all") {
          if (Shared.resolveColor(item, state.settings) !== state.colorFilter) return false;
        }
        if (q) {
          const hay = Shared.getSearchableText(item);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }

  function renderHeaderState() {
    const dir = state.settings.edgeDirection || "right";
    const meta = Shared.EDGE_META[dir] || Shared.EDGE_META.right;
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
    pinBtn.title = state.drawerPinned ? "取消钉住边缘界面" : "钉住边缘界面（失焦或复制时不自动隐藏）";

    const clrBtn = $("btnClearEdge");
    clrBtn.classList.toggle("is-danger", state.clearConfirm);
    clrBtn.innerHTML = state.clearConfirm
      ? `${Icons.trash(13)}<span>确认清空</span>`
      : Icons.trash(14);

    const listEl = $("edgeNotesList");
    listEl.className = `${meta.horizontal ? "notes-horizontal" : "notes-vertical"} soft-scroll`;
  }

  function renderColorFilters() {
    $("edgeColorFilters").innerHTML = `
      <button class="color-dot color-dot-all ${state.colorFilter === "all" ? "is-active" : ""}" data-color-filter="all" title="全部纸色"></button>
      ${Shared.COLORS.map((c) => `
        <button class="color-dot ${state.colorFilter === c.id ? "is-active" : ""}"
                data-color-filter="${c.id}" style="background:${c.dot};" title="筛选${c.label}"></button>
      `).join("")}
    `;
  }

  async function lazyLoadImages(filtered) {
    for (const item of filtered) {
      if (!Shared.hasPreviewImage(item) || state.imageCache.has(item.id)) continue;
      try {
        const res = await SDK.invoke("clipboardHistory.getImage", { id: item.id, full: false });
        if (res && res.dataUrl) {
          state.imageCache.set(item.id, res.dataUrl);
          const slot = document.querySelector(`[data-lazy-img="${CSS.escape(item.id)}"]`);
          if (slot) slot.innerHTML = `<img src="${res.dataUrl}" alt="剪贴板图片" />`;
        } else {
          state.imageCache.set(item.id, "__ERR__");
        }
      } catch (_) {
        state.imageCache.set(item.id, "__ERR__");
      }
    }
  }

  function renderNotes(force = false) {
    const filtered = getFilteredItems();
    if (state.selectedIndex >= filtered.length) {
      state.selectedIndex = Math.max(0, filtered.length - 1);
    }
    const sig = Shared.computeListSignature(filtered, {
      settings: state.settings,
      selectedIndex: state.selectedIndex,
      openColorMenuId: state.openColorMenuId,
      totalCount: state.items.length,
    });
    if (!force && sig === state.lastRenderSig) {
      return;
    }
    state.lastRenderSig = sig;

    const listEl = $("edgeNotesList");
    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          ${Icons.sticky(24)}
          <div>${state.items.length ? "没有匹配的便签" : "剪贴板历史为空"}</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((item, idx) => Shared.renderNoteCard(item, idx, {
        settings: state.settings,
        selectedIndex: state.selectedIndex,
        openColorMenuId: state.openColorMenuId,
        imageCache: state.imageCache,
      }))
      .join("");

    lazyLoadImages(filtered);
  }

  async function refreshAll(force = false) {
    if (!force && edgeListCtrl && edgeListCtrl.isPointerDown()) {
      edgeListCtrl.requestDeferredRefresh();
      return;
    }
    state.settings = await Shared.loadSettings();
    state.edgeShortcut = await Shared.getEdgeShortcut();
    try {
      const p = await SDK.invoke("window.getPinned", { target: "plugin", label });
      state.drawerPinned = Boolean(p && p.pinned);
    } catch (_) {}
    try {
      const res = await SDK.invoke("clipboardHistory.list", { limit: 100, offset: 0 });
      if (res && Array.isArray(res.items)) {
        state.items = orderCtrl.reconcile(res.items);
      }
    } catch (_) {
      // 保留已有列表，避免瞬时错误清空界面
    }
    renderHeaderState();
    renderColorFilters();
    renderNotes(force);
  }

  async function pasteOrCopyItem(item) {
    if (state.isCopying) return;
    state.isCopying = true;
    const isPinned = Boolean(state.drawerPinned);
    const shouldClose = Boolean(state.settings.closeOnCopy) && !isPinned;
    const shouldPaste = Boolean(state.settings.pasteOnCopy);
    if (!shouldClose) {
      orderCtrl.markSelfCopied(item.id, state.items);
    }
    try {
      if (shouldPaste) {
        const res = await Shared.pasteItemToCursor(item, {
          keepOpen: !shouldClose,
          pasteWhileOpen: !shouldClose,
        });
        if (!shouldClose) {
          const pasted = Boolean(res && res.pasted);
          Shared.showToast(pasted ? "已复制并输入" : (isPinned ? "已复制（边缘界面已钉住）" : "已复制到剪贴板"));
        }
      } else {
        await Shared.copyItemToClipboard(item);
        if (shouldClose) {
          orderCtrl.reset();
          await SDK.invoke("window.close", { label });
        } else {
          Shared.showToast(isPinned ? "已复制（边缘界面已钉住）" : "已复制到剪贴板");
        }
      }
    } catch (err) {
      Shared.showToast(`复制失败：${err.message}`);
    } finally {
      state.isCopying = false;
    }
  }

  async function handleClear() {
    if (!state.items.length) {
      Shared.showToast("剪贴板已经是空的");
      return;
    }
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
      const includePinned = Boolean(state.settings.clearIncludePinned);
      const res = await SDK.invoke("clipboardHistory.clear", { includePinned });
      const removed = res && typeof res.removed === "number" ? res.removed : 0;
      await refreshAll();
      if (removed === 0 && !includePinned && state.items.length > 0) {
        Shared.showToast(`当前仅有 ${state.items.length} 条置顶便签，未清空`);
      } else {
        Shared.showToast(includePinned ? "已清空全部内容（含置顶）" : `已清空 ${removed} 条便签`);
      }
    } catch (err) {
      Shared.showToast(`清空失败：${err.message}`);
    }
  }

  // Events
  $("edgeSearchInput").addEventListener("input", (e) => {
    state.query = e.target.value;
    state.selectedIndex = 0;
    renderNotes();
  });

  $("edgeColorFilters").addEventListener("click", (e) => {
    const dot = e.target.closest("[data-color-filter]");
    if (!dot) return;
    state.colorFilter = dot.getAttribute("data-color-filter");
    state.selectedIndex = 0;
    renderColorFilters();
    renderNotes();
  });

  $("edgeNotesList").addEventListener("wheel", (e) => {
    const meta = Shared.EDGE_META[state.settings.edgeDirection || "right"];
    if (meta && meta.horizontal && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      $("edgeNotesList").scrollLeft += e.deltaY;
    }
  }, { passive: false });

  const edgeListCtrl = Shared.bindSafeListInteractions($("edgeNotesList"), {
    onDeferredRefresh: () => refreshAll(false),
    onAction: async ({ action, id, color }) => {
      const item = state.items.find((x) => x.id === id);
      if (!item) return;
      if (action === "color-menu") {
        state.openColorMenuId = state.openColorMenuId === id ? null : id;
        renderNotes();
      } else if (action === "set-color") {
        const key = item.contentHash || item.id;
        state.settings.colorMap[key] = color;
        state.openColorMenuId = null;
        await Shared.saveSettings(state.settings);
        renderNotes(true);
      } else if (action === "pin") {
        await SDK.invoke("clipboardHistory.pin", { id, pinned: !item.pinned });
        await refreshAll(true);
      } else if (action === "delete") {
        await SDK.invoke("clipboardHistory.delete", { id });
        await refreshAll(true);
      }
    },
    onCardSelect: async ({ id, index }) => {
      state.selectedIndex = index;
      const hadMenu = state.openColorMenuId !== null;
      state.openColorMenuId = null;
      const item = state.items.find((x) => x.id === id);
      if (item) {
        await pasteOrCopyItem(item);
      }
      if (hadMenu) renderNotes();
    },
  });

  $("btnPinEdge").addEventListener("click", async () => {
    state.drawerPinned = !state.drawerPinned;
    try {
      await SDK.invoke("window.setPinned", { target: "plugin", label, pinned: state.drawerPinned });
      Shared.showToast(state.drawerPinned ? "已钉住边缘界面" : "已取消钉住边缘界面");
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
    } catch (err) {
      Shared.showToast(`打开设置失败：${err.message}`);
    }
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
    orderCtrl.reset();
    SDK.invoke("window.close", { label }).catch(() => {});
  });

  window.addEventListener("keydown", async (e) => {
    if (e.key === "Escape") {
      if (state.openColorMenuId) {
        state.openColorMenuId = null;
        renderNotes();
        return;
      }
      if (state.drawerPinned) {
        Shared.showToast("边缘界面已钉住，请先取消钉住或点关闭");
        return;
      }
      orderCtrl.reset();
    SDK.invoke("window.close", { label }).catch(() => {});
      return;
    }

    const filtered = getFilteredItems();
    if (!filtered.length) return;

    if (e.ctrlKey && !e.altKey && /^[1-9]$/.test(e.key)) {
      const idx = Number(e.key) - 1;
      if (filtered[idx]) {
        e.preventDefault();
        state.selectedIndex = idx;
        await pasteOrCopyItem(filtered[idx]);
        renderNotes();
      }
      return;
    }

    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      state.selectedIndex = (state.selectedIndex + 1) % filtered.length;
      renderNotes();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      state.selectedIndex = (state.selectedIndex - 1 + filtered.length) % filtered.length;
      renderNotes();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = filtered[state.selectedIndex];
      if (item) await pasteOrCopyItem(item);
    }
  });

  async function refreshHistoryOnly(force = false) {
    if (!force && edgeListCtrl && edgeListCtrl.isPointerDown()) {
      edgeListCtrl.requestDeferredRefresh();
      return;
    }
    try {
      const res = await SDK.invoke("clipboardHistory.list", { limit: 100, offset: 0 });
      if (res && Array.isArray(res.items)) {
        state.items = orderCtrl.reconcile(res.items);
        renderNotes(force);
      }
    } catch (_) {}
  }

  // 对接宿主统一生命周期事件：窗口隐藏时重置冻结顺序，重新打开时立即按真实顺序重排
  SDK.onLifecycle(({ state: lifeState, pinned }) => {
    if (typeof pinned === "boolean" && state.drawerPinned !== pinned) {
      state.drawerPinned = pinned;
      renderHeaderState();
    }
    if (lifeState === "hidden") {
      orderCtrl.reset();
      return;
    }
    if (lifeState === "shown") {
      orderCtrl.reset();
      refreshAll(true);
    }
  });

  // 同步宿主钉住状态变化（解除钉住本身不重排，仅更新按钮状态）
  SDK.onPinnedChanged(({ pinned }) => {
    if (state.drawerPinned !== pinned) {
      state.drawerPinned = pinned;
      renderHeaderState();
    }
  });

  // 接收宿主剪贴板实时推送：外部新复制 0 延迟出现在顶部，钉住界面内自复制保持原位
  SDK.onClipboardChanged(() => {
    refreshHistoryOnly(false);
  });

  async function init() {
    hydrateIcons();
    await SDK.initTheme();
    await refreshAll(true);
    $("edgeSearchInput").focus();
  }

  init();
})();
