/* Lukit Clipboard Plugin Bridge built on official @taolito/lukit-plugin-sdk v0.2.0 (Protocol v2)
 * Delegates all IPC, enter, route, input, theme, lifecycle, pinned, clipboard, and escape events
 * to window.LukitSDK.createClient while keeping DOM theme attributes synchronized.
 */
(function () {
  if (!window.LukitSDK || typeof window.LukitSDK.createClient !== "function") {
    throw new Error("@taolito/lukit-plugin-sdk (lukit-sdk.js) must be loaded before sdk.js");
  }

  const client = window.LukitSDK.createClient({
    defaultTimeoutMs: 12000,
    bindEscapeKey: false,
  });

  const ctx = client.getWindowContext();
  const isStandalone = Boolean(ctx && ctx.standalone);
  const isInIframe = !isStandalone && window.parent && window.parent !== window;

  const themeListeners = new Set();
  const lifecycleListeners = new Set();
  const pinnedListeners = new Set();
  const clipboardChangedListeners = new Set();

  function applyThemePayload(msg) {
    if (!msg || typeof msg !== "object") return;
    const raw = msg.resolvedTheme || msg.theme || "dark";
    const resolved = raw === "light" ? "light" : raw === "dark" ? "dark" : (
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    );
    const material = msg.material === "acrylic" ? "acrylic" : "mica";
    document.documentElement.setAttribute("data-resolved-theme", resolved);
    document.documentElement.setAttribute("data-material", material);
    themeListeners.forEach((cb) => cb({ resolvedTheme: resolved, material }));
  }

  client.onEnter((ev) => {
    if (ev && ev.theme) {
      applyThemePayload(ev.theme);
    }
  });

  client.onThemeChange((theme) => {
    applyThemePayload(theme);
  });

  client.onLifecycle((ev) => {
    const payload = {
      state: ev && ev.state === "hidden" ? "hidden" : "shown",
      reason: ev && typeof ev.reason === "string" ? ev.reason : "",
      pinned: ev && typeof ev.pinned === "boolean" ? ev.pinned : undefined,
    };
    lifecycleListeners.forEach((cb) => cb(payload));
  });

  client.onPinnedChange((ev) => {
    const pinned = Boolean(ev && ev.pinned);
    pinnedListeners.forEach((cb) => cb({ pinned }));
  });

  client.onClipboardChange((ev) => {
    const payload = {
      id: (ev && ev.id) || null,
      kind: (ev && ev.kind) || null,
      updatedAt: ev && typeof ev.updatedAt === "number" ? ev.updatedAt : Date.now(),
    };
    clipboardChangedListeners.forEach((cb) => cb(payload));
  });

  async function initTheme() {
    if (window.__LUKIT_THEME__) {
      applyThemePayload(window.__LUKIT_THEME__);
    }
    try {
      const info = await client.theme.get();
      if (info) applyThemePayload(info);
    } catch (_) {}
  }

  window.LukitBridge = {
    client,
    isStandalone,
    isInIframe,
    context: isStandalone ? ctx : null,
    invoke(action, payload = {}, timeoutMs) {
      return client.invoke(action, payload, timeoutMs);
    },
    escape() {
      return client.escape();
    },
    initTheme,
    onEnter(cb) {
      return client.onEnter(cb);
    },
    onInput(cb) {
      return client.onInput((value, meta) => cb(value, meta));
    },
    onTheme(cb) {
      themeListeners.add(cb);
      return () => themeListeners.delete(cb);
    },
    onRoute(cb) {
      return client.onRouteChange((ev) => {
        cb({
          route: ev.route || null,
          params: ev.params || null,
          pageId: ev.pageId || null,
          seq: ev.seq,
        });
      });
    },
    onLifecycle(cb) {
      lifecycleListeners.add(cb);
      return () => lifecycleListeners.delete(cb);
    },
    onPinnedChanged(cb) {
      pinnedListeners.add(cb);
      return () => pinnedListeners.delete(cb);
    },
    onClipboardChanged(cb) {
      clipboardChangedListeners.add(cb);
      return () => clipboardChangedListeners.delete(cb);
    },
  };
})();
