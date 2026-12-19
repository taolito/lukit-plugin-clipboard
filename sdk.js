/* Unified Lukit Plugin IPC Bridge (compatible with Lukit bc251a2+)
 * Supports both Main Window iframe (postMessage) and Standalone Custom Window (__lukitNativeInvoke + __lukitDispatchHostMessage)
 */
(function () {
  const isStandalone = Boolean(window.__LUKIT_STANDALONE__);
  const isInIframe = !isStandalone && window.parent && window.parent !== window;

  let reqSeq = 1;
  const pending = new Map();
  const inputListeners = new Set();
  const themeListeners = new Set();
  const routeListeners = new Set();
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

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;

    if (data.type === "lukit:response" && pending.has(data.reqId)) {
      const { resolve, reject } = pending.get(data.reqId);
      pending.delete(data.reqId);
      if (data.ok) resolve(data.data);
      else reject(new Error(data.error || "Lukit plugin invoke failed"));
      return;
    }

    if (data.type === "lukit:input") {
      const val = typeof data.value === "string" ? data.value : "";
      inputListeners.forEach((cb) => cb(val));
      return;
    }

    if (data.type === "lukit:theme") {
      applyThemePayload(data);
      return;
    }

    if (data.type === "lukit:route") {
      routeListeners.forEach((cb) => cb({ route: data.route || null, params: data.params || null }));
      return;
    }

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

  function invoke(action, payload = {}) {
    if (isStandalone && typeof window.__lukitNativeInvoke === "function") {
      return window.__lukitNativeInvoke(action, payload);
    }
    if (isInIframe) {
      return new Promise((resolve, reject) => {
        const reqId = reqSeq++;
        pending.set(reqId, { resolve, reject });
        window.parent.postMessage({ type: "lukit:invoke", reqId, action, payload }, "*");
        setTimeout(() => {
          if (pending.has(reqId)) {
            pending.delete(reqId);
            reject(new Error(`Lukit IPC timeout: ${action}`));
          }
        }, 12000);
      });
    }
    return Promise.reject(new Error("Lukit host runtime not detected"));
  }

  function escape() {
    if (isInIframe) {
      window.parent.postMessage({ type: "lukit:escape" }, "*");
    } else if (isStandalone) {
      invoke("window.close", { label: window.__LUKIT_STANDALONE__?.label }).catch(() => {});
    }
  }

  async function initTheme() {
    if (window.__LUKIT_THEME__) {
      applyThemePayload(window.__LUKIT_THEME__);
    }
    try {
      const info = await invoke("theme.get", {});
      if (info) applyThemePayload(info);
    } catch (_) {}
  }

  window.LukitSDK = {
    isStandalone,
    isInIframe,
    context: window.__LUKIT_STANDALONE__ || null,
    invoke,
    escape,
    initTheme,
    onInput(cb) { inputListeners.add(cb); },
    onTheme(cb) { themeListeners.add(cb); },
    onRoute(cb) { routeListeners.add(cb); },
    onLifecycle(cb) { lifecycleListeners.add(cb); },
    onPinnedChanged(cb) { pinnedListeners.add(cb); },
    onClipboardChanged(cb) { clipboardChangedListeners.add(cb); },
  };
})();
