/**
 * Reusable DOM animation utilities (GSAP-first).
 *
 * - GSAP is used for DOM motion only; Three.js objects are never touched here.
 * - When GSAP is available, html.gsap-ready disables the matching CSS
 *   transitions so CSS and GSAP never animate the same properties.
 * - If GSAP/CDN is unavailable, every helper falls back to inline styles and
 *   the original CSS transitions remain in charge.
 */
(function () {
  "use strict";

  const gsap = window.gsap || null;
  const hasGsap = !!gsap;
  const reducedQuery = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = !!(reducedQuery && reducedQuery.matches);

  if (reducedQuery && typeof reducedQuery.addEventListener === "function") {
    reducedQuery.addEventListener("change", (event) => {
      reduced = !!event.matches;
      if (reduced) clearHomeIntro();
    });
  } else if (reducedQuery && typeof reducedQuery.addListener === "function") {
    reducedQuery.addListener((event) => {
      reduced = !!event.matches;
      if (reduced) clearHomeIntro();
    });
  }

  if (hasGsap) document.documentElement.classList.add("gsap-ready");

  const overlayVisibilityTweens = new WeakMap();
  const overlayRevealTimelines = new WeakMap();
  const overlayRevealTargets = new WeakMap();
  let homeIntroTimeline = null;
  let homeIntroTargets = [];

  function asArray(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.filter(Boolean);
    if (value.length != null && typeof value !== "string") return Array.from(value).filter(Boolean);
    return [value];
  }

  function setInstantOpacity(el, visible) {
    if (!el) return;
    el.style.opacity = visible ? "1" : "0";
    el.style.visibility = visible ? "visible" : "hidden";
  }

  /* ------------------------------- Homepage ------------------------------ */

  function clearHomeIntro() {
    if (homeIntroTimeline) {
      homeIntroTimeline.kill();
      homeIntroTimeline = null;
    }

    if (homeIntroTargets.length) {
      if (hasGsap) {
        gsap.set(homeIntroTargets, { clearProps: "opacity,transform" });
      } else {
        homeIntroTargets.forEach((el) => {
          el.style.opacity = "";
          el.style.transform = "";
        });
      }
      homeIntroTargets = [];
    }
  }

  function playHomeIntro() {
    // No-GSAP and reduced-motion paths keep the DOM exactly as CSS defines it.
    if (!hasGsap || reduced) return;
    clearHomeIntro();

    const logo = asArray(document.querySelectorAll(".site-brand__logo"));
    const wordmark = asArray(document.querySelectorAll(".wordmark"));
    const navItems = asArray(document.querySelectorAll(".site-nav__links a"));
    const targets = logo.concat(wordmark, navItems);
    if (!targets.length) return;
    homeIntroTargets = targets;

    // This shares the asset-ready callback with the Three.js ring intro, so the
    // whole homepage enters as one sequence. Only opacity and transforms are
    // animated; CSS hover/active styling is never overwritten.
    const timeline = gsap.timeline({
      defaults: { ease: "power3.out" },
      onComplete: clearHomeIntro
    });
    homeIntroTimeline = timeline;

    if (logo.length) {
      timeline.fromTo(
        logo,
        { opacity: 0, x: -4, y: -8 },
        { opacity: 1, x: 0, y: 0, duration: 0.36, clearProps: "opacity,transform" },
        0
      );
    }

    if (navItems.length) {
      timeline.fromTo(
        navItems,
        { opacity: 0, x: 6, y: -5 },
        { opacity: 1, x: 0, y: 0, duration: 0.34, stagger: 0.04, clearProps: "opacity,transform" },
        0.02
      );
    }

    if (wordmark.length) {
      timeline.fromTo(
        wordmark,
        { opacity: 0, y: 9, scale: 0.985 },
        { opacity: 1, y: 0, scale: 1, duration: 0.42, clearProps: "opacity,transform" },
        0
      );
    }
  }

  /* ------------------------------- Overlay ------------------------------- */

  function setOverlayVisibility(el, visible) {
    if (!el) return;

    if (!hasGsap) {
      setInstantOpacity(el, visible);
      return;
    }

    gsap.killTweensOf(el);
    overlayVisibilityTweens.delete(el);

    const current = Number(gsap.getProperty(el, "opacity"));
    const target = visible ? 1 : 0;
    if (Math.abs(current - target) < 0.01) {
      gsap.set(el, { autoAlpha: target });
      return;
    }

    if (reduced) {
      gsap.set(el, { autoAlpha: target });
      return;
    }

    const tween = visible
      ? gsap.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.32, ease: "power2.out", overwrite: true })
      : gsap.to(el, { autoAlpha: 0, duration: 0.26, ease: "power2.in", overwrite: true,
          onComplete: () => { gsap.set(el, { autoAlpha: 0 }); overlayVisibilityTweens.delete(el); } });

    if (visible) overlayVisibilityTweens.set(el, tween);
  }

  function clearOverlayReveal(el) {
    if (!el) return;

    const timeline = overlayRevealTimelines.get(el);
    if (timeline) {
      timeline.kill();
      overlayRevealTimelines.delete(el);
    }

    const targets = overlayRevealTargets.get(el) || [];
    if (targets.length) {
      if (hasGsap) {
        gsap.killTweensOf(targets);
        gsap.set(targets, { clearProps: "opacity,transform" });
      } else {
        targets.forEach((target) => {
          target.style.opacity = "";
          target.style.transform = "";
        });
      }
      overlayRevealTargets.delete(el);
    }
  }

  function playOverlayReveal(el, targets) {
    if (!el) return;
    clearOverlayReveal(el);

    const items = asArray(targets);
    if (!items.length) return;
    overlayRevealTargets.set(el, items);

    if (!hasGsap || reduced) {
      if (hasGsap) gsap.set(items, { opacity: 1, y: 0, clearProps: "transform" });
      else items.forEach((item) => { item.style.opacity = "1"; item.style.transform = ""; });
      return;
    }

    const timeline = gsap.timeline({
      defaults: { duration: 0.46, ease: "power3.out" },
      onComplete: () => { overlayRevealTimelines.delete(el); }
    });
    timeline.fromTo(
      items,
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, stagger: 0.045, clearProps: "transform" }
    );
    overlayRevealTimelines.set(el, timeline);
  }

  window.__domAnimations = {
    hasGsap,
    reducedMotion: () => reduced,
    playHomeIntro,
    clearHomeIntro,
    setOverlayVisibility,
    playOverlayReveal,
    clearOverlayReveal
  };
})();
