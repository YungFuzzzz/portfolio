/**
 * Overlay navigation system.
 * - Uses project data derived from the existing Three.js ring (window.__ring.RING_IMAGES).
 * - Does NOT modify the Three.js scene.
 */
(function () {
  "use strict";

  // ---------- Project data (single source: ring images) ----------
  // Source of truth comes from the existing Three.js ring (exposed as window.__ring.RING_IMAGES).
  // This keeps the ring and the overlays connected to the same project/image collection.
  const RING_IMAGES = (window.__ring && Array.isArray(window.__ring.RING_IMAGES))
    ? window.__ring.RING_IMAGES
    : [];

  const META_BY_IMAGE = {
    "assets/img/3xl.webp": {
      title: "3XL",
      category: "Objects of Affection",
      year: "2024",
      description: "A study in scale and softness. An everyday object reimagined through proportion, material, and presence.",
    },
    "assets/img/stapler.webp": {
      title: "Stapler",
      category: "Objects of Affection",
      year: "2024",
      description: "A familiar desk tool, observed as a sculptural form. The project explores utility, rhythm, and quiet character.",
    },
    "assets/img/orsay.webp": {
      title: "d'Orsay",
      category: "Objects of Affection",
      year: "2024",
      description: "A silhouette-led exploration balancing elegance and restraint. Focused on line, negative space, and attitude.",
    },
    "assets/img/monday.webp": {
      title: "Monday",
      category: "Objects of Affection",
      year: "2024",
      description: "A visual note on beginnings. A simple composition that captures mood, texture, and the pace of a new week.",
    },
    "assets/img/10xl.webp": {
      title: "10XL",
      category: "Objects of Affection",
      year: "2025",
      description: "An extension of the scale series. Pushing volume and familiarity into a bold, graphic object portrait.",
    },
  };

  const PROJECTS = RING_IMAGES.map((image, index) => {
    const meta = META_BY_IMAGE[image] || {
      title: `Project ${index + 1}`,
      category: "Project",
      year: "2026",
      description: "Project description coming soon.",
    };
    const id = `project-${String(index + 1).padStart(2, "0")}`;
    return {
      id,
      index, // maps to ring segment index
      image,
      title: meta.title,
      category: meta.category,
      year: meta.year,
      description: meta.description,
      images: [image],
    };
  });

  function getProjectById(id) {
    return PROJECTS.find((p) => p.id === id) || null;
  }

  // ---------- DOM refs ----------
  const body = document.body;
  const navLinks = Array.from(document.querySelectorAll('.site-nav a[data-overlay]'));
  const homeLink = document.querySelector('[data-home]');
  const overlays = Array.from(document.querySelectorAll('.overlay'));
  const projectsGrid = document.getElementById('projects-grid');
  const projectDetail = document.getElementById('project-detail');
  const projectDetailContent = document.getElementById('project-detail-content');
  const brusselsTimeEl = document.getElementById('brussels-time');

  // ---------- State ----------
  // Stack of overlay names for context-aware closing (e.g. detail -> projects)
  let overlayStack = [];
  let lastActiveElement = null;
  let scrollY = 0;

  function isAnyOverlayOpen() {
    return overlayStack.length > 0;
  }

  function getActiveOverlayName() {
    return overlayStack.length ? overlayStack[overlayStack.length - 1] : null;
  }

  function getOverlayEl(name) {
    return document.querySelector(`.overlay[data-overlay="${name}"]`);
  }

  function lockScroll() {
    if (body.classList.contains('overlay-open')) return;
    scrollY = window.scrollY || window.pageYOffset || 0;
    body.style.top = `-${scrollY}px`;
    body.classList.add('overlay-open');
  }

  function unlockScroll() {
    if (!body.classList.contains('overlay-open')) return;
    body.classList.remove('overlay-open');
    const top = body.style.top;
    body.style.top = '';
    const y = top ? Math.abs(parseInt(top, 10)) || 0 : scrollY;
    window.scrollTo(0, y);
  }

  function showOverlay(name, options) {
    const opts = options || {};
    const el = getOverlayEl(name);
    if (!el) return;

    // If opening a "root" overlay (projects/about/contact), reset stack to it.
    // If opening project-detail, push on top of current (so it can return).
    if (name === 'project-detail') {
      // ensure base overlay is not duplicated; keep existing stack
      if (!overlayStack.includes('project-detail')) overlayStack.push('project-detail');
    } else {
      overlayStack = [name];
    }

    // Only the top overlay is visible; stack preserves return context.
    const activeName = getActiveOverlayName();
    overlays.forEach((o) => {
      const isActive = o.dataset.overlay === activeName;
      o.classList.toggle('is-active', isActive);
      o.setAttribute('aria-hidden', isActive ? 'false' : 'true');
    });

    // Keep nav visible and mark the active section (project detail keeps Projects active).
    const navName = activeName === 'project-detail'
      ? (overlayStack.includes('projects') ? 'projects' : null)
      : activeName;
    setActiveNav(navName);

    lockScroll();

    // focus close button for accessibility
    const focusTarget = el.querySelector('[data-overlay-close]') || el;
    if (focusTarget && typeof focusTarget.focus === 'function') {
      window.requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }));
    }

    // update hash (non-reloading)
    if (opts.updateHash !== false) {
      if (name === 'project-detail' && opts.projectId) {
        history.replaceState(null, '', `#project-${opts.projectId}`);
      } else if (name === 'projects') {
        history.replaceState(null, '', '#projects');
      } else if (name === 'about') {
        history.replaceState(null, '', '#about');
      } else if (name === 'contact') {
        history.replaceState(null, '', '#contact');
      }
    }
  }

  function closeOverlay(name, options) {
    const opts = options || {};
    if (!overlayStack.length) return;

    const top = getActiveOverlayName();
    const target = name || top;

    if (target === 'project-detail' && top === 'project-detail') {
      // return to previous context
      overlayStack.pop();
      const prev = getActiveOverlayName();
      overlays.forEach((o) => {
        const isActive = overlayStack.includes(o.dataset.overlay);
        o.classList.toggle('is-active', isActive);
        o.setAttribute('aria-hidden', isActive ? 'false' : 'true');
      });
      if (!prev) {
        setActiveNav(null);
        unlockScroll();
        restoreFocus();
        if (opts.updateHash !== false) history.replaceState(null, '', '#');
      } else {
        // restore focus to previous overlay close
        const prevEl = getOverlayEl(prev);
        const focusTarget = prevEl && prevEl.querySelector('[data-overlay-close]');
        if (focusTarget) focusTarget.focus({ preventScroll: true });
        const navName = prev === 'project-detail'
          ? (overlayStack.includes('projects') ? 'projects' : null)
          : prev;
        setActiveNav(navName);
        if (opts.updateHash !== false) {
          if (prev === 'projects') history.replaceState(null, '', '#projects');
          else if (prev === 'about') history.replaceState(null, '', '#about');
          else if (prev === 'contact') history.replaceState(null, '', '#contact');
          else history.replaceState(null, '', '#');
        }
      }
      return;
    }

    // closing a root overlay (or explicit close)
    overlayStack = [];
    overlays.forEach((o) => {
      o.classList.remove('is-active');
      o.setAttribute('aria-hidden', 'true');
    });
    setActiveNav(null);
    unlockScroll();
    restoreFocus();
    if (opts.updateHash !== false) history.replaceState(null, '', '#');
  }

  function restoreFocus() {
    if (lastActiveElement && typeof lastActiveElement.focus === 'function') {
      lastActiveElement.focus({ preventScroll: true });
      lastActiveElement = null;
    }
  }

  function setActiveNav(name) {
    navLinks.forEach((link) => {
      const isActive = !!name && link.dataset.overlay === name;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }
  function openRootOverlay(name) {
    lastActiveElement = document.activeElement;
    if (name === 'projects') renderProjectsGrid();
    showOverlay(name);
  }

  function openProjectDetail(projectId, source) {
    const project = getProjectById(projectId);
    if (!project) return;

    // If opened from homepage (ring) while no overlay is open, stack should return to homepage.
    // If opened from projects overlay, keep projects in stack underneath.
    lastActiveElement = document.activeElement;

    renderProjectDetail(project);

    const fromProjects = source === 'projects' || getActiveOverlayName() === 'projects';
    if (fromProjects) {
      // ensure projects is base
      overlayStack = ['projects'];
      showOverlay('project-detail', { projectId: project.id });
    } else {
      // open as standalone over homepage
      overlayStack = [];
      showOverlay('project-detail', { projectId: project.id });
    }
  }

  // ---------- Renderers ----------
  function renderProjectsGrid() {
    if (!projectsGrid) return;
    projectsGrid.innerHTML = '';

    PROJECTS.forEach((project) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'project-card';
      btn.dataset.projectId = project.id;
      btn.setAttribute('aria-label', `Open project: ${project.title}`);

      const media = document.createElement('div');
      media.className = 'project-card__media';

      const img = document.createElement('img');
      img.src = project.image;
      img.alt = project.title;
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);

      const meta = document.createElement('div');
      meta.className = 'project-card__meta';

      const title = document.createElement('p');
      title.className = 'project-card__title';
      title.textContent = project.title;

      const sub = document.createElement('p');
      sub.className = 'project-card__sub';
      sub.textContent = `${project.category} / ${project.year}`;

      meta.appendChild(title);
      meta.appendChild(sub);

      btn.appendChild(media);
      btn.appendChild(meta);

      btn.addEventListener('click', () => {
        openProjectDetail(project.id, 'projects');
      });

      projectsGrid.appendChild(btn);
    });
  }

  function renderProjectDetail(project) {
    if (!projectDetailContent) return;
    projectDetailContent.innerHTML = '';

    const layout = document.createElement('div');
    layout.className = 'project-detail__layout';

    const mediaCol = document.createElement('div');
    mediaCol.className = 'project-detail__media';

    const mainImg = document.createElement('img');
    mainImg.className = 'project-detail__image';
    mainImg.src = project.image;
    mainImg.alt = project.title;
    mainImg.decoding = 'async';
    mediaCol.appendChild(mainImg);

    // Additional images (if any beyond the main one)
    const extraImages = (project.images || []).filter((src, i) => !(i === 0 && src === project.image));
    if (extraImages.length) {
      const extras = document.createElement('div');
      extras.className = 'project-detail__extras';
      extraImages.forEach((src, i) => {
        const img = document.createElement('img');
        img.src = src;
        img.alt = `${project.title} image ${i + 2}`;
        img.loading = 'lazy';
        img.decoding = 'async';
        extras.appendChild(img);
      });
      mediaCol.appendChild(extras);
    }

    const infoCol = document.createElement('div');
    infoCol.className = 'project-detail__info';

    const eyebrow = document.createElement('p');
    eyebrow.className = 'project-detail__eyebrow';
    eyebrow.textContent = `${project.category} / ${project.year}`;

    const heading = document.createElement('h2');
    heading.className = 'project-detail__title';
    heading.textContent = project.title;

    const desc = document.createElement('p');
    desc.className = 'project-detail__description';
    desc.textContent = project.description;

    const backLink = document.createElement('button');
    backLink.type = 'button';
    backLink.className = 'overlay-text-link project-detail__back';
    backLink.textContent = 'Back to projects';
    backLink.addEventListener('click', () => {
      if (overlayStack.includes('projects')) {
        closeOverlay('project-detail');
      } else {
        // opened from ring: go to projects grid
        openRootOverlay('projects');
      }
    });

    infoCol.appendChild(eyebrow);
    infoCol.appendChild(heading);
    infoCol.appendChild(desc);
    infoCol.appendChild(backLink);

    layout.appendChild(mediaCol);
    layout.appendChild(infoCol);
    projectDetailContent.appendChild(layout);

    // update heading id reference for aria
    const titleEl = projectDetail.querySelector('#project-detail-title');
    if (titleEl) titleEl.textContent = project.title;
  }

  // ---------- Wire nav ----------
  navLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const name = link.dataset.overlay;
      if (!name) return;
      openRootOverlay(name);
    });
  });

  function closeAllOverlays() {
    if (!overlayStack.length) return;
    overlayStack = [];
    overlays.forEach((o) => {
      o.classList.remove('is-active');
      o.setAttribute('aria-hidden', 'true');
    });
    setActiveNav(null);
    unlockScroll();
    restoreFocus();
    history.replaceState(null, '', '#');
  }

  if (homeLink) {
    homeLink.addEventListener('click', (e) => {
      e.preventDefault();
      // Close any active overlay and return to the main homepage.
      if (isAnyOverlayOpen()) {
        closeAllOverlays();
      } else {
        setActiveNav(null);
        unlockScroll();
        history.replaceState(null, '', '#');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Close buttons
  overlays.forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      const closeTrigger = e.target.closest('[data-overlay-close]');
      if (closeTrigger) {
        e.preventDefault();
        closeOverlay(overlay.dataset.overlay);
        return;
      }

      // Click on backdrop (outside panel) closes
      if (e.target === overlay) {
        closeOverlay(overlay.dataset.overlay);
      }
    });
  });

  // ESC to close
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isAnyOverlayOpen()) {
      e.preventDefault();
      closeOverlay(getActiveOverlayName());
    }
  });

  // ---------- Ring click integration (no Three.js modification) ----------
  function setupRingClickIntegration() {
    const ring = window.__ring;
    if (!ring || !ring.renderer || !ring.renderer.domElement || !ring.camera || !Array.isArray(ring.segments)) {
      return false;
    }

    const canvas = ring.renderer.domElement;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    let downX = 0;
    let downY = 0;
    let moved = false;

    canvas.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
      moved = false;
    });

    canvas.addEventListener('pointermove', (e) => {
      if (Math.abs(e.clientX - downX) > 6 || Math.abs(e.clientY - downY) > 6) {
        moved = true;
      }
    });

    canvas.addEventListener('click', (e) => {
      // Ignore drags / if overlay already open
      if (moved) return;
      if (isAnyOverlayOpen()) return;

      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, ring.camera);

      // Raycast against base positions for consistency with hover logic
      const segments = ring.segments;
      const saved = new Array(segments.length);
      for (let i = 0; i < segments.length; i++) {
        const s = segments[i];
        saved[i] = { x: s.position.x, y: s.position.y, z: s.position.z, sx: s.scale.x, sy: s.scale.y, sz: s.scale.z };
        s.position.set(0, 0, 0);
        s.scale.set(1, 1, 1);
      }
      // Ensure matrices are up to date
      if (ring.scene) ring.scene.updateMatrixWorld(true);

      const hits = raycaster.intersectObjects(segments, false);

      for (let i = 0; i < segments.length; i++) {
        const s = segments[i];
        const p = saved[i];
        s.position.set(p.x, p.y, p.z);
        s.scale.set(p.sx, p.sy, p.sz);
      }
      if (ring.scene) ring.scene.updateMatrixWorld(true);

      if (hits.length > 0) {
        const hit = hits[0].object;
        const index = typeof hit.userData.index === 'number' ? hit.userData.index : -1;
        const project = PROJECTS.find((p) => p.index === index);
        if (project) {
          openProjectDetail(project.id, 'ring');
        }
      }
    });

    // Improve affordance
    canvas.style.cursor = canvas.style.cursor || 'default';
    return true;
  }

  // Try now, or retry shortly if ring not ready (defensive)
  if (!setupRingClickIntegration()) {
    window.addEventListener('load', () => {
      setupRingClickIntegration();
    });
  }

  // ---------- Brussels live clock (homepage meta) ----------
  function updateBrusselsTime() {
    if (!brusselsTimeEl) return;
    try {
      const now = new Date();
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Europe/Brussels',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).formatToParts(now);

      const hour = parts.find((p) => p.type === 'hour')?.value || '--';
      const minute = parts.find((p) => p.type === 'minute')?.value || '--';
      const dayPeriod = (parts.find((p) => p.type === 'dayPeriod')?.value || '').toUpperCase();
      brusselsTimeEl.textContent = `${hour}:${minute} ${dayPeriod}`.trim();
      brusselsTimeEl.dateTime = now.toISOString();
    } catch (e) {
      // Fallback: leave placeholder
    }
  }

  function startBrusselsClock() {
    if (!brusselsTimeEl) return;
    updateBrusselsTime();

    // Update every minute, aligned to the next minute boundary.
    const now = new Date();
    const msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds();
    window.setTimeout(() => {
      updateBrusselsTime();
      window.setInterval(updateBrusselsTime, 60000);
    }, Math.max(0, msUntilNextMinute));
  }

  // ---------- Hash routing (initial load / simple deep links) ----------
  function handleInitialHash() {
    const hash = (window.location.hash || '').replace('#', '').trim();
    if (!hash) return;
    if (hash === 'projects') { openRootOverlay('projects'); return; }
    if (hash === 'about') { openRootOverlay('about'); return; }
    if (hash === 'contact') { openRootOverlay('contact'); return; }
    if (hash.startsWith('project/')) {
      const id = hash.slice('project/'.length);
      const project = getProjectById(id);
      if (project) openProjectDetail(project.id, 'direct');
      return;
    }
    if (hash.startsWith('project-')) {
      // support "#project-project-01" or "#project-01"
      const id = hash.startsWith('project-project-') ? hash.replace('project-', '') : hash;
      const project = getProjectById(id);
      if (project) openProjectDetail(project.id, 'direct');
    }
  }

  // Run after DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      startBrusselsClock();
      handleInitialHash();
    });
  } else {
    startBrusselsClock();
    handleInitialHash();
  }

  // Expose for debugging (non-intrusive)
  window.__portfolio = { PROJECTS, openProjectDetail, openRootOverlay, closeOverlay };
})();
