/**
 * Essential-asset loader.
 *
 * Progress is driven only by real readiness steps:
 * - tracked DOM images (logo and wordmark)
 * - deduplicated Three.js ring texture loads
 * - explicit setup tasks registered by main.js
 *
 * Failed assets are counted as settled so the loader can never hang.
 *
 * The loader also has a configurable minimum visible duration measured from
 * the moment this module sees the loader. Real progress is never faked: the
 * loader simply waits for both the tracked assets and the minimum duration.
 */
(function () {
  "use strict";

  // Configurable: minimum time the loader stays visible (milliseconds).
  const config = { minVisibleDuration: 2000 };

  const root = document.getElementById("site-loader");
  const bar = root ? root.querySelector("[data-loader-bar]") : null;
  const percentEl = root ? root.querySelector("[data-loader-percent]") : null;
  const statusEl = root ? root.querySelector("[data-loader-status]") : null;
  const progressEl = root ? root.querySelector("[data-loader-progress]") : null;
  const ANIMATIONS = window.__domAnimations || null;

  const tasks = new Set();
  const tracked = new Map();
  const readyCallbacks = [];

  let total = 0;
  let loaded = 0;
  let failed = 0;
  let started = false;
  let completed = false;
  let readyFired = false;

  const now = () => (typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now());
  // Set inline immediately after the loader markup, so the minimum duration is
  // measured from when the loader first becomes visible, not after CDN scripts.
  const loaderShownAt = Number(window.__loaderShownAt) || now();
  let minimumDurationMet = false;
  let minimumDurationTimer = null;

  function warn(message) {
    if (window.console && typeof console.warn === "function") {
      console.warn(message);
    }
  }

  function update() {
    const percent = total === 0 ? 100 : Math.round((loaded / total) * 100);
    const safePercent = Math.max(0, Math.min(100, percent));

    if (percentEl) percentEl.textContent = `${safePercent}%`;
    if (ANIMATIONS) ANIMATIONS.setLoaderProgress(bar, safePercent / 100);
    else if (bar) bar.style.transform = `scaleX(${safePercent / 100})`;
    if (progressEl) {
      progressEl.setAttribute("aria-valuenow", String(safePercent));
      progressEl.setAttribute("aria-valuetext", `${safePercent}% loaded`);
    }
  }

  function hide() {
    if (readyFired) return;
    readyFired = true;

    if (root) root.hidden = true;
    document.body.classList.remove("is-loading");
    document.body.classList.add("is-loaded");
    document.body.setAttribute("aria-busy", "false");

    readyCallbacks.splice(0).forEach((callback) => {
      try {
        callback();
      } catch (error) {
        warn("[loader] Ready callback failed");
      }
    });
  }

  function complete() {
    if (completed || !started) return;
    completed = true;

    if (statusEl) statusEl.textContent = "Ready";

    // Start the DOM entrance at the loader's fade, while the ring intro still
    // waits for the loader-ready callback. The short timeline settles first.
    if (ANIMATIONS && typeof ANIMATIONS.playHomeIntro === "function") {
      ANIMATIONS.playHomeIntro();
    }

    if (!root) {
      hide();
      return;
    }

    root.setAttribute("aria-busy", "false");
    root.setAttribute("aria-hidden", "true");
    root.classList.add("is-complete");

    if (ANIMATIONS) {
      ANIMATIONS.fadeLoader(root, hide);
      return;
    }

    // CSS-only fallback (animations module unavailable).
    const style = window.getComputedStyle(root);
    const hasTransition = parseFloat(style.transitionDuration || "0s") > 0;

    if (!hasTransition) {
      hide();
      return;
    }

    let hidden = false;
    const onEnd = (event) => {
      if (event.target !== root || event.propertyName !== "opacity") return;
      root.removeEventListener("transitionend", onEnd);
      hidden = true;
      hide();
    };
    root.addEventListener("transitionend", onEnd);

    // If the loader completed before its initial state was painted, the browser
    // may skip the transition entirely. One frame check handles that case.
    window.requestAnimationFrame(() => {
      if (hidden) return;
      const opacity = parseFloat(window.getComputedStyle(root).opacity || "1");
      if (opacity === 0) {
        root.removeEventListener("transitionend", onEnd);
        hidden = true;
        hide();
      }
    });
  }

  function startMinimumDurationTimer() {
    if (minimumDurationTimer !== null || minimumDurationMet) return;

    const elapsed = now() - loaderShownAt;
    const remaining = Math.max(0, config.minVisibleDuration - elapsed);

    if (remaining === 0) {
      minimumDurationMet = true;
      maybeFinish();
      return;
    }

    minimumDurationTimer = window.setTimeout(() => {
      minimumDurationTimer = null;
      minimumDurationMet = true;
      maybeFinish();
    }, remaining);
  }

  function maybeFinish() {
    if (started && tasks.size === 0 && minimumDurationMet) complete();
  }

  function addTask(id) {
    if (!id || completed || tasks.has(id)) return false;
    tasks.add(id);
    total += 1;
    if (started) update();
    return true;
  }

  function finishTask(id, didFail) {
    if (!id || !tasks.delete(id)) return false;

    loaded += 1;
    if (didFail) {
      failed += 1;
      warn(`[loader] Asset failed: ${id}`);
    }

    if (started) {
      update();
      maybeFinish();
    }
    return true;
  }

  function begin() {
    if (started) return;
    started = true;
    update();
    maybeFinish();
  }

  function onReady(callback) {
    if (typeof callback !== "function") return;
    if (readyFired) callback();
    else readyCallbacks.push(callback);
  }

  function trackImageElement(img, id) {
    if (!img || !id) return Promise.resolve(false);
    if (tracked.has(id)) return tracked.get(id);

    addTask(id);

    const promise = new Promise((resolve) => {
      let settled = false;

      const cleanup = () => {
        img.removeEventListener("load", onLoad);
        img.removeEventListener("error", onError);
      };

      const finish = (ok) => {
        if (settled) return;
        settled = true;
        cleanup();
        finishTask(id, !ok);
        resolve(ok);
      };

      const onLoad = () => {
        if (typeof img.decode !== "function") {
          finish(true);
          return;
        }
        img.decode().then(
          () => finish(true),
          () => finish(true)
        );
      };

      const onError = () => finish(false);

      if (img.complete) {
        if (img.naturalWidth > 0) onLoad();
        else onError();
        return;
      }

      img.addEventListener("load", onLoad);
      img.addEventListener("error", onError);
    });

    tracked.set(id, promise);
    return promise;
  }

  function loadTexture(url, id, onLoad) {
    if (!url || !id) return Promise.resolve(null);
    if (tracked.has(id)) return tracked.get(id);

    addTask(id);

    const promise = new Promise((resolve) => {
      if (typeof THREE === "undefined") {
        finishTask(id, true);
        resolve(null);
        return;
      }

      let loader;
      try {
        loader = new THREE.TextureLoader();
        loader.setCrossOrigin("anonymous");
      } catch (error) {
        finishTask(id, true);
        resolve(null);
        return;
      }

      loader.load(
        url,
        (texture) => {
          let ok = true;
          try {
            if (typeof onLoad === "function") onLoad(texture);
          } catch (error) {
            ok = false;
            warn(`[loader] Texture setup failed: ${id}`);
          }
          finishTask(id, !ok);
          resolve(ok ? texture : null);
        },
        undefined,
        () => {
          finishTask(id, true);
          resolve(null);
        }
      );
    });

    tracked.set(id, promise);
    return promise;
  }

  // Essential homepage DOM images. Ring textures are registered by main.js.
  trackImageElement(document.querySelector(".site-brand__logo"), "image:logo");
  trackImageElement(document.querySelector(".wordmark"), "image:wordmark");
  startMinimumDurationTimer();

  // Safety net: main.js normally calls begin() sooner, after it registers the ring tasks.
  window.addEventListener("load", begin, { once: true });

  window.__siteLoader = {
    begin,
    onReady,
    addTask,
    finishTask,
    trackImageElement,
    loadTexture,
    get minVisibleDuration() {
      return config.minVisibleDuration;
    },
    get failureCount() {
      return failed;
    }
  };
})();
