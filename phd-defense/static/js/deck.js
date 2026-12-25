/* Minimal, dependency-free slide engine (classic script, works from file://).
   Contract for widgets (static/js/widgets.js):
     - slides are <section class="slide">, logical size 1920x1080, inside .stage scaled with transform: scale(s)
     - inactive slides are display:none; the active one gets .active
     - 'slide:enter' / 'slide:leave' CustomEvents (bubbling) are dispatched on the section
     - ?print: window.DECK_PRINT = true (set inline in <head>), all slides stacked unscaled, slide:enter fired once each
   Keys: → / Space / PageDown / ↓ next (fragments first), ← / PageUp / ↑ previous, Home / End,
         next + previous pressed together: skip one slide (lands on the slide after the next),
         O / Esc overview (also the ▦ button bottom right, shown on mouse move), S presenter window (notes, next slide, timer), N notes overlay, F fullscreen, B black screen, G go to slide,
         digits + Enter jump to talk slide N, Enter Enter opens the slide search. */
(function () {
  "use strict";
  const W = 1920, H = 1080;
  const PRINT = !!window.DECK_PRINT;
  const stage = document.querySelector(".stage");
  const slides = Array.from(document.querySelectorAll(".slide"));
  // order: talk slides, then backup (.backup, B1…), then explorations (.explore, X1…), then other designs (.alt, A1…)
  const isBackup = (s) => s.classList.contains("backup"), isAlt = (s) => s.classList.contains("alt"), isExplore = (s) => s.classList.contains("explore");
  const nMain = slides.filter((s) => !isBackup(s) && !isAlt(s) && !isExplore(s)).length;
  const nBackup = slides.filter(isBackup).length, nExplore = slides.filter(isExplore).length, nBX = nBackup + nExplore;
  const sectionOf = (i) => (i < nMain ? "talk" : i < nMain + nBackup ? "backup" : i < nMain + nBX ? "explore" : "alt");
  slides.forEach((s, i) => {
    const want = sectionOf(i);
    const got = isBackup(s) ? "backup" : isExplore(s) ? "explore" : isAlt(s) ? "alt" : "talk";
    if (want !== got) throw new Error(`deck.js: slide ${i + 1} (${s.dataset.title}) is ${got} but sits in the ${want} section; order must be talk, backup, explore, alt`);
  });
  function labelOf(i) {
    const sec = sectionOf(i);
    return sec === "talk" ? `${i + 1}` : sec === "backup" ? `B${i - nMain + 1}` : sec === "explore" ? `X${i - nMain - nBackup + 1}` : `A${i - nMain - nBX + 1}`;
  }
  function indexOfLabel(v) {   // "7" -> 6, "B2" -> first backup + 1, "X1" -> first exploration, "A3" -> first other design + 2; -1 if invalid
    const m = /^([abx])(\d+)$/i.exec(v), base = { b: nMain, x: nMain + nBackup, a: nMain + nBX };
    const i = m ? base[m[1].toLowerCase()] + (+m[2]) - 1 : +v ? +v - 1 : -1;
    return i >= 0 && i < slides.length ? i : -1;
  }
  let cur = -1, frag = 0, presenter = null, t0 = null;
  const talkTitle = stage.dataset.title;
  if (!talkTitle) throw new Error("deck.js: .stage needs data-title (footer text)");
  const logoPaths = (stage.dataset.logos || "").split("|").map((p) => p.trim()).filter(Boolean);

  // ---------- logos: <div class="logo-strip"></div> anywhere (and every footer) gets the .stage data-logos images
  function logoStrip(el) {
    logoPaths.forEach((p, k) => {
      if (k) el.appendChild(Object.assign(document.createElement("i"), { className: "logo-sep" }));
      el.appendChild(Object.assign(document.createElement("img"), { src: p, alt: "" }));
    });
    return el;
  }
  document.querySelectorAll(".logo-strip").forEach((el) => {
    if (!logoPaths.length) throw new Error("deck.js: .logo-strip used but .stage has no data-logos");
    logoStrip(el);
  });

  // ---------- progress tracker parts: from the slide's chapter line (eyebrow) and data-title
  const PARTS = ["Introduction", "Lang3DSG", "Open3DSG", "RelationField", "UNITE", "Conclusion"];
  function partOf(s) {
    if (["backup", "alt", "explore"].some((c) => s.classList.contains(c))) return null;
    const eb = s.querySelector(".eyebrow");
    for (const t of [eb ? eb.textContent : "", (s.dataset.title || "").split(" · ")[0]].map((x) => x.toLowerCase())) {
      for (const p of ["Open3DSG", "RelationField", "UNITE", "Lang3DSG"]) if (t.includes(p.toLowerCase())) return p;
      if (t.includes("3d scene graph")) return "Lang3DSG";
      if (t.includes("conclusion") || t.includes("outlook")) return "Conclusion";
    }
    return "Introduction";
  }

  // ---------- numbering + footer
  slides.forEach((s, i) => {
    s.dataset.index = i;
    if (s.classList.contains("no-footer")) return;
    const f = document.createElement("div");
    f.className = "slide-footer";
    const label = labelOf(i);
    const title = Object.assign(document.createElement("span"), { className: "foot-title", textContent: talkTitle });
    // layout A (2026-12-10): talk slides show a progress tracker in place of the talk title
    const part = partOf(s);
    if (part) {
      title.textContent = "";
      title.classList.add("foot-trk");
      PARTS.forEach((p) => title.appendChild(Object.assign(document.createElement("span"), { className: p === part ? "on" : "", textContent: p })));
    }
    const right = Object.assign(document.createElement("span"), { className: "foot-right" });
    if (logoPaths.length && !s.classList.contains("no-logos")) right.appendChild(logoStrip(Object.assign(document.createElement("span"), { className: "logo-strip foot-logos" })));
    right.appendChild(Object.assign(document.createElement("span"), { className: "foot-num", textContent: label }));
    f.append(title, right);
    s.appendChild(f);
  });

  const frags = (s) => Array.from(s.querySelectorAll(".frag")).sort((a, b) => (+a.dataset.f || 0) - (+b.dataset.f || 0));
  const fire = (s, name) => s && s.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: { index: +s.dataset.index } }));

  // ---------- print mode: everything visible, fragments shown, widgets told once
  if (PRINT) {
    document.documentElement.classList.add("print");
    slides.forEach((s) => { s.classList.add("active"); frags(s).forEach((f) => f.classList.add("shown")); });
    // deck videos print as their poster frame
    document.querySelectorAll("video[data-deck-autoplay][poster]").forEach((v) => {
      const img = document.createElement("img");
      img.src = v.getAttribute("poster"); img.className = v.className; img.alt = v.getAttribute("aria-label") || "";
      v.replaceWith(img);
    });
    const go = () => slides.forEach((s) => fire(s, "slide:enter"));
    if (document.readyState === "complete") setTimeout(go, 0); else window.addEventListener("load", go);
    return;
  }

  // ---------- scaling
  function fit() {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    const x = (window.innerWidth - W * s) / 2, y = (window.innerHeight - H * s) / 2;
    stage.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    document.documentElement.style.setProperty("--deck-scale", s);
  }
  window.addEventListener("resize", fit);
  fit();

  // ---------- navigation
  function setFrag(s, k) {
    frags(s).forEach((f, i) => f.classList.toggle("shown", i < k));
  }
  function show(i, k = 0, fwd = false) {   // fwd: treat as a forward step even if it is not the direct next slide (chord skip)
    i = Math.max(0, Math.min(slides.length - 1, i));
    const fs = frags(slides[i]);
    if (k < 0) k = fs.length;
    if (i !== cur) {
      const old = slides[cur];
      if (old) { old.classList.remove("active"); fire(old, "slide:leave"); }
      slides[i].classList.toggle("enter-fwd", fwd || i === cur + 1);   // CSS entry animations play only when stepping forward
      for (const j of [i - 1, i + 1, i + 2]) if (slides[j]) slides[j].querySelectorAll("img").forEach((im) => { im.loading = "eager"; if (im.decode) im.decode().catch(() => {}); });   // pre-decode neighbours: no blank frame when an image fades in
      for (const j of [i, i + 1]) if (slides[j]) slides[j].querySelectorAll("video").forEach((v) => { v.preload = "auto"; });
      cur = i;
      slides[i].classList.add("active");
      setFrag(slides[i], k);
      frag = k;
      fire(slides[i], "slide:enter");
    } else {
      frag = k;
      setFrag(slides[i], k);
    }
    progress.style.width = `${(100 * Math.min(cur + 1, nMain)) / nMain}%`;
    progress.parentElement.classList.toggle("is-backup", cur >= nMain);
    const h = `#/${cur + 1}`;
    if (location.hash !== h) history.replaceState(null, "", h);
    if (t0 === null && cur > 0) t0 = Date.now();
    updatePresenter();
  }
  function next() {
    const n = frags(slides[cur]).length;
    if (frag < n) show(cur, frag + 1); else if (cur < slides.length - 1) show(cur + 1, 0);
  }
  function prev() {
    if (frag > 0) show(cur, frag - 1); else if (cur > 0) show(cur - 1, -1);
  }
  window.deck = { next, prev, show, get index() { return cur; }, get frag() { return frag; }, get presenter() { return presenter && !presenter.closed ? presenter : null; }, slides };

  const progress = document.createElement("div");
  progress.className = "deck-progress-bar";
  const pwrap = document.createElement("div");
  pwrap.className = "deck-progress";
  pwrap.appendChild(progress);
  document.body.appendChild(pwrap);

  const blackout = document.createElement("div");
  blackout.className = "deck-black";
  document.body.appendChild(blackout);

  function isTyping(e) {
    const t = e.target;
    return t && (t.closest && t.closest("input, select, textarea, [data-keys]"));
  }
  // ---------- chord: next + previous pressed together (either order) skips one slide.
  // The first key navigates at once, as always (no added delay); if the opposite key follows within CHORD_MS,
  // we go to <slide before the chord> + 2 instead. Slower next/previous presses keep their normal meaning.
  const CHORD_MS = 150;
  let press = null, chorded = false;   // press: last single next/previous press and the state before and after it
  function navKey(e, dir) {
    e.preventDefault();
    if (e.repeat && chorded) return;   // both keys still held down after a skip: no auto-repeat
    const p = press, now = e.timeStamp;   // when the key was pressed, not handled: a slow-rendering slide cannot break the chord
    press = null; chorded = false;
    if (!e.repeat && p && p.dir !== dir && now - p.t <= CHORD_MS && cur === p.i1 && frag === p.f1) {
      chorded = true;
      show(p.i0 + 2, 0, true);
      return;
    }
    const i0 = cur;
    if (dir > 0) next(); else prev();
    if (!e.repeat) press = { dir, t: now, i0, i1: cur, f1: frag };
  }
  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (isTyping(e)) return;
    const k = e.key;
    if (overview.open) { overview.key(e); return; }
    // number + Enter jump and the double-Enter slide search; any failure in them falls through to the keys below
    try { if (jump.key(e)) return; } catch (err) { console.warn("deck.js jump:", err); try { jump.reset(); } catch (_) {} }
    if (k === "o" || k === "O" || k === "Escape") { e.preventDefault(); overview.toggle(); }
    else if (k === "ArrowRight" || k === "PageDown" || k === " " || k === "ArrowDown") navKey(e, 1);
    else if (k === "ArrowLeft" || k === "PageUp" || k === "ArrowUp") navKey(e, -1);
    else if (k === "Home") show(0);
    else if (k === "End") show(nMain - 1, -1);
    else if (k === "f" || k === "F") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
    else if (k === "b" || k === "B" || k === ".") blackout.classList.toggle("on");
    else if (k === "n" || k === "N") document.documentElement.classList.toggle("show-notes");
    else if (k === "s" || k === "S") openPresenter();
    else if (k === "g" || k === "G") { const v = prompt("Go to slide (number, B1… for backup, X1… for explorations, A1… for other designs):"); if (v) goLabel(v.trim()); }
  }
  function goLabel(v) {
    const i = indexOfLabel(v);
    if (i >= 0) show(i);
  }

  // ---------- quick jump (2026-12-11, experimental, additive):
  //   digits + Enter  -> talk slide N (like PowerPoint); any other key cancels the number and keeps its normal meaning
  //   Enter, Enter    -> slide search: type words (titles, chapter line),
  //                      ↑/↓ pick, Tab completes a word, Enter jumps, Esc closes; ←/→/PgUp/PgDn close and navigate.
  //   No <input> is used, so it works the same when typing in the presenter window; UI is drawn in both windows.
  const jump = (function () {
    const BUF_MS = 3000, DOUBLE_MS = 500, MAX_RESULTS = 8;
    let buf = "", bufT = null, lastEnter = 0, msg = "", msgT = null;
    const st = { open: false, q: "", sel: 0, res: [], ghost: "" };
    let index = null, vocab = null;

    const CSS = `
      .dj-hud{position:fixed;left:50%;bottom:44px;transform:translateX(-50%);z-index:10001;font:600 22px/1 "Google Sans",Roboto,system-ui,sans-serif;
        color:#fff;background:rgba(20,22,26,.88);border-radius:999px;padding:10px 20px;pointer-events:none;box-shadow:0 4px 18px rgba(0,0,0,.25)}
      .dj-hud small{font-weight:400;opacity:.6;margin-left:10px;font-size:15px}
      .dj-panel{position:fixed;left:50%;top:9vh;transform:translateX(-50%);z-index:10002;width:min(760px,92vw);background:#15171b;color:#e8eaed;
        border-radius:14px;box-shadow:0 12px 48px rgba(0,0,0,.45);font:18px/1.35 "Google Sans",Roboto,system-ui,sans-serif;overflow:hidden}
      .dj-q{padding:16px 20px;font-size:24px;border-bottom:1px solid #2c3138;white-space:pre;overflow:hidden}
      .dj-q .dj-ph{color:#6b7280}.dj-q .dj-gh{color:#6b7280}
      .dj-q .dj-caret{display:inline-block;width:2px;height:1.05em;background:#8ab4f8;vertical-align:-.15em;animation:djb 1s steps(1) infinite}
      @keyframes djb{50%{opacity:0}}
      .dj-r{display:flex;gap:14px;align-items:baseline;padding:9px 20px;cursor:pointer}
      .dj-r.sel{background:#263044}
      .dj-r b{flex:0 0 auto;min-width:3.2em;font:600 16px/1 "Google Sans Code",ui-monospace,monospace;color:#8ab4f8}
      .dj-r span{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .dj-r i{flex:0 0 auto;font-style:normal;font-size:14px;color:#9aa0a6}
      .dj-none{padding:12px 20px;color:#9aa0a6}
      .dj-foot{padding:8px 20px;font-size:13px;color:#7c828b;border-top:1px solid #2c3138}`;

    const docs = () => [document].concat(presenter && !presenter.closed ? [presenter.document] : []);
    function ui(d) {   // per window: one HUD + one panel, created on first use
      if (!d.getElementById("dj-css")) {
        const s = d.createElement("style"); s.id = "dj-css"; s.textContent = CSS; d.head.appendChild(s);
        d.addEventListener("mousedown", (e) => { if (st.open && !(e.target.closest && e.target.closest(".dj-panel"))) close(); }, true);
      }
      let hud = d.querySelector(".dj-hud"), panel = d.querySelector(".dj-panel");
      if (!hud) { hud = d.createElement("div"); hud.className = "dj-hud"; hud.hidden = true; d.body.appendChild(hud); }
      if (!panel) {
        panel = d.createElement("div"); panel.className = "dj-panel"; panel.hidden = true; d.body.appendChild(panel);
        panel.addEventListener("click", (e) => {
          const r = e.target.closest(".dj-r");
          if (!r) return;
          e.preventDefault(); e.stopPropagation();
          const i = +r.dataset.i;
          close(); show(i);
        });
      }
      return { hud, panel };
    }
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    function paint() {
      const hudHtml = buf ? `Go to slide ${esc(buf)}<small>Enter</small>` : msg ? esc(msg) : "";
      let panelHtml = "";
      if (st.open) {
        const q = st.q ? `${esc(st.q)}<span class="dj-caret"></span><span class="dj-gh">${esc(st.ghost)}</span>` : `<span class="dj-caret"></span><span class="dj-ph">search slides: paper, topic, tag …</span>`;
        const rows = st.res.length
          ? st.res.map((r, k) => `<div class="dj-r${k === st.sel ? " sel" : ""}" data-i="${r.i}"><b>${esc(r.label)}</b><span>${esc(r.title)}</span><i>${esc(r.sub)}</i></div>`).join("")
          : st.q ? `<div class="dj-none">no match</div>` : "";
        panelHtml = `<div class="dj-q">${q}</div>${rows}<div class="dj-foot">↑ ↓ select · Tab complete · Enter jump · Esc close</div>`;
      }
      for (const d of docs()) {
        try {
          const { hud, panel } = ui(d);
          hud.hidden = !hudHtml; hud.innerHTML = hudHtml;
          panel.hidden = !st.open; panel.innerHTML = panelHtml;
        } catch (_) {}
      }
    }
    function clearBuf() { buf = ""; clearTimeout(bufT); bufT = null; }
    function flash(t) { msg = t; clearTimeout(msgT); msgT = setTimeout(() => { msg = ""; paint(); }, 1400); }
    function reset() { clearBuf(); lastEnter = 0; st.open = false; st.q = ""; st.res = []; paint(); }

    // ----- search index (built on first open): label, data-title, h1/h2, chapter line, part, tags
    const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const seriesKey = (dt) => { const m = /^(.*?)\s*\d+\s*\/\s*\d+/.exec(dt); return m ? m[1] : null; };   // "Open3DSG · method 2/5" -> "Open3DSG · method"
    function buildIndex() {
      const tags = (window.DECK_TAGS && typeof window.DECK_TAGS === "object") ? window.DECK_TAGS : {};
      const used = new Set();
      const counts = new Map();
      index = [];
      slides.forEach((s, i) => {
        const sec = sectionOf(i);
        if (sec === "alt") return;
        const dt = (s.dataset.title || "").replace(/^[BX]:\s*/, "");
        const sk = seriesKey(s.dataset.title || "");
        const tg = [];
        for (const key of [s.dataset.title, dt, sk]) if (key && Object.prototype.hasOwnProperty.call(tags, key)) { tg.push(String(tags[key])); used.add(key); }
        const eb = s.querySelector(".eyebrow");
        const h = titleOf(s);
        const fields = { dt: norm(dt), h: norm(h), tags: norm(tg.join(" ")), eb: norm((eb ? eb.textContent : "") + " " + (partOf(s) || "")) };
        const all = [fields.dt, fields.h, fields.tags, fields.eb].join(" ");
        for (const w of (fields.dt + " " + fields.h + " " + fields.tags).split(" ")) if (w.length >= 3) counts.set(w, (counts.get(w) || 0) + 1);
        index.push({ i, sec, rank: { talk: 0, backup: 1, explore: 2 }[sec], label: labelOf(i), lab: labelOf(i).toLowerCase(), series: sk ? sec + "|" + sk : null,
          title: h || dt, sub: dt !== h ? dt : "", fields, all, words: all.split(" ") });
      });
      Object.keys(tags).forEach((k) => { if (!used.has(k)) console.warn(`deck.js slide_tags: no slide with data-title "${k}"`); });
      vocab = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length).map((e) => e[0]);
    }
    function score(e, toks) {
      let sc = 0;
      for (const t of toks) {
        if (e.lab === t) { sc += 100; continue; }
        if (!e.all.includes(t)) return -1;
        sc += 1;
        const starts = (f) => (" " + f).includes(" " + t);
        if (starts(e.fields.dt)) sc += 3; else if (starts(e.fields.tags)) sc += 2;   // a slide's own title beats a tag shared by its whole series
        if (starts(e.fields.h)) sc += 1;
        if (e.words.includes(t)) sc += 1;
      }
      return sc;
    }
    function search() {
      if (!index) buildIndex();
      const toks = norm(st.q).split(" ").filter(Boolean);
      const last = /\s$/.test(st.q) ? "" : (toks[toks.length - 1] || "");
      st.ghost = "";
      if (last.length >= 2) { const w = vocab.find((v) => v.startsWith(last) && v !== last); if (w) st.ghost = w.slice(last.length); }
      if (!toks.length) { st.res = []; st.sel = 0; return; }
      // score every slide, keep the best member of each run of build slides ("… 1/5" … "… 5/5")
      const hits = [];
      for (const e of index) {
        const sc = score(e, toks);
        if (sc < 0) continue;
        const prev = hits[hits.length - 1];
        if (prev && e.series && prev.e.series === e.series && prev.e.i + prev.span === e.i) { prev.span++; if (sc > prev.sc) { prev.sc = sc; prev.best = e; } continue; }
        hits.push({ e, best: e, sc, span: 1 });
      }
      const isX = (h) => (h.e.sec === "explore" ? 1 : 0);   // exploration drafts always below talk + backup
      hits.sort((a, b) => isX(a) - isX(b) || b.sc - a.sc || a.e.rank - b.e.rank || a.e.i - b.e.i);
      st.res = hits.slice(0, MAX_RESULTS).map((h) => ({ i: h.best.i, label: h.best.label, title: h.best.title, sub: h.best.sub || ({ backup: "backup", explore: "exploration" }[h.best.sec] || "") }));
      st.sel = 0;
    }
    function openSearch() { clearBuf(); st.open = true; st.q = ""; st.res = []; st.sel = 0; st.ghost = ""; paint(); }
    function close() { if (!st.open) return; st.open = false; st.q = ""; st.res = []; paint(); }

    function searchKey(e) {
      const k = e.key;
      if (["ArrowRight", "ArrowLeft", "PageDown", "PageUp", "Home", "End"].includes(k)) { close(); return false; }   // clicker / nav: close, then navigate as usual
      e.preventDefault();
      if (k === "Escape") close();
      else if (k === "Enter") { const r = st.res[st.sel]; if (r) { close(); show(r.i); } }
      else if (k === "ArrowDown") { if (st.res.length) st.sel = (st.sel + 1) % st.res.length; paint(); }
      else if (k === "ArrowUp") { if (st.res.length) st.sel = (st.sel - 1 + st.res.length) % st.res.length; paint(); }
      else if (k === "Tab") { if (st.ghost) { st.q += st.ghost + " "; search(); } paint(); }
      else if (k === "Backspace") { st.q = st.q.slice(0, -1); search(); paint(); }
      else if (k.length === 1 && st.q.length < 60) { st.q += k; search(); paint(); }
      return true;   // every other key is swallowed while the search is open
    }
    function key(e) {
      const k = e.key;
      if (st.open) return searchKey(e);
      if (/^[0-9]$/.test(k)) {
        e.preventDefault();
        if (buf.length < 3) buf += k;
        clearTimeout(bufT); bufT = setTimeout(() => { clearBuf(); paint(); }, BUF_MS);
        lastEnter = 0; msg = ""; paint();
        return true;
      }
      if (k === "Backspace" && buf) { e.preventDefault(); buf = buf.slice(0, -1); paint(); return true; }
      if (k === "Escape" && buf) { e.preventDefault(); clearBuf(); paint(); return true; }
      if (k === "Enter") {
        if (buf) {
          e.preventDefault();
          const n = +buf; clearBuf(); lastEnter = 0;
          if (n >= 1 && n <= nMain) { msg = ""; show(n - 1); } else flash(`No slide ${n} (talk has ${nMain})`);
          paint();
          return true;
        }
        const now = Date.now();
        if (now - lastEnter < DOUBLE_MS) { e.preventDefault(); lastEnter = 0; openSearch(); return true; }
        lastEnter = now;
        return false;   // a single Enter stays unbound, as before
      }
      if (k === "Shift" || k === "CapsLock") return false;
      if (buf) { clearBuf(); paint(); }   // any other key cancels the number and keeps its normal meaning
      lastEnter = 0;
      return false;
    }
    return { key, reset, get open() { return st.open; } };
  })();
  window.deck.jump = jump;
  // ---------- overview: grid of live snapshots of every slide (O / Esc, or the ▦ button)
  const overview = (function () {
    const root = document.createElement("div");
    root.className = "deck-overview";
    root.hidden = true;
    document.body.appendChild(root);
    let sel = 0, tiles = [];
    const COLS = 5;

    // Deep-clone a slide into a static thumbnail: copy canvas pixels, swap videos for their current frame/poster,
    // drop notes and widget hooks so nothing in the clone is interactive or re-mounted.
    function snapshot(s) {
      const c = s.cloneNode(true);
      c.classList.add("active");
      c.removeAttribute("data-index");
      c.querySelectorAll("aside.notes").forEach((n) => n.remove());
      c.querySelectorAll(".frag").forEach((f) => f.classList.add("shown"));
      const sw = s.querySelectorAll("[data-widget]");
      c.querySelectorAll("[data-widget]").forEach((w, i) => {
        const name = w.getAttribute("data-widget");
        w.removeAttribute("data-widget");
        if (sw[i] && sw[i].childElementCount) return;          // already built: keep the snapshot
        const ph = document.createElement("div");               // never visited yet: labelled placeholder
        ph.className = "ov-widget-ph";
        ph.innerHTML = (w.dataset.poster ? `<img src="${w.dataset.poster}" alt="">` : "") + `<span>▶ interactive · ${w.dataset.label || name}</span>`;
        w.appendChild(ph);
      });
      c.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
      const src = s.querySelectorAll("canvas"), dst = c.querySelectorAll("canvas");
      dst.forEach((d, i) => { try { if (src[i] && src[i].width && src[i].height) d.getContext("2d").drawImage(src[i], 0, 0); } catch (_) {} });
      const sv = s.querySelectorAll("video"), dv = c.querySelectorAll("video");
      dv.forEach((d, i) => {
        const v = sv[i], img = document.createElement(v && v.readyState >= 2 && v.videoWidth ? "canvas" : "img");
        img.className = d.className; img.style.cssText = d.style.cssText;
        img.classList.add("ov-frame");
        if (img.tagName === "CANVAS") {
          img.width = v.videoWidth; img.height = v.videoHeight;
          try { img.getContext("2d").drawImage(v, 0, 0); } catch (_) {}
        } else if (d.getAttribute("poster")) img.src = d.getAttribute("poster");
        else img.alt = "";
        d.replaceWith(img);
      });
      return c;
    }
    function build() {
      root.innerHTML = "";
      tiles = [];
      const head = document.createElement("div");
      head.className = "ov-head";
      head.innerHTML = `<span>Overview</span><span class="ov-hint">click a slide · arrows + Enter · Esc to close</span><button class="ov-close" aria-label="close overview">✕</button>`;
      head.querySelector(".ov-close").onclick = () => close();
      root.appendChild(head);
      let grid = null;
      const section = (name, empty) => {
        const h = document.createElement("div");
        h.className = "ov-section";
        h.textContent = empty ? `${name} · no slides yet` : name;
        root.appendChild(h);
        grid = document.createElement("div");
        grid.className = "ov-grid";
        grid.style.setProperty("--cols", COLS);
        root.appendChild(grid);
      };
      slides.forEach((s, i) => {
        if (i === 0) section("Talk");
        if (i === nMain) section("Backup", nBackup === 0);
        if (i === nMain + nBackup) section("Explorations", nExplore === 0);
        if (i === nMain + nBX) section("Other designs");
        const t = document.createElement("button");
        t.className = "ov-tile" + (i === cur ? " current" : "");
        t.title = titleOf(s);
        const box = document.createElement("div");
        box.className = "ov-thumb";
        box.appendChild(snapshot(s));
        const cap = document.createElement("div");
        cap.className = "ov-cap";
        cap.innerHTML = `<b>${labelOf(i)}</b><span>${titleOf(s)}</span>`;
        t.append(box, cap);
        t.onclick = () => { close(); show(i); };
        t.onmouseenter = () => select(i, false);
        grid.appendChild(t);
        tiles.push(t);
      });
      fitThumbs();
    }
    function fitThumbs() {
      if (!tiles.length) return;
      const w = tiles[0].querySelector(".ov-thumb").clientWidth;
      root.style.setProperty("--ov-scale", w / W);
    }
    function select(i, scroll = true) {
      sel = Math.max(0, Math.min(tiles.length - 1, i));
      tiles.forEach((t, k) => t.classList.toggle("sel", k === sel));
      if (scroll) tiles[sel].scrollIntoView({ block: "nearest" });
    }
    function open() {
      if (api.open) return;
      api.open = true;
      root.hidden = false;
      document.documentElement.classList.add("overview-open");
      build();
      select(cur);
      const s = slides[cur];
      if (s) fire(s, "slide:leave");   // pause videos/animations behind the overlay
      updatePresenter();
    }
    function close() {
      if (!api.open) return;
      api.open = false;
      root.hidden = true;
      root.innerHTML = "";
      tiles = [];
      document.documentElement.classList.remove("overview-open");
      const s = slides[cur];
      if (s) fire(s, "slide:enter");
      updatePresenter();
    }
    function key(e) {
      const k = e.key;
      const rowOf = (i) => (i >= nMain ? COLS * 1000 + Math.floor((i - nMain) / COLS) : Math.floor(i / COLS));
      if (k === "Escape" || k === "o" || k === "O") { e.preventDefault(); close(); }
      else if (k === "Enter" || k === " ") { e.preventDefault(); const i = sel; close(); show(i); }
      else if (k === "ArrowRight") { e.preventDefault(); select(sel + 1); }
      else if (k === "ArrowLeft") { e.preventDefault(); select(sel - 1); }
      else if (k === "ArrowDown" || k === "ArrowUp") {
        e.preventDefault();
        const d = k === "ArrowDown" ? 1 : -1;
        let j = sel + d * COLS;
        // jump between the talk and backup grids by column
        if (d > 0 && sel < nMain && j >= nMain && rowOf(sel) === rowOf(nMain - 1)) j = nMain + (sel % COLS);
        if (d < 0 && sel >= nMain && j < nMain) j = Math.min(nMain - 1, Math.floor((nMain - 1) / COLS) * COLS + ((sel - nMain) % COLS));
        select(j);
      }
      else if (k === "Home") { e.preventDefault(); select(0); }
      else if (k === "End") { e.preventDefault(); select(tiles.length - 1); }
    }
    window.addEventListener("resize", () => { if (api.open) fitThumbs(); });
    const api = { open: false, toggle: () => (api.open ? close() : open()), show: open, hide: close, key };
    return api;
  })();
  window.deck.overview = overview;

  // ---------- on-screen controls (bottom right; fade in on mouse move, hide after idle)
  const ctl = document.createElement("div");
  ctl.className = "deck-ctl";
  ctl.innerHTML =
    `<button data-a="prev" title="Previous (←)" aria-label="previous slide"><svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button>` +
    `<button data-a="overview" title="Overview (O)" aria-label="slide overview"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="7.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="7.5" height="6.5" rx="1.2"/><rect x="3" y="13.5" width="7.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="7.5" height="6.5" rx="1.2"/></svg></button>` +
    `<button data-a="next" title="Next (→)" aria-label="next slide"><svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button>`;
  ctl.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    b.blur();
    const a = b.dataset.a;
    if (a === "overview") overview.toggle();
    else if (overview.open) overview.hide();
    else if (a === "next") next();
    else if (a === "prev") prev();
  });
  document.body.appendChild(ctl);
  let idle = null;
  const wake = () => {
    ctl.classList.add("on");
    clearTimeout(idle);
    idle = setTimeout(() => { if (!ctl.matches(":hover")) ctl.classList.remove("on"); }, 2500);
  };
  document.addEventListener("mousemove", wake, { passive: true });
  ctl.addEventListener("mouseleave", wake);

  document.addEventListener("keydown", onKey);

  // clicks on empty slide areas (not on widgets/controls/links/videos) do nothing: avoids accidental advances.

  // touch swipe
  let tx = null;
  document.addEventListener("touchstart", (e) => { if (!e.target.closest("[data-widget], input, button, video")) tx = e.touches[0].clientX; }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (tx === null || overview.open) { tx = null; return; }
    const dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50) (dx < 0 ? next : prev)();
  });

  // ---------- autoplaying deck videos: play only on the active slide
  document.addEventListener("slide:enter", (e) => {
    e.target.querySelectorAll("video[data-deck-autoplay]").forEach((v) => { clearTimeout(v._pauseT); try { v.currentTime = 0; v.play(); } catch (_) {} });
  });
  // data-rate="<x>": playback speed (e.g. 2 = twice as fast); defaultPlaybackRate survives reloads
  document.querySelectorAll("video[data-rate]").forEach((v) => {
    const r = +v.dataset.rate || 1;
    v.defaultPlaybackRate = r; v.playbackRate = r;
    v.addEventListener("loadeddata", () => { v.playbackRate = r; });
  });
  document.addEventListener("slide:leave", (e) => {
    e.target.querySelectorAll("video[data-deck-autoplay]").forEach((v) => { clearTimeout(v._holdT); clearTimeout(v._pauseT); v.pause(); });
  });
  // data-pause-at="<t1>,<t2>" data-pause-for="<s1>,<s2>": freeze on the frame at each <t> for its <s> seconds, every pass
  document.querySelectorAll("video[data-pause-at]").forEach((v) => {
    const ats = v.dataset.pauseAt.split(",").map(Number);
    const fors = (v.dataset.pauseFor || "2").split(",").map(Number);
    const holdOf = (i) => 1000 * (fors[i] ?? fors[fors.length - 1]);
    v._pauseNext = 0;
    const watch = () => {
      if (v.paused || v._pauseNext >= ats.length) return;
      if (v.currentTime >= ats[v._pauseNext]) {
        const i = v._pauseNext++;
        v.pause();
        v._pauseT = setTimeout(() => {
          if (v.closest(".slide").classList.contains("active")) v.play().catch(() => {});
        }, holdOf(i));
        return;
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(watch); else requestAnimationFrame(watch);
    };
    v.addEventListener("play", () => {
      v._pauseNext = ats.findIndex((t) => v.currentTime < t);
      if (v._pauseNext < 0) v._pauseNext = ats.length;
      watch();
    });
  });
  // data-loop-hold="<s>": loop, but rest on the last frame for <s> seconds first (no native loop attr)
  document.querySelectorAll("video[data-deck-autoplay][data-loop-hold]").forEach((v) => {
    v.loop = false;
    v.addEventListener("ended", () => {
      clearTimeout(v._holdT);
      v._holdT = setTimeout(() => {
        if (!v.closest(".slide").classList.contains("active")) return;
        v.currentTime = 0; v.play().catch(() => {});
      }, 1000 * (+v.dataset.loopHold || 0));
    });
  });

  // ---------- presenter window (about:blank popup driven from here; works from file://)
  function notesOf(s) {
    const a = s && s.querySelector("aside.notes");
    return a ? a.innerHTML : "<p><i>No notes.</i></p>";
  }
  function titleOf(s) {
    if (!s) return "—";
    const h = s.querySelector("h1, h2");
    if (!h) return s.dataset.title || "";
    const c = h.cloneNode(true);
    c.querySelectorAll("img").forEach((i) => i.replaceWith(i.alt || ""));
    c.querySelectorAll("br").forEach((b) => b.replaceWith(" "));
    return c.textContent.replace(/\s+/g, " ").trim();
  }
  function openPresenter() {
    if (presenter && !presenter.closed) { presenter.focus(); return; }
    presenter = window.open("", "deck-presenter", "width=1100,height=760");
    if (!presenter) return;
    const d = presenter.document;
    d.open();
    d.write(`<!doctype html><html><head><title>Presenter</title><style>
      body{margin:0;font:20px/1.5 "Google Sans",system-ui,sans-serif;background:#111418;color:#e8eaed;display:grid;grid-template-rows:auto 1fr;height:100vh}
      header{display:flex;gap:28px;align-items:baseline;padding:14px 22px;background:#1b1f24;border-bottom:1px solid #2c3138}
      #clock{font:600 40px/1 "Google Sans Code",monospace;color:#8ab4f8}#tgt{color:#9aa0a6;font-size:16px}
      #num{font-weight:700;font-size:22px}#next{color:#9aa0a6;margin-left:auto;font-size:17px;max-width:45%;text-align:right}
      main{overflow:auto;padding:18px 26px} main h3{margin:.2em 0 .4em;color:#fff;font-size:26px}
      main li{margin:.25em 0} main b{color:#fff} .t{color:#f6ae2d;font-weight:600}
      button{font:inherit;font-size:15px;background:#2c3138;color:#e8eaed;border:0;border-radius:8px;padding:6px 12px;cursor:pointer}
    </style></head><body><header><span id="clock">00:00</span><span id="tgt">target 15:00</span><button id="reset">reset timer</button><button id="ov">overview (O)</button><span id="num"></span><span id="next"></span></header><main id="notes"></main></body></html>`);
    d.close();
    d.addEventListener("keydown", (e) => { onKey(e); });
    d.getElementById("reset").onclick = () => { t0 = Date.now(); };
    d.getElementById("ov").onclick = (e) => { e.target.blur(); overview.toggle(); };
    clearInterval(openPresenter._tick);
    openPresenter._tick = setInterval(() => {
      if (!presenter || presenter.closed) return clearInterval(openPresenter._tick);
      const s = t0 === null ? 0 : Math.floor((Date.now() - t0) / 1000);
      const el = presenter.document.getElementById("clock");
      el.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
      el.style.color = s > 15 * 60 ? "#f28b82" : s > 13 * 60 ? "#fdd663" : "#8ab4f8";
    }, 500);
    updatePresenter();
  }
  function updatePresenter() {
    if (!presenter || presenter.closed) return;
    const d = presenter.document, s = slides[cur];
    const label = cur < nMain ? `Slide ${cur + 1} / ${nMain}` : `${{ backup: "Backup", explore: "Exploration", alt: "Other design" }[sectionOf(cur)]} ${labelOf(cur)}`;
    const nf = frags(s).length;
    d.getElementById("num").textContent = (nf ? `${label}  ·  step ${frag}/${nf}` : label) + (overview.open ? "  ·  overview open" : "");
    d.getElementById("next").textContent = "Next: " + titleOf(slides[cur + 1]);
    d.getElementById("notes").innerHTML = `<h3>${titleOf(s)}</h3>` + notesOf(s);
  }

  // ---------- jump links: <a data-goto="slide data-title"> jumps there; a .goto-lbl inside shows its live label (e.g. B127)
  document.querySelectorAll("[data-goto]").forEach((a) => {
    const i = slides.findIndex((s) => s.dataset.title === a.dataset.goto);
    if (i < 0) throw new Error(`deck.js: data-goto "${a.dataset.goto}" names no slide`);
    const lab = a.querySelector(".goto-lbl"); if (lab) lab.textContent = labelOf(i);
    a.addEventListener("click", (e) => { e.preventDefault(); show(i, 0); });
  });

  // ---------- start
  function fromHash() {
    const m = /^#\/(\w+)/.exec(location.hash);
    if (!m) return 0;
    return Math.max(0, indexOfLabel(m[1]));
  }
  const stepFromHash = () => { const m = /^#\/\w+\/(\d+)/.exec(location.hash); return m ? +m[1] : 0; };   // #/N/k = slide N, k fragments shown
  window.addEventListener("hashchange", () => { const i = fromHash(); if (i !== cur) show(i, stepFromHash()); });
  const startDeck = () => show(fromHash(), stepFromHash());
  // let widget scripts register their slide:enter listeners first
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(startDeck, 0));
  else setTimeout(startDeck, 0);
})();
