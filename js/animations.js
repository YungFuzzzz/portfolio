/**
 * DOM animation utilities for the homepage introduction and page reveals.
 * Three.js objects are managed separately.
 */
(function () {
  "use strict";

  const gsap = window.gsap || null;
  const hasGsap = !!gsap;
  const reducedQuery = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = !!(reducedQuery && reducedQuery.matches);

  function onReducedChange(event) {
    reduced = !!event.matches;
    document.documentElement.classList.toggle("reduced-motion", reduced);
    if (reduced) clearHomeIntro();
  }
  reducedQuery?.addEventListener?.("change", onReducedChange);

  if (hasGsap) document.documentElement.classList.add("gsap-ready");
  document.documentElement.classList.toggle("reduced-motion", reduced);

  const overlayRevealTimelines = new WeakMap();
  const overlayRevealTargets = new WeakMap();

  let homeIntroTimeline = null;
  let homeIntroTargets = [];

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

    const logo = Array.from(document.querySelectorAll(".site-brand__logo"));
    const wordmark = Array.from(document.querySelectorAll(".wordmark"));
    const navItems = Array.from(document.querySelectorAll(".site-nav__links a"));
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

  /* ---------------------------- View reveal state -------------------------- */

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

  window.__domAnimations = {
    hasGsap,
    reducedMotion: () => reduced,
    playHomeIntro,
    clearHomeIntro,
    clearOverlayReveal
  };
})();
