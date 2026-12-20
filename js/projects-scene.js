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
        float coord = mix(vUv.y, 1.0 - vUv.y, direction);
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
    let motion = null, poses = null, motionBase = null;
    let autoSpeed = 0, pointerPosition = null, lastHitTime = 0, hoverMissSince = null;
    let offscreenY = 4, clipMatrix = null;
    const normalSpeed = .18, inspectionSpeed = .028;
    const entranceDuration = .96, exitDuration = .66;
    const easeOut = t => 1 - Math.pow(1 - t, 3);
    const easeIn = t => t * t;
    const clamp = t => Math.max(0, Math.min(1, t));
    const restVisibility = y => clamp((revealRange - Math.abs(y)) / revealSpan);
    function panelBase(slot) {
      const index = (motionBase ?? Math.floor(position)) + slot - 5;
      return { index, y: (position - index) * spacing, angle: (index - position) * turn + rotation };
    }
    // Find where a panel first touches the bottom clip plane along its helix.
    // This gives the next environment a visible edge at the handoff itself.
    function entranceEdge(slot) {
      const base = panelBase(slot), e = clipMatrix.elements;
      const vertices = geometry.attributes.position;
      function topAt(y) {
        const angle = base.angle - (y - base.y) / spacing * turn;
        const c = Math.cos(angle), s = Math.sin(angle);
        let top = -Infinity;
        for (let i = 0; i < vertices.count; i++) {
          const x = c * vertices.getX(i) + s * vertices.getZ(i);
          const z = -s * vertices.getX(i) + c * vertices.getZ(i);
          const py = y + vertices.getY(i);
          top = Math.max(top, (e[1] * x + e[5] * py + e[9] * z + e[13]) /
            (e[3] * x + e[7] * py + e[11] * z + e[15]));
        }
        return top;
      }
      let low = -offscreenY, high = 0;
      for (let i = 0; i < 16; i++) {
        const mid = (low + high) / 2;
        if (topAt(mid) < -.995) low = mid;
        else high = mid;
      }
      return high;
    }
    // Rebase from the last rendered poses, including the helix velocity. A
    // reversal never changes the position or shader uniforms at the handoff.
    function beginMotion(target, fresh = false) {
      assemblyTarget = target;
      if (!motion) motionBase = Math.floor(position);
      if (fresh || !poses) {
        poses = meshes.map((_, slot) => {
          return { y: -offscreenY, visibility: 0, direction: 0, velocity: 0 };
        });
        if (clipMatrix) {
          const candidates = poses.map((_, slot) => ({ slot, y: panelBase(slot).y }))
            .filter(p => p.y < 0 && restVisibility(p.y) === 1)
            .sort((a, b) => Math.abs(a.y + 1.5) - Math.abs(b.y + 1.5));
          if (candidates.length) {
            const slot = candidates[0].slot;
            poses[slot].y = entranceEdge(slot);
            poses[slot].visibility = 1;
          }
        }
        assembly = 0;
      }
      const reversing = !fresh && !!motion;
      motion = {
        target, elapsed: 0, reversing,
        duration: target ? entranceDuration : exitDuration,
        panels: poses.map((pose, slot) => {
          const base = panelBase(slot);
          const topness = clamp((base.y + revealRange) / (2 * revealRange));
          return { from: { ...pose }, toY: target ? base.y : offscreenY,
            toVisibility: target ? restVisibility(base.y) : (pose.visibility > 0 ? 1 : 0),
            toDirection: target ? +(base.y > 0) : 1,
            delay: reversing ? 0 : topness * .12 };
        })
      };
    }
    function updateMotion(dt) {
      if (!motion) return;
      motion.elapsed += dt / motion.duration;
      const progress = reduced.matches ? 1 : clamp(motion.elapsed);
      const { target, reversing, duration } = motion;
      assembly = target ? progress : 1 - progress;
      motion.panels.forEach((panel, slot) => {
        const { from, toY, toVisibility, toDirection, delay } = panel;
        const t = clamp((progress - delay) / (1 - delay));
        const seconds = duration * (1 - delay);
        let p, derivative;
        if (reversing) {
          // Cubic Hermite interpolation retains the incoming vertical speed
          // and arrives at rest. The helix converts that speed to rotation.
          p = t * t * (3 - 2 * t);
          const tangent = t * (t - 1) * (t - 1);
          const delta = toY - from.y;
          poses[slot].y = from.y + delta * p + from.velocity * seconds * tangent;
          poses[slot].velocity = (delta * 6 * t * (1 - t) +
            from.velocity * seconds * (3 * t * t - 4 * t + 1)) / seconds;
        } else {
          p = target ? easeOut(t) : easeIn(t);
          derivative = target ? 3 * (1 - t) ** 2 : 2 * t;
          poses[slot].y = from.y + (toY - from.y) * p;
          poses[slot].velocity = progress < delay ? 0 : (toY - from.y) * derivative / seconds;
        }
        const blend = t * t * (3 - 2 * t);
        poses[slot].visibility = from.visibility + (toVisibility - from.visibility) * blend;
        poses[slot].direction = from.direction + (toDirection - from.direction) * blend;
      });
      if (progress === 1) { motion = null; motionBase = null; }
    }
    // Keep direct dragging and keyboard steps continuous even while the
    // entrance is assembling. Keep each slot attached to its project until
    // the transition ends, including across the cyclic position boundary.
    function movePosition(delta) {
      const previous = position;
      position = mod(position + delta, projects.length);
      if (!motion) return;
      motionBase += Math.round(position - previous - delta);
      const shift = delta * spacing;
      poses.forEach(pose => { pose.y += shift; });
      motion.panels.forEach((panel, slot) => {
        panel.from.y += shift;
        if (motion.target) {
          const base = panelBase(slot);
          panel.toY += shift;
          panel.toVisibility = restVisibility(base.y);
          panel.toDirection = +(base.y > 0);
        }
      });
    }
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
      camera.updateMatrixWorld(true);
      // Solve both clip planes for the entire cylinder, including its radial
      // extent and panel height. The endpoint is beyond the viewport at any
      // angle, with a small margin for floating-point error.
      clipMatrix = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const clip = clipMatrix.elements;
      offscreenY = Math.max(...[1, -1].map(sign => {
        const slope = sign * (sign * clip[5] - clip[7]);
        const radial = radius * Math.hypot(sign * clip[1] - clip[3], sign * clip[9] - clip[11]);
        const constant = sign * clip[13] - clip[15];
        return (radial - constant) / slope + panelHeight / 2 + .05;
      }));
      renderer.setSize(w, h);
      if (motion && poses) beginMotion(assemblyTarget);
      if (active && reduced.matches) draw(0);
    }
    function draw(time) {
      frame = null;
      if (!active) return;
      const dt = last ? Math.min((time - last) / 1000, .05) : 0;
      last = time;
      updateMotion(dt);
      if (reduced.matches && !motion) assembly = assemblyTarget;
      const finishing = assemblyTarget === 0 && !motion;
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
      meshes.forEach((mesh, slot) => {
        const { index, y, angle } = panelBase(slot);
        const pose = motion ? poses[slot] : {
          y: assemblyTarget ? y : offscreenY,
          visibility: assemblyTarget ? restVisibility(y) : 1,
          direction: assemblyTarget ? +(y > 0) : 1, velocity: 0
        };
        if (!poses) poses = [];
        poses[slot] = pose;
        const animatedY = pose.y;
        const visibility = pose.visibility;
        mesh.visible = visibility > 0;
        const projectIndex = mod(index, projects.length);
        const uniform = mesh.material.uniforms;
        uniform.image.value = textures[projectIndex];
        const image = textures[projectIndex].image;
        if (image && image.width && image.height) uniform.aspect.value = image.width / image.height;
        // A vertical wipe at the lower edge and a soft exit at the upper edge.
        uniform.direction.value = pose.direction;
        uniform.visibility.value = visibility;
        // Rolling by travel * turn / spacing keeps each panel on the cylinder's
        // own helix. The rotation decreases on both entrance and exit, which
        // is the same direction the autonomous spin continues afterwards.
        mesh.position.set(0, animatedY, 0);
        mesh.rotation.y = angle - (animatedY - y) / spacing * turn;
        mesh.userData.project = projectIndex;
      });
      renderer.render(scene, camera);
      // Recheck a stationary pointer as the panels move underneath it.
      if (pointerPosition && assemblyTarget === 1 && time - lastHitTime > 70) {
        lastHitTime = time;
        updateHover(pointerPosition, time);
        stage.style.cursor = hovered === null ? 'grab' : 'pointer';
      }
      if (finishing) finishExit();
      else if (!reduced.matches) frame = requestAnimationFrame(draw);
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
        const coord = h.uv.y + (1 - 2 * h.uv.y) * u.direction.value;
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
        movePosition(dy * .004);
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
      movePosition(event.key === 'ArrowDown' ? 1 : -1);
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
        if (active) {
          if (assemblyTarget !== 1) beginMotion(1);
          return;
        }
        assemblyTarget = 1;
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
        motion = null;
        poses = null;
        motionBase = null;
        assembly = reduced.matches ? 1 : 0;
        autoSpeed = 0;
        resize();
        if (!reduced.matches) {
          beginMotion(1, true);
          draw(performance.now());
        }
        else draw(0);
      },
      exit(done) {
        if (!active) { done?.(); return; }
        exitComplete = done;
        drag = null;
        hovered = null;
        pointerPosition = null;
        hoverMissSince = null;
        if (reduced.matches) {
          assemblyTarget = 0;
          motion = null;
          if (frame !== null) cancelAnimationFrame(frame);
          finishExit();
        } else if (assemblyTarget !== 0) beginMotion(0);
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
        motion = null;
        poses = null;
        motionBase = null;
        assembly = assemblyTarget = 0;
      },
      step(direction) {
        movePosition(direction);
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
