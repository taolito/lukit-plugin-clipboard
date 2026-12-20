/* Lukit Clipboard Plugin Bridge built on official @taolito/lukit-plugin-sdk (lukit-sdk.js)
 * Delegates core IPC, route, input, theme, and escape transport to window.LukitSDK.createClient,
 * while syncing DOM theme attributes and listening to clipboard-specific host push events.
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

  client.onThemeChange((theme) => {
    applyThemePayload(theme);
  });

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;

    if (data.type === "lukit:lifecycle") {
      const payload = {
        state: data.state === "hidden" ? "hidden" : "shown",
        reason: typeof data.reason === "string" ? data.reason : "",
        pinned: typeof data.pinned === "boolean" ? data.pinned : undefined,
      };
      lifecycleListeners.forEach((cb) => cb(payload));
      return;
    }

    if (data.type === "lukit:pinned-changed") {
      const pinned = Boolean(data.pinned);
      pinnedListeners.forEach((cb) => cb({ pinned }));
      return;
    }

    if (data.type === "lukit:clipboard-changed") {
      const payload = {
        id: data.id || null,
        kind: data.kind || null,
        updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : Date.now(),
      };
      clipboardChangedListeners.forEach((cb) => cb(payload));
    }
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
    onInput(cb) {
      return client.onInput(cb);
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
