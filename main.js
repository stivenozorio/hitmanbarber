(() => {
  const FRAME_COUNT = 192;
  const FRAMES_VERSION = 2;
  const framePath = (i) => `assets/frames/f_${String(i + 1).padStart(3, "0")}.webp?v=${FRAMES_VERSION}`;
  const VIDEO_END = 0.78;   // share of the hero's scroll that plays the video
  const FOCAL_Y = 0.47;     // vertical focal point in the frame (the logo)

  const hero = document.getElementById("hero");
  const canvas = document.getElementById("hero-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const intro = document.getElementById("hero-intro");
  const outro = document.getElementById("hero-outro");
  const bar = document.getElementById("hero-bar");
  const shade = document.getElementById("hero-shade-end");
  const nav = document.getElementById("nav");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.getElementById("year").textContent = new Date().getFullYear();

  // ---------- Frames ----------
  const frames = new Array(FRAME_COUNT);
  const loaded = new Uint8Array(FRAME_COUNT);
  let drawn = -1;

  // Decode each frame up front so Safari never decodes while scrolling.
  function load(i) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        const done = () => { frames[i] = img; loaded[i] = 1; resolve(); };
        img.decode ? img.decode().then(done, done) : done();
      };
      img.onerror = resolve;
      img.src = framePath(i);
    });
  }

  // Key frames first (every 8th) so scrubbing works early; the rest fill in,
  // nearest to wherever the visitor currently is.
  async function loadAll() {
    const busy = new Uint8Array(FRAME_COUNT);
    const keys = [];
    for (let i = 0; i < FRAME_COUNT; i += 8) keys.push(i);
    keys.push(FRAME_COUNT - 1);
    const free = (i) => i >= 0 && i < FRAME_COUNT && !loaded[i] && !busy[i];
    const next = () => {
      while (keys.length) { const k = keys.shift(); if (free(k)) return k; }
      const t = Math.round(target);
      for (let d = 0; d < FRAME_COUNT; d++) {
        if (free(t + d)) return t + d;
        if (free(t - d)) return t - d;
      }
      return -1;
    };
    const worker = async () => {
      for (let i = next(); i !== -1; i = next()) {
        busy[i] = 1;
        await load(i);
        kick();
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
  }

  function nearestLoaded(i) {
    if (loaded[i]) return i;
    for (let d = 1; d < FRAME_COUNT; d++) {
      if (i - d >= 0 && loaded[i - d]) return i - d;
      if (i + d < FRAME_COUNT && loaded[i + d]) return i + d;
    }
    return -1;
  }

  // ---------- Layout (measured once, not on every scroll) ----------
  let heroTop = 0, heroScroll = 1, navH = 64, vw = 0, vh = 0;
  const SRC_W = 720, SRC_H = 1280;

  function measure() {
    heroTop = hero.getBoundingClientRect().top + window.scrollY;
    heroScroll = Math.max(1, hero.offsetHeight - window.innerHeight);
    navH = nav.offsetHeight;
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    // Never render the canvas sharper than the source frames: extra pixels
    // cost fill-rate (noticeable in Safari) without adding detail.
    const fit = Math.max(w / SRC_W, h / SRC_H);
    const dpr = Math.min(window.devicePixelRatio || 1, Math.max(1, 1 / fit));
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    measure();
    if (pw === vw && ph === vh) return; // iOS toolbar show/hide: nothing to do
    vw = pw; vh = ph;
    canvas.width = pw;
    canvas.height = ph;
    drawn = -1;
    kick();
  }

  function drawFrame(i) {
    const img = frames[i];
    if (!img) return;
    const scale = Math.max(vw / SRC_W, vh / SRC_H);
    const dw = SRC_W * scale, dh = SRC_H * scale;
    const dx = (vw - dw) / 2;
    // Keep the logo near the middle; a bit higher on wide screens for the text.
    const anchor = vw > vh ? 0.4 : 0.5;
    let dy = vh * anchor - dh * FOCAL_Y;
    dy = Math.min(0, Math.max(vh - dh, dy));
    ctx.drawImage(img, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
  }

  // ---------- Scroll → frame, smoothed ----------
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  let p = reduced ? 1 : 0;           // scroll progress through the hero
  let target = reduced ? FRAME_COUNT - 1 : 0;
  let shown = target;                // eased frame position
  let running = false;
  let last = { intro: -1, outro: -1, bar: -1, solid: null };

  function readScroll() {
    p = reduced ? 1 : clamp01((window.scrollY - heroTop) / heroScroll);
    target = Math.min(1, p / VIDEO_END) * (FRAME_COUNT - 1);
  }

  function paintOverlays() {
    const introOp = +(1 - clamp01(p / 0.08)).toFixed(3);
    if (introOp !== last.intro) {
      intro.style.opacity = introOp;
      intro.style.visibility = introOp <= 0 ? "hidden" : "visible";
      last.intro = introOp;
    }
    const o = +clamp01((p - VIDEO_END + 0.04) / 0.14).toFixed(3);
    if (o !== last.outro) {
      outro.style.opacity = o;
      outro.style.transform = `translate3d(0, ${((1 - o) * 24).toFixed(1)}px, 0)`;
      outro.classList.toggle("on", o > 0.5);
      shade.style.opacity = o;
      last.outro = o;
    }
    const b = +p.toFixed(4);
    if (b !== last.bar) { bar.style.transform = `scaleX(${b})`; last.bar = b; }
    const solid = window.scrollY >= heroTop + heroScroll + window.innerHeight - navH - 1;
    if (solid !== last.solid) { nav.classList.toggle("solid", solid); last.solid = solid; }
  }

  function tick() {
    readScroll();
    // Ease toward the target so Safari's momentum scrolling reads as video.
    const diff = target - shown;
    shown = Math.abs(diff) < 0.05 ? target : shown + diff * 0.22;
    const idx = nearestLoaded(Math.round(shown));
    if (idx !== -1 && idx !== drawn) { drawFrame(idx); drawn = idx; }
    paintOverlays();
    if (shown !== target || drawn !== Math.round(target)) {
      requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  function kick() {
    if (running) return;
    running = true;
    requestAnimationFrame(tick);
  }

  window.addEventListener("scroll", kick, { passive: true });
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 250));
  window.addEventListener("load", measure);
  // Fonts or images above the fold can shift layout once they load.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  // Coming back from another tab / bfcache in Safari.
  window.addEventListener("pageshow", () => { measure(); drawn = -1; kick(); });

  // ---------- Start ----------
  resize();
  readScroll();
  shown = target;
  const first = reduced ? FRAME_COUNT - 1 : Math.round(target);
  load(first).then(() => { drawn = -1; kick(); loadAll(); });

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
