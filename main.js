(() => {
  const FRAME_COUNT = 192;
  const FRAMES_VERSION = 2;
  const framePath = (i) => `assets/frames/f_${String(i + 1).padStart(3, "0")}.webp?v=${FRAMES_VERSION}`;
  const VIDEO_END = 0.78;   // share of the hero's scroll that plays the video
  const FOCAL_Y = 0.47;     // vertical focal point in the frame (the logo)

  const hero = document.getElementById("hero");
  const canvas = document.getElementById("hero-canvas");
  const ctx = canvas.getContext("2d");
  const intro = document.getElementById("hero-intro");
  const outro = document.getElementById("hero-outro");
  const bar = document.getElementById("hero-bar");
  const shade = hero.querySelector(".hero-shade");
  const nav = document.getElementById("nav");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.getElementById("year").textContent = new Date().getFullYear();

  // ---------- Frames ----------
  const frames = new Array(FRAME_COUNT);
  const loaded = new Uint8Array(FRAME_COUNT);
  let current = -1;

  function load(i) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => { frames[i] = img; loaded[i] = 1; resolve(); };
      img.onerror = resolve;
      img.src = framePath(i);
    });
  }

  // Load key frames first (every 8th), then fill in, so scrubbing works early.
  async function loadAll(order) {
    const queue = order.slice();
    const worker = async () => {
      while (queue.length) {
        const i = queue.shift();
        if (!loaded[i]) {
          await load(i);
          if (Math.abs(i - targetFrame()) < 8) requestDraw(true);
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  function nearestLoaded(i) {
    if (loaded[i]) return i;
    for (let d = 1; d < FRAME_COUNT; d++) {
      if (i - d >= 0 && loaded[i - d]) return i - d;
      if (i + d < FRAME_COUNT && loaded[i + d]) return i + d;
    }
    return -1;
  }

  // ---------- Canvas ----------
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    current = -1;
    requestDraw(true);
  }

  function drawFrame(i) {
    const img = frames[i];
    if (!img) return;
    const cw = canvas.width, ch = canvas.height;
    const scale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    const dx = (cw - dw) / 2;
    // Keep the logo near the middle of the screen when the frame is cropped.
    const anchor = cw > ch ? 0.4 : 0.5; // sit a bit higher on wide screens, leaving room for the text
    let dy = ch * anchor - dh * FOCAL_Y;
    dy = Math.min(0, Math.max(ch - dh, dy));
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  // ---------- Scroll ----------
  function progress() {
    const r = hero.getBoundingClientRect();
    const total = hero.offsetHeight - window.innerHeight;
    if (total <= 0) return 1;
    return Math.min(1, Math.max(0, -r.top / total));
  }

  function targetFrame() {
    if (reduced) return FRAME_COUNT - 1;
    const p = Math.min(1, progress() / VIDEO_END);
    return Math.round(p * (FRAME_COUNT - 1));
  }

  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  function update(force) {
    const p = reduced ? 1 : progress();

    const idx = nearestLoaded(targetFrame());
    if (idx !== -1 && (idx !== current || force)) {
      drawFrame(idx);
      current = idx;
    }

    // Overlays
    const introOp = 1 - clamp01(p / 0.08);
    intro.style.opacity = introOp;
    intro.style.visibility = introOp <= 0 ? "hidden" : "visible";

    const o = clamp01((p - VIDEO_END + 0.04) / 0.14);
    outro.style.opacity = o;
    outro.style.transform = `translateY(${(1 - o) * 24}px)`;
    outro.classList.toggle("on", o > 0.5);
    shade.style.setProperty("--shade", (0.15 + o * 0.7).toFixed(3));

    bar.style.transform = `scaleX(${p})`;
    nav.classList.toggle("solid", hero.getBoundingClientRect().bottom <= nav.offsetHeight + 1);
  }

  let ticking = false, forceNext = false;
  function requestDraw(force) {
    forceNext = forceNext || !!force;
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const f = forceNext; forceNext = false;
      update(f);
    });
  }

  window.addEventListener("scroll", () => requestDraw(false), { passive: true });
  window.addEventListener("resize", resize);

  // ---------- Start ----------
  const order = [];
  for (let i = 0; i < FRAME_COUNT; i += 8) order.push(i);
  order.push(FRAME_COUNT - 1);
  for (let i = 0; i < FRAME_COUNT; i++) if (!order.includes(i)) order.push(i);

  const start = reduced ? FRAME_COUNT - 1 : 0;
  load(start).then(() => {
    resize();
    loadAll(order);
  });
  resize();

  // ---------- Gallery lightbox ----------
  const shots = Array.from(document.querySelectorAll(".shot"));
  const lb = document.getElementById("lightbox");
  const lbImg = document.getElementById("lb-img");
  const lbCap = document.getElementById("lb-cap");
  let lbIndex = 0;

  function showShot(i) {
    lbIndex = (i + shots.length) % shots.length;
    const s = shots[lbIndex];
    lbImg.src = s.dataset.full;
    lbImg.alt = s.querySelector("img").alt;
    lbCap.textContent = s.dataset.caption.replace(/&amp;/g, "&");
  }
  if (lb && typeof lb.showModal === "function") {
    shots.forEach((s, i) => s.addEventListener("click", () => { showShot(i); lb.showModal(); }));
    lb.querySelector(".lb-close").addEventListener("click", () => lb.close());
    lb.querySelector(".lb-prev").addEventListener("click", () => showShot(lbIndex - 1));
    lb.querySelector(".lb-next").addEventListener("click", () => showShot(lbIndex + 1));
    lb.addEventListener("click", (e) => { if (e.target === lb) lb.close(); });
    lb.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") showShot(lbIndex - 1);
      if (e.key === "ArrowRight") showShot(lbIndex + 1);
    });
    let x0 = null;
    lb.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50) showShot(lbIndex + (dx < 0 ? 1 : -1));
      x0 = null;
    });
  }

  // ---------- Reveal sections ----------
  const revealEls = document.querySelectorAll(".section h2, .section .eyebrow, .about-photo, .about-copy p, .card, .supply-hero, .product, .visit-photo, .shot, .lede");
  if ("IntersectionObserver" in window && !reduced) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -10% 0px" });
    revealEls.forEach((el) => { el.classList.add("reveal"); io.observe(el); });
  }
})();
