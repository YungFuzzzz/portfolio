/**
 * Essential homepage asset readiness.
 *
 * There is no visible loading screen: the Three.js ring entrance is the
 * homepage's visual ready signal. This module only tracks real readiness
 * steps and fires callbacks once they settle:
 * - tracked DOM images (logo and wordmark)
 * - deduplicated Three.js ring texture loads
 * - explicit setup tasks registered by main.js
 *
 * Failed assets are counted as settled so the entrance can never hang.
 */
(function () {
  "use strict";

  const ANIMATIONS = window.__domAnimations || null;

  const tasks = new Set();
  const tracked = new Map();
  const readyCallbacks = [];

  let failed = 0;
  let started = false;
  let completed = false;
  let readyFired = false;

  function warn(message) {
    if (window.console && typeof console.warn === "function") {
      console.warn(message);
    }
  }

  function revealHome() {
    if (readyFired) return;
    readyFired = true;

    document.body.classList.remove("is-loading");
    document.body.classList.add("is-loaded");
    document.body.setAttribute("aria-busy", "false");

    // DOM entrance and Three.js entrance share this same asset-ready moment.
    if (ANIMATIONS && typeof ANIMATIONS.playHomeIntro === "function") {
      ANIMATIONS.playHomeIntro();
    }

    readyCallbacks.splice(0).forEach((callback) => {
      try {
        callback();
      } catch (error) {
        warn("[assets] Ready callback failed");
      }
    });
  }

  function finish() {
    if (completed || !started) return;
    completed = true;
    revealHome();
  }

  function maybeFinish() {
    if (started && tasks.size === 0) finish();
  }

  function addTask(id) {
    if (!id || completed || tasks.has(id)) return false;
    tasks.add(id);
    return true;
  }

  function finishTask(id, didFail) {
    if (!id || !tasks.delete(id)) return false;

    if (didFail) {
      failed += 1;
      warn(`[assets] Asset failed: ${id}`);
    }

    maybeFinish();
    return true;
  }

  function begin() {
    if (started) return;
    started = true;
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

      const finishImage = (ok) => {
        if (settled) return;
        settled = true;
        cleanup();
        finishTask(id, !ok);
        resolve(ok);
      };

      const onLoad = () => {
        if (typeof img.decode !== "function") {
          finishImage(true);
          return;
        }
        img.decode().then(
          () => finishImage(true),
          () => finishImage(true)
        );
      };

      const onError = () => finishImage(false);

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
            warn(`[assets] Texture setup failed: ${id}`);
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

  // Safety net: main.js normally calls begin() sooner, after it registers the ring tasks.
  window.addEventListener("load", begin, { once: true });

  window.__siteLoader = {
    begin,
    onReady,
    addTask,
    finishTask,
    trackImageElement,
    loadTexture,
    get failureCount() {
      return failed;
    }
  };
})();
