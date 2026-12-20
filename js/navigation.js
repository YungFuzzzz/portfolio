/* Full-page portfolio navigation and project rendering. */
(function () {
  "use strict";

  // Project content is keyed by the ring image. The ring order also determines
  // which legacy segment alias is used when a repeated image is selected.
  const ringImages = (window.__ring && Array.isArray(window.__ring.RING_IMAGES))
    ? window.__ring.RING_IMAGES
    : (typeof RING_IMAGES !== 'undefined' && Array.isArray(RING_IMAGES) ? RING_IMAGES : []);
  const PROJECTS = window.PortfolioContent.buildProjects(ringImages);

  function getProjectById(id) {
    return window.PortfolioContent.findProjectById(PROJECTS, id);
  }

  // Page routing uses fragment URLs so direct links work on static hosting.
  const body = document.body;
  const hero = document.querySelector('.hero');
  const homeMeta = document.querySelector('.home-meta');
  const views = Array.from(document.querySelectorAll('[data-view]'));
  const navLinks = Array.from(document.querySelectorAll('.site-nav a[data-overlay]'));
  const projectDetailContent = document.getElementById('project-detail-content');
  const brusselsTimeEl = document.getElementById('brussels-time');
  const ANIMATIONS = window.__domAnimations || null;
  let currentRoute = { view: 'home' };
  let currentKey = null;
  const scrollPositions = new Map();
  let keySequence = 0;
  let scrollTimer;

  function projectHash(id) { return '#project/' + id; }
  function isPlainClick(event) {
    return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  }
  function readRoute() {
    const hash = location.hash.slice(1);
    if (hash === 'projects' || hash === 'about') return { view: hash };
    const match = hash.match(/^(?:project\/(project-\d+)|project-(project-\d+)|(?:project-)(\d+))$/);
    if (match) {
      const id = match[1] || match[2] || 'project-' + match[3];
      if (getProjectById(id)) return { view: 'project-detail', id };
    }
    return { view: 'home' };
  }
  function makeKey() { return Date.now().toString(36) + '-' + (++keySequence); }
  function rememberScroll() {
    if (!currentKey) return;
    scrollPositions.set(currentKey, window.scrollY);
  }
  function saveEntry() {
    rememberScroll();
    if (currentKey) history.replaceState({ ...history.state, portfolioKey: currentKey, scrollY: window.scrollY }, '', location.href);
  }
  function setActiveNav(view) {
    const active = view === 'project-detail'
      ? (history.state?.previousView === 'projects' ? 'projects' : null)
      : view;
    navLinks.forEach(link => {
      const selected = link.dataset.overlay === active;
      link.classList.toggle('is-active', selected);
      if (selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }
  function showRoute(route, y, focus, afterAboutExit = false, shared = false) {
    if (aboutExit) { aboutExit.cancel(); aboutExit = null; }
    if (currentRoute.view === 'about' && route.view !== 'about' && !reducedMotion && !afterAboutExit) {
      const aboutView = document.getElementById('view-about');
      aboutExit = aboutView.animate([{ opacity: 1 }, { opacity: 0 }],
        { duration: 260, easing: 'ease-in-out', fill: 'forwards' });
      aboutExit.onfinish = () => showRoute(route, y, focus, true, shared);
      return;
    }
    const wasHome = currentRoute.view === 'home';
    const wasProjects = currentRoute.view === 'projects';
    const wasAbout = currentRoute.view === 'about';
    currentRoute = route;
    const home = route.view === 'home';
    const projects = route.view === 'projects';
    body.classList.toggle('view-open', !home);

    const homeOpacity = homeTransition && !hero.hidden ? Number(getComputedStyle(hero).opacity) : null;
    if (homeTransition) { homeTransition.cancel(); homeTransition = null; }
    hero.classList.remove('scene-exit');
    if (!home && wasHome) {
      homeViewport = [window.innerWidth, window.innerHeight];
      window.__ring?.pause();
    }
    if (!shared && !home && wasHome && (projects || route.view === 'about') && !reducedMotion) {
      hero.hidden = false;
      hero.classList.add('scene-exit');
      homeTransition = hero.animate([{ opacity: homeOpacity ?? 1 }, { opacity: 0 }], { duration: 480, easing: 'ease-in-out', fill: 'forwards' });
      homeTransition.onfinish = () => {
        if (currentRoute.view !== 'home') hero.hidden = true;
        hero.classList.remove('scene-exit');
        homeTransition?.cancel();
        homeTransition = null;
        if (currentRoute.view === 'projects') cylinder?.start();
      };
    } else {
      hero.hidden = !home;
    }
    homeMeta.hidden = !home;
    if (home && !wasHome) {
      if (homeViewport[0] !== window.innerWidth || homeViewport[1] !== window.innerHeight) {
        window.dispatchEvent(new Event('resize'));
      }
      window.__ring?.resume();
      if (!shared && !reducedMotion) homeTransition = hero.animate([{ opacity: homeOpacity ?? 0 }, { opacity: 1 }], { duration: 480, easing: 'ease-in-out' });
    }
    views.forEach(el => {
      const active = el.dataset.view === route.view;
      el.hidden = !active;
      el.inert = false;
      el.classList.toggle('is-active', active);
      el.classList.remove('is-departing');
      if (!active && ANIMATIONS) ANIMATIONS.clearOverlayReveal(el);
    });
    if (route.view !== 'about') aboutScene?.stop();
    if (route.view === 'about' && !wasAbout) {
      if (!aboutScene) aboutScene = window.AboutEnvironment?.create(document.getElementById('view-about'));
      aboutScene?.start();
      if (!reducedMotion) {
        const aboutView = document.getElementById('view-about');
        aboutView.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520, easing: 'ease-in-out' });
        aboutView.querySelectorAll('.about-layout__title, .about-layout__bio, .view__back')
          .forEach((item, index) => item.animate(
            [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }],
            { duration: 380, delay: index * 35, easing: 'ease-out', fill: 'backwards' }));
      }
    }
    if (projects && !wasProjects) {
      if (!cylinder) cylinder = window.ProjectCylinder?.create(
        document.getElementById('cylinder-stage'), uniqueProjects, openProjectDetail);
      if (!cylinder) {
        cylinder = window.ProjectCylinder?.createFallback(
          document.getElementById('cylinder-stage'), uniqueProjects, openProjectDetail);
      }
      // The home composition owns the viewport until its existing exit ends.
      if (!(wasHome && homeTransition && !shared)) cylinder?.start();
    }
    if (route.view === 'project-detail') {
      renderProjectDetail(getProjectById(route.id));
    }
    setActiveNav(route.view);
    window.scrollTo(0, y || 0);
    if (focus && !home) views.find(el => el.dataset.view === route.view)?.focus({ preventScroll: true });
  }
  function navigate(hash, origin = null) {
    if (location.hash === hash || (hash === '#home' && currentRoute.view === 'home')) return;
    const previousView = readRoute().view;
    saveEntry();
    currentKey = makeKey();
    history.pushState({ portfolioKey: currentKey, scrollY: 0, previousView, projectOrigin: origin }, '', hash);
    dispatchRoute(readRoute(), 0, true, history.state);
  }
  function openProjectDetail(id, origin = null) {
    if (!ProjectTransition.isRunning() && getProjectById(id)) navigate(projectHash(id), origin);
  }

  function originSource(origin) {
    if (origin?.view === 'home') {
      const ring = window.__ring;
      const mesh = ring?.segments[origin.index];
      const rect = ProjectTransition.bounds(mesh, ring?.camera, ring?.renderer.domElement);
      return rect && { rect, renderer: ring.renderer, scene: ring.scene, camera: ring.camera, mesh };
    }
    if (origin?.view === 'projects') return cylinder?.getSource?.(origin.index);
    return null;
  }
  function holdSource(view) {
    if (view === 'home') window.__ring?.pause();
    else cylinder?.hold?.();
  }
  function resumeSource(view) {
    if (view === 'home') window.__ring?.resume();
    else cylinder?.start();
  }
  function previewSource(view, show) {
    if (view === 'home') {
      hero.classList.toggle('shared-source', show);
      hero.hidden = !show;
      if (show && window.__ring) {
        if (homeViewport[0] !== innerWidth || homeViewport[1] !== innerHeight) {
          window.dispatchEvent(new Event('resize'));
          homeViewport = [innerWidth, innerHeight];
        }
        window.__ring.renderer.render(window.__ring.scene, window.__ring.camera);
      }
    } else {
      const el = document.getElementById('view-projects');
      el.hidden = !show;
      el.inert = show;
      el.classList.toggle('is-departing', show);
      if (show) cylinder?.renderHeld?.();
    }
  }
  // History may change while a shared image is in flight. Cancelling restores
  // the source before the new route is handled.
  function dispatchRoute(route, y, focus, state = {}) {
    ProjectTransition.cancel();
    // History changes immediately, while the visible route stays on Projects
    // until its exit finishes. A newer request supersedes the pending one.
    if (pendingDeparture) {
      pendingDeparture = null;
      if (route.view === 'projects' || (route.view === 'project-detail' && state?.projectOrigin?.view === 'projects')) {
        cylinder?.start();
      }
    }
    if (route.view === currentRoute.view && route.id === currentRoute.id) {
      if (aboutExit) { aboutExit.cancel(); aboutExit = null; }
      return;
    }
    const origin = state?.projectOrigin;
    if (currentRoute.view === 'projects' && route.view !== 'projects' &&
        !(route.view === 'project-detail' && origin?.view === 'projects') && cylinder?.exit) {
      const request = { route, y, focus };
      pendingDeparture = request;
      cylinder.exit(() => {
        if (pendingDeparture !== request) return;
        pendingDeparture = null;
        showRoute(route, y, focus);
      });
      return;
    }
    if (route.view === 'project-detail' && origin?.view === currentRoute.view) {
      const source = originSource(origin);
      if (source && !reducedMotion) {
        holdSource(origin.view);
        ProjectTransition.play({
          image: getProjectById(route.id).image, source, rect: source.rect,
          cleanup: () => resumeSource(origin.view),
          complete: heroImage => {
            detailOrigin = origin;
            preparedHero = heroImage;
            showRoute(route, y, focus, false, true);
          }
        });
        return;
      }
    }
    if (currentRoute.view === 'project-detail' && detailOrigin?.view === route.view) {
      previewSource(route.view, true);
      const source = originSource(detailOrigin);
      const finish = () => {
        previewSource(route.view, false);
        detailOrigin = null;
        showRoute(route, y, focus, false, true);
      };
      if (source && !reducedMotion) {
        ProjectTransition.play({
          image: getProjectById(currentRoute.id).image, source, rect: source.rect, reverse: true,
          detail: document.getElementById('view-project-detail'),
          cleanup: () => previewSource(route.view, false),
          complete: finish
        });
      } else finish();
      return;
    }
    if (currentRoute.view === 'project-detail' && detailOrigin?.view === 'projects' && route.view !== 'projects') cylinder?.stop();
    detailOrigin = null;
    showRoute(route, y, focus);
  }

  // ---------- Renderers ----------
  let cylinder = null;
  let preparedHero = null;
  let detailOrigin = null;
  let pendingDeparture = null;
  let aboutScene = null;
  let aboutExit = null;
  let homeTransition = null;
  let homeViewport = [window.innerWidth, window.innerHeight];
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;
  motionQuery.addEventListener('change', event => { reducedMotion = event.matches; });
  const projectsByImage = new Map();
  PROJECTS.forEach(project => {
    if (!projectsByImage.has(project.image)) projectsByImage.set(project.image, project);
  });
  const uniqueProjects = Array.from(projectsByImage.values());

  function renderProjectDetail(project) {
    if (!projectDetailContent) return;
    projectDetailContent.innerHTML = '';

    const heroImage = document.createElement('figure');
    heroImage.className = 'project-detail__hero';
    const mainImage = preparedHero || document.createElement('img');
    preparedHero = null;
    mainImage.src = project.image;
    mainImage.alt = project.title;
    mainImage.decoding = 'async';
    heroImage.append(mainImage);

    const story = document.createElement('div');
    story.className = 'project-detail__story';

    const intro = document.createElement('div');
    intro.className = 'project-detail__intro';

    const title = document.createElement('h1');
    title.className = 'project-detail__title';
    title.textContent = project.title;

    const desc = document.createElement('p');
    desc.className = 'project-detail__description';
    desc.textContent = project.description;

    intro.append(title, desc);

    // Temporary consistent template: use the project's own thumbnail for both slots.
    const mediaWrap = document.createElement('div');
    mediaWrap.className = 'project-detail__media';
    [project.image, project.image].forEach((src, i) => {
      const img = document.createElement('img');
      img.className = 'project-detail__image';
      img.src = src;
      img.alt = `${project.title} image ${i + 1}`;
      img.loading = 'lazy';
      img.decoding = 'async';
      mediaWrap.appendChild(img);
    });

    story.append(intro, mediaWrap);

    const content = document.createElement('div');
    content.className = 'project-detail__content';
    if (project.year) {
      const meta = document.createElement('p');
      meta.className = 'project-detail__meta';
      meta.textContent = project.year;
      content.appendChild(meta);
    }
    if (project.link && project.link.url) {
      const link = document.createElement('a');
      link.className = 'project-detail__visit view-text-link';
      link.href = project.link.url;
      link.target = '_blank';
      link.rel = 'noreferrer noopener';
      link.textContent = project.link.label || 'VISIT PROJECT';
      content.appendChild(link);
    }
    if (content.children.length) story.append(content);

    projectDetailContent.append(heroImage, story);
  }

  // ---------- Ring click integration (no Three.js modification) ----------
  let ringIntegrationReady = false;

  function setupRingClickIntegration() {
    if (ringIntegrationReady) return true;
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

    let ringSelecting = false;
    canvas.addEventListener('click', async (e) => {
      // Ignore drags and clicks outside the homepage.
      if (moved) return;
      if (currentRoute.view !== 'home') return;
      if (ringSelecting || ProjectTransition.isRunning()) return;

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
          ringSelecting = true;
          try {
            if (typeof ring.rotateToIndex === 'function') {
              await ring.rotateToIndex(index);
            }
            if (currentRoute.view === 'home' && !ProjectTransition.isRunning()) {
              openProjectDetail(project.id, { view: 'home', index });
            }
            ring.releaseSelection?.();
          } finally {
            ringSelecting = false;
          }
        }
      }
    });

    // Improve affordance
    canvas.style.cursor = canvas.style.cursor || 'default';
    ringIntegrationReady = true;
    return true;
  }

  // Try now, or retry shortly if ring not ready (defensive)
  if (!setupRingClickIntegration()) {
    window.addEventListener('load', () => {
      setupRingClickIntegration();
    });
  }

  // ---------- Brussels live clock (homepage meta) ----------
  let brusselsFormatter;
  function updateBrusselsTime() {
    if (!brusselsTimeEl) return;
    try {
      const now = new Date();
      brusselsFormatter ||= new Intl.DateTimeFormat('en-US', {
        timeZone: 'Europe/Brussels',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
      const parts = brusselsFormatter.formatToParts(now);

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


  // Preserve native modified-click and new-tab behavior for navigation links.
  document.addEventListener('click', event => {
    const link = event.target.closest('a[data-home], .site-nav a[data-overlay], [data-view-link]');
    if (!link || !isPlainClick(event)) return;
    event.preventDefault();
    if (link.hasAttribute('data-home')) navigate('#home');
    else if (link.dataset.viewLink) navigate('#' + link.dataset.viewLink);
    else navigate('#' + link.dataset.overlay);
  });
  // The back controls in the existing markup are buttons.
  document.querySelectorAll('button[data-home], button[data-view-link]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.viewLink === 'projects' && ['home', 'projects'].includes(history.state?.previousView)) {
        history.back();
      } else {
        navigate(button.hasAttribute('data-home') ? '#home' : '#' + button.dataset.viewLink);
      }
    });
  });
  document.querySelector('[data-project-close]')?.addEventListener('click', () => {
    if (ProjectTransition.isRunning()) return;
    if (history.state?.projectOrigin || ['home', 'projects'].includes(history.state?.previousView)) history.back();
    else navigate('#projects');
  });
  history.scrollRestoration = 'manual';
  const initialState = history.state || {};
  currentKey = initialState.portfolioKey || makeKey();
  history.replaceState({ ...initialState, portfolioKey: currentKey, scrollY: initialState.scrollY || 0 }, '', location.href);
  showRoute(readRoute(), initialState.scrollY || 0, false);
  window.addEventListener('scroll', () => {
    rememberScroll();
    clearTimeout(scrollTimer);
    const key = currentKey;
    scrollTimer = setTimeout(() => {
      if (key === currentKey) saveEntry();
    }, 200);
  }, { passive: true });
  window.addEventListener('popstate', event => {
    clearTimeout(scrollTimer);
    const state = event.state || {};
    currentKey = state.portfolioKey || makeKey();
    if (!state.portfolioKey) history.replaceState({ portfolioKey: currentKey, scrollY: 0 }, '', location.href);
    const y = scrollPositions.has(currentKey) ? scrollPositions.get(currentKey) : (state.scrollY || 0);
    dispatchRoute(readRoute(), y, false, state);
  });
  window.addEventListener('pagehide', saveEntry);
  startBrusselsClock();
  setupRingClickIntegration();
  window.__portfolio = { PROJECTS, openProjectDetail };
})();
