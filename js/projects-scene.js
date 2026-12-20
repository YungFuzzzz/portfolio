/* Cylindrical Projects environment. One renderer, running only while visible. */
(function () {
  'use strict';
  function create(stage, projects, select) {
    const T = window.THREE;
    if (!T || !stage || !projects.length) return null;
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    } catch (error) { return null; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xffffff, 0);
    stage.appendChild(renderer.domElement);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(38, 1, .1, 60);
    camera.position.set(0, .18, 8.6);
    camera.lookAt(0, 0, 0);
    // Narrow the cylinder and its panels independently of the camera.
    const radius = 2.1, panelArc = .86, panelHeight = 1.03;
    const spacing = .99, revealRange = 3.25, revealSpan = .9;
    const turn = Math.PI * 2 / projects.length;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const textures = projects.map(p => {
      const texture = new T.TextureLoader().load(p.image, () => {
        if (active && reduced.matches) draw(0);
      });
      texture.colorSpace = T.SRGBColorSpace;
      return texture;
    });
    const geometry = new T.PlaneGeometry(1, 1, 32, 12);
    const positions = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < positions.count; i++) {
      const angle = (uv.getX(i) - .5) * panelArc;
      positions.setXYZ(i, radius * Math.sin(angle), (uv.getY(i) - .5) * panelHeight,
        radius * Math.cos(angle));
    }
    geometry.computeVertexNormals();
    const vertexShader = `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vEye;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vEye = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`;
    const fragmentShader = `
      uniform sampler2D image;
      uniform float visibility;
      uniform float aspect;
      uniform float direction;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vEye;
      void main() {
        // Crop to the surface proportions, retaining the source aspect ratio.
        vec2 sampleUv = vUv;
        if (!gl_FrontFacing) sampleUv.x = 1.0 - sampleUv.x;
        float surfaceAspect = ${radius * panelArc / panelHeight};
        if (aspect > surfaceAspect) sampleUv.x = (sampleUv.x - .5) * surfaceAspect / aspect + .5;
        else sampleUv.y = (sampleUv.y - .5) * aspect / surfaceAspect + .5;
        vec4 color = texture2D(image, sampleUv);
        float coord = direction > 0.0 ? 1.0 - vUv.y : vUv.y;
        float threshold = (1.0 - visibility) * 1.13 - .13;
        float edge = smoothstep(threshold, threshold + .13, coord);
        float facing = abs(dot(normalize(vNormal), normalize(vEye)));
        float light = .73 + .27 * facing;
        gl_FragColor = vec4(color.rgb * light, edge * smoothstep(0.0, .18, visibility));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
    const meshes = Array.from({ length: 11 }, () => {
      const material = new T.ShaderMaterial({
        uniforms: { image: { value: textures[0] }, visibility: { value: 1 }, aspect: { value: 1.5 }, direction: { value: 0 } },
        vertexShader, fragmentShader, transparent: true, side: T.DoubleSide, depthWrite: true
      });
      const mesh = new T.Mesh(geometry, material);
      scene.add(mesh);
      return mesh;
    });
    let position = 0, velocity = 0, rotation = 0, active = false, frame = null, last = 0;
    let drag = null, hovered = null, announced = -1, held = false, selectedMesh = null;
    let assembly = 0, assemblyTarget = 0, exitComplete = null;
    let autoSpeed = 0, pointerPosition = null, lastHitTime = 0, hoverMissSince = null;
    const normalSpeed = .18, inspectionSpeed = .028, assemblyDuration = 1.15;
    function finishExit() {
      active = false;
      frame = null;
      last = 0;
      const done = exitComplete;
      exitComplete = null;
      if (done) done();
    }
    const raycaster = new T.Raycaster(), pointer = new T.Vector2();
    const mod = (n, m) => ((n % m) + m) % m;
    function resize() {
      const w = stage.clientWidth, h = stage.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      // Retain side margins on narrow screens with a modest camera adjustment.
      camera.fov = window.innerWidth <= 700 ? 58 : 38;
      camera.position.z = window.innerWidth <= 700 ? 10.8 : 8.6;
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (active && reduced.matches) draw(0);
    }
    function draw(time) {
      frame = null;
      if (!active) return;
      const dt = last ? Math.min((time - last) / 1000, .05) : 0;
      last = time;
      if (reduced.matches) assembly = assemblyTarget;
      else if (assembly !== assemblyTarget) {
        const change = dt / assemblyDuration;
        assembly = assemblyTarget > assembly
          ? Math.min(assemblyTarget, assembly + change)
          : Math.max(assemblyTarget, assembly - change);
      }
      if (assemblyTarget === 0 && assembly === 0) { finishExit(); return; }
      const targetSpeed = assemblyTarget === 1 && assembly === 1
        ? (hovered === null ? normalSpeed : inspectionSpeed) : 0;
      autoSpeed += (targetSpeed - autoSpeed) * (1 - Math.exp(-4 * dt));
      if (!reduced.matches && !drag && assemblyTarget === 1 && assembly === 1 && !stage.matches(':focus-visible')) {
        position += (velocity + autoSpeed) * dt;
        velocity *= Math.exp(-5 * dt);
      } else if (!drag && (reduced.matches || stage.matches(':focus-visible'))) velocity = 0;
      position = mod(position, projects.length);
      const nearest = mod(Math.round(position), projects.length);
      if (document.activeElement === stage && nearest !== announced) {
        announced = nearest;
        stage.setAttribute('aria-label', projects[nearest].title + '. Use arrow keys to explore and Enter to open.');
      }
      const base = Math.floor(position);
      meshes.forEach((mesh, slot) => {
        const index = base + slot - 5;
        const y = (position - index) * spacing;
        const angle = (index - position) * turn + rotation;
        const visibility = Math.max(0, Math.min(1, (revealRange - Math.abs(y)) / revealSpan));
        mesh.visible = visibility > 0;
        // Hidden panels are neither drawn nor selectable. Update their
        // transforms and uniforms only when they re-enter the reveal range.
        if (!mesh.visible) return;
        const projectIndex = mod(index, projects.length);
        const uniform = mesh.material.uniforms;
        uniform.image.value = textures[projectIndex];
        const image = textures[projectIndex].image;
        if (image && image.width && image.height) uniform.aspect.value = image.width / image.height;
        // A vertical wipe at the lower edge and a soft exit at the upper edge.
        uniform.direction.value = y > 0 ? 1 : 0;
        uniform.visibility.value = visibility;
        // Each panel travels from its own end of the viewport. The final
        // transform is exactly the original cylindrical position.
        const delay = mod(index, projects.length) / projects.length * .26;
        const local = Math.max(0, Math.min(1, (assembly - delay) / (1 - delay)));
        const eased = local * local * local * (local * (local * 6 - 15) + 10);
        const remaining = 1 - eased;
        const arc = Math.sin(Math.PI * eased);
        const direction = mod(index, 2) === 0 ? 1 : -1;
        // Sweep around the axis and through depth before settling on the surface.
        mesh.position.set(
          Math.sin(angle) * remaining * 2 + direction * arc * .9,
          y + direction * remaining * 11,
          Math.cos(angle) * remaining * 2 + arc * 1.1
        );
        mesh.rotation.y = angle + direction * remaining * 1.35;
        mesh.userData.project = projectIndex;
      });
      renderer.render(scene, camera);
      // Recheck a stationary pointer as the panels move underneath it.
      if (pointerPosition && assemblyTarget === 1 && time - lastHitTime > 70) {
        lastHitTime = time;
        updateHover(pointerPosition, time);
        stage.style.cursor = hovered === null ? 'grab' : 'pointer';
      }
      if (!reduced.matches) frame = requestAnimationFrame(draw);
    }
    function hit(event, returnMesh = false) {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1,
        -(event.clientY - rect.top) / rect.height * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(meshes, false);
      const found = hits.find(h => {
        if (!h.object.visible || !h.uv) return false;
        const u = h.object.material.uniforms;
        const coord = u.direction.value > 0 ? 1 - h.uv.y : h.uv.y;
        return coord > (1 - u.visibility.value) * 1.13;
      });
      return found ? (returnMesh ? found.object : found.object.userData.project) : null;
    }
    function updateHover(point, time) {
      const next = hit(point);
      if (next !== null) {
        hovered = next;
        hoverMissSince = null;
      } else if (hovered !== null) {
        if (hoverMissSince === null) hoverMissSince = time;
        else if (time - hoverMissSince > 180) {
          hovered = null;
          hoverMissSince = null;
        }
      }
    }
    const onWheel = event => {
      if (!active || assemblyTarget !== 1) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
      velocity = Math.max(-2.5, Math.min(2.5, velocity + event.deltaY * unit * .012));
      if (reduced.matches) { position += velocity * .18; velocity = 0; draw(0); }
    };
    const onPointerDown = event => {
      if (!active || assemblyTarget !== 1 || !event.isPrimary || event.button !== 0) return;
      drag = { y: event.clientY, startY: event.clientY, startX: event.clientX, moved: false, time: performance.now() };
      velocity = 0;
      stage.setPointerCapture(event.pointerId);
    };
    const onPointerMove = event => {
      if (!active || assemblyTarget !== 1) return;
      if (drag) {
        const dy = drag.y - event.clientY;
        if (Math.hypot(drag.startY - event.clientY, drag.startX - event.clientX) > 6) drag.moved = true;
        position += dy * .004;
        const now = performance.now();
        velocity = Math.max(-2.5, Math.min(2.5, dy * .004 / Math.max(.016, (now - drag.time) / 1000)));
        drag.y = event.clientY;
        drag.time = now;
        if (reduced.matches) draw(0);
      } else {
        if (event.pointerType === 'touch') return;
        pointerPosition = { clientX: event.clientX, clientY: event.clientY };
        updateHover(pointerPosition, performance.now());
        stage.style.cursor = hovered === null ? 'grab' : 'pointer';
      }
    };
    const onPointerUp = event => {
      if (!drag) return;
      const click = !drag.moved;
      drag = null;
      const mesh = click ? hit(event, true) : null;
      if (mesh) {
        selectedMesh = mesh;
        const index = mesh.userData.project;
        select(projects[index].id, { view: 'projects', index });
      }
    };
    const onPointerCancel = () => { drag = null; };
    const onPointerLeave = () => {
      hovered = null; pointerPosition = null; hoverMissSince = null;
    };
    const onKeyDown = event => {
      if (!active || assemblyTarget !== 1) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const index = mod(Math.round(position), projects.length);
        selectedMesh = null;
        select(projects[index].id, { view: 'projects', index });
        return;
      }
      if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      position = mod(position + (event.key === 'ArrowDown' ? 1 : -1), projects.length);
      velocity = 0;
      if (reduced.matches) draw(0);
    };
    const onReducedChange = () => {
      if (!active) return;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      last = 0;
      if (reduced.matches) draw(0);
      else frame = requestAnimationFrame(draw);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onPointerUp);
    stage.addEventListener('pointercancel', onPointerCancel);
    stage.addEventListener('pointerleave', onPointerLeave);
    stage.addEventListener('keydown', onKeyDown);
    reduced.addEventListener?.('change', onReducedChange);
    window.addEventListener('resize', resize);
    return {
      getState() { return { position, velocity, rotation, autoSpeed, hovered, assembly }; },
      getRect(index) {
        const candidates = meshes.filter(m => m.visible && m.userData.project === index);
        const measure = mesh => window.ProjectTransition?.bounds(mesh, camera, renderer.domElement) || null;
        if (candidates.includes(selectedMesh)) {
          const rect = measure(selectedMesh);
          if (rect) return rect;
        }
        // Keyboard and history selection may have multiple copies on the spiral.
        const measured = candidates.map(mesh => ({ mesh, rect: measure(mesh) })).filter(item => item.rect);
        function score(r) {
          const width = Math.max(0, Math.min(innerWidth, r.left + r.width) - Math.max(0, r.left));
          const height = Math.max(0, Math.min(innerHeight, r.top + r.height) - Math.max(0, r.top));
          return width * height / (1 + Math.abs(r.top + r.height / 2 - innerHeight / 2) / innerHeight);
        }
        measured.sort((a, b) => score(b.rect) - score(a.rect));
        selectedMesh = measured[0]?.mesh || null;
        return measured[0]?.rect || null;
      },
      getSource(index) {
        const rect = this.getRect(index);
        return rect && { rect, renderer, scene, camera, mesh: selectedMesh };
      },
      renderHeld() {
        resize();
        renderer.render(scene, camera);
      },
      hold() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        active = false;
        held = true;
        last = 0;
        drag = null;
      },
      start() {
        exitComplete = null;
        assemblyTarget = 1;
        if (active) return;
        active = true;
        last = 0;
        if (held) {
          held = false;
          hovered = null;
          pointerPosition = null;
          if (reduced.matches) draw(0);
          else frame = requestAnimationFrame(draw);
          return;
        }
        hovered = null;
        pointerPosition = null;
        hoverMissSince = null;
        assembly = reduced.matches ? 1 : 0;
        autoSpeed = 0;
        resize();
        if (!reduced.matches) frame = requestAnimationFrame(draw);
        else draw(0);
      },
      exit(done) {
        if (!active) { done?.(); return; }
        assemblyTarget = 0;
        exitComplete = done;
        drag = null;
        hovered = null;
        pointerPosition = null;
        hoverMissSince = null;
        if (reduced.matches || assembly === 0) {
          if (frame !== null) cancelAnimationFrame(frame);
          finishExit();
        }
      },
      stop() {
        active = false;
        held = false;
        selectedMesh = null;
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        last = 0;
        drag = null;
        hovered = null;
        pointerPosition = null;
        hoverMissSince = null;
        exitComplete = null;
        assembly = assemblyTarget = 0;
      },
      step(direction) {
        position = mod(position + direction, projects.length);
        velocity = 0;
        if (active && reduced.matches) draw(0);
      }
    };
  }
  // Keep the images and selection usable when WebGL is unavailable.
  function createFallback(stage, projects, select) {
    if (!stage || !projects.length) return null;
    const image = document.createElement('img');
    image.className = 'cylinder-fallback-image';
    image.draggable = false;
    stage.appendChild(image);
    let index = 0, active = false, startY = null, lastWheel = 0;
    function show() {
      image.src = projects[index].image;
      image.alt = projects[index].title;
      stage.setAttribute('aria-label', projects[index].title + '. Use arrow keys to explore and Enter to open.');
    }
    function step(direction) {
      index = (index + direction + projects.length) % projects.length;
      show();
    }
    const onWheel = event => {
      if (!active || !event.deltaY) return;
      event.preventDefault();
      const now = performance.now();
      if (now - lastWheel > 180) { step(Math.sign(event.deltaY)); lastWheel = now; }
    };
    const onKeyDown = event => {
      if (!active) return;
      if (['ArrowUp', 'ArrowDown', 'Enter', ' '].includes(event.key)) event.preventDefault();
      if (event.key === 'ArrowUp') step(-1);
      if (event.key === 'ArrowDown') step(1);
      if (event.key === 'Enter' || event.key === ' ') select(projects[index].id, { view: 'projects', index });
    };
    const onPointerDown = event => {
      if (!active || !event.isPrimary || event.button !== 0) return;
      startY = event.clientY;
      stage.setPointerCapture(event.pointerId);
    };
    const onPointerUp = event => {
      if (!active || startY === null) return;
      const distance = startY - event.clientY;
      startY = null;
      if (Math.abs(distance) > 25) step(Math.sign(distance));
      else {
        const rect = image.getBoundingClientRect();
        if (event.clientX >= rect.left && event.clientX <= rect.right &&
            event.clientY >= rect.top && event.clientY <= rect.bottom) select(projects[index].id, { view: 'projects', index });
      }
    };
    const onPointerCancel = () => { startY = null; };
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('keydown', onKeyDown);
    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointerup', onPointerUp);
    stage.addEventListener('pointercancel', onPointerCancel);
    return {
      start() { active = true; show(); },
      hold() { active = false; },
      getRect() { return image.getBoundingClientRect(); },
      getSource() { return { rect: image.getBoundingClientRect() }; },
      exit(done) { active = false; startY = null; done?.(); },
      stop() { active = false; startY = null; },
      destroy() {
        this.stop();
        stage.removeEventListener('wheel', onWheel);
        stage.removeEventListener('keydown', onKeyDown);
        stage.removeEventListener('pointerdown', onPointerDown);
        stage.removeEventListener('pointerup', onPointerUp);
        stage.removeEventListener('pointercancel', onPointerCancel);
        image.remove();
      }
    };
  }
  window.ProjectCylinder = { create, createFallback };
})();
