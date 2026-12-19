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
      images: ["assets/img/3xl.webp", "assets/img/orsay.webp", "assets/img/monday.webp"],
      link: { label: "VISIT PROJECT", url: "https://example.com/3xl" }, // placeholder; remove or replace per project
    },
    "assets/img/stapler.webp": {
      title: "Stapler",
      category: "Objects of Affection",
      year: "2024",
      description: "A familiar desk tool, observed as a sculptural form. The project explores utility, rhythm, and quiet character.",
      images: ["assets/img/stapler.webp", "assets/img/3xl.webp"],
    },
    "assets/img/orsay.webp": {
      title: "d'Orsay",
      category: "Objects of Affection",
      year: "2024",
      description: "A silhouette-led exploration balancing elegance and restraint. Focused on line, negative space, and attitude.",
      images: ["assets/img/orsay.webp", "assets/img/monday.webp", "assets/img/stapler.webp"],
    },
    "assets/img/monday.webp": {
      title: "Monday",
      category: "Objects of Affection",
      year: "2024",
      description: "A visual note on beginnings. A simple composition that captures mood, texture, and the pace of a new week.",
      images: ["assets/img/monday.webp", "assets/img/10xl.webp"],
    },
    "assets/img/10xl.webp": {
      title: "10XL",
      category: "Objects of Affection",
      year: "2025",
      description: "An extension of the scale series. Pushing volume and familiarity into a bold, graphic object portrait.",
      images: ["assets/img/10xl.webp", "assets/img/3xl.webp"],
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
    const images = Array.isArray(meta.images) && meta.images.length ? meta.images.slice() : [image];
    return {
      id,
      index, // maps to ring segment index
      image,
      title: meta.title,
      category: meta.category,
      year: meta.year,
      description: meta.description,
      images,
      link: meta.link && meta.link.url ? { label: meta.link.label || "VISIT PROJECT", url: meta.link.url } : null,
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
  const ANIMATIONS = window.__domAnimations || null;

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

  function applyOverlayVisibility() {
    if (!ANIMATIONS) return;
    overlays.forEach((o) => {
      const active = o.classList.contains('is-active');
      ANIMATIONS.setOverlayVisibility(o, active);
      if (!active) ANIMATIONS.clearOverlayReveal(o);
    });
  }

  function getRevealTargets(name) {
    const el = getOverlayEl(name);
    if (!el) return [];
    const topbar = Array.from(el.querySelectorAll('.overlay__eyebrow, .overlay__close'));

    if (name === 'projects') {
      return topbar.concat(Array.from(el.querySelectorAll('.project-card')));
    }
    if (name === 'project-detail') {
      return topbar.concat(Array.from(el.querySelectorAll(
        '.project-detail__eyebrow, .project-detail__title, .project-detail__description, .project-detail__visit, .project-detail__image'
      )));
    }
    if (name === 'about') {
      return topbar.concat(Array.from(el.querySelectorAll(
        '.about-layout__image-frame, .about-layout__bio .overlay__paragraph, .about-layout__social-link'
      )));
    }
    return topbar;
  }

  function playOverlayReveal(name) {
    if (!ANIMATIONS) return;
    const el = getOverlayEl(name);
    if (!el || !el.classList.contains('is-active')) return;
    ANIMATIONS.playOverlayReveal(el, getRevealTargets(name));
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

  function syncOverlayStickyOffset(overlayEl) {
    const el = overlayEl || (getActiveOverlayName() && getOverlayEl(getActiveOverlayName()));
    if (!el) return;
    const topbar = el.querySelector('.overlay__topbar');
    if (!topbar) return;
    const h = Math.ceil(topbar.getBoundingClientRect().height);
    // Used by sticky project-detail info so it sits below the sticky header.
    el.style.setProperty('--overlay-sticky-top', `${h + 20}px`);
  }

  function showOverlay(name, options) {
    const opts = options || {};
    const el = getOverlayEl(name);
    if (!el) return;

    // If opening a "root" overlay (projects/about), reset stack to it.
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
    applyOverlayVisibility();

    // Keep nav visible and mark the active section (project detail keeps Projects active).
    const navName = activeName === 'project-detail'
      ? (overlayStack.includes('projects') ? 'projects' : null)
      : activeName;
    setActiveNav(navName);

    lockScroll();
    syncOverlayStickyOffset(el);
    playOverlayReveal(name);

    // focus close button for accessibility
    const focusTarget = el.querySelector('[data-overlay-close]') || el;
    if (focusTarget && typeof focusTarget.focus === 'function') {
      window.requestAnimationFrame(() => {
        focusTarget.focus({ preventScroll: true });
        syncOverlayStickyOffset(el);
      });
    }

    // update hash (non-reloading)
    if (opts.updateHash !== false) {
      if (name === 'project-detail' && opts.projectId) {
        history.replaceState(null, '', `#project-${opts.projectId}`);
      } else if (name === 'projects') {
        history.replaceState(null, '', '#projects');
      } else if (name === 'about') {
        history.replaceState(null, '', '#about');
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
      applyOverlayVisibility();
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
        syncOverlayStickyOffset(prevEl);
        playOverlayReveal(prev);
        const navName = prev === 'project-detail'
          ? (overlayStack.includes('projects') ? 'projects' : null)
          : prev;
        setActiveNav(navName);
        if (opts.updateHash !== false) {
          if (prev === 'projects') history.replaceState(null, '', '#projects');
          else if (prev === 'about') history.replaceState(null, '', '#about');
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
    applyOverlayVisibility();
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
      if (ANIMATIONS && typeof ANIMATIONS.setListState === 'function') {
        ANIMATIONS.setListState(link, isActive);
      }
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

    lastActiveElement = document.activeElement;
    renderProjectDetail(project);

    const fromProjects = source === 'projects' || getActiveOverlayName() === 'projects';
    if (fromProjects) {
      overlayStack = ['projects'];
      showOverlay('project-detail', { projectId: project.id });
    } else {
      overlayStack = [];
      showOverlay('project-detail', { projectId: project.id });
    }
  }

  // ---------- Renderers ----------
  function renderProjectsGrid() {
    if (!projectsGrid) return;
    if (ANIMATIONS) {
      ANIMATIONS.clearOverlayReveal(getOverlayEl('projects'));
      ANIMATIONS.clearListItems(projectsGrid);
    }
    // Release shader contexts/listeners from any previous render before replacing cards.
    Array.from(projectsGrid.children).forEach((card) => {
      if (typeof card.__disposeShader === 'function') card.__disposeShader();
    });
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

      const titleOverlay = document.createElement('p');
      titleOverlay.className = 'project-card__title-overlay';
      titleOverlay.textContent = project.title;

      btn.appendChild(media);
      btn.appendChild(titleOverlay);
      if (ANIMATIONS) ANIMATIONS.prepareListItems(btn);

      // Open the corresponding project detail overlay (same data/IDs as ring).
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        openProjectDetail(project.id, 'projects');
      });

      projectsGrid.appendChild(btn);

      // Attach shader hover effect (no-op on unsupported/touch-primary devices)
      attachProjectCardShaderEffect(btn, img, project.image);
    });
  }

  function renderProjectDetail(project) {
    if (!projectDetailContent) return;
    if (ANIMATIONS) {
      ANIMATIONS.clearOverlayReveal(getOverlayEl('project-detail'));
      ANIMATIONS.clearListItems(projectDetailContent);
    }
    projectDetailContent.innerHTML = '';

    const layout = document.createElement('div');
    layout.className = 'project-detail__layout';

    const mediaWrap = document.createElement('div');
    mediaWrap.className = 'project-detail__media';

    const imgs = Array.isArray(project.images) && project.images.length ? project.images : [project.image];
    imgs.forEach((src, i) => {
      const img = document.createElement('img');
      img.className = 'project-detail__image';
      img.src = src;
      img.alt = i === 0 ? project.title : `${project.title} image ${i + 1}`;
      img.loading = i === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      mediaWrap.appendChild(img);
    });

    const info = document.createElement('div');
    info.className = 'project-detail__info';

    const eyebrow = document.createElement('p');
    eyebrow.className = 'project-detail__eyebrow';
    eyebrow.textContent = `${project.category} / ${project.year}`;

    const title = document.createElement('h2');
    title.className = 'project-detail__title';
    title.textContent = project.title;

    const desc = document.createElement('p');
    desc.className = 'project-detail__description';
    desc.textContent = project.description;

    info.appendChild(eyebrow);
    info.appendChild(title);
    info.appendChild(desc);

    if (project.link && project.link.url) {
      const link = document.createElement('a');
      link.className = 'project-detail__visit overlay-text-link';
      link.href = project.link.url;
      link.target = '_blank';
      link.rel = 'noreferrer noopener';
      link.textContent = project.link.label || 'VISIT PROJECT';
      info.appendChild(link);
    }

    layout.appendChild(mediaWrap);
    layout.appendChild(info);
    projectDetailContent.appendChild(layout);
    if (ANIMATIONS) ANIMATIONS.prepareListItems(projectDetailContent);
  }

  // ---------- Shared WebGL radial pixel-reconstruction hover effect ----------
  // One WebGL context renders every card. Each card keeps its own image texture
  // and tween state, then copies its shared-context frame into its own 2D canvas.
  // The shader, crop math, timing, and DOM appearance are unchanged.
  const projectShaderHost = (() => {
    const vsrc = [
      'attribute vec2 a_pos;',
      'varying vec2 v_uv;',
      'void main() {',
      '  v_uv = (a_pos + 1.0) * 0.5;',
      '  v_uv.y = 1.0 - v_uv.y;',
      '  gl_Position = vec4(a_pos, 0.0, 1.0);',
      '}'
    ].join('\n');

    const fsrc = [
      'precision mediump float;',
      'varying vec2 v_uv;',
      'uniform sampler2D u_tex;',
      'uniform vec2 u_resolution;',
      'uniform vec2 u_coverScale;',
      'uniform float u_progress;', // 0 = clean, 1 = wave expanded+resolved across full image
      '',
      'float hash(vec2 p) {',
      '  p = fract(p * vec2(123.34, 345.45));',
      '  p += dot(p, p + 34.345);',
      '  return fract(p.x * p.y);',
      '}',
      '',
      '// Replicate object-fit: cover on the texture (centred crop, no stretching).',
      'vec2 coverUv(vec2 uv) {',
      '  return clamp((uv - 0.5) * u_coverScale + 0.5, 0.0, 1.0);',
      '}',
      '',
      'void main() {',
      '  vec2 uv = v_uv;',
      '  float p = clamp(u_progress, 0.0, 1.0);',
      '',
      '  // Aspect-correct radial distance from exact centre of the displayed image.',
      '  vec2 center = vec2(0.5);',
      '  vec2 d = uv - center;',
      '  float aspect = u_resolution.x / max(u_resolution.y, 1.0);',
      '  d.x *= aspect;',
      '  float dist = length(d);',
      '  float maxR = length(vec2(0.5 * aspect, 0.5));',
      '',
      '  // Subtle organic variation (radial, not directional).',
      '  float ang = atan(d.y, d.x);',
      '  float wobble = 0.008 * sin(ang * 6.0 + 1.2) + 0.005 * sin(ang * 11.0 - 0.7);',
      '  wobble += (hash(vec2(floor(ang * 18.0), 0.0)) - 0.5) * 0.003;',
      '',
      '  // Wavefront expands from centre to beyond corners as progress goes 0->1.',
      '  float radius = p * (maxR + 0.55) + wobble * smoothstep(0.0, 0.15, p) * (1.0 - smoothstep(0.85, 1.0, p));',
      '  float delta = radius - dist; // >0 means wave has passed this point',
      '',
      '  // Band profile: appear at front, resolve behind (centre resolves first as wave moves out).',
      '  float appear = smoothstep(-0.035, 0.03, delta);',
      '  float resolve = 1.0 - smoothstep(0.06, 0.46, delta);',
      '  float amount = clamp(appear * resolve, 0.0, 1.0);',
      '',
      '  // Extra-soft edge so no hard ring.',
      '  float edgeSoft = smoothstep(-0.05, 0.01, delta) * (1.0 - smoothstep(0.42, 0.56, delta));',
      '  amount *= edgeSoft;',
      '',
      '  // Pixel size: coarse when amount is high, down to 1px (sharp) as it resolves.',
      '  float maxBlock = 24.0;',
      '  float sizeF = mix(1.0, maxBlock, pow(amount, 0.82));',
      '',
      '  // Smooth blend between two integer block levels (square pixels in canvas space).',
      '  float s0 = floor(sizeF);',
      '  float tt = fract(sizeF);',
      '  float b0 = max(s0, 1.0);',
      '  float b1 = b0 + 1.0;',
      '',
      '  vec2 cell0 = floor(uv * u_resolution / b0);',
      '  vec2 snapped0 = clamp((cell0 + 0.5) * b0 / u_resolution, 0.0, 1.0);',
      '  vec2 cell1 = floor(uv * u_resolution / b1);',
      '  vec2 snapped1 = clamp((cell1 + 0.5) * b1 / u_resolution, 0.0, 1.0);',
      '',
      '  vec4 c0 = texture2D(u_tex, coverUv(snapped0));',
      '  vec4 c1 = texture2D(u_tex, coverUv(snapped1));',
      '  vec4 pix = mix(c0, c1, smoothstep(0.0, 1.0, tt));',
      '',
      '  // Original sharp sample uses the same cover mapping as the DOM image.',
      '  vec4 orig = texture2D(u_tex, coverUv(uv));',
      '',
      '  float mixAmt = smoothstep(0.0, 0.08, amount);',
      '  vec4 color = mix(orig, pix, mixAmt);',
      '',
      '  // Ensure fully clean at start and end.',
      '  if (p <= 0.001 || p >= 0.999) color = orig;',
      '',
      '  gl_FragColor = vec4(color.rgb, color.a);',
      '}'
    ].join('\n');

    let canvas = null;
    let gl = null;
    let prog = null;
    let buf = null;
    let aPos = -1;
    let uniforms = null;
    let unavailable = false;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
      return sh;
    }

    function destroy() {
      unavailable = true;
      if (!gl) return;
      if (buf) gl.deleteBuffer(buf);
      if (prog) gl.deleteProgram(prog);
      buf = null;
      prog = null;
      uniforms = null;
      aPos = -1;
    }

    function get() {
      if (gl && prog) return true;
      if (unavailable || gl) return false;

      try {
        canvas = document.createElement('canvas');
        const options = {
          premultipliedAlpha: false,
          alpha: true,
          antialias: false,
          preserveDrawingBuffer: true
        };
        gl = canvas.getContext('webgl', options) || canvas.getContext('experimental-webgl', options);
        if (!gl) { unavailable = true; canvas = null; return false; }

        const vs = compile(gl.VERTEX_SHADER, vsrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsrc);
        if (!vs || !fs) {
          if (vs) gl.deleteShader(vs);
          if (fs) gl.deleteShader(fs);
          destroy();
          return false;
        }

        prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { destroy(); return false; }

        gl.useProgram(prog);
        buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
          -1, -1, 1, -1, -1, 1,
          -1, 1, 1, -1, 1, 1
        ]), gl.STATIC_DRAW);
        aPos = gl.getAttribLocation(prog, 'a_pos');
        uniforms = {
          tex: gl.getUniformLocation(prog, 'u_tex'),
          res: gl.getUniformLocation(prog, 'u_resolution'),
          coverScale: gl.getUniformLocation(prog, 'u_coverScale'),
          progress: gl.getUniformLocation(prog, 'u_progress')
        };
        return true;
      } catch (e) {
        destroy();
        return false;
      }
    }

    function createTexture() {
      if (!get()) return null;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      return tex;
    }

    function uploadTexture(tex, image) {
      if (!get() || !tex || !image) return false;
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        return true;
      } catch (e) { return false; }
    }

    function deleteTexture(tex) {
      if (gl && tex) gl.deleteTexture(tex);
    }

    function draw(tex, width, height, coverScale, progress) {
      if (!get() || !tex) return null;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uniforms.tex, 0);
      gl.uniform2f(uniforms.res, width, height);
      gl.uniform2fv(uniforms.coverScale, coverScale);
      gl.uniform1f(uniforms.progress, progress);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return canvas;
    }

    return { get, createTexture, uploadTexture, deleteTexture, draw };
  })();

  function canUseProjectShader() {
    const finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!finePointer) return false;
    return projectShaderHost.get();
  }

  const _projectShaderSupported = canUseProjectShader();

  function attachProjectCardShaderEffect(card, imgEl, imageUrl) {
    if (!_projectShaderSupported || !card || !imgEl) return;
    const media = card.querySelector('.project-card__media');
    if (!media) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'project-card__shader';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    media.appendChild(canvas);

    const tex = projectShaderHost.createTexture();
    if (!tex) { canvas.remove(); return; }

    // progress: 0 = clean (initial), 1 = radial wave has expanded & resolved to clean.
    let imageReady = false;
    let progress = 0;
    let raf = 0;
    let tweenFrom = 0;
    let tweenTo = 0;
    let tweenStart = 0;
    let tweenDur = 1700; // 1.7s deliberate, refined
    let animating = false;
    let disposed = false;
    let ro = null;
    const coverScale = new Float32Array([1, 1]);

    const sourceImg = new Image();
    sourceImg.crossOrigin = 'anonymous';
    sourceImg.decoding = 'async';
    sourceImg.onload = function () {
      if (disposed) return;
      imageReady = true;
      if (!projectShaderHost.uploadTexture(tex, sourceImg)) { dispose(); return; }
      render();
    };
    sourceImg.onerror = function () { if (!disposed) dispose(); };
    sourceImg.src = imageUrl || imgEl.currentSrc || imgEl.src;

    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function resize() {
      const rect = media.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    }

    // Match the DOM image's object-fit: cover crop so the shader never changes
    // the visible dimensions/aspect ratio of the photograph.
    function updateCoverScale() {
      const iw = sourceImg.naturalWidth || imgEl.naturalWidth || 1;
      const ih = sourceImg.naturalHeight || imgEl.naturalHeight || 1;
      const containerAspect = canvas.width / Math.max(canvas.height, 1);
      const imageAspect = iw / Math.max(ih, 1);
      if (containerAspect > imageAspect) {
        coverScale[0] = 1;
        coverScale[1] = imageAspect / containerAspect;
      } else {
        coverScale[0] = containerAspect / imageAspect;
        coverScale[1] = 1;
      }
    }

    function render() {
      if (!imageReady || disposed) return;
      resize();
      updateCoverScale();
      const source = projectShaderHost.draw(tex, canvas.width, canvas.height, coverScale, progress);
      if (!source) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    }

    function startTween(to, duration) {
      tweenFrom = progress;
      tweenTo = to;
      tweenStart = performance.now();
      tweenDur = Math.max(80, duration);
      animating = true;
      card.classList.add('is-shader-active');
      render();
      ensureTick();
    }

    function tick(now) {
      if (disposed) return;
      if (animating) {
        const t = Math.min(1, (now - tweenStart) / tweenDur);
        const k = easeInOutCubic(t);
        progress = tweenFrom + (tweenTo - tweenFrom) * k;
        if (t >= 1) {
          progress = tweenTo;
          animating = false;
        }
      }

      if (progress > 0.001 && progress < 0.999) {
        card.classList.add('is-shader-active');
      } else {
        card.classList.remove('is-shader-active');
      }

      render();

      if (animating) {
        raf = window.requestAnimationFrame(tick);
      } else {
        raf = 0;
        // Snap to clean end states.
        if (progress >= 0.999) { progress = 1; card.classList.remove('is-shader-active'); }
        if (progress <= 0.001) { progress = 0; card.classList.remove('is-shader-active'); }
      }
    }

    function ensureTick() { if (!disposed && !raf) raf = window.requestAnimationFrame(tick); }

    function onEnter() {
      // Start the radial reconstruction from center outward.
      if (progress >= 0.999) progress = 0; // restart cleanly for next hover
      const remaining = 1 - progress;
      startTween(1, 1700 * Math.max(0.25, remaining));
    }

    function onLeave() {
      // Reverse/reset smoothly and consistently so it's ready for next hover.
      const remaining = progress;
      if (remaining <= 0.001) { progress = 0; card.classList.remove('is-shader-active'); return; }
      startTween(0, 900 * Math.max(0.25, remaining));
    }

    // Hover/focus (desktop pointers). Touch devices fall back to normal image (no-op).
    function onPointerEnter(e) {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') onEnter();
    }
    function onPointerLeave(e) {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') onLeave();
    }
    function onResize() {
      if (!disposed && imageReady && (animating || (progress > 0.001 && progress < 0.999))) render();
    }

    card.addEventListener('pointerenter', onPointerEnter);
    card.addEventListener('pointerleave', onPointerLeave);
    card.addEventListener('focus', onEnter);
    card.addEventListener('blur', onLeave);

    if (window.ResizeObserver) {
      ro = new ResizeObserver(onResize);
      ro.observe(media);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      if (ro) { ro.disconnect(); ro = null; }
      card.removeEventListener('pointerenter', onPointerEnter);
      card.removeEventListener('pointerleave', onPointerLeave);
      card.removeEventListener('focus', onEnter);
      card.removeEventListener('blur', onLeave);
      sourceImg.onload = null;
      sourceImg.onerror = null;
      card.classList.remove('is-shader-active');
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      projectShaderHost.deleteTexture(tex);
      if (card.__disposeShader === dispose) card.__disposeShader = null;
    }

    card.__disposeShader = dispose;
  }

  // ---------- Shared social links ----------
  // Nav links are the single source for external destinations and behaviour.
  // About links mirror them; there are no separate click handlers or duplicated logic.
  function syncSocialLinks() {
    const sources = new Map();
    Array.from(document.querySelectorAll('.site-nav__links a[data-social]')).forEach((link) => {
      const key = link.dataset.social;
      if (key) sources.set(key, link);
    });

    Array.from(document.querySelectorAll('[data-social]')).forEach((link) => {
      if (link.closest('.site-nav__links')) return;
      const source = sources.get(link.dataset.social);
      if (!source) return;

      link.href = source.href;
      if (source.target) link.setAttribute('target', source.target);
      else link.removeAttribute('target');
      if (source.rel) link.setAttribute('rel', source.rel);
      else link.removeAttribute('rel');
    });
  }

  syncSocialLinks();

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
    applyOverlayVisibility();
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

  window.addEventListener('resize', () => {
    if (isAnyOverlayOpen()) syncOverlayStickyOffset();
  });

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
  window.__portfolio = { PROJECTS, openProjectDetail, openRootOverlay, closeOverlay, syncSocialLinks };
})();
