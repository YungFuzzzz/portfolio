/**
 * Image ring around the wordmark.
 * - One continuous ring mesh (single geometry) with an atlas texture.
 * - Shader-driven hover "pop" and smooth circular mapping.
 * - Vertical ring, slightly slanted/turned.
 * - Scroll speeds up spin; hover pops an image out.
 *
 * Add or remove image paths in RING_IMAGES to change the ring.
 */
const RING_IMAGES = [
    "assets/img/3xl.webp",
    "assets/img/stapler.webp",
    "assets/img/orsay.webp",
    "assets/img/monday.webp",
    "assets/img/10xl.webp",
    "assets/img/3xl.webp",
    "assets/img/stapler.webp",
    "assets/img/orsay.webp",
    "assets/img/monday.webp",
    "assets/img/10xl.webp",
    "assets/img/3xl.webp",
    "assets/img/stapler.webp",
];

(function initImageRing() {
    const container = document.getElementById("ring-stage");
    if (!container || typeof THREE === "undefined") return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // --- Renderer / Scene / Camera ---
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 8);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // --- Ring config ---
    const COUNT = RING_IMAGES.length;
    const RADIUS = 3.15;     // ring radius (world units)
    const HEIGHT = 1.1;      // ribbon height
    const RADIAL_SEGMENTS = 180; // smooth circle
    const TILE_H = 512;      // atlas tile resolution (perf-friendly)

    // Tile width based on the arc length per segment so images aren't stretched oddly
    const circumference = 2 * Math.PI * RADIUS;
    const segArc = circumference / COUNT;
    const TILE_W = Math.round(TILE_H * (segArc / HEIGHT));

    // --- Build atlas texture (single texture for the whole ring) ---
    const atlasCanvas = document.createElement("canvas");
    atlasCanvas.width = TILE_W * COUNT;
    atlasCanvas.height = TILE_H;
    const atlasCtx = atlasCanvas.getContext("2d");
    atlasCtx.fillStyle = "#ececec";
    atlasCtx.fillRect(0, 0, atlasCanvas.width, atlasCanvas.height);

    const atlasTexture = new THREE.CanvasTexture(atlasCanvas);
    atlasTexture.colorSpace = THREE.SRGBColorSpace;
    atlasTexture.minFilter = THREE.LinearFilter;
    atlasTexture.magFilter = THREE.LinearFilter;
    atlasTexture.wrapS = THREE.ClampToEdgeWrapping;
    atlasTexture.wrapT = THREE.ClampToEdgeWrapping;
    atlasTexture.generateMipmaps = false; // canvas atlas; avoids power-of-two issues

    function drawCover(ctx, img, x, y, w, h) {
        const imgAspect = img.width / img.height;
        const boxAspect = w / h;
        let sx, sy, sw, sh;
        if (imgAspect > boxAspect) {
            sh = img.height;
            sw = sh * boxAspect;
            sx = (img.width - sw) / 2;
            sy = 0;
        } else {
            sw = img.width;
            sh = sw / boxAspect;
            sx = 0;
            sy = (img.height - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
    }

    // Load images progressively into the atlas
    RING_IMAGES.forEach((src, i) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            drawCover(atlasCtx, img, i * TILE_W, 0, TILE_W, TILE_H);
            atlasTexture.needsUpdate = true;
            if (prefersReduced) renderOnce();
        };
        img.onerror = () => {
            // leave placeholder tile
        };
        img.src = src;
    });

    // --- Geometry: one continuous cylinder/ribbon (open-ended) ---
    // Default cylinder axis is Y: a standing vertical ring.
    // Camera sees the front arc (z>0) in front of the wordmark and back arc behind it.
    const geometry = new THREE.CylinderGeometry(
        RADIUS, RADIUS, HEIGHT,
        RADIAL_SEGMENTS, 1, true
    );

    // --- Shader material (single part, continuous mapping + hover pop) ---
    const uniforms = {
        uMap: { value: atlasTexture },
        uHoverIndex: { value: -1.0 },
        uHoverAmount: { value: 0.0 },
        uCount: { value: COUNT },
        uOpacity: { value: 1.0 },
    };

    const material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: true,
        vertexShader: `
            uniform float uHoverIndex;
            uniform float uHoverAmount;
            uniform float uCount;
            varying vec2 vUv;
            varying vec3 vNormalW;
            varying vec3 vPosW;

            void main() {
                vUv = uv;
                vec3 pos = position;

                // Which segment is this vertex in? uv.x spans the full circle [0,1).
                float segF = uv.x * uCount;
                float segIndex = floor(mod(segF + uCount, uCount));

                // Smooth hover displacement for the hovered segment.
                float hover = 0.0;
                if (uHoverIndex >= -0.5) {
                    // Distance in segment units from hovered segment center
                    float center = uHoverIndex + 0.5;
                    float d = abs(segF - center);
                    // handle wrap-around seam
                    d = min(d, uCount - d);
                    // soft falloff across the segment (0 at center, ~0.6 at edges)
                    float t = clamp(1.0 - d * 1.4, 0.0, 1.0);
                    hover = smoothstep(0.0, 1.0, t) * uHoverAmount;
                }

                // Push outward along normal (radial) for a clean pop-out.
                pos += normal * hover * 0.38;

                vec4 worldPos = modelMatrix * vec4(pos, 1.0);
                vPosW = worldPos.xyz;
                vNormalW = normalize(mat3(modelMatrix) * normal);

                gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
        `,
        fragmentShader: `
            uniform sampler2D uMap;
            uniform float uOpacity;
            varying vec2 vUv;
            varying vec3 vNormalW;
            varying vec3 vPosW;

            void main() {
                vec4 tex = texture2D(uMap, vUv);

                // Subtle depth shading so the ring reads as a 3D circle.
                vec3 N = normalize(vNormalW);
                vec3 V = normalize(cameraPosition - vPosW);
                float ndv = abs(dot(N, V));
                float shade = 0.72 + 0.28 * pow(ndv, 0.6);

                gl_FragColor = vec4(tex.rgb * shade, tex.a * uOpacity);
            }
        `,
    });

    const ringMesh = new THREE.Mesh(geometry, material);

    // --- Groups: tilt (static) -> spin (animated) -> mesh ---
    const tiltGroup = new THREE.Group();
    // Vertical wheel, slightly slanted/turned so it feels 3D around the wordmark.
    tiltGroup.rotation.x = 0.42;   // tilt back
    tiltGroup.rotation.y = -0.38;  // turned a bit
    scene.add(tiltGroup);

    const spinGroup = new THREE.Group();
    tiltGroup.add(spinGroup);
    spinGroup.add(ringMesh);

    // --- Wordmark in 3D (so ring can pass in front/behind) ---
    const wordmarkGroup = new THREE.Group();
    scene.add(wordmarkGroup);

    function addWordmark() {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () {
            const aspect = img.naturalWidth / img.naturalHeight;
            const w = 5.6;
            const h = w / aspect;

            // Render SVG to canvas for crisp texture.
            const canvas = document.createElement("canvas");
            const s = 2;
            canvas.width = Math.round(img.naturalWidth * s);
            canvas.height = Math.round(img.naturalHeight * s);
            const ctx = canvas.getContext("2d");
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            const tex = new THREE.CanvasTexture(canvas);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.generateMipmaps = false;

            const geo = new THREE.PlaneGeometry(w, h);
            const mat = new THREE.MeshBasicMaterial({
                map: tex,
                transparent: true,
                side: THREE.DoubleSide,
                depthWrite: true,
                alphaTest: 0.02,
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(0, 0, 0);
            wordmarkGroup.add(mesh);

            // Hide DOM wordmark once 3D version is ready.
            const dom = document.querySelector(".wordmark-wrap");
            if (dom) dom.style.opacity = "0";
            if (prefersReduced) renderOnce();
        };
        img.onerror = function () {
            const dom = document.querySelector(".wordmark-wrap");
            if (dom) dom.style.opacity = "1";
        };
        img.src = "assets/wordmark.svg";
    }
    addWordmark();

    // --- Sizing ---
    function resize() {
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (!w || !h) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);

        const scale = Math.max(0.5, Math.min(1.35, w / 1100));
        tiltGroup.scale.setScalar(scale);
        wordmarkGroup.scale.setScalar(scale);

        camera.position.z = w < 700 ? 9.2 : 8;
        camera.lookAt(0, 0, 0);
    }

    // --- Hover detection (raycast against the single ring mesh) ---
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let hoveredIndex = -1;
    let hoverAmount = 0;
    let hoverTarget = 0;
    let hasPointer = false;
    let lastPointerX = 0;
    let lastPointerY = 0;

    function setPointer(clientX, clientY) {
        lastPointerX = clientX;
        lastPointerY = clientY;
        hasPointer = true;
    }

    function updateHoverFromPointer() {
        if (!hasPointer) {
            hoverTarget = 0;
            return;
        }
        const rect = renderer.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        pointer.x = ((lastPointerX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((lastPointerY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObject(ringMesh, false);
        if (hits.length > 0 && hits[0].uv) {
            const u = hits[0].uv.x;
            // Map uv.x to segment index (atlas is laid out in order along u).
            let idx = Math.floor(u * COUNT);
            if (idx < 0) idx = 0;
            if (idx >= COUNT) idx = COUNT - 1;
            hoveredIndex = idx;
            hoverTarget = 1;
            renderer.domElement.style.cursor = "pointer";
        } else {
            hoverTarget = 0;
            renderer.domElement.style.cursor = "default";
        }
    }

    function clearHover() {
        hasPointer = false;
        hoverTarget = 0;
        renderer.domElement.style.cursor = "default";
    }

    // Use pointer events on the canvas/container.
    renderer.domElement.style.pointerEvents = "auto";
    renderer.domElement.addEventListener("pointermove", (e) => {
        setPointer(e.clientX, e.clientY);
        updateHoverFromPointer();
    });
    renderer.domElement.addEventListener("pointerleave", clearHover);

    // --- Scroll to speed up spin ---
    let spinVelocity = 0.00018;        // base radians per ms
    const baseSpin = 0.00018;
    const maxSpin = 0.0035;
    let scrollBoost = 0;

    window.addEventListener("wheel", (e) => {
        // Add boost based on scroll delta; direction follows scroll.
        const delta = Math.max(-120, Math.min(120, e.deltaY || 0));
        scrollBoost += delta * 0.0000025;
        scrollBoost = Math.max(-0.003, Math.min(0.003, scrollBoost));
    }, { passive: true });

    // --- Animation ---
    let rafId = null;
    let last = 0;

    function renderOnce() {
        renderer.render(scene, camera);
    }

    function animate(time) {
        rafId = requestAnimationFrame(animate);
        const dt = last ? Math.min(48, time - last) : 16; // clamp for tab-jumps
        last = time;

        // Re-evaluate hover so the pop tracks the segment as the ring spins.
        updateHoverFromPointer();

        // Smooth hover amount
        const hoverLerp = 1 - Math.pow(0.86, dt / 16);
        hoverAmount += (hoverTarget - hoverAmount) * hoverLerp;
        if (hoverAmount < 0.001) {
            hoverAmount = 0;
            if (hoverTarget === 0) hoveredIndex = -1;
        }
        uniforms.uHoverAmount.value = hoverAmount;
        uniforms.uHoverIndex.value = hoveredIndex;

        // Spin: base + decaying scroll boost
        spinVelocity = baseSpin + scrollBoost;
        // clamp
        if (spinVelocity > maxSpin) spinVelocity = maxSpin;
        if (spinVelocity < -maxSpin) spinVelocity = -maxSpin;
        spinGroup.rotation.y += spinVelocity * dt;

        // Decay boost back toward 0 smoothly
        scrollBoost *= Math.pow(0.94, dt / 16);
        if (Math.abs(scrollBoost) < 0.00001) scrollBoost = 0;

        // Subtle idle bob
        tiltGroup.position.y = Math.sin(time * 0.00045) * 0.05;

        renderer.render(scene, camera);
    }

    resize();
    window.addEventListener("resize", resize);

    // Pause when tab hidden to save perf
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        } else if (!prefersReduced && !rafId) {
            last = 0;
            rafId = requestAnimationFrame(animate);
        }
    });

    if (prefersReduced) {
        renderOnce();
    } else {
        rafId = requestAnimationFrame(animate);
    }

    // Expose for debugging/tweaking
    window.__ring = {
        scene, camera, renderer, ringMesh, uniforms,
        setImages: (arr) => console.log("Update RING_IMAGES in js/main.js and reload.", arr),
    };
})();
