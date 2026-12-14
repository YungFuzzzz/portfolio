/**
 * Image ring around the wordmark.
 * - Saturn-like ring: a tilted diagonal 3D orbit wrapping tightly around a flat 2D wordmark.
 * - Continuous ring made of curved image segments (one per image).
 * - Hover: subtle, smooth pop-out (rigid segment, no warping).
 * - Magnetic cursor interaction: the ring gently leans/shifts toward the cursor and settles back.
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

/* -------------------------------------------------------------------------- */
/*  CONFIGURATION — tune the look & feel here                                 */
/* -------------------------------------------------------------------------- */
const CONFIG = {
    // Ring geometry (world units)
    RING_RADIUS: 2,          // Smaller = tighter orbit around the wordmark
    RING_HEIGHT: 0.75,          // Ribbon thickness/height of the image band
    SEGMENTS_ARC: 28,           // Smoothness per image segment (higher = smoother, more polys)

    // Wordmark (flat 2D plane in 3D space)
    WORDMARK_WIDTH: 8.9,        // Larger = more presence; balance with RING_RADIUS
    WORDMARK_Y: 0.0,            // Vertical offset of the wordmark

    // Base ring placement (anchored around the wordmark)
    RING_BASE_X: 0.0,
    RING_BASE_Y: 0.0,
    RING_BASE_Z: 0.0,

    // Base tilt (radians) — Saturn-like diagonal orbital angle
    RING_TILT_X: 1.1,           // Main tilt into perspective (higher = more "edge-on" ellipse)
    RING_TILT_Z: -0.86,         // Diagonal slant (more negative = stronger diagonal lean)
    RING_TILT_ORDER: "XZY",     // Rotation order; keep stable to avoid gimbal surprises

    // Magnetic mouse interaction (subtle, anchored)
    MAGNETIC_MAX_POS_X: 0.56,   // Max horizontal shift toward cursor
    MAGNETIC_MAX_POS_Y: 0.10,   // Max vertical shift toward cursor
    MAGNETIC_MAX_ROT_X: 0.6,   // Max tilt response (up/down) toward cursor
    MAGNETIC_MAX_ROT_Z: 0.4,   // Max lean response (left/right) toward cursor
    MAGNETIC_EASING: 0.085,     // Lower = heavier/slower (more weight), higher = snappier
    MAGNETIC_IDLE_RETURN_MS: 800, // After cursor stops moving, start settling back
    MAGNETIC_TARGET_DECAY: 0.90,  // How quickly the magnetic target relaxes when idle

    // Spin / scroll
    BASE_SPIN_SPEED: 0.00018,   // Radians per ms
    MAX_SPIN_SPEED: 0.0035,
    SCROLL_BOOST: 0.0000025,    // How much scroll affects spin
    SCROLL_BOOST_CLAMP: 0.003,
    SCROLL_DECAY: 0.94,         // Per-frame decay back toward base speed

    // Hover pop-out (subtle, rigid)
    HOVER_POP_RADIAL: 0.09,     // How far a segment separates outward
    HOVER_POP_SCALE: 0.010,     // Uniform scale bump (keeps image rigid/no warp)
    HOVER_EASING: 0.10,         // Hover in/out smoothing

    // Idle motion
    IDLE_BOB_AMOUNT: 0.03,
    IDLE_BOB_SPEED: 0.00045,
};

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
    // Depth testing lets the ring pass both in front of and behind the flat wordmark plane.
    renderer.sortObjects = true;
    container.appendChild(renderer.domElement);

    // --- Ring config ---
    const COUNT = RING_IMAGES.length;
    const RADIUS = CONFIG.RING_RADIUS;
    const HEIGHT = CONFIG.RING_HEIGHT;
    const SEGMENTS_ARC = CONFIG.SEGMENTS_ARC;
    const GAP = 0.0; // no gap: perfectly continuous ring

    // --- Groups: tilt (static base + magnetic) -> spin (animated) ---
    // Saturn-like diagonal tilt: the ring is a horizontal XZ ring (axis = Y)
    // rotated into perspective so it forms a clear ellipse and wraps around the wordmark.
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.order = CONFIG.RING_TILT_ORDER;
    tiltGroup.rotation.x = CONFIG.RING_TILT_X;
    tiltGroup.rotation.z = CONFIG.RING_TILT_Z;
    tiltGroup.rotation.y = 0;
    tiltGroup.position.set(CONFIG.RING_BASE_X, CONFIG.RING_BASE_Y, CONFIG.RING_BASE_Z);
    scene.add(tiltGroup);

    const spinGroup = new THREE.Group();
    tiltGroup.add(spinGroup);

    // --- Build continuous ring from curved segments ---
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");

    const segments = [];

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

        // Curved segment (part of a cylinder).
        // Default cylinder axis is Y, so the ring lies in the XZ plane (orbital ring).
        const geo = new THREE.CylinderGeometry(
            RADIUS, RADIUS, HEIGHT,
            SEGMENTS_ARC, 1, true,
            thetaStart, thetaLength
        );

        // Compute the true radial outward direction from the segment geometry
        // (stable across Three.js versions). For a Y-axis cylinder radial lies in XZ.
        const posAttr = geo.attributes.position;
        let cx = 0;
        let cz = 0;
        const vCount = posAttr.count;
        for (let v = 0; v < vCount; v++) {
            cx += posAttr.getX(v);
            cz += posAttr.getZ(v);
        }
        cx /= vCount;
        cz /= vCount;
        const len = Math.hypot(cx, cz) || 1;

        const mat = new THREE.MeshBasicMaterial({
            map: makePlaceholderTexture(),
            side: THREE.DoubleSide,
            transparent: false,
            depthWrite: true,
            depthTest: true,
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.userData.index = i;
        mesh.userData.dirX = cx / len;
        mesh.userData.dirZ = cz / len;
        mesh.userData.hover = 0;
        mesh.userData.hoverTarget = 0;
        mesh.renderOrder = 0;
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

                // Cover-fit within the segment's own UV range.
                const img = tex.image;
                if (img && img.width && img.height) {
                    const segArcLen = thetaLength * RADIUS;
                    const segAspect = segArcLen / HEIGHT;
                    const imgAspect = img.width / img.height;
                    if (imgAspect > segAspect) {
                        const s = segAspect / imgAspect;
                        tex.repeat.set(s, 1);
                        tex.offset.set((1 - s) / 2, 0);
                    } else {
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

    // --- Wordmark in 3D (flat plane) so ring can pass in front/behind it ---
    // Kept as a flat 2D SVG plane at the center (z = 0), undistorted.
    const wordmarkGroup = new THREE.Group();
    scene.add(wordmarkGroup);

    function addWordmark() {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () {
            const aspect = img.naturalWidth / img.naturalHeight;
            const w = CONFIG.WORDMARK_WIDTH;
            const h = w / aspect;

            // Render at higher resolution for crisp display on high-DPR/mobile/Windows screens.
            // Cap to GPU max texture size to avoid mobile/Windows WebGL failures.
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const maxTex = (renderer.capabilities && renderer.capabilities.maxTextureSize) ? renderer.capabilities.maxTextureSize : 4096;
            const maxW = Math.min(4096, maxTex);
            const baseW = img.naturalWidth || 2458;
            const baseH = img.naturalHeight || 400;
            const targetW = Math.min(maxW, Math.round(baseW * Math.max(2, dpr * 2)));
            const s = targetW / baseW;
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(baseW * s);
            canvas.height = Math.round(baseH * s);
            const ctx = canvas.getContext("2d");
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            const tex = new THREE.CanvasTexture(canvas);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.generateMipmaps = false;
            tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
            tex.needsUpdate = true;

            const geo = new THREE.PlaneGeometry(w, h);
            const mat = new THREE.MeshBasicMaterial({
                map: tex,
                transparent: true,
                side: THREE.DoubleSide,
                depthWrite: true,
                depthTest: true,
                alphaTest: 0.02,
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(0, CONFIG.WORDMARK_Y, 0);
            mesh.renderOrder = 0;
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

        // Responsive scale: keep the ring+wordmark tight across screen sizes.
        const scale = Math.max(0.52, Math.min(1.18, w / 1220));
        tiltGroup.scale.setScalar(scale);
        wordmarkGroup.scale.setScalar(scale);

        camera.position.z = w < 700 ? 8.8 : 7.6;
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

    // --- Magnetic mouse interaction (anchored to wordmark) ---
    // The ring gently follows/leans toward the cursor but stays wrapped around the wordmark.
    let magnetActive = false;
    let magnetTargetX = 0;
    let magnetTargetY = 0;
    let magnetTargetRotX = 0;
    let magnetTargetRotZ = 0;
    let magnetX = 0;
    let magnetY = 0;
    let magnetRotX = 0;
    let magnetRotZ = 0;
    let lastPointerMoveTime = 0;

    function updateMagneticTarget(clientX, clientY) {
        const rect = container.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const inside =
            clientX >= rect.left &&
            clientX <= rect.right &&
            clientY >= rect.top &&
            clientY <= rect.bottom;

        if (!inside) {
            resetMagneticTarget();
            return;
        }

        magnetActive = true;
        lastPointerMoveTime = performance.now();

        // Normalized cursor position relative to the scene center (-1..1).
        const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((clientY - rect.top) / rect.height) * 2 - 1;

        // Subtle pull: ring shifts slightly and leans toward cursor (anchored to wordmark).
        magnetTargetX = nx * CONFIG.MAGNETIC_MAX_POS_X;
        magnetTargetY = -ny * CONFIG.MAGNETIC_MAX_POS_Y;
        magnetTargetRotZ = nx * CONFIG.MAGNETIC_MAX_ROT_Z;
        magnetTargetRotX = ny * CONFIG.MAGNETIC_MAX_ROT_X;
    }

    function resetMagneticTarget() {
        magnetActive = false;
        magnetTargetX = 0;
        magnetTargetY = 0;
        magnetTargetRotX = 0;
        magnetTargetRotZ = 0;
    }

    window.addEventListener("pointermove", (e) => {
        updateMagneticTarget(e.clientX, e.clientY);

        // Hover raycast uses canvas pointer position (only when over the canvas).
        const rect = renderer.domElement.getBoundingClientRect();
        const overCanvas =
            e.clientX >= rect.left && e.clientX <= rect.right &&
            e.clientY >= rect.top && e.clientY <= rect.bottom;
        if (overCanvas) {
            setPointer(e.clientX, e.clientY);
        } else {
            clearHover();
        }

        if (prefersReduced) {
            updateHover();
            applyMagnetic(1); // snap in reduced-motion
            applyHoverStateImmediate();
            renderOnce();
        }
    }, { passive: true });

    window.addEventListener("blur", () => {
        resetMagneticTarget();
        clearHover();
        if (prefersReduced) { applyMagnetic(1); applyHoverStateImmediate(); renderOnce(); }
    });

    document.addEventListener("mouseleave", () => {
        resetMagneticTarget();
        clearHover();
        if (prefersReduced) { applyMagnetic(1); applyHoverStateImmediate(); renderOnce(); }
    });

    renderer.domElement.style.pointerEvents = "auto";

    // --- Scroll to speed up spin ---
    const baseSpin = CONFIG.BASE_SPIN_SPEED;
    const maxSpin = CONFIG.MAX_SPIN_SPEED;
    let scrollBoost = 0;

    window.addEventListener("wheel", (e) => {
        const delta = Math.max(-120, Math.min(120, e.deltaY || 0));
        scrollBoost += delta * CONFIG.SCROLL_BOOST;
        scrollBoost = Math.max(-CONFIG.SCROLL_BOOST_CLAMP, Math.min(CONFIG.SCROLL_BOOST_CLAMP, scrollBoost));
    }, { passive: true });

    function applyMagnetic(factor) {
        // Damped easing toward target (frame-rate aware).
        magnetX += (magnetTargetX - magnetX) * factor;
        magnetY += (magnetTargetY - magnetY) * factor;
        magnetRotX += (magnetTargetRotX - magnetRotX) * factor;
        magnetRotZ += (magnetTargetRotZ - magnetRotZ) * factor;

        // Apply anchored offsets (wordmark stays stationary).
        tiltGroup.position.x = CONFIG.RING_BASE_X + magnetX;
        tiltGroup.position.z = CONFIG.RING_BASE_Z;
        // Y base + magnetic offset; idle bob is added in the animation loop.
        tiltGroup.position.y = CONFIG.RING_BASE_Y + magnetY;

        tiltGroup.rotation.x = CONFIG.RING_TILT_X + magnetRotX;
        tiltGroup.rotation.z = CONFIG.RING_TILT_Z + magnetRotZ;
    }

    function applyHoverStateImmediate() {
        for (let i = 0; i < segments.length; i++) {
            const m = segments[i];
            m.userData.hover = m.userData.hoverTarget || 0;
            const h = m.userData.hover;
            const radial = h * CONFIG.HOVER_POP_RADIAL;
            m.position.x = m.userData.dirX * radial;
            m.position.y = 0;
            m.position.z = m.userData.dirZ * radial;
            const s = 1 + h * CONFIG.HOVER_POP_SCALE;
            m.scale.set(s, s, s);
        }
    }

    // --- Animation ---
    let rafId = null;
    let last = 0;

    function renderOnce() {
        renderer.render(scene, camera);
    }

    function animate(time) {
        rafId = requestAnimationFrame(animate);
        const dt = last ? Math.min(48, time - last) : 16;
        last = time;

        // Keep hover in sync while spinning.
        updateHover();

        // When cursor stops moving, gently relax the magnetic target back to rest.
        // (This keeps the interaction feeling like a subtle magnetic nudge, not a fixed offset.)
        if (magnetActive && (performance.now() - lastPointerMoveTime) > CONFIG.MAGNETIC_IDLE_RETURN_MS) {
            const relax = Math.pow(CONFIG.MAGNETIC_TARGET_DECAY, dt / 16);
            magnetTargetX *= relax;
            magnetTargetY *= relax;
            magnetTargetRotX *= relax;
            magnetTargetRotZ *= relax;
        }

        // Magnetic follow with smooth damped easing (subtle weight/delay).
        const magnetEase = 1 - Math.pow(1 - CONFIG.MAGNETIC_EASING, dt / 16);
        applyMagnetic(magnetEase);

        // Smooth hover pop per segment (whole image moves as one rigid piece).
        const hoverEase = 1 - Math.pow(1 - CONFIG.HOVER_EASING, dt / 16);
        for (let i = 0; i < segments.length; i++) {
            const m = segments[i];
            const target = m.userData.hoverTarget || 0;
            m.userData.hover += (target - m.userData.hover) * hoverEase;
            if (m.userData.hover < 0.0005) m.userData.hover = 0;
        }

        for (let i = 0; i < segments.length; i++) {
            const m = segments[i];
            const h = m.userData.hover;

            // Subtle, refined pop-out (rigid, no warp): radial separation in ring plane.
            const radial = h * CONFIG.HOVER_POP_RADIAL;
            m.position.x = m.userData.dirX * radial;
            m.position.y = 0;
            m.position.z = m.userData.dirZ * radial;

            // Very slight uniform scale only (no distortion).
            const s = 1 + h * CONFIG.HOVER_POP_SCALE;
            m.scale.set(s, s, s);
        }

        // Spin: base + decaying scroll boost (orbit around the wordmark)
        let spinVelocity = baseSpin + scrollBoost;
        spinVelocity = Math.max(-maxSpin, Math.min(maxSpin, spinVelocity));
        spinGroup.rotation.y += spinVelocity * dt;

        // Decay boost smoothly back to base.
        scrollBoost *= Math.pow(CONFIG.SCROLL_DECAY, dt / 16);
        if (Math.abs(scrollBoost) < 0.00001) scrollBoost = 0;

        // Subtle idle bob (added on top of magnetic Y offset)
        tiltGroup.position.y = CONFIG.RING_BASE_Y + magnetY + Math.sin(time * CONFIG.IDLE_BOB_SPEED) * CONFIG.IDLE_BOB_AMOUNT;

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
        // Static frame for reduced-motion users (hover still updates via pointer events above).
        renderOnce();
    } else {
        rafId = requestAnimationFrame(animate);
    }

    window.__ring = { scene, camera, renderer, segments, RING_IMAGES, CONFIG };
})();
