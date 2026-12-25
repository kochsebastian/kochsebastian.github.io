/* Animated UNITE teaser (slides "UNITE · teaser k/6", tools/gen/ut_teaser_anim.py).
   Each slide's new layer (img.utx-new[data-layer]) is revealed splat by splat on forward entry:
   a per-pixel reveal-time map (window.UTX_DATA[name + "_t"], 0..254, 255 = empty) is swept from 0 to 1.
   Pixels come from data URLs because canvases cannot read file:// images. Going back / jumping shows the
   final state (the plain <img>), as with the deck's CSS entry animations. */
(() => {
  const D = window.UTX_DATA;
  if (!D) return;
  const FADE = 10;          // reveal-time units (of 254) over which one splat fades in
  const cache = {};
  const runs = new Map();   // img -> {raf, canvas}

  const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  function prep(name) {
    if (cache[name]) return cache[name];
    cache[name] = Promise.all([loadImg(D[name]), loadImg(D[name + "_t"])]).then(([a, b]) => {
      const w = a.naturalWidth, h = a.naturalHeight;
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(a, 0, 0); const src = x.getImageData(0, 0, w, h).data;
      x.clearRect(0, 0, w, h); x.drawImage(b, 0, 0, w, h); const tm = x.getImageData(0, 0, w, h).data;
      // bucket pixels by reveal time (counting sort): each frame only touches the buckets that change
      const cnt = new Uint32Array(256);
      for (let i = 0; i < w * h; i++) cnt[tm[i * 4]]++;
      const start = new Uint32Array(257);
      for (let b2 = 0; b2 < 256; b2++) start[b2 + 1] = start[b2] + cnt[b2];
      const pos = start.slice(0, 256), order = new Uint32Array(w * h);
      for (let i = 0; i < w * h; i++) { const t = tm[i * 4]; if (t < 255) order[pos[t]++] = i; }
      return { w, h, src, start, order };
    });
    return cache[name];
  }

  const smooth = (u) => u * u * (3 - 2 * u);
  function stop(img) {
    const r = runs.get(img);
    if (r) { cancelAnimationFrame(r.raf); r.canvas.remove(); runs.delete(img); }
  }
  function play(img) {
    stop(img);
    const name = img.dataset.layer, delay = +img.dataset.delay * 1000, dur = +img.dataset.dur * 1000;
    const canvas = document.createElement("canvas");
    canvas.className = "utx-l utx-cv";
    canvas.style.cssText = img.style.cssText;
    img.after(canvas);
    const run = { raf: 0, canvas };
    runs.set(img, run);
    const t0 = performance.now();
    prep(name).then((P) => {
      if (runs.get(img) !== run) return;
      canvas.width = P.w; canvas.height = P.h;
      const ctx = canvas.getContext("2d");
      const out = ctx.createImageData(P.w, P.h), o = out.data, s = P.src;
      let done = 0;   // buckets < done are fully shown
      const frame = (now) => {
        const u = Math.max(0, Math.min(1, (now - t0 - delay) / dur));
        const thr = (img.dataset.ease === "linear" ? u : smooth(u)) * (254 + FADE);
        const hi = Math.min(254, Math.floor(thr));
        for (let b = done; b <= hi; b++) {
          const f = Math.min(1, (thr - b) / FADE);
          for (let k = P.start[b]; k < P.start[b + 1]; k++) {
            const j = P.order[k] * 4;
            o[j] = s[j]; o[j + 1] = s[j + 1]; o[j + 2] = s[j + 2]; o[j + 3] = s[j + 3] * f;
          }
          if (f >= 1 && b === done) done++;
        }
        ctx.putImageData(out, 0, 0);
        if (u < 1) run.raf = requestAnimationFrame(frame);
        else { img.classList.add("utx-done"); stop(img); }
      };
      run.raf = requestAnimationFrame(frame);
    });
  }

  document.addEventListener("slide:enter", (e) => {
    const s = e.target;
    if (!s.classList || !s.classList.contains("utx")) return;
    s.querySelectorAll("img.utx-new[data-layer]").forEach((img) => {
      img.classList.remove("utx-done");
      if (s.classList.contains("enter-fwd") && !window.DECK_PRINT) play(img);
      else { stop(img); img.classList.add("utx-done"); }
    });
  });
  document.addEventListener("slide:leave", (e) => {
    const s = e.target;
    if (!s.classList || !s.classList.contains("utx")) return;
    s.querySelectorAll("img.utx-new[data-layer]").forEach((img) => { stop(img); img.classList.add("utx-done"); });
  });
  // decode everything once the deck is idle, so the first reveal starts on time
  const warm = () => ["rgb", "sem", "inst", "search", "art"].forEach(prep);
  if ("requestIdleCallback" in window) requestIdleCallback(warm, { timeout: 3000 }); else setTimeout(warm, 1500);
})();
