/* The About installation uses a perspective portrait and a softly lit
   background. Its HTML content remains usable if WebGL is unavailable. */
(function () {
  'use strict';

  function create(view) {
    const T = window.THREE;
    const space = view?.querySelector('.about-space');
    const image = view?.querySelector('.about-layout__image');
    const frame = view?.querySelector('.about-layout__image-frame');
    if (!T || !space || !image || !frame) return null;

    let renderer;
    try {
      renderer = new T.WebGLRenderer({ alpha: false, antialias: true });
    } catch (error) {
      return null;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.setAttribute('aria-hidden', 'true');
    space.appendChild(renderer.domElement);

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(40, 1, .1, 50);
    camera.position.z = 10;

    // Clip-space lighting field, drawn behind the portrait.
    const backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      depthTest: false, depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.999, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        void main() {
          float light = 1.0 - smoothstep(0.0, 0.9, distance(vUv, vec2(.38, .64)));
          vec3 tone = mix(vec3(.81, .80, .77), vec3(.99, .99, .98), light);
          gl_FragColor = vec4(tone, 1.0);
          #include <colorspace_fragment>
        }`
    }));
    backdrop.frustumCulled = false;
    backdrop.renderOrder = -1;
    scene.add(backdrop);

    const material = new T.ShaderMaterial({
      uniforms: {
        picture: { value: null },
        imageAspect: { value: 1 },
        frameAspect: { value: 1 }
      },
      side: T.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        void main() {
          vUv = uv;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D picture;
        uniform float imageAspect;
        uniform float frameAspect;
        varying vec2 vUv;
        varying vec3 vNormal;
        void main() {
          vec2 p = vUv;
          if (imageAspect > frameAspect) p.x = (p.x - .5) * frameAspect / imageAspect + .5;
          else p.y = (p.y - .5) * imageAspect / frameAspect + .5;
          vec3 color = texture2D(picture, p).rgb;
          float gray = dot(color, vec3(.2126, .7152, .0722));
          float light = .9 + .1 * max(dot(normalize(vNormal), normalize(vec3(-.3, .4, 1.0))), 0.0);
          gl_FragColor = vec4(vec3(gray) * light, 1.0);
          #include <colorspace_fragment>
        }`
    });
    const portrait = new T.Mesh(new T.PlaneGeometry(1, 1), material);
    portrait.visible = false;
    scene.add(portrait);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    let active = false, raf = null, texture = null, lost = false;
    let renderWidth = 0, renderHeight = 0;
    let x = 0, y = 0, targetX = 0, targetY = 0;

    function render() {
      raf = null;
      if (!active || lost) return;
      const bounds = view.getBoundingClientRect();
      const rect = frame.getBoundingClientRect();
      if (!bounds.width || !bounds.height || !rect.width || !rect.height) return;
      if (renderWidth !== bounds.width || renderHeight !== bounds.height) {
        renderWidth = bounds.width;
        renderHeight = bounds.height;
        renderer.setSize(renderWidth, renderHeight, false);
      }
      camera.aspect = bounds.width / bounds.height;
      camera.updateProjectionMatrix();
      const worldHeight = 2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      const unit = worldHeight / bounds.height;
      portrait.position.set(
        (rect.left + rect.width / 2 - bounds.left - bounds.width / 2) * unit,
        -(rect.top + rect.height / 2 - bounds.top - bounds.height / 2) * unit, 0
      );
      portrait.scale.set(rect.width * unit, rect.height * unit, 1);
      material.uniforms.frameAspect.value = rect.width / rect.height;
      if (reduced.matches || !fine.matches) { targetX = 0; targetY = 0; x = 0; y = 0; }
      x += (targetX - x) * .16;
      y += (targetY - y) * .16;
      portrait.rotation.set(y * .035, -.085 + x * .055, 0);
      portrait.visible = !!texture;
      renderer.render(scene, camera);
      if (texture) image.classList.add('is-rendered');
      if (Math.abs(targetX - x) + Math.abs(targetY - y) > .001) schedule();
    }
    function schedule() {
      if (active && !lost && raf === null) raf = requestAnimationFrame(render);
    }
    // Three.js uses the source's width and height for texture allocation.
    // A detached image retains its intrinsic dimensions instead of the
    // responsive dimensions of the displayed HTML image.
    const source = new Image();
    function loadImage() {
      if (!source.naturalWidth || texture) return;
      texture = new T.Texture(source);
      texture.colorSpace = T.SRGBColorSpace;
      texture.needsUpdate = true;
      material.uniforms.picture.value = texture;
      material.uniforms.imageAspect.value = source.naturalWidth / source.naturalHeight;
      schedule();
    }
    function move(event) {
      if (!active || reduced.matches || !fine.matches || event.pointerType !== 'mouse') return;
      const rect = view.getBoundingClientRect();
      targetX = (event.clientX - rect.left) / rect.width * 2 - 1;
      targetY = (event.clientY - rect.top) / rect.height * 2 - 1;
      schedule();
    }
    function reset() { targetX = 0; targetY = 0; schedule(); }
    const onContextLost = event => {
      event.preventDefault();
      lost = true;
      renderer.domElement.hidden = true;
      image.classList.remove('is-rendered');
    };
    const onContextRestored = () => {
      lost = false;
      renderer.domElement.hidden = false;
      schedule();
    };
    source.addEventListener('load', loadImage);
    source.src = image.currentSrc || image.src;
    view.addEventListener('pointermove', move);
    view.addEventListener('pointerleave', reset);
    const observer = new ResizeObserver(schedule);
    observer.observe(view);
    observer.observe(frame);
    reduced.addEventListener?.('change', reset);
    fine.addEventListener?.('change', reset);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
    if (source.complete) loadImage();

    return {
      start() {
        active = true;
        // The portrait is lazy-loaded in the markup.
        image.loading = 'eager';
        if (source.complete) loadImage();
        schedule();
      },
      stop() {
        active = false;
        if (raf !== null) cancelAnimationFrame(raf);
        raf = null;
        x = y = targetX = targetY = 0;
      },
      destroy() {
        this.stop();
        observer.disconnect();
        source.removeEventListener('load', loadImage);
        view.removeEventListener('pointermove', move);
        view.removeEventListener('pointerleave', reset);
        reduced.removeEventListener?.('change', reset);
        fine.removeEventListener?.('change', reset);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        renderer.domElement.remove();
        backdrop.geometry.dispose();
        backdrop.material.dispose();
        portrait.geometry.dispose();
        material.dispose();
        texture?.dispose();
        renderer.dispose();
      }
    };
  }

  window.AboutEnvironment = { create };
})();
