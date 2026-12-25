/* scene3d.js: WebGL2 point-cloud widget for the ScanNet scene0000_00 re-creation.

   Markup:  <div class="scene3d" data-widget="scene3d" data-scene="motivation" style="width;height">
              <canvas></canvas> (created) + .s3-overlay (labels, edges; created)
              … any extra overlay children (bubbles, chips) are kept on top …
            </div>
   Data:    static/data/scene0000.js (window.SCENE_DATA, from tools/prep_scene.py), loaded before this file.
   Steps:   the step index = number of .frag.shown on the enclosing slide; SCENES[name].steps[min(k, n-1)].
            Children with data-at="k" get .on from step k on (e.g. a query bubble shown together with list card k).
            Each step: { mode: "rgb"|"inst"|"sem", cam: {target,yaw,pitch,dist}, labels: [[instName, text, dx?, dy?]],
                         edges: [[subj, rel, obj, bend?]], focus: [instName] (others dimmed), hot: [edgeIndex] }
   Print / overview: renders the last step without motion (preserveDrawingBuffer keeps snapshots working). */
(function () {
  "use strict";
  const D = window.SCENE_DATA;
  if (!D) { console.error("scene3d: SCENE_DATA missing (static/data/scene0000.js)"); return; }

  // ------------------------------------------------------------------ scene configs
  // cameras: eye near the apartment centre, looking south into the bed corner (shoes → desk → bed → guitar)
  const fromEye = (eye, target, fov) => {
    const d = [eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]], h = Math.hypot(d[0], d[1]);
    return { target, yaw: Math.atan2(d[1], d[0]), pitch: Math.atan2(d[2], h), dist: Math.hypot(h, d[2]), fov };
  };
  const OVER = fromEye([-1.0, 1.4, 2.45], [-1.0, -2.3, 0.5], 62);
  const BED = fromEye([-1.1, 0.5, 2.5], [-1.3, -2.55, 0.45], 50);
  const TILE = fromEye([-1.15, 0.35, 2.45], [-1.3, -2.6, 0.45], 36);
  const TROT = { amp: 0.06, speed: 0.11 };
  const LANG = fromEye([-1.05, -0.55, 2.15], [-1.0, -2.95, 0.55], 46);
  // categories step: every object in view gets its (fine-grained) category label; [name] -> [dx, dy] nudges
  const CAT_SKIP = new Set(["MainRoomWalls", "BathroomWalls", "Floor", "BathroomMirror", "BathroomSink", "Toilet", "ToiletPaperTank", "ToiletPaperWall",
    "BathroomScale", "BathMat", "WindowBathroom", "EntryDoormat", "BathroomDoorframe", "HallwayWardrobeCabinet", "Keys",
    "ShowerEnclosure", "HangingBackpack", "LaundryBasket", "SubwooferBox", "TablePapers", "DeskSpeakerLeft", "DeskSpeakerRight", "TissueBox", "BedJacket"]);
  const CAT_NUDGE = {};
  const catLabels = () => D.meta.instances.filter((i) => !CAT_SKIP.has(i.name)).map((i) => [i.name, i.cat, ...(CAT_NUDGE[i.name] || [0, 0])]);
  const BEDROOM = ["Bed", "BikeHelmet", "PillowBlue_2", "NightstandWest", "Desk", "DeskLamp", "OfficeChair", "Keys"];
  // [subject, predicate, object, bend]; checked against the instance boxes (support = top of object touches bottom of subject)
  const RELS = [["Keys", "lying on", "NightstandWest", 0.3], ["NightstandWest", "next to", "Bed", -0.25], ["BikeHelmet", "lying on", "Bed", 0.25],
    ["PillowBlue_2", "lying on", "Bed", 0.3], ["DeskLamp", "standing on", "Desk", 0.4], ["OfficeChair", "in front of", "Desk", -0.35]];
  // label nudges [dx, dy] in px from the object's top. Reading order: every subject label sits left of or above its object label
  const RLABELS = [["PillowBlue_2", "pillow", -40, -30], ["BikeHelmet", "helmet", -20, -16], ["Bed", "bed", -25, 200], ["Keys", "keys", -110, -60],
    ["NightstandWest", "nightstand", 0, 150], ["DeskLamp", "lamp", -60, -12], ["OfficeChair", "chair", -80, 150], ["Desk", "desk", 145, 85]];
  const LLABELS = [["PillowBlue_2", "pillow", -60, -40], ["BikeHelmet", "helmet", -20, -16], ["Bed", "bed", 60, 170], ["Keys", "keys", -40, -90],
    ["NightstandWest", "nightstand", 60, 20], ["DeskLamp", "lamp", -60, -40], ["OfficeChair", "chair", -150, -20], ["Desk", "desk", 160, 50]];
  const SCENES = {
    motivation: {
      rotate: { amp: 0.10, speed: 0.11 },
      steps: [
        { mode: "rgb", cam: OVER },
        { mode: "inst", cam: OVER },
        { mode: "sem", cam: OVER, labels: catLabels(), small: true },
        { mode: "sem", cam: BED, labels: RLABELS, edges: RELS, focus: BEDROOM },
        { mode: "sem", cam: LANG, labels: LLABELS, edges: RELS, focus: BEDROOM, hot: [0, 1] },
      ],
    },
    // static render for slide 4: the same scene coloured like a PCA of open-vocabulary (CLIP-style) point features
    openvocab: { rotate: { amp: 0, speed: 0 }, feat: true, steps: [{ mode: "sem", cam: OVER }] },
    // slide 4 map tiles (2026-12-10): the same bedroom corner as slide 3, one tile per quadrant
    q_cls: { rotate: TROT, steps: [{ mode: "sem", cam: TILE, small: true,
      labels: [["Bed", "bed"], ["NightstandWest", "nightstand"], ["Desk", "desk"], ["OfficeChair", "chair"], ["DeskLamp", "lamp"]] }] },
    q_sg: { rotate: TROT, steps: [{ mode: "sem", cam: TILE, small: true, focus: BEDROOM,
      labels: [["NightstandWest", "nightstand", -40, -10], ["Bed", "bed", 40, 60], ["DeskLamp", "lamp", -30, -10], ["Desk", "desk", 20, 20]],
      edges: [["NightstandWest", "next to", "Bed", -0.25], ["DeskLamp", "standing on", "Desk", 0.4]] }] },
    q_ov: { rotate: TROT, feat: true, steps: [{ mode: "sem", cam: TILE, focus: ["Bed", "PillowBlue_2"] }] },
  };
  // "feature" colours: semantically close categories get close colours (as in a PCA of CLIP features); per-instance overrides first
  const FEAT = { wall: "#cfe36b", floor: "#6fd3c6", rug: "#93b4f2", "bath mat": "#93b4f2", doormat: "#93b4f2",
    bed: "#5fd39d", pillow: "#55c9c4", jacket: "#9a86e6", towel: "#6cc2dc", nightstand: "#e5b25a", desk: "#eaa45c", "side table": "#e9b46c",
    chair: "#f08c78", cabinet: "#dca052", wardrobe: "#b58ce8", lamp: "#f4df58", speaker: "#7b88ea", remote: "#7b88ea", subwoofer: "#7b88ea",
    "trash can": "#9bd26b", painting: "#f27bb9", poster: "#ef79c9", picture: "#f27bb9", curtain: "#c98ce9", window: "#a7c9f3", door: "#dcc56a",
    guitar: "#f39a56", shoes: "#b26bd9", helmet: "#ff6f90", backpack: "#63c97f", "laundry basket": "#e3c56d", papers: "#ebe4a2", keys: "#ffd23a" };
  const FEAT_INST = { BathroomWalls: "#ec93c4" };

  // ------------------------------------------------------------------ data decode (once)
  let G = null;
  function decode() {
    if (G) return G;
    const bin = atob(D.b64), n = D.meta.n, buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const o1 = 6 * n, o2 = o1 + 2 * n, o3 = o2 + 3 * n;
    const byName = {};
    D.meta.instances.forEach((it) => { byName[it.name] = it; });
    G = { n, pos: new Uint16Array(buf.buffer, 0, 3 * n), inst: new Uint16Array(buf.buffer, o1, n),
          col: new Uint8Array(buf.buffer, o2, 3 * n), nrm: new Int8Array(buf.buffer, o3, 3 * n), byName };
    return G;
  }

  // ------------------------------------------------------------------ colors
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  function hsl(h, s, l) {
    const a = s * Math.min(l, 1 - l), f = (k) => { const t = (k + h * 12) % 12; return l - a * Math.max(-1, Math.min(t - 3, 9 - t, 1)); };
    return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
  }
  const STRUCT = { wall: hex("#e3e6ea"), floor: hex("#efede8") };
  const INST_PAL = ["#4e79a7", "#f28e2b", "#59a14f", "#e15759", "#76b7b2", "#edc948", "#b07aa1", "#ff9da7", "#9c755f", "#86bcb6",
    "#8cd17d", "#d37295", "#f1ce63", "#a0cbe8", "#ffbe7d", "#79706e"].map(hex);
  function instColors() {   // largest objects first; each takes the palette colour least used among its neighbours (boxes within 0.35 m)
    const objs = D.meta.instances.filter((i) => !STRUCT[i.cat]).sort((a, b) => b.n - a.n), col = {}, use = new Array(INST_PAL.length).fill(0);
    const near = (a, b) => [0, 1, 2].every((k) => a.min[k] - 0.35 < b.max[k] && b.min[k] - 0.35 < a.max[k]);
    for (const o of objs) {
      const taken = new Set(objs.filter((q) => col[q.id] != null && near(o, q)).map((q) => col[q.id]));
      let best = -1;
      for (let c = 0; c < INST_PAL.length; c++) if (!taken.has(c) && (best < 0 || use[c] < use[best])) best = c;
      if (best < 0) best = objs.indexOf(o) % INST_PAL.length;
      col[o.id] = best; use[best]++;
    }
    return col;
  }
  function tables(feat) {   // category colours: tools/prep_scene.py CAT_RGB (feat: open-vocabulary feature colours instead)
    const inst = new Uint8Array(256 * 4), sem = new Uint8Array(256 * 4), ic = instColors();
    D.meta.instances.forEach((it) => {
      let c = STRUCT[it.cat] || INST_PAL[ic[it.id]];
      if (!STRUCT[it.cat] && it.max[2] - it.min[2] < 0.06) c = c.map((v) => Math.round(v + (255 - v) * 0.5));   // flat (rugs, mats): lighter tint
      const s = feat ? hex(FEAT_INST[it.name] || FEAT[it.cat] || "#bdbdbd") : STRUCT[it.cat] || hex(it.crgb);
      inst.set([...c, 255], it.id * 4); sem.set([...s, 255], it.id * 4);
    });
    return { inst, sem };
  }

  // ------------------------------------------------------------------ math
  function persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]; }
  function lookAt(e, c, u) {
    let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; const zl = Math.hypot(...z); z = z.map((v) => v / zl);
    let x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]]; const xl = Math.hypot(...x); x = x.map((v) => v / xl);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const d = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1];
  }
  function mul(a, b) { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return r; }
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  // ------------------------------------------------------------------ GL
  const VS = `#version 300 es
  in vec3 aPos; in uint aInst; in vec3 aCol; in vec3 aNrm;
  uniform mat4 uMVP; uniform vec3 uLo, uHi, uMode, uBg, uL; uniform float uScale, uFeat;
  uniform highp sampler2D uTab;
  out vec3 vCol; out float vA;
  void main() {
    vec3 p = uLo + aPos * (uHi - uLo);
    int id = int(aInst);
    vec3 ci = texelFetch(uTab, ivec2(id, 0), 0).rgb, cs = texelFetch(uTab, ivec2(id, 1), 0).rgb;
    vec4 st = texelFetch(uTab, ivec2(id, 2), 0);
    vec3 rgb = min(pow(aCol, vec3(0.72)) * 1.08, vec3(1.0));          // scan colours are dark: lift mid-tones
    vec3 c = uMode.x * rgb + uMode.y * ci + uMode.z * cs;
    c += uFeat * 0.10 * vec3(sin(p.x * 2.7 + p.y * 1.3), sin(p.y * 2.3 + p.z * 3.1 + 1.0), sin(p.z * 2.9 + p.x * 1.9 + 2.0));   // feature mode: smooth spatial drift
    vec3 n = normalize(aNrm);
    float sh = 0.86 + 0.16 * abs(dot(n, uL)) + 0.08 * n.z;              // key light + sky from above
    c = min(c * sh, vec3(1.0));
    float dim = st.r;
    c = mix(c, uBg, dim * 0.86);
    gl_Position = uMVP * vec4(p, 1.0);
    gl_PointSize = max(1.0, uScale / gl_Position.w * (1.0 - 0.35 * dim) * (1.0 + 0.12 * st.g));
    vCol = c; vA = 1.0;
  }`;
  const FS = `#version 300 es
  precision mediump float; in vec3 vCol; in float vA; out vec4 o;
  void main() { vec2 d = gl_PointCoord * 2.0 - 1.0; float r = dot(d, d); if (r > 1.0) discard; o = vec4(vCol * (1.0 - 0.10 * r), 1.0); }`;

  function sh(gl, type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }

  function mount(el) {
    const cfg = SCENES[el.dataset.scene];
    if (!cfg) throw new Error(`scene3d: unknown data-scene "${el.dataset.scene}"`);
    const slide = el.closest(".slide");
    const W = el.clientWidth || parseFloat(el.style.width), H = el.clientHeight || parseFloat(el.style.height);
    const canvas = document.createElement("canvas");
    canvas.width = W * 2; canvas.height = H * 2;
    canvas.style.cssText = `position:absolute;inset:0;width:${W}px;height:${H}px`;
    const ov = document.createElement("div"); ov.className = "s3-overlay";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "s3-edges"); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const mid_ = "s3ah" + Math.random().toString(36).slice(2, 8);
    svg.innerHTML = `<defs><marker id="${mid_}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#a20012"/></marker></defs>`;
    ov.appendChild(svg);
    el.prepend(canvas, ov);
    const gl = canvas.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true });
    if (!gl) { el.classList.add("s3-nogl"); return null; }
    const g = decode(), T = tables(!!cfg.feat);
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl, gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const attr = (name, data, size, type, norm, int) => {
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc);
      if (int) gl.vertexAttribIPointer(loc, size, type, 0, 0); else gl.vertexAttribPointer(loc, size, type, norm, 0, 0);
    };
    attr("aPos", g.pos, 3, gl.UNSIGNED_SHORT, true); attr("aInst", g.inst, 1, gl.UNSIGNED_SHORT, false, true);
    attr("aCol", g.col, 3, gl.UNSIGNED_BYTE, true); attr("aNrm", g.nrm, 3, gl.BYTE, true);
    const tab = new Uint8Array(256 * 3 * 4); tab.set(T.inst, 0); tab.set(T.sem, 256 * 4);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const U = (n) => gl.getUniformLocation(prog, n);
    const bb = D.meta.bbox;
    gl.uniform3fv(U("uLo"), bb[0]); gl.uniform3fv(U("uHi"), bb[1]);
    const BG = [0xf6 / 255, 0xf7 / 255, 0xf8 / 255];
    gl.uniform3fv(U("uBg"), BG); gl.uniform1i(U("uTab"), 0); gl.uniform1f(U("uFeat"), cfg.feat ? 1 : 0);
    gl.enable(gl.DEPTH_TEST);

    // per-instance animated state (dim, hot)
    const ids = D.meta.instances.map((i) => i.id);
    const dim = new Float32Array(256), dimT = new Float32Array(256), hot = new Float32Array(256), hotT = new Float32Array(256);
    const uploadTab = () => {
      for (const id of ids) { tab[(512 + id) * 4] = Math.round(dim[id] * 255); tab[(512 + id) * 4 + 1] = Math.round(hot[id] * 255); }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, tab);
    };
    uploadTab();

    // overlay elements
    const labs = {}, rels = [];
    function label(name, text) {
      if (labs[name + "|" + text]) return labs[name + "|" + text];
      const d = document.createElement("div"); d.className = "s3-lab"; d.textContent = text; ov.appendChild(d);
      return (labs[name + "|" + text] = { el: d, name });
    }
    const cfgSteps = cfg.steps;
    cfgSteps.forEach((s) => { (s.labels || []).forEach(([n, t]) => label(n, t)); });
    const relEls = RELS.map(() => {
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("class", "s3-edge"); p.setAttribute("marker-end", `url(#${mid_})`); svg.appendChild(p);
      const t = document.createElement("div"); t.className = "s3-rel"; ov.appendChild(t);
      return { p, t };
    });

    // state
    const modeW = { rgb: [1, 0, 0], inst: [0, 1, 0], sem: [0, 0, 1] };
    let step = -1, camFrom = null, camTo = cfgSteps[0].cam, camT = 1, mFrom = [1, 0, 0], mTo = [1, 0, 0], mT = 1, t0 = performance.now(), running = false, last = 0;
    let cam = { ...camTo };
    const PRINT = !!window.DECK_PRINT;

    function setStep(k, instant) {
      k = Math.max(0, Math.min(cfgSteps.length - 1, k));
      if (k === step) return;
      step = k;
      const s = cfgSteps[k];
      camFrom = { ...cam }; camTo = s.cam; camT = instant ? 1 : 0;
      mFrom = mixW(); mTo = modeW[s.mode]; mT = instant ? 1 : 0;
      const focus = s.focus ? new Set(s.focus.map((n) => g.byName[n] && g.byName[n].id)) : null;
      const hotIds = new Set();
      (s.hot || []).forEach((i) => { const r = (s.edges || [])[i]; if (r) { hotIds.add(g.byName[r[0]].id); hotIds.add(g.byName[r[2]].id); } });
      for (const id of ids) { dimT[id] = focus && !focus.has(id) ? 1 : (s.hot && !hotIds.has(id) ? 0.55 : 0); hotT[id] = hotIds.has(id) ? 1 : 0; }
      if (instant) { dim.set(dimT); hot.set(hotT); uploadTab(); }
      const on = new Set((s.labels || []).map(([n, t]) => n + "|" + t));
      for (const key in labs) {
        const L = labs[key]; L.el.classList.toggle("on", on.has(key));
        L.el.classList.toggle("hot", hotIds.has(g.byName[L.name] && g.byName[L.name].id));
        L.el.classList.toggle("faded", !!s.hot && !hotIds.has(g.byName[L.name] && g.byName[L.name].id));
        const spec = (s.labels || []).find(([n, t]) => n + "|" + t === key);
        L.dx = spec ? spec[2] || 0 : 0; L.dy = spec ? spec[3] || 0 : 0;
      }
      relEls.forEach((r, i) => {
        const e = (s.edges || [])[i];
        r.on = !!e; r.e = e; r.hot = !!(s.hot && s.hot.includes(i));
        r.p.classList.toggle("on", r.on); r.t.classList.toggle("on", r.on);
        r.p.classList.toggle("hot", r.hot); r.t.classList.toggle("hot", r.hot);
        r.p.classList.toggle("faded", !!s.hot && !r.hot); r.t.classList.toggle("faded", !!s.hot && !r.hot);
        if (e) r.t.textContent = e[1];
      });
      ov.classList.toggle("s3-small", !!s.small);
      el.querySelectorAll("[data-at]").forEach((x) => x.classList.toggle("on", k >= +x.dataset.at));
      if (!running) frame(performance.now());
    }
    function mixW() { const t = ease(mT); return [0, 1, 2].map((i) => lerp(mFrom[i], mTo[i], t)); }

    function project(M, p) {
      const x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15];
      return [(x / w * 0.5 + 0.5) * W, (1 - (y / w * 0.5 + 0.5)) * H];
    }
    const top = (n) => { const it = g.byName[n]; return [(it.min[0] + it.max[0]) / 2, (it.min[1] + it.max[1]) / 2, it.max[2] + 0.06]; };
    const mid = (n) => { const it = g.byName[n]; return [(it.min[0] + it.max[0]) / 2, (it.min[1] + it.max[1]) / 2, (it.min[2] * 0.3 + it.max[2] * 0.7)]; };

    function frame(now) {
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      let busy = false;
      if (camT < 1) { camT = Math.min(1, camT + dt / 1.4); busy = true; }
      if (mT < 1) { mT = Math.min(1, mT + dt / 0.9); busy = true; }
      let tabDirty = false;
      for (const id of ids) {
        for (const [a, b] of [[dim, dimT], [hot, hotT]]) {
          if (a[id] !== b[id]) { const d = b[id] - a[id]; a[id] = Math.abs(d) < 0.02 ? b[id] : a[id] + Math.sign(d) * Math.min(Math.abs(d), dt / 0.5); tabDirty = true; }
        }
      }
      if (tabDirty) { uploadTab(); busy = true; }
      const e = ease(camT);
      cam = { target: [0, 1, 2].map((i) => lerp(camFrom ? camFrom.target[i] : camTo.target[i], camTo.target[i], e)),
              yaw: lerp(camFrom ? camFrom.yaw : camTo.yaw, camTo.yaw, e), pitch: lerp(camFrom ? camFrom.pitch : camTo.pitch, camTo.pitch, e),
              dist: lerp(camFrom ? camFrom.dist : camTo.dist, camTo.dist, e),
              fov: lerp(camFrom ? camFrom.fov || 34 : camTo.fov || 34, camTo.fov || 34, e) };
      const rot = PRINT ? 0 : cfg.rotate.amp * Math.sin(((now - t0) / 1000) * cfg.rotate.speed * 2 * Math.PI * 0.35);
      const yaw = cam.yaw + rot, cp = Math.cos(cam.pitch);
      const eye = [cam.target[0] + cam.dist * cp * Math.cos(yaw), cam.target[1] + cam.dist * cp * Math.sin(yaw), cam.target[2] + cam.dist * Math.sin(cam.pitch)];
      const fov = ((cam.fov || 34) * Math.PI) / 180;
      const M = mul(persp(fov, W / H, 0.1, 60), lookAt(eye, cam.target, [0, 0, 1]));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(BG[0], BG[1], BG[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(U("uMVP"), false, M);
      gl.uniform3fv(U("uMode"), mixW());
      const L = [eye[0] - cam.target[0], eye[1] - cam.target[1], eye[2] - cam.target[2] + 3]; const ll = Math.hypot(...L);
      gl.uniform3fv(U("uL"), L.map((v) => v / ll));
      gl.uniform1f(U("uScale"), canvas.height * 0.0125 / Math.tan(fov / 2));
      gl.drawArrays(gl.POINTS, 0, g.n);
      // overlay
      // labels: wanted spot = anchor + per-step nudge; greedy screen-space declutter (hot labels first, then front to back),
      // eased over frames so the layout does not jitter while the camera turns; a leader line marks displaced labels
      const items = [];
      for (const key in labs) {
        const Lb = labs[key];
        if (!Lb.el.classList.contains("on")) { if (Lb.lead) Lb.lead.style.display = "none"; Lb.px = null; continue; }
        const [ax, ay] = project(M, top(Lb.name));
        items.push({ Lb, ax, ay, x: ax + (Lb.dx || 0), y: ay + (Lb.dy || 0), w: Lb.el.offsetWidth, h: Lb.el.offsetHeight });
      }
      items.sort((a, b) => (b.Lb.el.classList.contains("hot") - a.Lb.el.classList.contains("hot")) || b.y - a.y);
      const placed = [], pad = 4;
      for (const it of items) {
        it.x = Math.max(it.w / 2 + pad, Math.min(W - it.w / 2 - pad, it.x));
        for (let k = 0; k < 40; k++) {
          const hit = placed.find((p) => it.x - it.w / 2 - pad < p.r && it.x + it.w / 2 + pad > p.l && it.y - it.h - pad < p.b && it.y + pad > p.t);
          if (!hit) break;
          it.y = hit.t - pad;
          if (it.y - it.h < pad) { it.y = hit.b + it.h + pad; }
        }
        it.y = Math.max(it.h + pad, Math.min(H - pad, it.y));
        placed.push({ l: it.x - it.w / 2, r: it.x + it.w / 2, t: it.y - it.h, b: it.y });
        const Lb = it.Lb, k = PRINT || Lb.px == null ? 1 : 0.25;
        Lb.px = Lb.px == null ? it.x : lerp(Lb.px, it.x, k); Lb.py = Lb.py == null || k === 1 ? it.y : lerp(Lb.py, it.y, k);
        Lb.el.style.transform = `translate(${Lb.px}px, ${Lb.py}px) translate(-50%, -100%)`;
        if (!Lb.lead) { Lb.lead = document.createElementNS("http://www.w3.org/2000/svg", "line"); Lb.lead.setAttribute("class", "s3-leader"); svg.prepend(Lb.lead); }
        const far = Math.hypot(Lb.px - it.ax, Lb.py - it.ay) > 22;
        Lb.lead.style.display = far ? "" : "none";
        if (far) { Lb.lead.setAttribute("x1", it.ax); Lb.lead.setAttribute("y1", it.ay); Lb.lead.setAttribute("x2", Lb.px); Lb.lead.setAttribute("y2", Lb.py - 4);
                   Lb.lead.classList.toggle("faded", Lb.el.classList.contains("faded")); }
      }
      relEls.forEach((r) => {
        if (!r.on) return;   // (labels are laid out above, so edges follow the decluttered positions)
        const end = (n) => {   // edges attach to the object's label when it has one (offset labels spread the graph), else its centre
          const Lb = Object.values(labs).find((l) => l.name === n && l.el.classList.contains("on"));
          if (!Lb) return [...project(M, mid(n)), 0, 0];
          return [Lb.px, Lb.py - Lb.el.offsetHeight / 2, Lb.el.offsetWidth, Lb.el.offsetHeight];
        };
        const a = end(r.e[0]), b = end(r.e[2]);
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], bend = r.e[3] || 0.2;
        const cx = mx - dy * bend, cy = my + dx * bend;
        const clip = (e, tx, ty) => {   // leave the label box (+5 px) on the way to the control point
          const ux = tx - e[0], uy = ty - e[1], k = Math.min(e[2] ? (e[2] / 2 + 5) / Math.max(Math.abs(ux), 1e-3) : 0, e[3] ? (e[3] / 2 + 5) / Math.max(Math.abs(uy), 1e-3) : 0);
          return [e[0] + ux * Math.min(k, 0.45), e[1] + uy * Math.min(k, 0.45)];
        };
        const a2 = clip(a, cx, cy), b2 = clip(b, cx, cy);
        r.p.setAttribute("d", `M${a2[0].toFixed(1)},${a2[1].toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${b2[0].toFixed(1)},${b2[1].toFixed(1)}`);
        // predicate pill: midpoint of the curve, slid along it to the first spot free of labels and other pills
        const w = r.t.offsetWidth, h = r.t.offsetHeight;
        let qx, qy;
        for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) {
          qx = (1 - t) * (1 - t) * a[0] + 2 * t * (1 - t) * cx + t * t * b[0]; qy = (1 - t) * (1 - t) * a[1] + 2 * t * (1 - t) * cy + t * t * b[1];
          if (!placed.some((p) => qx - w / 2 - 3 < p.r && qx + w / 2 + 3 > p.l && qy - h / 2 - 3 < p.b && qy + h / 2 + 3 > p.t)) break;
        }
        placed.push({ l: qx - w / 2, r: qx + w / 2, t: qy - h / 2, b: qy + h / 2 });
        r.t.style.transform = `translate(${qx}px, ${qy}px) translate(-50%, -50%)`;
      });
      if (running && !PRINT) requestAnimationFrame(frame);
      else if (busy && !PRINT) requestAnimationFrame(frame);
    }

    const count = () => slide.querySelectorAll(".frag.shown").length;
    const mo = new MutationObserver(() => setStep(count(), PRINT));
    mo.observe(slide, { subtree: true, attributes: true, attributeFilter: ["class"] });
    return {
      enter() { if (!running) { running = !PRINT; last = 0; setStep(count(), step < 0 || PRINT); requestAnimationFrame(frame); } },
      leave() { running = false; },
      // data-release widgets give their WebGL context back on slide:leave (browsers keep only ~16 alive)
      destroy() { running = false; mo.disconnect(); const x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); canvas.remove(); ov.remove(); },
    };
  }

  const inst = new WeakMap();
  document.addEventListener("slide:enter", (e) => {
    e.target.querySelectorAll('[data-widget="scene3d"]').forEach((el) => {
      if (!inst.has(el)) inst.set(el, mount(el));
      const w = inst.get(el); if (w) w.enter();
    });
  });
  document.addEventListener("slide:leave", (e) => {
    e.target.querySelectorAll('[data-widget="scene3d"]').forEach((el) => {
      const w = inst.get(el); if (!w) return;
      if ("release" in el.dataset && !window.DECK_PRINT) { w.destroy(); inst.delete(el); } else w.leave();
    });
  });
})();
