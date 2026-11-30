/* ALV project page interactions. No dependencies. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const body = document.body;

  /* ------------------------------------------------------------ toast */
  const toast = document.createElement("div");
  toast.className = "toast";
  body.appendChild(toast);
  let toastTimer;
  function say(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
  }
  $$("[data-todo]").forEach(a => a.addEventListener("click", e => {
    if (a.getAttribute("href") === "#") { e.preventDefault(); say("Link coming soon"); }
  }));

  /* ------------------------------------------------------------ scroll progress */
  const bar = $(".progress span");
  function onScroll() {
    const h = document.documentElement;
    const p = h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight);
    bar.style.transform = `scaleX(${p.toFixed(4)})`;
    body.classList.toggle("scrolled", h.scrollTop > innerHeight * 0.8);
  }
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ------------------------------------------------------------ reveal + count-up */
  const fmt = (v, d) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  function countUp(el) {
    const to = parseFloat(el.dataset.count), d = +el.dataset.dec || 0;
    if (reduced || to === 0) { el.textContent = fmt(to, d); return; }
    const t0 = performance.now(), dur = 1300;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(to * e, d);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const revealIO = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.classList.add("in");
      $$("[data-count]", en.target).forEach(countUp);
      if (en.target.matches("[data-count]")) countUp(en.target);
      revealIO.unobserve(en.target);
    }
  }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal").forEach(el => revealIO.observe(el));

  /* ------------------------------------------------------------ stage colour + nav state */
  const navLinks = $$(".nav-links a");
  const stageIO = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const s = en.target;
      if (s.dataset.stage) body.dataset.stage = s.dataset.stage;
      navLinks.forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#" + s.id));
    }
  }, { rootMargin: "-48% 0px -48% 0px" });
  $$("section[id]").forEach(s => stageIO.observe(s));

  /* ------------------------------------------------------------ evolution scrolly */
  const strata = $$(".stratum");
  const ORDER = ["a", "l", "v"];
  function setEvo(k) {
    const i = ORDER.indexOf(k);
    strata.forEach(s => {
      const j = ORDER.indexOf(s.dataset.k);
      s.classList.toggle("on", j <= i);
      s.classList.toggle("cur", j === i);
    });
    body.dataset.stage = k;
  }
  const evoIO = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      $$(".evo-step").forEach(s => s.classList.toggle("on", s === en.target));
      setEvo(en.target.dataset.k);
    }
  }, { rootMargin: "-45% 0px -45% 0px" });
  $$(".evo-step").forEach(s => evoIO.observe(s));
  setEvo("a");
  $(".evo-step").classList.add("on");

  /* ------------------------------------------------------------ autoplay when visible */
  const playIO = new IntersectionObserver(entries => {
    for (const en of entries) {
      const v = en.target;
      if (en.isIntersecting && !reduced) v.play().catch(() => {});
      else v.pause();
    }
  }, { threshold: 0.25 });
  $$("video.autoplay").forEach(v => playIO.observe(v));

  /* ------------------------------------------------------------ hero reel: Language triptych -> Vision tasks */
  const reel = $("#reel");
  if (reel) {
    const rv = $("video", reel), SWITCH = 8.75;       // middle of the cross-fade in hero.mp4
    const tick = () => {
      reel.dataset.seg = rv.currentTime < SWITCH ? "l" : "v";
      if (!rv.paused) requestAnimationFrame(tick);
    };
    rv.addEventListener("play", () => requestAnimationFrame(tick));
    rv.addEventListener("seeked", tick);
  }

  /* ------------------------------------------------------------ canvas helpers */
  const hash = (a, b) => {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const mix = (a, b, k) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(",")})`;
  const clamp01 = k => Math.min(1, Math.max(0, k));
  const ease = k => 1 - Math.pow(1 - clamp01(k), 3);
  const lerp = (a, b, k) => a + (b - a) * k;
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
  }
  // Draws `draw(ctx, W, H, t)` every frame while the canvas is active and on screen.
  function animCanvas(cv, draw) {
    const ctx = cv.getContext("2d");
    const st = { W: 0, H: 0, active: false, visible: false, t0: performance.now(), raf: 0 };
    const frame = now => {
      st.raf = 0;
      if (!st.W) return;
      ctx.clearRect(0, 0, st.W, st.H);
      draw(ctx, st.W, st.H, reduced ? 6 : (now - st.t0) / 1000);
      if (st.active && st.visible && !reduced) st.raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!st.raf) st.raf = requestAnimationFrame(frame); };
    new ResizeObserver(() => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      st.W = cv.clientWidth; st.H = cv.clientHeight;
      cv.width = Math.round(st.W * dpr); cv.height = Math.round(st.H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      kick();
    }).observe(cv);
    new IntersectionObserver(([en]) => { st.visible = en.isIntersecting; kick(); }).observe(cv);
    return { setActive(a) { if (a && !st.active) st.t0 = performance.now(); st.active = a; kick(); } };
  }
  const OCH = [194, 128, 79], OCH_D = [147, 83, 46], OCH_L = [240, 222, 205];

  /* ---- stage 4: four motion-code streams */
  function drawCodes(ctx, W, H, t) {
    const ROWS = ["root", "lower", "upper", "contact"];
    const LEVELS = [2, 3, 3, 1];                       // residual levels drawn per stream (illustrative)
    const small = W < 520, PITCH = small ? 17 : 22, CW = PITCH - 5, LABEL = small ? 58 : 84, SPEED = 4;
    const smooth = (c, r, l) => 0.5 + 0.5 * Math.sin(c * (0.21 + 0.07 * r) + r * 1.7 + l * 2.3) * (0.6 + 0.4 * hash(c, r * 7 + l));
    const pos = t * SPEED, base = Math.floor(pos), frac = pos - base;
    const nowX = LABEL + (W - LABEL) * 0.6, rowH = (H - 44) / 4;
    const epoch = Math.floor(t * 1.6);                 // a new plan replaces the future ~1.6 times per second
    ctx.font = `500 ${small ? 11 : 12}px 'JetBrains Mono', ui-monospace, monospace`;
    ctx.textBaseline = "middle";
    ROWS.forEach((name, r) => {
      const y0 = 22 + r * rowH;
      ctx.fillStyle = "#77716A";
      ctx.fillText(name, 0, y0 + rowH / 2 - 3);
      const L = LEVELS[r], gap = 3, ch = Math.min(12, (rowH - 14 - gap * (L - 1)) / L);
      const blockH = L * ch + (L - 1) * gap, yb = y0 + (rowH - 6 - blockH) / 2;
      const ncol = Math.ceil((W - LABEL) / PITCH) + 2;
      for (let i = -1; i < ncol; i++) {
        const x = LABEL + i * PITCH - frac * PITCH;
        if (x < LABEL - CW) continue;
        const c = base + i, dx = x + CW / 2 - nowX;
        for (let l = 0; l < L; l++) {
          const y = yb + l * (ch + gap);
          let v = smooth(c, r, l);
          if (r === 3) v = v > 0.5 ? 0.95 : 0.2;
          if (dx < 0) {
            ctx.globalAlpha = Math.max(0.18, 1 + dx / (nowX - LABEL) * 0.85);
            ctx.fillStyle = mix(OCH, OCH_D, v);
          } else if (dx < PITCH * 4) {
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = mix([226, 190, 160], OCH, v);
          } else {
            v = clamp01(v + (hash(c * 31 + epoch, r * 5 + l) - 0.5) * 0.7);
            ctx.globalAlpha = Math.max(0.12, 0.55 - (dx / (W - nowX)) * 0.45);
            ctx.fillStyle = mix(OCH_L, [214, 168, 132], v);
          }
          rr(ctx, x, y, CW, ch, 3.5);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    });
    ctx.fillStyle = "rgba(147, 83, 46, .08)";
    ctx.fillRect(nowX, 16, PITCH * 4, H - 40);
    ctx.strokeStyle = "#2A2723"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(nowX, 14); ctx.lineTo(nowX, H - 22); ctx.stroke();
    ctx.font = "600 11.5px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#2A2723";
    ctx.fillText("now", nowX, H - 9);
    ctx.fillStyle = "#93532E";
    ctx.fillText("committed", nowX + PITCH * 2, 7);
    if (!small) {
      ctx.fillStyle = "#A8A197";
      ctx.fillText("executed", LABEL + (nowX - LABEL) / 2, 7);
      ctx.fillText("future · replanned", nowX + PITCH * 4 + (W - nowX - PITCH * 4) / 2, 7);
    }
    ctx.textAlign = "left";
  }

  /* ---- stage 3: candidate segments pass or fail the executability check */
  const PASS = k => hash(k, 99) < 0.68;
  const REASONS = ["falls", "root drift", "foot sliding", "joint error"];
  function drawFilter(ctx, W, H, t) {
    t += 10;                                             // start mid-stream, with the set already partly filled
    const small = W < 520, SP = 1.2, T1 = 2.2, TG = 0.6, TO = 1.0;
    const cw = small ? 50 : Math.min(84, W * 0.14), ch = cw * 0.68;
    const gx = W * (small ? 0.42 : 0.44), ly = H * 0.42 - ch / 2;
    const x0 = -cw - 12, xg = gx - cw / 2;
    const px0 = gx + cw / 2 + (small ? 22 : 36), pw = W - px0 - 4;
    const cols = 3, sw = Math.min(cw * 0.78, (pw - 2 * 10 - 16) / cols), sh = sw * 0.68;
    // frame
    ctx.textBaseline = "middle";
    ctx.font = `600 ${small ? 10.5 : 12}px Inter, sans-serif`;
    ctx.fillStyle = "#77716A"; ctx.textAlign = "left"; ctx.fillText("candidate segments", 2, 14);
    ctx.textAlign = "center"; ctx.fillText("rejected", gx, H - 12);
    rr(ctx, px0, 30, pw, H - 58, 14); ctx.fillStyle = "rgba(246, 236, 227, .7)"; ctx.fill();
    ctx.fillStyle = "#93532E"; ctx.textAlign = "left"; ctx.fillText("executable set 𝓔", px0 + 2, 14);
    ctx.strokeStyle = "#E3DBCF"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -t * 38;
    ctx.beginPath(); ctx.moveTo(0, ly + ch + 12); ctx.lineTo(gx - cw / 2 - 14, ly + ch + 12); ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    // cards
    const kNow = Math.floor(t / SP), kFrom = Math.max(0, kNow - 16);
    let acc = 0;
    for (let j = 0; j < kFrom; j++) if (PASS(j)) acc++;
    let arrived = acc;                                   // accepted cards already in the set
    for (let j = kFrom; j <= kNow; j++) if (PASS(j) && t - j * SP >= T1 + TG + TO) arrived++;
    let gate = null;
    const cards = [];
    for (let k = kFrom; k <= kNow; k++) {
      const a = t - k * SP, pass = PASS(k), idx = pass ? acc++ : -1;
      if (a < T1) cards.push({ k, x: lerp(x0, xg, a / T1), y: ly, s: 1, st: "queue", al: 1 });
      else if (a < T1 + TG) { gate = { pass, p: (a - T1) / TG }; cards.push({ k, x: xg, y: ly, s: 1, st: (a - T1) / TG > 0.45 ? (pass ? "pass" : "fail") : "queue", al: 1 }); }
      else if (pass) {
        if (arrived - idx > cols * 3) continue;          // replaced by a newer segment
        const slot = idx % (cols * 3), sx = px0 + 10 + (slot % cols) * (sw + 8), sy = 44 + Math.floor(slot / cols) * (sh + 12);
        const q = ease((a - T1 - TG) / TO);
        const fade = arrived - idx === cols * 3 ? 0.35 : 1;
        cards.push({ k, x: lerp(xg, sx, q), y: lerp(ly, sy, q), s: lerp(1, sw / cw, q), st: "pass", al: q < 1 ? 1 : fade });
      } else {
        const q = (a - T1 - TG) / TO;
        if (q > 1) continue;
        cards.push({ k, x: xg, y: ly + ease(q) * H * 0.3, s: 1, st: "fail", al: 1 - q, rot: q * 0.25 });
      }
    }
    // gate
    const gh = ch + 52, gy = ly - 26, gw = cw + 22;
    rr(ctx, gx - gw / 2, gy, gw, gh, 14);
    const flash = gate ? Math.sin(Math.PI * clamp01(gate.p)) : 0;
    ctx.fillStyle = gate ? (gate.pass ? `rgba(194, 128, 79, ${0.1 + 0.2 * flash})` : `rgba(181, 82, 59, ${0.06 + 0.16 * flash})`) : "rgba(42, 39, 35, .03)";
    ctx.fill();
    ctx.strokeStyle = gate ? (gate.pass ? "#C2804F" : "#B5523B") : "#D9D2C7"; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = `500 ${small ? 9.5 : 11}px 'JetBrains Mono', monospace`; ctx.textAlign = "center"; ctx.fillStyle = "#4A453F";
    ctx.fillText("stable", gx, gy - 24);
    ctx.fillText("d_track ≤ ε", gx, gy - 10);
    cards.forEach(c => card(ctx, c, cw, ch));
  }
  function card(ctx, c, cw, ch) {
    const w = cw * c.s, h = ch * c.s, k = c.k;
    ctx.save();
    ctx.globalAlpha = c.al;
    ctx.translate(c.x + w / 2, c.y + h / 2);
    if (c.rot) ctx.rotate(c.rot);
    ctx.translate(-w / 2, -h / 2);
    rr(ctx, 0, 0, w, h, 8 * c.s);
    ctx.fillStyle = c.st === "fail" ? "#F4F1EC" : "#fff"; ctx.fill();
    ctx.strokeStyle = c.st === "pass" ? "#C2804F" : c.st === "fail" ? "#C9BFB2" : "#E3DBCF"; ctx.lineWidth = 1.5; ctx.stroke();
    // reference (dashed) and executed (solid) trajectories inside the card
    const ph = hash(k, 1) * 6.28, fail = c.st === "fail", why = Math.floor(hash(k, 7) * REASONS.length);
    const ref = u => 0.5 + 0.28 * Math.sin(u * 7 + ph) * Math.cos(u * 2.3 + ph);
    const dev = u => {
      if (!fail || u < 0.45) return 0.03 * Math.sin(u * 23 + ph);
      const v = (u - 0.45) / 0.55;
      return why === 0 ? 0.5 * v * v : why === 1 ? 0.3 * v : why === 2 ? 0.12 * Math.sin(u * 60) : 0.25 * Math.sin(u * 31) * v;
    };
    const px = w * 0.12, pw = w * 0.76, py = h * 0.18, ph2 = h * 0.64;
    for (const exec of [false, true]) {
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const u = i / 24, v = clamp01(ref(u) + (exec ? dev(u) : 0));
        const X = px + u * pw, Y = py + (1 - v) * ph2;
        i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
      }
      ctx.setLineDash(exec ? [] : [3, 3]);
      ctx.strokeStyle = exec ? (c.st === "pass" ? "#93532E" : fail ? "#B5523B" : "#77716A") : "#C9BFB2";
      ctx.lineWidth = exec ? 1.6 : 1.2;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (c.st !== "queue") {                              // verdict badge
      const r = Math.max(6, 9 * c.s), bx = w - r * 0.6, by = r * 0.6;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, 6.283);
      ctx.fillStyle = c.st === "pass" ? "#93532E" : "#B5523B"; ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6; ctx.beginPath();
      if (c.st === "pass") { ctx.moveTo(bx - r * 0.45, by); ctx.lineTo(bx - r * 0.1, by + r * 0.38); ctx.lineTo(bx + r * 0.48, by - r * 0.35); }
      else { ctx.moveTo(bx - r * 0.38, by - r * 0.38); ctx.lineTo(bx + r * 0.38, by + r * 0.38); ctx.moveTo(bx + r * 0.38, by - r * 0.38); ctx.lineTo(bx - r * 0.38, by + r * 0.38); }
      ctx.stroke();
    }
    if (fail) {
      ctx.font = "600 11px Inter, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#B5523B";
      ctx.fillText(REASONS[why], w / 2, h + 12);
    }
    ctx.restore();
  }

  /* ---- stage 5: bounded look-ahead decoding */
  function drawDecode(ctx, W, H, t) {
    const small = W < 520, PITCH = small ? 15 : 21, CW = PITCH - 5, SPEED = 3, AHEAD = 7, ELL = 3;
    const nowX = Math.round(W * 0.46), pos = t * SPEED;
    const X = c => nowX + (c - pos) * PITCH;
    const top = 30, rh = small ? 8 : 10, rg = 3, bandH = 4 * rh + 3 * rg;
    const dec = pos + AHEAD - ELL;                     // rows that can already be decoded
    ctx.textBaseline = "middle";
    ctx.font = `600 ${small ? 10.5 : 12}px Inter, sans-serif`; ctx.fillStyle = "#77716A"; ctx.textAlign = "left";
    ctx.fillText("latent rows · 80 ms", 0, 12);
    const c0 = Math.floor(pos - nowX / PITCH) - 1, c1 = Math.ceil(pos + (W - nowX) / PITCH) + 1;
    for (let c = c0; c <= c1; c++) {
      const x = X(c) - CW / 2;
      for (let r = 0; r < 4; r++) {
        const y = top + r * (rh + rg), v = 0.5 + 0.5 * Math.sin(c * (0.3 + 0.08 * r) + r * 1.9) * (0.6 + 0.4 * hash(c, r));
        rr(ctx, x, y, CW, rh, 3);
        if (c < pos) { ctx.globalAlpha = Math.max(0.15, 1 - (pos - c) / (nowX / PITCH) * 0.85); ctx.fillStyle = mix(OCH, OCH_D, v); ctx.fill(); }
        else if (c < pos + AHEAD) { ctx.globalAlpha = 0.9; ctx.fillStyle = mix([226, 190, 160], OCH, v); ctx.fill(); }
        else { ctx.globalAlpha = 0.6; ctx.setLineDash([2, 3]); ctx.strokeStyle = "#D9D2C7"; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]); }
        ctx.globalAlpha = 1;
      }
    }
    // decoder window over the last decodable row and its look-ahead
    const bx0 = X(dec - 1) - CW / 2 - 4, bx1 = X(dec + ELL - 1) + CW / 2 + 4, by = top - 6, bh = bandH + 12;
    rr(ctx, bx0, by, bx1 - bx0, bh, 8); ctx.strokeStyle = "#2A2723"; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.font = `500 ${small ? 9.5 : 11}px 'JetBrains Mono', monospace`; ctx.fillStyle = "#2A2723"; ctx.textAlign = "center";
    ctx.fillText(`decoder D_ψ · look-ahead ℓ = ${ELL}`, Math.min(W - 90, (bx0 + bx1) / 2), by + bh + 12);
    ctx.textAlign = "left"; ctx.fillStyle = "#93532E";
    ctx.fillText("planned", X(pos) + 4, top - 14);
    // decoded joint trajectories
    const cy0 = top + bandH + 52, cyH = H - cy0 - 34, names = ["hip", "knee", "shoulder"];
    const f = (j, c) => 0.5 + 0.22 * Math.sin(c * (0.23 + 0.05 * j) + j * 2.1) + 0.14 * Math.sin(c * (0.61 + 0.09 * j) + j);
    ctx.font = `600 ${small ? 10.5 : 12}px Inter, sans-serif`; ctx.fillStyle = "#77716A"; ctx.textAlign = "left";
    ctx.fillText("decoded joint trajectories", 0, cy0 - 14);
    names.forEach((nm, j) => {
      const yb = cy0 + j * (cyH / 3), hh = cyH / 3 - 8, Y = c => yb + (1 - f(j, c)) * hh;
      ctx.font = `500 ${small ? 9.5 : 11}px 'JetBrains Mono', monospace`; ctx.fillStyle = "#A8A197"; ctx.fillText(nm, 0, yb + hh / 2);
      const xl = small ? 44 : 64;
      ctx.beginPath();                                   // executed: solid
      for (let x = xl; x <= nowX; x += 3) { const c = pos + (x - nowX) / PITCH; x === xl ? ctx.moveTo(x, Y(c)) : ctx.lineTo(x, Y(c)); }
      ctx.strokeStyle = mix(OCH, OCH_D, j / 2); ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath();                                   // decoded, waiting to execute: dashed
      for (let x = nowX; x <= X(dec); x += 3) { const c = pos + (x - nowX) / PITCH; x === nowX ? ctx.moveTo(x, Y(c)) : ctx.lineTo(x, Y(c)); }
      ctx.setLineDash([4, 4]); ctx.strokeStyle = "#C2804F"; ctx.lineWidth = 1.6; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(nowX, Y(pos), 3.5, 0, 6.283); ctx.fillStyle = "#2A2723"; ctx.fill();
    });
    // link from decoder to its output, and the now line
    ctx.strokeStyle = "rgba(42, 39, 35, .35)"; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(X(dec), by + bh + 22); ctx.lineTo(X(dec), H - 30); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = "#2A2723"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(nowX, top - 8); ctx.lineTo(nowX, H - 22); ctx.stroke();
    ctx.font = "600 11.5px Inter, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#2A2723";
    ctx.fillText("now · executing", nowX, H - 10);
  }

  /* ------------------------------------------------------------ action pipeline: serial stages, hover to inspect */
  const pipe = $("#pipe");
  if (pipe) {
    const steps = $$(".pstep", pipe), panels = $$(".ppanel", pipe), lis = $$(".pipe-steps li", pipe);
    const strip = $(".pipe-steps", pipe);
    const anims = { 2: animCanvas($("#filterCanvas"), drawFilter), 3: animCanvas($("#codes"), drawCodes), 4: animCanvas($("#decodeCanvas"), drawDecode) };
    const DUR = 6500;
    let cur = -1, timer = 0, hovering = false, pinnedUntil = 0, inView = false;
    const syncVideos = () => panels.forEach((p, j) => $$("video", p).forEach(v => {
      if (j === cur && inView && !reduced) v.play().catch(() => {}); else v.pause();
    }));
    function schedule() {
      clearTimeout(timer);
      const bar = cur >= 0 && $(".pbar", steps[cur]);
      if (!bar) return;
      const wait = Math.max(DUR, pinnedUntil - Date.now());
      bar.style.setProperty("--pdur", wait + "ms");
      bar.style.animation = "none"; void bar.offsetWidth; bar.style.animation = "";
      if (!inView || hovering || reduced) return;
      timer = setTimeout(() => select((cur + 1) % steps.length), wait);
    }
    function select(i) {
      if (i !== cur) {
        cur = i;
        steps.forEach((s, j) => {
          s.classList.toggle("on", j === i);
          s.classList.toggle("done", j < i);
          s.setAttribute("aria-selected", j === i);
        });
        lis.forEach((li, j) => li.classList.toggle("lit", j < i));
        panels.forEach((p, j) => p.classList.toggle("on", j === i));
        Object.entries(anims).forEach(([k, a]) => a.setActive(+k === i));
        syncVideos();
        if (strip.scrollWidth > strip.clientWidth + 4) strip.scrollTo({ left: lis[i].offsetLeft - 8, behavior: reduced ? "auto" : "smooth" });
      }
      schedule();
    }
    steps.forEach((s, i) => {
      s.addEventListener("mouseenter", () => { hovering = true; pipe.classList.add("paused"); select(i); });
      s.addEventListener("focus", () => select(i));
      s.addEventListener("click", () => { pinnedUntil = Date.now() + 12000; select(i); });
    });
    pipe.addEventListener("mouseleave", () => { hovering = false; pipe.classList.remove("paused"); schedule(); });
    new IntersectionObserver(([en]) => {
      inView = en.isIntersecting;
      syncVideos();
      schedule();
    }, { threshold: 0.25 }).observe(pipe);
    select(0);
  }

  /* ------------------------------------------------------------ language console */
  const LA = [
    ["robot", "a person performs a robot dance, moving their arms in different directions."],
    ["hiphop", "a person performs hip hop rooftop slide moves with lateral movements."],
    ["egypt", "a person turns to the side and does an energetic egyptian-style dance."],
    ["salsa", "a person performs salsa dance steps from side to side and sways their arms in front of their body."],
    ["disco", "a person performs a retro disco dance with their head bobbing to the side, facing forward."],
    ["armsup", "a person dances with their arms up."],
    ["cheer", "a cheerful person happily raises their arms and waves them from a neutral standing position."],
    ["wave", "a person waves both arms in front of them."],
    ["side", "a person waves their arms out to the side."],
    ["squat", "A person squats down on their right knee, then on their left knee."],
  ];
  const laV = $("#laVideo"), laText = $("#promptText"), laBox = $(".prompt-text"), laBar = $("#laBar"), thumbs = $("#thumbs");
  if (laV) {
    let cur = -1, typing = 0, visible = false;
    LA.forEach(([k, p], i) => {
      const b = document.createElement("button");
      b.className = "thumb";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-label", p);
      b.title = p;
      b.innerHTML = `<img src="assets/video/la/${k}.jpg" alt="" loading="lazy">`;
      b.addEventListener("click", () => select(i, true));
      thumbs.appendChild(b);
    });
    const tbs = $$(".thumb", thumbs);
    function type(str) {
      const id = ++typing;
      laBox.classList.remove("done");
      if (reduced) { laText.textContent = str; laBox.classList.add("done"); return; }
      let n = 0;
      laText.textContent = "";
      const tick = () => {
        if (id !== typing) return;
        n = Math.min(str.length, n + 1 + (Math.random() < 0.3 ? 1 : 0));
        laText.textContent = str.slice(0, n);
        if (n < str.length) setTimeout(tick, 18 + Math.random() * 26);
        else laBox.classList.add("done");
      };
      tick();
    }
    function select(i, user) {
      if (i === cur) { if (user) { laV.currentTime = 0; laV.play().catch(() => {}); } return; }
      cur = i;
      const [k, p] = LA[i];
      tbs.forEach((t, j) => { t.classList.toggle("on", j === i); t.setAttribute("aria-selected", j === i); t.style.setProperty("--p", 0); });
      type(p);
      laV.classList.add("swap");
      setTimeout(() => {
        laV.poster = `assets/video/la/${k}.jpg`;
        laV.src = `assets/video/la/${k}.mp4`;
        laV.load();
        if (visible || user) laV.play().catch(() => {});
        laV.classList.remove("swap");
      }, reduced ? 0 : 220);
    }
    laV.addEventListener("timeupdate", () => {
      const p = laV.duration ? laV.currentTime / laV.duration : 0;
      laBar.style.transform = `scaleX(${p})`;
      tbs[cur] && tbs[cur].style.setProperty("--p", p);
    });
    laV.addEventListener("ended", () => select((cur + 1) % LA.length));
    new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible && !reduced) laV.play().catch(() => {});
      else laV.pause();
    }, { threshold: 0.3 }).observe(laV);
    select(0);
  }

  /* ------------------------------------------------------------ streaming: video, instruction rail and rolling plans */
  const sv = $("#streamVideo"), sBox = $("#stream");
  if (sv) {
    // Planning parameters from the paper (80 ms rows): W = 40, P = 7, C = 12. Switch times are those of the clip.
    const PL = { D: 19.8, P: 0.56, W: 3.2, C: 0.96, S: [0, 6.5, 12.0], LANES: 6 };
    const IC = ["#C2804F", "#387360", "#2279A8"], IRGB = ["194, 128, 79", "56, 115, 96", "34, 121, 168"];
    const LBL = ["wave both arms", "run forward", "hip-hop smurf dance"];
    const instrAt = t => (t >= PL.S[2] ? 2 : t >= PL.S[1] ? 1 : 0);
    const cmds = $$(".cmd", sBox), plan = $("#plan"), pc = $("#planCanvas"), framesEl = $("#planFrames");
    const ctx = pc.getContext("2d");
    let W = 0, H = 0, hoverT = null, userPaused = false, looping = false;
    const FT = [...Array(9)].map((_, i) => (i + 0.5) * PL.D / 9);
    FT.forEach((t, i) => {
      const b = document.createElement("button");
      b.className = "pf";
      b.style.setProperty("--fc", IC[instrAt(t)]);
      b.setAttribute("aria-label", `Jump to ${t.toFixed(1)} s`);
      b.innerHTML = `<img src="assets/video/sframes/f${i}.jpg" alt="" loading="lazy"><span>${t.toFixed(1)} s</span>`;
      b.addEventListener("click", () => seek(t));
      framesEl.appendChild(b);
    });
    const pfs = $$(".pf", framesEl);
    const gut = () => parseFloat(getComputedStyle(plan).getPropertyValue("--gut")) || 0;
    const X = (t, g) => g + (t / PL.D) * (W - g);
    function seek(t) {
      sv.currentTime = Math.min(PL.D - 0.05, Math.max(0, t));
      userPaused = false;
      sv.play().catch(() => {});
      paint();
    }
    function hatch(x, y, w, h, rgb, a) {
      ctx.save();
      rr(ctx, x, y, w, h, 3); ctx.clip();
      ctx.fillStyle = `rgba(${rgb}, ${a * 0.18})`; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = `rgba(${rgb}, ${a})`; ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let s = x - h; s < x + w; s += 4.5) { ctx.moveTo(s, y + h); ctx.lineTo(s + h, y); }
      ctx.stroke();
      ctx.restore();
    }
    function draw() {
      if (!W) return;
      const now = Math.min(sv.currentTime || 0, PL.D), g = gut(), small = W < 640;
      const yI = 2, hI = 22, yP = 36, hL = small ? 9 : 12, gL = small ? 3 : 4;
      const yE = yP + PL.LANES * (hL + gL) + 6, hE = 14, yA = yE + hE + 14;
      ctx.clearRect(0, 0, W, H);
      ctx.textBaseline = "middle";
      if (g > 0) {
        ctx.font = `600 ${small ? 10 : 11.5}px Inter, sans-serif`; ctx.fillStyle = "#77716A"; ctx.textAlign = "left";
        ctx.fillText("instruction", 0, yI + hI / 2);
        ctx.fillText("plans", 0, yP + PL.LANES * (hL + gL) / 2 - 2);
        ctx.fillText("executed", 0, yE + hE / 2);
      }
      // instruction lane
      for (let i = 0; i < 3; i++) {
        const a = PL.S[i], b = PL.S[i + 1] ?? PL.D, xa = X(a, g), xb = X(b, g) - 2;
        rr(ctx, xa, yI, xb - xa, hI, 6); ctx.fillStyle = `rgba(${IRGB[i]}, .14)`; ctx.fill();
        if (now > a) { rr(ctx, xa, yI, Math.min(xb, X(now, g)) - xa, hI, 6); ctx.fillStyle = `rgba(${IRGB[i]}, .92)`; ctx.fill(); }
        ctx.font = `600 ${small ? 10 : 12}px Inter, sans-serif`; ctx.textAlign = "left";
        const tw = ctx.measureText(LBL[i]).width;
        if (tw + 14 < xb - xa) {
          ctx.fillStyle = X(now, g) > xa + tw + 12 ? "#fff" : IC[i];
          ctx.fillText(LBL[i], xa + 8, yI + hI / 2 + 0.5);
        }
      }
      // rolling plans: one window per replan, staggered over six lanes
      const kmax = Math.floor(now / PL.P + 1e-6);
      for (let k = 0; k <= kmax; k++) {
        const tk = k * PL.P, y = yP + (k % PL.LANES) * (hL + gL), cur = k === kmax;
        const gi = instrAt(tk), ci = k ? instrAt((k - 1) * PL.P) : gi;
        const xs = X(tk, g), xe = X(Math.min(PL.D, tk + PL.W), g), xc = X(Math.min(PL.D, tk + PL.C), g);
        const xse = X(Math.min(tk + PL.P, now), g);
        if (xe > xc) {                                   // regenerated future
          rr(ctx, xc, y, xe - xc, hL, 3);
          ctx.fillStyle = `rgba(${IRGB[gi]}, ${cur ? 0.45 : 0.1})`; ctx.fill();
          if (!cur) { ctx.setLineDash([3, 3]); ctx.strokeStyle = `rgba(${IRGB[gi]}, .35)`; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]); }
        }
        if (xc > xse) {                                  // committed rows kept from the previous plan
          if (k) hatch(xse, y, xc - xse, hL, IRGB[ci], cur ? 0.9 : 0.45);
          else { rr(ctx, xse, y, xc - xse, hL, 3); ctx.fillStyle = `rgba(${IRGB[gi]}, ${cur ? 0.45 : 0.1})`; ctx.fill(); }
        }
        if (xse > xs) { rr(ctx, xs, y, xse - xs, hL, 3); ctx.fillStyle = IC[ci]; ctx.fill(); }   // executed
        if (cur) { rr(ctx, xs - 1.5, y - 1.5, xe - xs + 3, hL + 3, 4); ctx.strokeStyle = "#2A2723"; ctx.lineWidth = 1.3; ctx.stroke(); }
      }
      // executed motion: rows switch to the new instruction once the committed prefix has played out
      ctx.save();
      rr(ctx, g, yE, W - g, hE, 5); ctx.fillStyle = "#F1ECE4"; ctx.fill(); ctx.clip();
      const B = [0, ...PL.S.slice(1).map(s => PL.C + Math.ceil(s / PL.P - 1e-9) * PL.P), PL.D];
      for (let i = 0; i < 3; i++) {
        const a = B[i], b = Math.min(B[i + 1], now);
        if (b > a) { ctx.fillStyle = IC[i]; ctx.fillRect(X(a, g), yE, X(b, g) - X(a, g), hE); }
      }
      ctx.restore();
      // instruction changes
      PL.S.slice(1).forEach(s => {
        const x = X(s, g);
        ctx.setLineDash([3, 3]); ctx.strokeStyle = "rgba(42, 39, 35, .55)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, yI); ctx.lineTo(x, yE + hE); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(x, yI + hI + 1); ctx.lineTo(x + 4, yI + hI + 6); ctx.lineTo(x, yI + hI + 11); ctx.lineTo(x - 4, yI + hI + 6); ctx.closePath();
        ctx.fillStyle = "#2A2723"; ctx.fill();
      });
      // time axis
      ctx.font = `500 ${small ? 9.5 : 10.5}px 'JetBrains Mono', monospace`; ctx.fillStyle = "#A8A197"; ctx.textAlign = "center";
      for (let s = 0; s <= 18; s += small ? 6 : 2) {
        const x = X(s, g);
        ctx.fillRect(x - 0.5, yE + hE + 3, 1, 4);
        ctx.fillText(`${s} s`, Math.max(x, g + 10), yA + 3);
      }
      // hover cursor and playhead
      if (hoverT != null) {
        const xh = X(hoverT, g);
        ctx.strokeStyle = "rgba(42, 39, 35, .3)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(xh, yI); ctx.lineTo(xh, yE + hE); ctx.stroke();
      }
      const xn = X(now, g);
      ctx.strokeStyle = "#2A2723"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(xn, 0); ctx.lineTo(xn, yE + hE + 3); ctx.stroke();
    }
    function paint() {
      const t = sv.currentTime;
      let k = 0;
      cmds.forEach((c, i) => { if (t >= parseFloat(c.dataset.t)) k = i; });
      cmds.forEach((c, i) => { c.classList.toggle("on", i === k); c.classList.toggle("past", i < k); });
      let last = -1;
      FT.forEach((ft, i) => { if (t >= ft - 0.05) last = i; });
      pfs.forEach((p, i) => { p.classList.toggle("seen", i <= last); p.classList.toggle("on", i === last); });
      draw();
    }
    function loop() {
      paint();
      if (!sv.paused) requestAnimationFrame(loop); else looping = false;
    }
    new ResizeObserver(() => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      W = pc.clientWidth; H = pc.clientHeight;
      pc.width = Math.round(W * dpr); pc.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }).observe(pc);
    const tAt = e => {
      const r = pc.getBoundingClientRect(), g = gut();
      return Math.min(PL.D, Math.max(0, (e.clientX - r.left - g) / (r.width - g) * PL.D));
    };
    pc.addEventListener("pointermove", e => { hoverT = tAt(e); if (sv.paused) draw(); });
    pc.addEventListener("pointerleave", () => { hoverT = null; if (sv.paused) draw(); });
    pc.addEventListener("click", e => seek(tAt(e)));
    sv.addEventListener("play", () => { sBox.classList.add("playing"); if (!looping) { looping = true; requestAnimationFrame(loop); } });
    sv.addEventListener("pause", () => sBox.classList.remove("playing"));
    sv.addEventListener("seeked", paint);
    sv.addEventListener("ended", () => { sv.currentTime = 0; sv.play().catch(() => {}); });
    $("#streamPlay").addEventListener("click", () => {
      if (sv.paused) { userPaused = false; sv.play().catch(() => {}); } else { userPaused = true; sv.pause(); }
    });
    cmds.forEach(c => c.addEventListener("click", () => seek(parseFloat(c.dataset.t) + 0.01)));
    new IntersectionObserver(([en]) => {
      if (en.isIntersecting && !userPaused && !reduced) sv.play().catch(() => {});
      else sv.pause();
    }, { threshold: 0.35 }).observe(sv);
    paint();
  }

  /* ------------------------------------------------------------ tasks: restart together */
  const sync = $("#tasksSync");
  if (sync) sync.addEventListener("click", () => {
    $$("#tasks video").forEach(v => { v.currentTime = 0; v.play().catch(() => {}); });
  });

  /* ------------------------------------------------------------ dumbbell charts */
  function dumbbell(el, groups, max, dec) {
    const frag = document.createDocumentFragment();
    for (const [g, rows] of groups) {
      const h = document.createElement("p");
      h.className = "db-group";
      h.textContent = g;
      frag.appendChild(h);
      for (const [name, a, b, delta] of rows) {
        const d = delta ?? b - a, row = document.createElement("div");
        row.className = "db";
        row.style.setProperty("--x0", (a / max * 100) + "%");
        row.style.setProperty("--x1", (b / max * 100) + "%");
        row.innerHTML =
          `<span class="db-l">${name}</span>` +
          `<span class="db-t"><span class="db-bar${d < 0 ? " neg" : ""}"></span><span class="db-a" title="Random init. ${fmt(a, dec)}"></span><span class="db-b" title="ALV ${fmt(b, dec)}"></span></span>` +
          `<span class="db-d${d < 0 ? " neg" : ""}">${d >= 0 ? "+" : "−"}${fmt(Math.abs(d), dec)}</span>`;
        frag.appendChild(row);
      }
    }
    el.appendChild(frag);
  }
  const ha = $("#haChart");
  if (ha) dumbbell(ha, [
    ["Human–object interaction", [["Football", 33.3, 60.0, 26.7], ["DoubleDesk", 46.7, 68.3, 21.7], ["Pick & place box", 45.0, 83.3, 38.3]]],
    ["Human–scene interaction", [["OpenDoor", 88.3, 90.0, 1.7], ["SitSofa", 83.3, 93.3, 10.0], ["Boxing", 71.7, 83.3, 11.7], ["VisNavi", 68.3, 75.0, 6.7]]],
  ], 100, 1);
  const sp = $("#simpleChart");
  if (sp) dumbbell(sp, [
    ["Five core tasks", [["X-move pick", 21, 39], ["Bend pick", 5, 8], ["Handover", 23, 24], ["Pick between tables", 18, 19], ["Tabletop grasp", 15, 29]]],
    ["Four additional tasks", [["Close door", 30, 40], ["Open oven", 21, 33], ["Open faucet", 12, 18], ["Hug container", 20, 29]]],
  ], 40, 0);

  /* ------------------------------------------------------------ leaderboards: ranked bars with metric tabs */
  // rows: [name, tag, kind ("ours" | "rand" | "ref"), {metric: value}]; metrics: {key: {max, dec, lower, unit}}
  function leaderboard(root, rows, metrics, first) {
    const lb = $(".lb", root), dumb = $(".dumb", root), tabs = $$(".seg-tabs button", root), RH = 34;
    const els = rows.map(([name, tag, kind]) => {
      const el = document.createElement("div");
      el.className = "lb-row" + (kind === "ours" ? " is-ours" : kind === "rand" ? " is-rand" : "");
      el.title = `${name.replace(/<[^>]+>/g, "")}${tag ? ` (${tag})` : ""}`;
      el.innerHTML = `<span class="lb-rank"></span><span class="lb-name">${name}${tag ? `<small>${tag}</small>` : ""}</span>` +
        `<span class="lb-t"><i></i></span><span class="lb-v"></span>`;
      lb.appendChild(el);
      return el;
    });
    function show(m) {
      tabs.forEach(b => { b.classList.toggle("on", b.dataset.m === m); b.setAttribute("aria-selected", b.dataset.m === m); });
      const gain = m === "gain";
      lb.hidden = gain;
      if (dumb) dumb.hidden = !gain;
      if (gain) return;
      const M = metrics[m];
      const better = (a, b) => (M.lower ? a < b : a > b);
      const have = rows.map((r, i) => [i, r[3][m]]).filter(([, v]) => v != null);
      // ties: list ALV first (ranks stay shared)
      const ours = i => (rows[i][2] === "ours" ? 0 : 1);
      have.sort((a, b) => (M.lower ? a[1] - b[1] : b[1] - a[1]) || ours(a[0]) - ours(b[0]));
      const pos = new Map(have.map(([i], k) => [i, k]));
      els.forEach((el, i) => {
        const v = rows[i][3][m], k = pos.get(i);
        if (k == null) {
          el.classList.add("off");
          el.style.setProperty("--y", `${have.length * RH}px`);
          return;
        }
        el.classList.remove("off");
        el.style.setProperty("--y", `${k * RH}px`);
        el.style.setProperty("--w", Math.max(0.6, v / M.max * 100));
        $(".lb-rank", el).textContent = 1 + have.filter(([, u]) => better(u, v)).length;
        $(".lb-v", el).textContent = fmt(v, M.dec) + (M.unit || "");
      });
      lb.style.height = `${have.length * RH}px`;
    }
    tabs.forEach(b => b.addEventListener("click", () => show(b.dataset.m)));
    show(first);
  }

  const haB = $("#haBoard");
  if (haB) leaderboard(haB, [
    ["ACT", "leaderboard", "ref", { afr: 8.6, hoi: 30.6, hsi: 60.4, overall: 47.6 }],
    ["DP", "leaderboard", "ref", { afr: 8.3, hoi: 52.2, hsi: 65.8, overall: 60.0 }],
    ["FM", "leaderboard", "ref", { afr: 5.7, hoi: 41.7, hsi: 48.3, overall: 45.5 }],
    ["π<sub>0.5</sub>", "leaderboard", "ref", { afr: 5.2, hoi: 41.7, hsi: 58.3, overall: 51.2 }],
    ["HuGe-OFT", "leaderboard", "ref", { hoi: 33.9, hsi: 69.2, overall: 54.1 }],
    ["HuGe-π", "leaderboard", "ref", { hoi: 50.6, hsi: 75.8, overall: 65.0 }],
    ["HuGe-GR00T", "leaderboard", "ref", { hoi: 56.1, hsi: 74.6, overall: 66.7 }],
    ["WB-WAM", "leaderboard", "ref", { hoi: 73.9, hsi: 87.9, overall: 81.9 }],
    ["Random init.", "same recipe", "rand", { afr: 5.5, hoi: 41.7, hsi: 77.9, overall: 62.4 }],
    ["ALV init.", "ours", "ours", { afr: 3.8, hoi: 70.5, hsi: 85.4, overall: 79.0 }],
  ], {
    overall: { max: 100, dec: 1 }, hoi: { max: 100, dec: 1 }, hsi: { max: 100, dec: 1 },
    afr: { max: 10, dec: 1, lower: true },
  }, "overall");

  const spB = $("#simpleBoard");
  if (spB) leaderboard(spB, [
    ["Ψ<sub>0</sub>", "SIMPLE release", "ref", { core: 84.0, add: 60.0 }],
    ["DreamZero", "SIMPLE release", "ref", { core: 78.0 }],
    ["ACT †", "SIMPLE release", "ref", { core: 75.3, add: 40.0 }],
    ["OpenPI π<sub>0.5</sub> †", "SIMPLE release", "ref", { core: 61.3, add: 45.0 }],
    ["GR00T N1.6", "SIMPLE release", "ref", { core: 52.7 }],
    ["Diffusion Policy †", "SIMPLE release", "ref", { core: 46.7, add: 34.2 }],
    ["EgoVLA †", "SIMPLE release", "ref", { core: 38.0, add: 36.7 }],
    ["InternVLA-M1 †", "SIMPLE release", "ref", { core: 6.7, add: 18.3 }],
    ["H-RDT", "SIMPLE release", "ref", { core: 2.7 }],
    ["Holo-M", "per-task", "ref", { core: 92.0 }],
    ["WholeBodyMem", "per-task", "ref", { core: 90.0, add: 79.2 }],
    ["λ<sub>0</sub>", "per-task", "ref", { core: 91.3 }],
    ["DiT4DiT", "per-task · Dong et al.", "ref", { core: 87.3 }],
    ["Fast-WAM", "per-task · Dong et al.", "ref", { core: 48.0 }],
    ["VLA-JEPA", "per-task · Dong et al.", "ref", { core: 46.7 }],
    ["Action-conditioned latent foresight", "per-task · Dong et al.", "ref", { core: 94.7 }],
    ["Holo-M", "multi-task", "ref", { core: 78.0 }],
    ["Being-M0.7", "multi-task", "ref", { core: 79.3 }],
    ["StarVLA QwenPI", "multi-task", "ref", { core: 81.3, add: 80.8 }],
    ["Ψ<sub>0</sub>, per-task", "released checkpoint", "ref", { core: 91.3, add: 56.7, all: 245 }],
    ["Ψ<sub>0</sub>, multi-task", "released checkpoint", "ref", { core: 37.3, add: 66.7, all: 167 }],
    ["Random init.", "same recipe", "rand", { core: 40.0, add: 55.0, all: 165 }],
    ["ALV init.", "ours", "ours", { core: 63.3, add: 80.8, all: 239 }],
  ], {
    all: { max: 360, dec: 0, unit: " / 360" }, core: { max: 100, dec: 1 }, add: { max: 100, dec: 1 },
  }, "all");

  /* ------------------------------------------------------------ modals */
  let lastFocus = null;
  function open(m) {
    lastFocus = document.activeElement;
    m.hidden = false;
    requestAnimationFrame(() => m.classList.add("open"));
    $(".modal-x", m).focus();
    document.documentElement.style.overflow = "hidden";
  }
  function close(m) {
    m.classList.remove("open");
    $$("video", m).forEach(v => v.pause());
    setTimeout(() => { m.hidden = true; }, 300);
    document.documentElement.style.overflow = "";
    lastFocus && lastFocus.focus();
  }
  const filmM = $("#filmModal"), filmV = $("#filmVideo"), zoomM = $("#zoomModal");
  $$("[data-film]").forEach(b => b.addEventListener("click", () => {
    open(filmM);
    if (filmV.textTracks[0]) filmV.textTracks[0].mode = "showing";
    filmV.play().catch(() => {});
  }));
  $$("[data-zoom]").forEach(b => b.addEventListener("click", () => {
    $("#zoomImg").src = b.dataset.zoom;
    $("#zoomImg").alt = ($("img", b) || {}).alt || "";
    open(zoomM);
  }));
  $$(".modal").forEach(m => {
    m.addEventListener("click", e => { if (e.target === m || e.target.closest("[data-close]")) close(m); });
  });
  addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    $$(".modal.open").forEach(close);
  });

  /* ------------------------------------------------------------ BibTeX */
  const copy = $("#bibCopy");
  if (copy) copy.addEventListener("click", async () => {
    const txt = $("#bibText").textContent;
    try { await navigator.clipboard.writeText(txt); }
    catch {
      const r = document.createRange();
      r.selectNodeContents($("#bibText"));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      document.execCommand("copy");
    }
    copy.textContent = "Copied";
    setTimeout(() => { copy.textContent = "Copy"; }, 1600);
  });
})();
