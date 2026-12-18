/* Lukit Clipboard Sticky Notes — Main Window Controller (760px docked below SearchBar) */
(function () {
  const SDK = window.LukitSDK;
  const Shared = window.StickyShared;
  const Icons = window.StickyIcons;
  const $ = (id) => document.getElementById(id);

  const state = {
    items: [],
    settings: { ...Shared.DEFAULT_SETTINGS, colorMap: {} },
    edgeShortcut: "",
    query: "",
    typeFilter: "all",
    colorFilter: "all",
    selectedIndex: 0,
    openColorMenuId: null,
    subView: "notes", // "notes" | "settings"
    returnToEdgeAfterSettings: false,
    mainPinned: false,
    clearConfirm: false,
    isRecordingShortcut: false,
    newNoteColor: "yellow",
    imageCache: new Map(),
  };

  let clearTimer = null;

  function hydrateStaticIcons() {
    $("btnNewSticky").innerHTML = `${Icons.plus(14)}<span>新建便签</span>`;
    $("btnOpenEdge").innerHTML = Icons.panelRight(15);
    $("btnOpenSettings").innerHTML = Icons.settings(15);
    $("btnBackFromSettings").innerHTML = `${Icons.arrowLeft(14)}<span>返回便签</span>`;
    $("btnClearShortcut").innerHTML = Icons.x(14);
    $("btnCloseNewNote").innerHTML = Icons.x(15);
    $("icoCloseOnCopy").innerHTML = Icons.checkCircle(16);
    $("icoEdgeDir").innerHTML = Icons.panelRight(16);
    $("icoShortcut").innerHTML = Icons.keyboard(16);
    $("icoClearPinned").innerHTML = Icons.pinOff(16);
    $("icoAutoColor").innerHTML = Icons.palette(16);
  }

  function getFilteredItems() {
    const q = state.query.trim().toLowerCase();
    return state.items
      .filter((item) => {
        if (state.typeFilter === "pin" && !item.pinned) return false;
        if (state.typeFilter !== "all" && state.typeFilter !== "pin") {
          if (Shared.classifyItem(item) !== state.typeFilter) return false;
        }
        if (state.colorFilter !== "all") {
          if (Shared.resolveColor(item, state.settings) !== state.colorFilter) return false;
        }
        if (q) {
          const hay = `${item.text || ""} ${item.preview || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }

  async function refreshHistory() {
    try {
      const res = await SDK.invoke("clipboardHistory.list", { limit: 120, offset: 0 });
      state.items = (res && Array.isArray(res.items)) ? res.items : [];
    } catch (_) {
      state.items = [];
    }
    renderNotes();
  }

  async function lazyLoadImages(filtered) {
    for (const item of filtered) {
      if (item.kind !== "image" || state.imageCache.has(item.id)) continue;
      try {
        const res = await SDK.invoke("clipboardHistory.getImage", { id: item.id, full: false });
        if (res && res.dataUrl) {
          state.imageCache.set(item.id, res.dataUrl);
          const slot = document.querySelector(`[data-lazy-img="${CSS.escape(item.id)}"]`);
          if (slot) slot.innerHTML = `<img src="${res.dataUrl}" alt="剪贴板图片" />`;
        }
      } catch (_) {}
    }
  }

  function renderToolbarState() {
    const pinBtn = $("btnPinMain");
    pinBtn.innerHTML = Icons.pin(state.mainPinned, 15);
    pinBtn.classList.toggle("is-active", state.mainPinned);
    pinBtn.title = state.mainPinned ? "取消钉住主界面" : "钉住主界面（失焦或复制时不自动隐藏）";

    const clrBtn = $("btnClearMain");
    clrBtn.classList.toggle("is-danger", state.clearConfirm);
    clrBtn.innerHTML = state.clearConfirm
      ? `${Icons.trash(14)}<span>确认清空</span>`
      : Icons.trash(15);

    $("btnOpenSettings").classList.toggle("is-active", state.subView === "settings");
    $("shortcutStatusPill").textContent = state.edgeShortcut
      ? `${state.edgeShortcut} 呼出独立界面`
      : "独立界面快捷键：未设置";
  }

  function renderFilters() {
    const types = ["all", "pin", "text", "code", "link", "color", "image", "file"];
    $("typeFilters").innerHTML = types
      .map((t) => `<button class="filter-pill ${state.typeFilter === t ? "is-active" : ""}" data-type-filter="${t}">${Shared.TYPE_META[t].label}</button>`)
      .join("");

    $("colorFilters").innerHTML = `
      <button class="color-dot color-dot-all ${state.colorFilter === "all" ? "is-active" : ""}" data-color-filter="all" title="全部纸色"></button>
      ${Shared.COLORS.map((c) => `
        <button class="color-dot ${state.colorFilter === c.id ? "is-active" : ""}"
                data-color-filter="${c.id}" style="background:${c.dot};" title="筛选${c.label}便签"></button>
      `).join("")}
    `;
  }

  function renderNotes() {
    const filtered = getFilteredItems();
    if (state.selectedIndex >= filtered.length) {
      state.selectedIndex = Math.max(0, filtered.length - 1);
    }
    $("countLabel").textContent = `共 ${filtered.length} 张便签`;

    if (!filtered.length) {
      $("notesGrid").innerHTML = `
        <div class="empty-state">
          ${Icons.sticky(28)}
          <div>${state.items.length ? "没有匹配的便签，试试更换筛选条件" : "剪贴板历史为空，复制内容后将自动生成多彩便签"}</div>
        </div>
      `;
      return;
    }

    $("notesGrid").innerHTML = filtered
      .map((item, idx) => Shared.renderNoteCard(item, idx, {
        settings: state.settings,
        selectedIndex: state.selectedIndex,
        openColorMenuId: state.openColorMenuId,
        imageCache: state.imageCache,
      }))
      .join("");

    lazyLoadImages(filtered);
  }

  function renderSettingsView() {
    $("toggleCloseOnCopy").classList.toggle("is-on", Boolean(state.settings.closeOnCopy));
    $("toggleClearIncludePinned").classList.toggle("is-on", Boolean(state.settings.clearIncludePinned));
    $("toggleAutoColor").classList.toggle("is-on", Boolean(state.settings.autoColor));

    const dirs = ["top", "right", "bottom", "left"];
    $("edgeDirGroup").innerHTML = dirs
      .map((d) => `<button class="edge-seg-btn ${state.settings.edgeDirection === d ? "is-active" : ""}" data-edge-dir="${d}">${Shared.EDGE_META[d].short}</button>`)
      .join("");

    const recBtn = $("btnRecordShortcut");
    const clrBtn = $("btnClearShortcut");
    recBtn.classList.toggle("is-recording", state.isRecordingShortcut);
    recBtn.classList.toggle("has-value", Boolean(state.edgeShortcut) && !state.isRecordingShortcut);

    if (state.isRecordingShortcut) {
      recBtn.textContent = "请按下组合键...";
    } else if (state.edgeShortcut) {
      recBtn.textContent = state.edgeShortcut;
    } else {
      recBtn.textContent = "未设置，点击录制";
    }
    clrBtn.classList.toggle("hidden", !state.edgeShortcut || state.isRecordingShortcut);
  }

  function switchSubView(next, fromEdge = false) {
    state.isRecordingShortcut = false;
    state.subView = next;
    if (next === "settings") {
      state.returnToEdgeAfterSettings = fromEdge;
      $("notesView").classList.add("hidden");
      $("settingsView").classList.remove("hidden");
      renderSettingsView();
    } else {
      $("settingsView").classList.add("hidden");
      $("notesView").classList.remove("hidden");
      renderNotes();
    }
    renderToolbarState();
  }

  async function pasteOrCopyItem(item) {
    const keepOpen = !state.settings.closeOnCopy || state.mainPinned;
    try {
      if (keepOpen) {
        await SDK.invoke("clipboardHistory.copy", { id: item.id });
        Shared.showToast(state.mainPinned ? "已复制（主界面已钉住）" : "已复制到剪贴板");
      } else {
        await SDK.invoke("clipboardHistory.paste", { id: item.id, keepOpen: false });
      }
    } catch (err) {
      Shared.showToast(`操作失败：${err.message}`);
    }
  }

  async function handleClearClipboard() {
    if (!state.items.length) {
      Shared.showToast("剪贴板已经是空的");
      return;
    }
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
      const includePinned = Boolean(state.settings.clearIncludePinned);
      const res = await SDK.invoke("clipboardHistory.clear", { includePinned });
      const removed = res && typeof res.removed === "number" ? res.removed : 0;
      await refreshHistory();
      if (removed === 0 && !includePinned && state.items.length > 0) {
        Shared.showToast(`当前仅有 ${state.items.length} 条置顶便签，未清空`);
      } else {
        Shared.showToast(includePinned ? "已清空全部剪贴板内容（含置顶）" : `已清空 ${removed} 条便签`);
      }
    } catch (err) {
      Shared.showToast(`清空失败：${err.message}`);
    }
  }

  async function openEdgeDrawer() {
    const spec = Shared.buildEdgeWindowSpec(state.settings.edgeDirection, false);
    try {
      await SDK.invoke("window.setLayout", spec);
      await SDK.invoke("window.open", spec);
    } catch (err) {
      Shared.showToast(`打开边缘界面失败：${err.message}`);
    }
  }

  function renderNewNoteColors() {
    $("newNoteColors").innerHTML = Shared.COLORS.map((c) => `
      <button class="color-dot ${state.newNoteColor === c.id ? "is-active" : ""}"
              data-new-color="${c.id}" style="background:${c.dot};" title="${c.label}"></button>
    `).join("");
  }

  // Event bindings
  $("typeFilters").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-type-filter]");
    if (!btn) return;
    state.typeFilter = btn.getAttribute("data-type-filter");
    state.selectedIndex = 0;
    renderFilters();
    renderNotes();
  });

  $("colorFilters").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-color-filter]");
    if (!btn) return;
    state.colorFilter = btn.getAttribute("data-color-filter");
    state.selectedIndex = 0;
    renderFilters();
    renderNotes();
  });

  $("notesGrid").addEventListener("click", async (e) => {
    const act = e.target.closest("[data-action]");
    if (act) {
      e.stopPropagation();
      const action = act.getAttribute("data-action");
      const id = act.getAttribute("data-id");
      const item = state.items.find((x) => x.id === id);
      if (!item) return;

      if (action === "color-menu") {
        state.openColorMenuId = state.openColorMenuId === id ? null : id;
        renderNotes();
      } else if (action === "set-color") {
        const key = item.contentHash || item.id;
        state.settings.colorMap[key] = act.getAttribute("data-color");
        state.openColorMenuId = null;
        await Shared.saveSettings(state.settings);
        renderNotes();
      } else if (action === "pin") {
        await SDK.invoke("clipboardHistory.pin", { id, pinned: !item.pinned });
        await refreshHistory();
      } else if (action === "delete") {
        await SDK.invoke("clipboardHistory.delete", { id });
        await refreshHistory();
      }
      return;
    }
    if (e.target.closest("[data-stop-prop='true']")) return;
    const card = e.target.closest("[data-note-id]");
    if (!card) return;
    const id = card.getAttribute("data-note-id");
    state.selectedIndex = Number(card.getAttribute("data-note-index"));
    state.openColorMenuId = null;
    const item = state.items.find((x) => x.id === id);
    if (item) await pasteOrCopyItem(item);
    renderNotes();
  });

  $("btnPinMain").addEventListener("click", async () => {
    state.mainPinned = !state.mainPinned;
    try {
      await SDK.invoke("window.setPinned", { target: "main", pinned: state.mainPinned });
      Shared.showToast(state.mainPinned ? "已钉住主界面" : "已取消钉住主界面");
    } catch (_) {}
    renderToolbarState();
  });

  $("btnOpenEdge").addEventListener("click", openEdgeDrawer);
  $("btnClearMain").addEventListener("click", handleClearClipboard);

  $("btnOpenSettings").addEventListener("click", () => {
    switchSubView(state.subView === "settings" ? "notes" : "settings", false);
  });

  $("btnBackFromSettings").addEventListener("click", async () => {
    const shouldReturnEdge = state.returnToEdgeAfterSettings;
    state.returnToEdgeAfterSettings = false;
    switchSubView("notes", false);
    if (shouldReturnEdge) {
      await openEdgeDrawer();
    }
  });

  // Settings toggles
  $("toggleCloseOnCopy").addEventListener("click", async () => {
    state.settings.closeOnCopy = !state.settings.closeOnCopy;
    await Shared.saveSettings(state.settings);
    renderSettingsView();
  });

  $("toggleClearIncludePinned").addEventListener("click", async () => {
    state.settings.clearIncludePinned = !state.settings.clearIncludePinned;
    await Shared.saveSettings(state.settings);
    renderSettingsView();
  });

  $("toggleAutoColor").addEventListener("click", async () => {
    state.settings.autoColor = !state.settings.autoColor;
    await Shared.saveSettings(state.settings);
    renderSettingsView();
  });

  $("edgeDirGroup").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-edge-dir]");
    if (!btn) return;
    state.settings.edgeDirection = btn.getAttribute("data-edge-dir");
    await Shared.saveSettings(state.settings);
    try {
      await SDK.invoke("window.setLayout", Shared.buildEdgeWindowSpec(state.settings.edgeDirection, false));
    } catch (_) {}
    renderSettingsView();
    Shared.showToast(`独立界面呼出方向已设为：${Shared.EDGE_META[state.settings.edgeDirection].short}`);
  });

  $("btnRecordShortcut").addEventListener("click", () => {
    state.isRecordingShortcut = !state.isRecordingShortcut;
    renderSettingsView();
  });

  $("btnClearShortcut").addEventListener("click", async () => {
    try {
      await SDK.invoke("shortcuts.unbind", { featureCode: Shared.FEATURE_CODE, openMode: "window" });
      state.edgeShortcut = "";
      state.isRecordingShortcut = false;
      renderSettingsView();
      renderToolbarState();
      Shared.showToast("已清除独立界面呼出快捷键");
    } catch (err) {
      Shared.showToast(`清除快捷键失败：${err.message}`);
    }
  });

  // New sticky note modal
  $("btnNewSticky").addEventListener("click", () => {
    state.newNoteColor = "yellow";
    $("newNoteInput").value = "";
    renderNewNoteColors();
    $("newNoteModal").classList.remove("hidden");
    setTimeout(() => $("newNoteInput").focus(), 40);
  });
  function closeNewNote() { $("newNoteModal").classList.add("hidden"); }
  $("btnCloseNewNote").addEventListener("click", closeNewNote);
  $("btnCancelNewNote").addEventListener("click", closeNewNote);
  $("newNoteColors").addEventListener("click", (e) => {
    const dot = e.target.closest("[data-new-color]");
    if (!dot) return;
    state.newNoteColor = dot.getAttribute("data-new-color");
    renderNewNoteColors();
  });
  $("btnSaveNewNote").addEventListener("click", async () => {
    const text = $("newNoteInput").value.trim();
    if (!text) return;
    try {
      await SDK.invoke("clipboard.write", { text });
      closeNewNote();
      setTimeout(async () => {
        await refreshHistory();
        if (state.items[0]) {
          const key = state.items[0].contentHash || state.items[0].id;
          state.settings.colorMap[key] = state.newNoteColor;
          await Shared.saveSettings(state.settings);
          renderNotes();
        }
      }, 280);
      Shared.showToast("已写入剪贴板并生成便签");
    } catch (err) {
      Shared.showToast(`写入失败：${err.message}`);
    }
  });

  // Keyboard navigation & shortcut recorder
  window.addEventListener("keydown", async (e) => {
    if (state.isRecordingShortcut) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        state.isRecordingShortcut = false;
        renderSettingsView();
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        try {
          await SDK.invoke("shortcuts.unbind", { featureCode: Shared.FEATURE_CODE, openMode: "window" });
          state.edgeShortcut = "";
        } catch (_) {}
        state.isRecordingShortcut = false;
        renderSettingsView();
        renderToolbarState();
        Shared.showToast("已清除独立界面呼出快捷键");
        return;
      }
      const combo = Shared.formatShortcutFromEvent(e);
      if (!combo) return;
      if (!e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        Shared.showToast("请使用包含 Ctrl / Alt / Shift 的组合键");
        return;
      }
      try {
        await SDK.invoke("window.setLayout", Shared.buildEdgeWindowSpec(state.settings.edgeDirection, false));
        await SDK.invoke("shortcuts.bind", {
          hotkey: combo,
          featureCode: Shared.FEATURE_CODE,
          openMode: "window",
        });
        state.edgeShortcut = combo;
        state.isRecordingShortcut = false;
        renderSettingsView();
        renderToolbarState();
        Shared.showToast(`独立界面快捷键已设为：${combo}`);
      } catch (err) {
        state.isRecordingShortcut = false;
        renderSettingsView();
        Shared.showToast(`快捷键绑定失败：${err.message}`);
      }
      return;
    }

    if (!$("newNoteModal").classList.contains("hidden")) {
      if (e.key === "Escape") closeNewNote();
      return;
    }

    if (e.key === "Escape") {
      if (state.openColorMenuId) {
        state.openColorMenuId = null;
        renderNotes();
        return;
      }
      if (state.subView === "settings") {
        $("btnBackFromSettings").click();
        return;
      }
      SDK.escape();
      return;
    }

    if (state.subView !== "notes") return;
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

  // Lukit Host Events
  SDK.onInput((val) => {
    state.query = val || "";
    if (state.query && state.subView === "settings") {
      switchSubView("notes", false);
    }
    state.selectedIndex = 0;
    renderNotes();
  });

  SDK.onRoute(({ route, params }) => {
    if (route === "settings") {
      switchSubView("settings", Boolean(params && params.from === "edge"));
    } else {
      switchSubView("notes", false);
      refreshHistory();
    }
  });

  // Bootstrap
  async function init() {
    hydrateStaticIcons();
    await SDK.initTheme();
    state.settings = await Shared.loadSettings();
    state.edgeShortcut = await Shared.getEdgeShortcut();
    try {
      const p = await SDK.invoke("window.getPinned", { target: "main" });
      state.mainPinned = Boolean(p && p.pinned);
    } catch (_) {}
    renderFilters();
    renderToolbarState();
    await refreshHistory();
    setInterval(() => {
      if (!document.hidden && state.subView === "notes") refreshHistory();
    }, 3000);
  }

  init();
})();
