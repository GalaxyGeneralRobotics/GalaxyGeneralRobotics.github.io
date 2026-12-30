import { createStage, loadLog, SPEED } from './stage.js';

const $ = (id) => document.getElementById(id), all = (q, root = document) => [...root.querySelectorAll(q)], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NAMES = { curtain: 'Curtain', rubbish: 'Rubbish', wardrobe: 'Wardrobe', chair: 'Chair' }, VIOLET = '#9d90ea', AMBER = '#eba75c', RED = '#ff6d5f';
const press = (group, on) => all('button', group).forEach((b) => b.setAttribute('aria-pressed', b === on || b.value === on));
const tabs = (group, names, pick) => { group.innerHTML = names.map((n) => `<button value="${n}">${NAMES[n]}</button>`).join(''); group.onclick = (e) => { if (e.target.value) pick(e.target.value); }; };
// keeps a head-camera video on the clock of the 3D replay: small drift is caught up by speed, large drift by a jump
const follow = (v, s, on) => { const d = s / 50 - v.currentTime; if (v.readyState < 1 || v.seeking) return; if (on && v.paused) v.play().catch(() => {}); if (!on && !v.paused) v.pause(); if (Math.abs(d) > (on ? 0.25 : 0.02)) v.currentTime = s / 50; else v.playbackRate = SPEED * (on && Math.abs(d) > 0.03 ? 1 + d : 1); };
const film = (v, name) => { v.src = `assets/video/ego_${name}.mp4`; };
const once = (el, margin, run) => new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); run(); } }, { rootMargin: margin }).observe(el);

// ---- three views on one 3D stage. Angles in radians, metres, room axes x east, y north, z up
const from = ([ax, ay, az], [x, y, z], more) => { const d = Math.hypot(ax - x, ay - y, az - z); return { x, y, z, d, az: Math.atan2(ay - y, ax - x), el: Math.asin((az - z) / d), ox: -0.2, oy: 0, ...more }; };
const HERO = { curtain: [-0.85, 0.2], rubbish: [-2.35, 0.24], wardrobe: [0.75, 0.22], chair: [-0.75, 0.24] };
const ROOM = {
  curtain: from([2.3, -0.95, 2.1], [0.45, 2.45, 0.95]), rubbish: from([-0.6, 0, 2.15], [2.1, 1.95, 0.74]), wardrobe: from([1.55, 1.35, 2.1], [-1, -0.5, 0.92]), chair: from([0.25, -1.15, 2.05], [-0.85, 1.75, 0.72]),
  whole: from([3.6, -8.6, 7.2], [0.4, -0.2, 0.2], { ox: 0 }),
};

function startHero(stage) {
  const view = stage.add($('hero'), { ribbons: true, follow: true, spin: calm ? 0 : 0.05, playing: !calm, fade: [1.7, 3.6], far: 1.35, oyNarrow: -0.16 }), track = $('track'), ego = $('ego');
  const play = (on) => { view.playing = on; view.dirty = true; $('play').setAttribute('aria-label', on ? 'Pause' : 'Play'); };
  const pick = async (name) => {
    press($('tabs'), name); const [az, el] = HERO[name]; if (!await view.load(name)) return; const { log } = view, [x, y] = log.reg[0].slice(1);
    view.aim({ x, y, z: 0.78, az, el, d: 3.5, ox: 0.3, oy: 0.02 }, true); if (!calm) view.cam.d = 4.6;
    film(ego, name); track.setAttribute('aria-valuemax', (log.rows / 50).toFixed(1)); $('chunks').setAttribute('viewBox', `0 0 ${log.rows} 34`);
    const bar = (i, a, b, o) => `<rect x="${a}" y="${i % 2 ? 19 : 5}" width="${Math.max(0, Math.min(log.rows, b) - a)}" height="10" fill="${i % 2 ? AMBER : VIOLET}" opacity="${o}"/>`;
    $('chunks').innerHTML = log.chunks.map((c, i) => { const a = Math.max(0, c.on - c.age); return bar(i, a, a + 60, 0.2) + bar(i, c.on, c.off - 1, 0.9); }).join('');
  };
  let shown; view.onRest = () => ego.pause(); view.onTick = (s, log) => {
    follow(ego, s, view.playing);
    $('head').style.transform = `translateX(${s / log.rows * track.clientWidth}px)`; const now = (s / 50).toFixed(1); if ($('clock').textContent !== now) $('clock').textContent = now;
    const c = log.chunks[log.chunkAt(s)]; if (c !== shown) { shown = c; track.setAttribute('aria-valuenow', now); }
  };
  const seek = (s) => { view.s = Math.min(view.log.rows - 3, Math.max(0, s)); view.dirty = true; };
  tabs($('tabs'), Object.keys(NAMES), (n) => { pick(n); play(true); }); $('play').onclick = () => play(!view.playing);
  track.onpointerdown = (e) => { const was = view.playing, r = track.getBoundingClientRect(), go = (m) => seek((m.clientX - r.left) / r.width * view.log.rows); track.setPointerCapture(e.pointerId); view.playing = false; go(e); track.onpointermove = go; track.onpointerup = track.onpointercancel = () => { track.onpointermove = null; view.playing = was; }; };
  track.onkeydown = (e) => { const d = { ArrowRight: 25, ArrowLeft: -25 }[e.key]; if (d) { e.preventDefault(); seek(view.s + d); } };
  play(!calm); return pick('curtain');
}

async function startSplit(stage) {
  const view = stage.add($('split'), { ribbons: true, follow: true, playing: !calm, fade: [2.2, 4.4], wipe: 0.5 }), range = $('wipeR');
  range.oninput = () => { view.wipe = range.value / 100; view.dirty = true; $('bar').style.left = `calc(50% + ${range.value - 50}vw)`; };
  await view.load('chair'); view.aim({ x: -0.5, y: 1.6, z: 0.72, az: -0.62, el: 0.3, d: 3.3, ox: 0, oy: 0.04 });
}

async function startRoom(stage) {
  const whole = $('whole'), real = $('eyeR').getContext('2d'); let name, shot = 0, sheet = new Image();
  const show = (k = shot) => { shot = k; if (sheet.complete && sheet.naturalWidth) real.drawImage(sheet, k % 8 * 300, (k >> 3) * 224, 300, 224, 0, 0, 300, 224); }; // the logged images, eight per row
  const look = (wide) => { whole.textContent = wide ? 'Back to the robot' : 'See the whole room'; $('room').classList.toggle('whole', wide); view.aim(ROOM[wide ? 'whole' : name]); };
  const pick = async (n) => { press($('ttabs'), name = n); if (await view.load(n)) { sheet = new Image(); sheet.onload = () => show(); sheet.src = `assets/scene/${n}_head.webp`; look(false); } };
  const view = stage.add($('twin'), { eye: $('eyeT'), playing: !calm, spin: calm ? 0 : 0.03, pace: 2.4, onEye: show });
  view.cam = { ...ROOM.whole }; tabs($('ttabs'), ['rubbish', 'curtain', 'wardrobe', 'chair'], pick); whole.onclick = () => look(!$('room').classList.contains('whole')); return pick('rubbish');
}

// ---- top view of the chunks: `m` goes from the fixed anchor (0) to the re-anchored one (1)
async function startPlan() {
  const log = await loadLog('rubbish'), canvas = $('plan'), g = canvas.getContext('2d'), n = log.chunks.length, FIRST = 15, LAST = 25, S = 24; // the walk from the desk to the bin
  const key = (re, c, k, e, d) => log.keys[(((re * n + c) * 20 + k) * 4 + e) * 3 + d] / 4000, mix = (a, b, t) => a + (b - a) * t;
  const paths = log.chunks.map((c, i) => [0, 1].map((e) => Array.from({ length: S + 1 }, (_, j) => { const t = Math.min(18.999, mix(c.age, c.age + c.off - c.on, j / S) / 3), k = t | 0; return [0, 1, 0, 1].map((d, r) => mix(key(r >> 1, i, k, e, d), key(r >> 1, i, k + 1, e, d), t % 1)); })));
  const points = paths.slice(FIRST, LAST + 1).flat(2), range = (d) => { const v = points.flatMap((p) => [p[d], p[d + 2]]); return [Math.min(...v), Math.max(...v)]; }, [x0, x1] = range(0), [y0, y1] = range(1);
  const t0 = log.chunks[FIRST].on, t1 = log.chunks[LAST].off, floor = new Image(); let m = 0, goal = 0, now = calm ? t1 : t0, last = 0, running = false;
  const draw = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(2, devicePixelRatio); canvas.width = w * r; canvas.height = h * r; g.scale(r, r); g.lineCap = g.lineJoin = 'round'; g.font = '14px "Host Grotesk"';
    const turn = (x1 - x0 > y1 - y0) !== (w > h), s = Math.min((w - 90) / (turn ? y1 - y0 : x1 - x0), (h - 110) / (turn ? x1 - x0 : y1 - y0)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const at = (x, y) => turn ? [w / 2 - (y - cy) * s, h / 2 - (x - cx) * s] : [w / 2 + (x - cx) * s, h / 2 - (y - cy) * s], spot = ([a, b, c, d]) => at(mix(a, c, m), mix(b, d, m));
    const line = (pts, color, width) => { g.beginPath(); pts.forEach((p, i) => { const q = pts[i + 1]; if (i && q) g.quadraticCurveTo(...p, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); else g.lineTo(...p); }); g.strokeStyle = color; g.lineWidth = width; g.stroke(); }, dot = ([x, y], size, color) => { g.beginPath(); g.arc(x, y, size, 0, 7); g.fillStyle = color; g.fill(); };
    if (floor.naturalWidth) { g.save(); g.translate(...at(0.7, 0.3)); if (turn) g.rotate(-Math.PI / 2); g.globalAlpha = 0.5; g.drawImage(floor, -2.4 * s, -1.8 * s, 4.8 * s, 3.6 * s); g.restore(); }
    const pelvis = (t) => { const i = Math.min(log.frames - 1, t >> 1) * log.nq; return at(log.q[i] / 4000, log.q[i + 1] / 4000); }, walked = []; for (let t = t0; t <= now; t += 4) walked.push(pelvis(t)); g.setLineDash([2, 7]); line(walked, '#fffb', 2); g.setLineDash([]); dot(pelvis(now), 14, '#ffffff30'); dot(pelvis(now), 7, '#fff');
    for (const e of [0, 1]) {
      for (let c = FIRST; c <= LAST && log.chunks[c].on < now; c++) { const k = log.chunks[c], P = paths[c][e].slice(0, 1 + Math.ceil(S * Math.min(1, (now - k.on) / (k.off - k.on)))).map(spot), color = c % 2 ? AMBER : VIOLET; g.globalAlpha = 0.25; line(P, color, 16); g.globalAlpha = 1; line(P, color, 5); }
      for (let c = FIRST + 1; c <= LAST && log.chunks[c].on < now; c++) { const a = spot(paths[c - 1][e][S]), b = spot(paths[c][e][0]); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 3.5) continue; g.globalAlpha = Math.min(1, m * 1.4); line([a, b], RED, 2.5); dot(a, 4.5, RED); dot(b, 4.5, RED); g.globalAlpha = 1; }
    }
    const label = (text, x, y) => { g.strokeStyle = '#181621'; g.lineWidth = 5; g.strokeText(text, x, y); g.fillStyle = '#f3f1f9'; g.fillText(text, x, y); };
    g.textAlign = 'center'; ['left wrist', 'right wrist'].forEach((t, e) => { const [x, y] = spot(paths[FIRST][e][0]); label(t, Math.min(w - 40, Math.max(40, x)), y + (y > h / 2 ? 28 : -18)); }); g.textAlign = 'left'; line([[14, h - 14], [14 + s / 4, h - 14]], '#f3f1f9', 2); label('25 cm', 22 + s / 4, h - 9);
    $('jump').textContent = Math.round(mix(...log.jump, m));
  };
  const step = (t) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; now = Math.min(t1, now + dt * 50); m = Math.abs(goal - m) < 0.002 ? goal : mix(m, goal, 1 - Math.exp(-dt * 6)); draw(); running = now < t1 || m !== goal; if (running) requestAnimationFrame(step); };
  const run = () => { if (!running) { running = true; last = performance.now(); requestAnimationFrame(step); } };
  $('anchor').onclick = (e) => { if (!e.target.value) return; press($('anchor'), e.target); goal = +e.target.value; if (calm) { m = goal; draw(); } else run(); };
  floor.onload = draw; floor.src = 'assets/img/room_top.webp'; new ResizeObserver(draw).observe(canvas); if (!calm) once(canvas, '-25% 0px', run);
}

// ---- small things: bars grow in, tooltips, menu bar, videos, copy
all('.b i').forEach((i) => once(i, '0px', () => i.classList.add('in'))); document.documentElement.classList.add('js');
const tip = $('tip'); addEventListener('pointermove', (e) => { const t = e.target.closest?.('[data-tip]')?.dataset.tip; tip.style.opacity = t ? 1 : 0; if (t) { tip.textContent = t; tip.style.transform = `translate(${Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14)}px,${e.clientY - 38}px)`; } }, { passive: true });
new IntersectionObserver(([e]) => $('nav').classList.toggle('on', !e.isIntersecting), { rootMargin: '-25% 0px 0px' }).observe($('top'));
// One clip plays at a time, then hands over to the next: several videos at once make Chrome drop the whole page to 30 fps.
const clips = all('.clips video, .egos video'), shown = new Set(); let playing = null;
const start = (v) => { if (playing !== v) playing?.pause(); playing = v ?? null; if (!calm) v?.play().catch(() => {}); };
const after = (v) => { const on = clips.filter((c) => shown.has(c)); return on[(on.indexOf(v) + 1) % on.length]; };
const seen = new IntersectionObserver((es) => { es.forEach((e) => shown[e.isIntersecting ? 'add' : 'delete'](e.target)); if (!shown.has(playing)) start(after(null)); }, { threshold: 0.3 });
clips.forEach((v) => { v.defaultPlaybackRate = v.playbackRate = +v.dataset.speed; seen.observe(v); v.controls = calm; v.onplay = () => v.parentElement.classList.add('on'); v.onpause = () => v.parentElement.classList.remove('on'); v.ontimeupdate = () => v.parentElement.style.setProperty('--p', v.currentTime / v.duration || 0); v.onended = () => start(after(v)); v.onpointerenter = v.onfocus = () => start(v); });
const big = $('big'), reel = big.querySelector('video'), open = (v) => { playing?.pause(); reel.defaultPlaybackRate = v.playbackRate; reel.src = v.currentSrc || v.src; reel.currentTime = v.currentTime; big.showModal(); reel.play().catch(() => {}); };
all('.clips video').forEach((v) => { v.onclick = () => open(v); v.onkeydown = (e) => { if (e.key === 'Enter') open(v); }; }); big.onclick = (e) => { if (e.target !== reel) big.close(); }; big.onclose = () => { reel.pause(); reel.removeAttribute('src'); reel.load(); start(playing); };
// the wall of first-person clips: one video, cut into four rows that drift in opposite directions and run faster while the page scrolls
const wall = document.querySelector('.egos canvas'), pen = wall.getContext('2d'), tape = document.querySelector('.egos video'), still = new Image(), ROW = 308, LOOP = 2448; let shift = 0, rush = 0, lastY = scrollY, before = 0, rolling = 0;
const roll = (t) => {
  const dt = Math.min(0.05, (t - before) / 1000 || 0), w = Math.round(wall.clientWidth / wall.clientHeight * 1224), from = tape.readyState > 1 && !calm ? tape : still; before = t; if (wall.width !== w) wall.width = w;
  rush += (Math.min(900, Math.abs(scrollY - lastY) / Math.max(dt, 0.008) * 0.35) - rush) * Math.min(1, dt * 5); lastY = scrollY; if (!calm) shift += dt * (46 + rush); pen.clearRect(0, 0, w, 1224);
  if (from === tape || still.naturalWidth) for (let r = 0; r < 4; r++) for (let x = -((((r % 2 ? -1 : 1) * shift * [1, 0.8, 1.15, 0.9][r] + r * 170) % LOOP + LOOP) % LOOP); x < w; x += LOOP) { const a = Math.max(0, -x), n = Math.min(2440 - a, w - Math.max(0, x)); if (n > 0) pen.drawImage(from, a, r * ROW, n, 300, x + a, r * ROW, n, 300); }
  if (rolling && !calm) rolling = requestAnimationFrame(roll);
};
once(wall, '600px', () => { still.onload = () => roll(0); still.src = tape.poster; new ResizeObserver(() => roll(before)).observe(wall); new IntersectionObserver(([e]) => { cancelAnimationFrame(rolling); rolling = e.isIntersecting && !calm ? requestAnimationFrame(roll) : 0; }).observe(wall); });
$('cmp').querySelector('input').oninput = (e) => $('cmp').style.setProperty('--x', e.target.value + '%');
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('bibt').textContent); $('copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('bibt')); $('copy').textContent = 'Selected'; } setTimeout(() => { $('copy').textContent = 'Copy'; }, 1600); };

const fail = (id) => (e) => { console.error(e); $(id).insertAdjacentHTML('beforeend', '<p class="fail">The 3D replay could not be loaded.</p>'); };
createStage().then((stage) => { startHero(stage).catch(fail('hero')); startSplit(stage).catch(fail('split')); startRoom(stage).catch(fail('twin')); }).catch((e) => ['hero', 'split', 'twin'].forEach((id) => fail(id)(e)));
startPlan().catch(console.error);
