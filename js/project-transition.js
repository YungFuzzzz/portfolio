/* Shared image motion using the source renderer and its actual mesh/texture. */
(function () {
  'use strict';
  let running = null;
  const ease = t => t * t * t * (t * (t * 6 - 15) + 10);
  function bounds(mesh, camera, canvas) {
    if (!mesh?.geometry?.attributes?.position || !camera || !canvas) return null;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    const points = mesh.geometry.attributes.position, v = new THREE.Vector3();
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let i = 0; i < points.count; i++) {
      v.fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld).project(camera);
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) continue;
      const x = r.left + (v.x + 1) * r.width / 2, y = r.top + (1 - v.y) * r.height / 2;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    if (right <= 0 || bottom <= 0 || left >= innerWidth || top >= innerHeight ||
        right - left < 2 || bottom - top < 2) return null;
    return { left, top, width: right - left, height: bottom - top };
  }
  function cover(image, width, height) {
    const aspect = (image.naturalWidth || image.width) / (image.naturalHeight || image.height) || 1;
    const viewport = width / height;
    return aspect > viewport ? [viewport / aspect, 1] : [1, aspect / viewport];
  }
  function clonePath(root, mesh) {
    const path = [];
    for (let node = mesh; node !== root; node = node.parent) {
      if (!node?.parent) throw Error('Mesh is outside its scene');
      path.unshift(node.parent.children.indexOf(node));
    }
    return path;
  }
  function orientation(mesh, camera) {
    const pos = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv;
    const corners = [[0, 0], [1, 0], [0, 1]].map(([x, y]) => {
      let best = Infinity, index = 0;
      for (let i = 0; i < uv.count; i++) {
        const d = (uv.getX(i) - x) ** 2 + (uv.getY(i) - y) ** 2;
        if (d < best) { best = d; index = i; }
      }
      return new THREE.Vector3().fromBufferAttribute(pos, index).applyMatrix4(mesh.matrixWorld).project(camera);
    });
    const [a, b, c] = corners, dx = b.x - a.x, dy = b.y - a.y;
    const flip = dx * (c.y - a.y) - dy * (c.x - a.x) < 0;
    const targetAngle = flip ? Math.PI : 0;
    const angle = Math.atan2(Math.sin(targetAngle - Math.atan2(dy, dx)), Math.cos(targetAngle - Math.atan2(dy, dx)));
    return { flip: +flip, angle };
  }
  const declarations = `
    uniform float sharedProgress;
    uniform float sharedFlip;
    uniform float sharedAngle;
    uniform vec2 sharedCenter;
    uniform vec2 sharedCover;
    uniform float sharedOpacity;
  `;
  const project = `
    vec4 sharedClip = gl_Position;
    vec2 sharedStart = sharedClip.xy / sharedClip.w;
    float sharedA = sharedAngle * sharedProgress;
    float sharedC = cos(sharedA), sharedS = sin(sharedA);
    vec2 sharedRotated = mat2(sharedC, sharedS, -sharedS, sharedC) * (sharedStart - sharedCenter);
    vec2 sharedUv = vec2(mix(uv.x, 1.0 - uv.x, sharedFlip), uv.y);
    vec2 sharedEnd = sharedUv * 2.0 - 1.0;
    vec2 sharedXY = mix(sharedCenter + sharedRotated, sharedEnd, sharedProgress);
    float sharedW = mix(sharedClip.w, 1.0, sharedProgress);
    gl_Position = vec4(sharedXY * sharedW, mix(sharedClip.z / sharedClip.w, 0.0, sharedProgress) * sharedW, sharedW);
  `;
  function makeMaterial(original, uniforms) {
    const material = original.clone();
    material.depthTest = false;
    material.depthWrite = false;
    if (original.isShaderMaterial) {
      // Share the loaded texture rather than cloning GPU resources.
      Object.keys(original.uniforms).forEach(key => { material.uniforms[key].value = original.uniforms[key].value; });
      Object.assign(material.uniforms, uniforms);
      material.vertexShader = declarations + original.vertexShader.replace(
        'gl_Position = projectionMatrix * mv;', 'gl_Position = projectionMatrix * mv;' + project);
      material.fragmentShader = declarations + original.fragmentShader
        .replace('vec4 color = texture2D(image, sampleUv);',
          'sampleUv = mix(sampleUv, (vec2(mix(vUv.x, 1.0 - vUv.x, sharedFlip), vUv.y) - .5) * sharedCover + .5, sharedProgress);\n        vec4 color = texture2D(image, sampleUv);')
        .replace('gl_FragColor = vec4(color.rgb * light, edge * smoothstep(0.0, .18, visibility));',
          'gl_FragColor = vec4(color.rgb * mix(light, 1.0, sharedProgress), mix(edge * smoothstep(0.0, .18, visibility), 1.0, sharedProgress));');
    } else if (original.isMeshBasicMaterial && original.map) {
      uniforms.sharedOpacity = { value: original.opacity };
      material.opacity = 1;
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = declarations + shader.vertexShader
          .replace('#include <uv_vertex>', `#include <uv_vertex>
            #ifdef USE_MAP
            vMapUv = mix(vMapUv, (vec2(mix(uv.x, 1.0 - uv.x, sharedFlip), uv.y) - .5) * sharedCover + .5, sharedProgress);
            #endif`)
          .replace('#include <project_vertex>', '#include <project_vertex>' + project);
        shader.fragmentShader = declarations + shader.fragmentShader.replace(
          '#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a *= mix(sharedOpacity, 1.0, sharedProgress);');
      };
      material.customProgramCacheKey = () => 'shared-project-image-v1';
    } else {
      material.dispose();
      return null;
    }
    material.needsUpdate = true;
    return material;
  }
  function createSurface(source, image) {
    const { renderer, scene, camera, mesh, rect } = source;
    const canvas = renderer.domElement, viewport = canvas.getBoundingClientRect();
    // Both scene canvases normally occupy the viewport. Keep their pixel ratio.
    const root = document.documentElement;
    if (Math.abs(viewport.left) > 1 || Math.abs(viewport.top) > 1 ||
        Math.abs(viewport.width - root.clientWidth) > 2 || Math.abs(viewport.height - root.clientHeight) > 2) return null;
    mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    const orientationState = orientation(mesh, camera);
    const center = new THREE.Vector2(
      ((rect.left + rect.width / 2) / viewport.width) * 2 - 1,
      1 - ((rect.top + rect.height / 2) / viewport.height) * 2
    );
    const crop = cover(image, viewport.width, viewport.height);
    const uniforms = {
      sharedProgress: { value: 0 }, sharedFlip: { value: orientationState.flip },
      sharedAngle: { value: orientationState.angle }, sharedCenter: { value: center },
      sharedCover: { value: new THREE.Vector2(...crop) }
    };
    const material = makeMaterial(mesh.material, uniforms);
    if (!material) return null;
    const backgroundScene = scene.clone(true);
    const selected = clonePath(scene, mesh).reduce((node, index) => node.children[index], backgroundScene);
    selected.visible = false;
    const background = document.createElement('canvas');
    background.width = canvas.width; background.height = canvas.height;
    const ctx = background.getContext('2d');
    try {
      renderer.render(backgroundScene, camera);
      ctx.drawImage(canvas, 0, 0);
    } finally {
      renderer.render(scene, camera);
    }
    const panel = mesh.clone();
    panel.material = material;
    panel.matrixAutoUpdate = false;
    panel.matrix.copy(mesh.matrixWorld);
    panel.matrixWorldNeedsUpdate = true;
    const transitionScene = new THREE.Scene();
    transitionScene.add(panel);
    return { background, canvas, renderer, scene: transitionScene, camera, material, uniforms };
  }
  function cancel() {
    if (!running) return;
    const current = running;
    running = null;
    current.cancel();
    current.cleanup?.();
  }
  function play({ image, source, rect, reverse = false, complete, cleanup }) {
    cancel();
    if (!rect || matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) {
      complete();
      return;
    }
    const img = new Image();
    let frame = null, layer = null, surface = null, marker = null, canvas = null, resize = null, timeout = null, settled = false;
    const release = () => {
      if (timeout !== null) { clearTimeout(timeout); timeout = null; }
      img.onload = null;
      img.onerror = null;
      if (frame !== null) cancelAnimationFrame(frame);
      if (resize) window.removeEventListener('resize', resize);
      if (marker && canvas) {
        canvas.classList.remove('project-transition__canvas');
        marker.replaceWith(canvas);
        source.renderer.render(source.scene, source.camera);
      }
      surface?.material.dispose();
      layer?.remove();
    };
    const current = { cleanup, cancel: release };
    running = current;
    const finish = () => {
      if (running !== current || settled) return;
      settled = true;
      running = null;
      // The decoded image is handed to the hero in the same frame.
      complete(reverse ? undefined : img);
      release();
    };
    const fail = () => {
      if (running !== current || settled) return;
      settled = true;
      running = null;
      try { cleanup?.(); } finally {
        complete();
        release();
      }
    };
    const start = () => {
      if (running !== current || settled) return;
      if (timeout !== null) { clearTimeout(timeout); timeout = null; }
      try { if (source?.mesh) surface = createSurface(source, img); } catch (error) {
        console.warn('Shared image surface unavailable', error);
      }
      if (!surface) { finish(); return; }
      layer = document.createElement('div');
      layer.className = 'project-transition';
      layer.setAttribute('aria-hidden', 'true');
      surface.background.className = 'project-transition__background';
      canvas = surface.canvas;
      marker = document.createComment('project canvas');
      canvas.replaceWith(marker);
      canvas.classList.add('project-transition__canvas');
      layer.append(surface.background, canvas);
      document.body.append(layer);
      const startTime = performance.now(), duration = 950;
      const draw = now => {
        const t = Math.min(1, (now - startTime) / duration);
        const p = ease(Math.max(0, t));
        surface.uniforms.sharedProgress.value = reverse ? 1 - p : p;
        const progress = surface.uniforms.sharedProgress.value;
        surface.background.style.opacity = String(1 - ease(Math.max(0, Math.min(1, (progress - .38) / .62))));
        surface.renderer.render(surface.scene, surface.camera);
        if (t === 1) finish();
        else frame = requestAnimationFrame(draw);
      };
      resize = finish;
      window.addEventListener('resize', resize, { once: true });
      draw(startTime);
    };
    timeout = window.setTimeout(fail, 4000);
    if (img.decode) {
      img.src = image;
      img.decode().then(start, fail);
    } else {
      img.onload = start;
      img.onerror = fail;
      img.src = image;
    }
  }
  window.ProjectTransition = { bounds, cover, ease, play, cancel, isRunning: () => !!running };
})();
