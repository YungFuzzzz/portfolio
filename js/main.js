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

const SITE_LOADER = window.__siteLoader || null;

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
    const finishInitTask = () => {
        if (SITE_LOADER) SITE_LOADER.finishTask("ring-init");
    };

    if (!container || typeof THREE === "undefined") {
        finishInitTask();
        if (SITE_LOADER) SITE_LOADER.begin();
        return;
    }

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Disable Three.js internal cache so images are always fetched fresh.
    THREE.Cache.enabled = false;

    // --- Renderer / Scene / Camera ---
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 8);
    camera.lookAt(0, 0, 0);

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch (error) {
        finishInitTask();
        if (SITE_LOADER) SITE_LOADER.begin();
        return;
    }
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
    const segmentsByUrl = new Map();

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

    // Cover-fit within a segment's own UV range. Every segment has the same
    // arc length and height, so one texture setup can be shared by repeats.
    function configureRingTexture(tex, targets) {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = false;

        const img = tex.image;
        if (img && img.width && img.height) {
            const segArcLen = ((Math.PI * 2) / COUNT - GAP) * RADIUS;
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

        targets.forEach((mesh) => {
            mesh.material.map = tex;
            mesh.material.needsUpdate = true;
            mesh.userData.textureReady = true;
        });

        if (prefersReduced) renderOnce();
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
            // Segments start invisible for the entrance; final state is restored
            // to the original opaque material once the intro completes.
            transparent: !prefersReduced,
            opacity: prefersReduced ? 1 : 0,
            depthWrite: true,
            depthTest: true,
        });

        const mesh = new THREE.Mesh(geo, mat);
        // Hidden until the asset-ready callback; failed textures stay hidden
        // instead of revealing the temporary placeholder material.
        mesh.visible = false;
        mesh.userData.index = i;
        mesh.userData.textureUrl = RING_IMAGES[i];
        mesh.userData.textureReady = false;
        mesh.userData.dirX = cx / len;
        mesh.userData.dirZ = cz / len;
        mesh.userData.hover = 0;
        mesh.userData.hoverTarget = 0;
        mesh.renderOrder = 0;
        spinGroup.add(mesh);
        segments.push(mesh);

        // All 12 references stay mapped to their segment, but identical URLs
        // are grouped so each image file is fetched only once.
        const src = RING_IMAGES[i];
        if (!segmentsByUrl.has(src)) segmentsByUrl.set(src, []);
        segmentsByUrl.get(src).push(mesh);
    }

    segmentsByUrl.forEach((targets, src) => {
        const markFailed = () => {
            targets.forEach((mesh) => { mesh.userData.textureReady = false; });
        };

        if (SITE_LOADER) {
            SITE_LOADER.loadTexture(src, `ring:${src}`, (tex) => configureRingTexture(tex, targets))
                .then((tex) => { if (!tex) markFailed(); });
        } else {
            loader.load(src, (tex) => configureRingTexture(tex, targets), undefined, markFailed);
        }
    });

    // --- Wordmark in 3D (flat plane) so ring can pass in front/behind it ---
    // Kept as a flat 2D SVG plane at the center (z = 0), undistorted.
    const wordmarkGroup = new THREE.Group();
    // Revealed together with the ring once essential assets are ready.
    wordmarkGroup.visible = false;
    scene.add(wordmarkGroup);

    function prepareWordmarkTexture(img) {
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

        const wrap = document.querySelector(".wordmark-wrap");
        if (wrap) wrap.style.opacity = "0";
        if (prefersReduced) renderOnce();
    }

    function addWordmark() {
        const img = document.querySelector(".wordmark");
        if (!img) {
            if (SITE_LOADER) SITE_LOADER.finishTask("wordmark-texture");
            return;
        }

        const prepare = () => {
            try {
                prepareWordmarkTexture(img);
            } catch (error) {
                const wrap = document.querySelector(".wordmark-wrap");
                if (wrap) wrap.style.opacity = "1";
            }
        };

        if (SITE_LOADER) {
            SITE_LOADER.addTask("wordmark-texture");
            SITE_LOADER.trackImageElement(img, "image:wordmark").then((ok) => {
                if (ok) prepare();
                else {
                    const wrap = document.querySelector(".wordmark-wrap");
                    if (wrap) wrap.style.opacity = "1";
                }
                SITE_LOADER.finishTask("wordmark-texture");
            });
            return;
        }

        if (img.complete && img.naturalWidth > 0) {
            prepare();
        } else {
            img.addEventListener("load", prepare, { once: true });
            img.addEventListener("error", () => {
                const wrap = document.querySelector(".wordmark-wrap");
                if (wrap) wrap.style.opacity = "1";
            }, { once: true });
        }
    }
    addWordmark();

    finishInitTask();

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
        // The entrance must stay independent of pointer movement, including
        // hover pop-out. Raycasting/clicks are still handled separately.
        if (intro.active && intro.started) {
            clearHoverState();
            return;
        }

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
        // No magnetic target is accumulated while the entrance is playing.
        if (intro.active && intro.started) return;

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
        if (scenePaused) return;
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
        if (scenePaused) return;
        resetMagneticTarget();
        clearHover();
        if (prefersReduced) { applyMagnetic(1); applyHoverStateImmediate(); renderOnce(); }
    });

    document.addEventListener("mouseleave", () => {
        if (scenePaused) return;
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
        if (scenePaused) return;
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
    let spinPhase = 0;
    let scenePaused = false;
    let pausedAt = 0;
    let pausedDuration = 0;

    // Entrance state is data only. The RAF loop below is the sole writer to
    // the Three.js transforms that use it.
    const intro = {
        active: !prefersReduced,
        started: false,
        duration: 1750,
        elapsed: 0,
        linear: 0,
        spinOffset: 0,
        scale: 0.78,
        rotXOffset: 0,
        rotZOffset: 0,
        posXOffset: 0,
        posYOffset: 0
    };
    let introCursorReleased = false;

    // Short, explicit selection rotation used before opening Project Detail.
    // It owns spinPhase until the selected segment reaches the front.
    const selection = { active: false, hold: false, from: 0, to: 0, elapsed: 0, duration: 420, resolve: null };
    function shortestAngleDelta(a) { return ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; }
    function selectionEase(t) { return 1 - Math.pow(1 - t, 4); }
    function rotateToIndex(index) {
        if (scenePaused || prefersReduced) return Promise.resolve(false);
        if (intro.active && intro.started) {
            // Wait for the existing intro to finish, then use the same
            // deliberate selection path. The intro is never replayed.
            return new Promise((resolve) => {
                const waitForIntro = () => {
                    if (scenePaused) { resolve(false); return; }
                    if (intro.active && intro.started) { requestAnimationFrame(waitForIntro); return; }
                    resolve(rotateToIndex(index));
                };
                requestAnimationFrame(waitForIntro);
            });
        }
        const seg = segments[index];
        if (!seg) return Promise.resolve(false);
        const thetaLength = (Math.PI * 2) / COUNT - 0.0;
        const thetaStart = index * ((Math.PI * 2) / COUNT) + 0.0 / 2;
        const thetaMid = thetaStart + thetaLength / 2;
        // Bring the segment center to the front of the tilted ring. The tilt
        // group changes which local radial axis points at the camera, so use
        // that direction instead of assuming the base ring's +Z axis.
        const baseTilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(
            CONFIG.RING_TILT_X, 0, CONFIG.RING_TILT_Z, CONFIG.RING_TILT_ORDER
        )).invert();
        const cameraLocal = camera.position.clone().normalize().transformDirection(baseTilt);
        const frontTheta = Math.atan2(cameraLocal.x, cameraLocal.z);
        const target = frontTheta - thetaMid;
        const delta = shortestAngleDelta(target - spinPhase);
        if (Math.abs(delta) < 0.01) return Promise.resolve(true);
        if (selection.active && selection.resolve) selection.resolve(false);
        return new Promise((resolve) => {
            selection.active = true;
            selection.hold = true;
            selection.from = spinPhase;
            selection.to = spinPhase + delta;
            selection.elapsed = 0;
            selection.duration = Math.max(260, Math.min(520, 320 + Math.abs(delta) * 120));
            selection.resolve = resolve;
            scrollBoost = 0;
        });
    }

    function introEase(t) {
        return 1 - Math.pow(1 - t, 4);
    }

    function segmentIntro(index, linear) {
        if (!intro.active) return 1;
        const staggerSpan = 0.42;
        const delay = (index / COUNT) * staggerSpan;
        const t = Math.max(0, Math.min(1, (linear - delay) / (1 - staggerSpan)));
        return introEase(t);
    }

    function updateIntro(dt) {
        if (!intro.active || !intro.started) return intro.linear;

        intro.elapsed = Math.min(intro.duration, intro.elapsed + dt);
        intro.linear = intro.elapsed / intro.duration;

        if (intro.elapsed >= intro.duration) {
            intro.active = false;
            intro.linear = 1;
        }
        return intro.linear;
    }

    function computeIntroState(linear) {
        if (!intro.active) {
            intro.spinOffset = 0;
            intro.scale = 1;
            intro.rotXOffset = 0;
            intro.rotZOffset = 0;
            intro.posXOffset = 0;
            intro.posYOffset = 0;
            return;
        }

        const eased = introEase(linear);
        const fade = 1 - eased;
        const wave = Math.sin(linear * Math.PI * 2);

        intro.spinOffset = fade * -1.2 + wave * fade * 0.22;
        intro.scale = 0.78 + 0.22 * eased;
        intro.rotXOffset = fade * -0.42 + Math.sin(linear * Math.PI) * fade * 0.12;
        intro.rotZOffset = fade * 0.38 + Math.sin(linear * Math.PI * 1.5) * fade * 0.1;
        intro.posXOffset = fade * 0.14;
        intro.posYOffset = fade * -0.28;
    }

    function startIntro() {
        if (prefersReduced || !intro.active || intro.started) return;
        intro.started = true;
        intro.elapsed = 0;
        intro.linear = 0;
        introCursorReleased = false;

        // Discard any cursor state accumulated while assets were preparing.
        // The RAF loop applies the clean base pose before intro offsets.
        resetMagneticTarget();
        magnetX = 0;
        magnetY = 0;
        magnetRotX = 0;
        magnetRotZ = 0;
        for (let i = 0; i < segments.length; i++) {
            segments[i].userData.hover = 0;
            segments[i].userData.hoverTarget = 0;
        }
        wordmarkGroup.visible = true;
        clearHoverState();
    }

    function showReducedRing() {
        if (!prefersReduced) return;
        wordmarkGroup.visible = true;
        for (let i = 0; i < segments.length; i++) {
            const mesh = segments[i];
            if (!mesh.userData.textureReady) continue;
            mesh.visible = true;
            mesh.material.opacity = 1;
            mesh.material.transparent = false;
            mesh.material.needsUpdate = true;
        }
        renderOnce();
    }

    function releaseIntroCursor() {
        if (introCursorReleased) return;
        introCursorReleased = true;
        // Establish the target from the last known cursor position. The normal
        // easing then takes over, so there is no one-frame jump.
        updateMagneticTarget(lastPointerX, lastPointerY);
    }

    function renderOnce() {
        renderer.render(scene, camera);
    }

    function animate(time) {
        if (scenePaused) return;
        rafId = requestAnimationFrame(animate);
        time -= pausedDuration;
        const dt = last ? Math.min(48, time - last) : 16;
        last = time;

        // Advance the entrance first so input handling can use its exact state.
        const introWasActive = intro.active && intro.started;
        const introLinear = updateIntro(dt);
        const introActive = intro.active && intro.started;

        if (introActive || selection.active) {
            // The entrance and deliberate selection own the ring completely:
            // no magnetic target, offset, hover pop-out or cursor-driven
            // movement is allowed to interfere with the final alignment.
            magnetTargetX = 0;
            magnetTargetY = 0;
            magnetTargetRotX = 0;
            magnetTargetRotZ = 0;
            magnetX = 0;
            magnetY = 0;
            magnetRotX = 0;
            magnetRotZ = 0;
            magnetActive = false;
            applyMagnetic(1);
            for (let i = 0; i < segments.length; i++) {
                segments[i].userData.hover = 0;
                segments[i].userData.hoverTarget = 0;
            }
            clearHoverState();
        } else {
            if (introWasActive && !introActive) releaseIntroCursor();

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
        }

        computeIntroState(introLinear);
        tiltGroup.position.x += intro.posXOffset;
        tiltGroup.rotation.x += intro.rotXOffset;
        tiltGroup.rotation.z += intro.rotZOffset;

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
            const segReveal = segmentIntro(i, introLinear);
            const assemble = 1 - segReveal;

            // Subtle, refined pop-out (rigid, no warp): radial separation in ring plane.
            // During the entrance, the same radial axis assembles the segments.
            const radial = h * CONFIG.HOVER_POP_RADIAL + assemble * 0.62;
            m.position.x = m.userData.dirX * radial;
            m.position.y = assemble * (i % 2 === 0 ? 0.16 : -0.16);
            m.position.z = m.userData.dirZ * radial;

            // Very slight uniform scale only (no distortion).
            const s = (1 + h * CONFIG.HOVER_POP_SCALE) * (0.58 + 0.42 * segReveal);
            m.scale.set(s, s, s);

            // Per-segment visibility follows the same staggered progress as its
            // existing transform animation: invisible until its own start, then
            // eased in with that segment. Failed textures never reveal the
            // temporary placeholder; final state restores opaque materials.
            if (!prefersReduced) {
                const mat = m.material;
                if (!m.userData.textureReady) {
                    if (m.visible || mat.opacity !== 0 || !mat.transparent) {
                        m.visible = false;
                        mat.opacity = 0;
                        mat.transparent = true;
                        mat.needsUpdate = true;
                    }
                    continue;
                }
                if (introActive || !intro.started) {
                    const opacity = Math.max(0, Math.min(1, segReveal));
                    if (opacity > 0 && !m.visible) m.visible = true;
                    else if (opacity === 0 && m.visible) m.visible = false;
                    if (!mat.transparent) {
                        mat.transparent = true;
                        mat.needsUpdate = true;
                    }
                    mat.opacity = opacity;
                } else {
                    if (!m.visible) m.visible = true;
                    if (mat.opacity !== 1 || mat.transparent) {
                        mat.opacity = 1;
                        mat.transparent = false;
                        mat.needsUpdate = true;
                    }
                }
            }
        }

        // Spin: base + decaying scroll boost (orbit around the wordmark), unless
        // a deliberate selection is rotating the chosen segment to the front.
        if (selection.active) {
            selection.elapsed += dt;
            const t = Math.max(0, Math.min(1, selection.elapsed / selection.duration));
            spinPhase = selection.from + (selection.to - selection.from) * selectionEase(t);
            if (t >= 1) {
                spinPhase = selection.to;
                selection.active = false;
                const resolve = selection.resolve; selection.resolve = null;
                if (resolve) resolve(true);
            }
        } else if (!selection.hold) {
            let spinVelocity = baseSpin + scrollBoost;
            spinVelocity = Math.max(-maxSpin, Math.min(maxSpin, spinVelocity));
            spinPhase += spinVelocity * dt;
        }
        spinGroup.rotation.y = spinPhase + intro.spinOffset;
        spinGroup.scale.setScalar(intro.scale);

        // Decay boost smoothly back to base.
        scrollBoost *= Math.pow(CONFIG.SCROLL_DECAY, dt / 16);
        if (Math.abs(scrollBoost) < 0.00001) scrollBoost = 0;

        // Subtle idle bob (added on top of magnetic and entrance Y offsets)
        tiltGroup.position.y = CONFIG.RING_BASE_Y + magnetY + intro.posYOffset + Math.sin(time * CONFIG.IDLE_BOB_SPEED) * CONFIG.IDLE_BOB_AMOUNT;

        renderer.render(scene, camera);
    }

    resize();
    window.addEventListener("resize", resize);

    // Pause when tab hidden to save perf.
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        } else if (!scenePaused && !prefersReduced && !rafId) {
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

    const onHomeReady = () => {
        startIntro();
        showReducedRing();
    };

    if (SITE_LOADER) SITE_LOADER.onReady(onHomeReady);
    else onHomeReady();

    function releaseSelection() { selection.hold = false; }
    function pause() {
        if (selection.active && selection.resolve) { const r = selection.resolve; selection.resolve = null; selection.active = false; r(false); }
        if (scenePaused) return;
        scenePaused = true;
        pausedAt = performance.now();
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
    }

    function resume() {
        if (!scenePaused) return;
        const elapsed = performance.now() - pausedAt;
        pausedDuration += elapsed;
        if (lastPointerMoveTime) lastPointerMoveTime += elapsed;
        scenePaused = false;
        last = 0;
        if (prefersReduced) renderOnce();
        if (!prefersReduced && !document.hidden && rafId === null) {
            rafId = requestAnimationFrame(animate);
        }
    }

    window.__ring = { scene, camera, renderer, segments, RING_IMAGES, CONFIG, intro, pause, resume, rotateToIndex, releaseSelection };

    if (SITE_LOADER) SITE_LOADER.begin();
})();
