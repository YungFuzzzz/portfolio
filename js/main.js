/**
 * Image ring around the wordmark.
 * - Continuous vertical ring (slightly slanted) made of curved segments.
 * - Each image is a whole segment that "disconnects" and pops out on hover.
 * - Scroll speeds up spin. Smooth animations. Performance-minded.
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

// --- Fix: unregister stale service workers / caches from older versions ---
// (Old caching files were removed; this prevents a stale SW from breaking refresh.)
(function cleanupLegacySW() {
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.getRegistrations().then((registrations) => {
            registrations.forEach((r) => r.unregister());
        }).catch(() => {});
    }
    if ("caches" in window) {
        caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {});
    }
})();

(function initImageRing() {
    const container = document.getElementById("ring-stage");
    if (!container || typeof THREE === "undefined") return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Disable Three.js internal cache so images are always fetched fresh.
    THREE.Cache.enabled = false;

    // --- Renderer / Scene / Camera ---
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 8);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // --- Ring config ---
    const COUNT = RING_IMAGES.length;
    const RADIUS = 3.15;       // ring radius
    const HEIGHT = 1.1;        // ribbon height
    const SEGMENTS_ARC = 24;   // segments per image arc (smooth, but light)
    const GAP = 0.0;           // no gap: perfectly continuous ring; pop-out creates the disconnect

    // --- Groups: tilt (static) -> spin (animated) ---
    const tiltGroup = new THREE.Group();
    // Vertical ring, slightly slanted/turned.
    tiltGroup.rotation.x = 0.42;
    tiltGroup.rotation.y = -0.38;
    scene.add(tiltGroup);

    const spinGroup = new THREE.Group();
    tiltGroup.add(spinGroup);

    // --- Build continuous ring from curved segments ---
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");

    const segments = []; // { mesh, hover, dirX, dirY }

    function makePlaceholderTexture() {
        const c = document.createElement("canvas");
        c.width = 8;
        c.height = 8;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#e9e9e9";
        ctx.fillRect(0, 0, 8, 8);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
    }

    for (let i = 0; i < COUNT; i++) {
        const thetaLength = (Math.PI * 2) / COUNT - GAP;
        const thetaStart = i * ((Math.PI * 2) / COUNT) + GAP / 2;

        // Curved segment (part of a cylinder) => smooth, continuous circle.
        // Default cylinder axis is Y. Rotate so axis becomes Z (a vertical wheel facing camera).
        const geo = new THREE.CylinderGeometry(
            RADIUS, RADIUS, HEIGHT,
            SEGMENTS_ARC, 1, true,
            thetaStart, thetaLength
        );
        geo.rotateX(Math.PI / 2);

        // Compute the true radial outward direction from the segment geometry
        // (avoids angle convention mismatches across Three.js versions).
        // After rotation the ring lies in the XY plane, so radial is in XY.
        const posAttr = geo.attributes.position;
        let cx = 0;
        let cy = 0;
        const vCount = posAttr.count;
        for (let v = 0; v < vCount; v++) {
            cx += posAttr.getX(v);
            cy += posAttr.getY(v);
        }
        cx /= vCount;
        cy /= vCount;
        const len = Math.hypot(cx, cy) || 1;

        const mat = new THREE.MeshBasicMaterial({
            map: makePlaceholderTexture(),
            side: THREE.DoubleSide,
            transparent: false,
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.userData.index = i;
        mesh.userData.dirX = cx / len;
        mesh.userData.dirY = cy / len;
        mesh.userData.hover = 0;
        mesh.userData.hoverTarget = 0;
        spinGroup.add(mesh);
        segments.push(mesh);

        // Load image texture with cache-busting to avoid stale/cached images.
        const src = RING_IMAGES[i] + (RING_IMAGES[i].includes("?") ? "&" : "?") + "_cb=" + Date.now() + "_" + i;
        loader.load(
            src,
            (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.wrapS = THREE.ClampToEdgeWrapping;
                tex.wrapT = THREE.ClampToEdgeWrapping;
                tex.generateMipmaps = false;

                // This segment's UVs span 0..1 across its own arc, so cover-fit within that range.
                const img = tex.image;
                if (img && img.width && img.height) {
                    const segArcLen = thetaLength * RADIUS;
                    const segAspect = segArcLen / HEIGHT;
                    const imgAspect = img.width / img.height;
                    if (imgAspect > segAspect) {
                        // image wider: crop sides
                        const s = segAspect / imgAspect;
                        tex.repeat.set(s, 1);
                        tex.offset.set((1 - s) / 2, 0);
                    } else {
                        // image taller: crop top/bottom
                        const s = imgAspect / segAspect;
                        tex.repeat.set(1, s);
                        tex.offset.set(0, (1 - s) / 2);
                    }
                }

                mat.map = tex;
                mat.needsUpdate = true;
                if (prefersReduced) renderOnce();
            },
            undefined,
            () => { /* keep placeholder */ }
        );
    }

    // --- Wordmark in 3D (so ring wraps in front/behind) ---
    const wordmarkGroup = new THREE.Group();
    scene.add(wordmarkGroup);

    function addWordmark() {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () {
            const aspect = img.naturalWidth / img.naturalHeight;
            const w = 5.6;
            const h = w / aspect;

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

            const dom = document.querySelector(".wordmark-wrap");
            if (dom) dom.style.opacity = "0";
            if (prefersReduced) renderOnce();
        };
        img.onerror = function () {
            const dom = document.querySelector(".wordmark-wrap");
            if (dom) dom.style.opacity = "1";
        };
        // cache-bust wordmark too
        img.src = "assets/wordmark.svg?_cb=" + Date.now();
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

    // --- Hover detection (raycast segments) ---
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let hovered = null;
    let hasPointer = false;
    let lastPointerX = 0;
    let lastPointerY = 0;

    function setPointer(clientX, clientY) {
        lastPointerX = clientX;
        lastPointerY = clientY;
        hasPointer = true;
    }

    function clearHoverState() {
        for (let i = 0; i < segments.length; i++) segments[i].userData.hoverTarget = 0;
        hovered = null;
        renderer.domElement.style.cursor = "default";
    }

    function clearHover() {
        hasPointer = false;
        clearHoverState();
    }

    function updateHover() {
        if (!hasPointer) {
            clearHoverState();
            return;
        }

        const rect = renderer.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        pointer.x = ((lastPointerX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((lastPointerY - rect.top) / rect.height) * 2 + 1;

        // Raycast against base (non-popped) positions for stable hit-testing.
        // This prevents flicker/wrong selection when a segment moves outward.
        const saved = new Array(segments.length);
        for (let i = 0; i < segments.length; i++) {
            const s = segments[i];
            saved[i] = { x: s.position.x, y: s.position.y, z: s.position.z, sx: s.scale.x, sy: s.scale.y, sz: s.scale.z };
            s.position.set(0, 0, 0);
            s.scale.set(1, 1, 1);
        }
        spinGroup.updateMatrixWorld(true);

        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(segments, false);

        // Restore positions/scales
        for (let i = 0; i < segments.length; i++) {
            const s = segments[i];
            const p = saved[i];
            s.position.set(p.x, p.y, p.z);
            s.scale.set(p.sx, p.sy, p.sz);
        }
        spinGroup.updateMatrixWorld(true);

        if (hits.length > 0) {
            const hit = hits[0].object;
            for (let i = 0; i < segments.length; i++) segments[i].userData.hoverTarget = 0;
            hovered = hit;
            hovered.userData.hoverTarget = 1;
            renderer.domElement.style.cursor = "pointer";
        } else {
            clearHoverState();
        }
    }

    renderer.domElement.style.pointerEvents = "auto";
    renderer.domElement.addEventListener("pointermove", (e) => {
        setPointer(e.clientX, e.clientY);
    });
    renderer.domElement.addEventListener("pointerleave", clearHover);

    // --- Scroll to speed up spin ---
    const baseSpin = 0.00018;
    const maxSpin = 0.0035;
    let scrollBoost = 0;

    window.addEventListener("wheel", (e) => {
        const delta = Math.max(-120, Math.min(120, e.deltaY || 0));
        scrollBoost += delta * 0.0000025;
        scrollBoost = Math.max(-0.003, Math.min(0.003, scrollBoost));
    }, { passive: true });

    // --- Animation ---
    let rafId = null;
    let last = 0;
    const _camLocal = new THREE.Vector3();
    const _camWorld = new THREE.Vector3();

    function renderOnce() {
        renderer.render(scene, camera);
    }

    function animate(time) {
        rafId = requestAnimationFrame(animate);
        const dt = last ? Math.min(48, time - last) : 16;
        last = time;

        // Keep hover in sync while spinning.
        updateHover();

        // Smooth hover pop per segment (whole image moves as one rigid piece).
        const lerp = 1 - Math.pow(0.84, dt / 16);
        for (let i = 0; i < segments.length; i++) {
            const m = segments[i];
            const target = m.userData.hoverTarget || 0;
            m.userData.hover += (target - m.userData.hover) * lerp;
            if (m.userData.hover < 0.001) m.userData.hover = 0;
        }

        // Camera direction in spinGroup local space (for a consistent "pop out" toward viewer).
        camera.getWorldPosition(_camWorld);
        _camLocal.copy(spinGroup.worldToLocal(_camWorld)).normalize();

        for (let i = 0; i < segments.length; i++) {
            const m = segments[i];
            const h = m.userData.hover;

            // Disconnect/pop out as a rigid piece (no warp):
            // - radial move separates it from the ring
            // - camera-facing move makes it clearly "pop out" toward the viewer
            const radial = h * 0.42;
            const towardCam = h * 0.30;
            m.position.x = m.userData.dirX * radial + _camLocal.x * towardCam;
            m.position.y = m.userData.dirY * radial + _camLocal.y * towardCam;
            m.position.z = _camLocal.z * towardCam;

            // Uniform scale only (prevents warping).
            const s = 1 + h * 0.045;
            m.scale.set(s, s, s);
            m.renderOrder = h > 0.02 ? 2 : 0;
        }

        // Spin: base + decaying scroll boost (rotate around ring axis = Z for this wheel)
        let spinVelocity = baseSpin + scrollBoost;
        spinVelocity = Math.max(-maxSpin, Math.min(maxSpin, spinVelocity));
        spinGroup.rotation.z += spinVelocity * dt;

        // Decay boost smoothly back to base.
        scrollBoost *= Math.pow(0.94, dt / 16);
        if (Math.abs(scrollBoost) < 0.00001) scrollBoost = 0;

        // Subtle idle bob
        tiltGroup.position.y = Math.sin(time * 0.00045) * 0.05;

        renderer.render(scene, camera);
    }

    resize();
    window.addEventListener("resize", resize);

    // Pause when tab hidden to save perf.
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

    window.__ring = { scene, camera, renderer, segments, RING_IMAGES };
})();
