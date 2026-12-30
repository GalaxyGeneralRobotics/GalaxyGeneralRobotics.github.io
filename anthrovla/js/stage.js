// The 3D stage: one WebGL2 canvas for the whole page. It moves to whichever view is on screen and replays a robot log there.
import { SHADERS } from './shaders.js';

const DIR = 'assets/scene/', { min, max, sin, cos, tan, PI } = Math, clamp = (x, a, b) => min(b, max(a, x)), mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);
// cubic B-spline weights: position, speed and acceleration stay continuous between logged samples
const spline = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];

// ---- 4x4 matrices, column-major, z up
const mul = (a, b, o = new Float32Array(16)) => { for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++) o[c + r] = a[r] * b[c] + a[r + 4] * b[c + 1] + a[r + 8] * b[c + 2] + a[r + 12] * b[c + 3]; return o; };
const rigid = (x, y, z, a = 0, b = 0, c = 0, d = 1, o = new Float32Array(16)) => {
  const n = 2 / (a * a + b * b + c * c + d * d);
  o[0] = 1 - n * (b * b + c * c); o[1] = n * (a * b + c * d); o[2] = n * (a * c - b * d); o[4] = n * (a * b - c * d); o[5] = 1 - n * (a * a + c * c); o[6] = n * (b * c + a * d);
  o[8] = n * (a * c + b * d); o[9] = n * (b * c - a * d); o[10] = 1 - n * (a * a + b * b); o[12] = x; o[13] = y; o[14] = z; o[15] = 1; return o;
};
const yaw = (x, y, z, w, o) => rigid(x, y, z, 0, 0, sin(w / 2), cos(w / 2), o);
const invert = (m) => { const o = new Float32Array(16); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) o[i * 4 + j] = m[j * 4 + i]; o[12 + i] = -(m[i * 4] * m[12] + m[i * 4 + 1] * m[13] + m[i * 4 + 2] * m[14]); } o[15] = 1; return o; };
const lookAt = (e, t) => {
  const z = e.map((v, i) => v - t[i]), l = Math.hypot(...z); z.forEach((v, i) => { z[i] = v / l; }); const h = Math.hypot(z[0], z[1]), x = [-z[1] / h, z[0] / h, 0];
  return invert([...x, 0, -z[2] * x[1], z[2] * x[0], h, 0, ...z, 0, ...e, 1]);
};
const lens = (fov, aspect, ox = 0, oy = 0) => { const f = 1 / tan(fov * PI / 360), n = 0.05, r = 30; return [f / aspect, 0, 0, 0, 0, f, 0, 0, -ox, -oy, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]; };
const box = (s, n, f) => [1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1];
const FLIP = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];

// ---- files
const get = async (f, kind) => { const r = await fetch(DIR + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return kind === 'gz' ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : r[kind](); };
const image = async (f) => createImageBitmap(await get(f, 'blob'), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
export const SPEED = 1.2; // of every 3D replay, against the real robot
const logs = {};
export const loadLog = (name) => logs[name] ??= Promise.all([get(name + '.json', 'json'), get(name + '.bin', 'gz')]).then(([log, b]) => {
  log.q = new Int16Array(b, 0, log.frames * log.nq); log.keys = new Int16Array(b, log.frames * log.nq * 2);
  log.chunks = log.chunks.map(([on, off, age, image, x, y]) => ({ on, off, age, image, x, y }));
  log.chunkAt = (s) => max(0, log.chunks.findLastIndex((c) => c.on <= s));
  return log;
});

export async function createStage() {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' }); if (!gl) throw new Error('WebGL2 is not available');
  canvas.className = 'gl';

  // ---- shaders compile while the files download
  const programs = Object.entries(SHADERS).map(([name, src]) => {
    const p = gl.createProgram(); src.forEach((s, i) => { const h = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); }); gl.linkProgram(p); return [name, p];
  });
  const [scene, geometry, tiles, floor, light] = await Promise.all([get('scene.json', 'json'), get('scene.bin', 'gz'), image('tex.webp'), image('floor.webp'), image('light.webp')]);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  while (parallel && !programs.every(([, p]) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) await new Promise((r) => setTimeout(r, 8));
  const UNITS = ['tex', 'floorT', 'light', 'mirror', 'shadow', 'keys', 'chunks'], prog = {};
  for (const [name, p] of programs) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join());
    const set = {}; gl.useProgram(p); ['Parts', 'Mats'].forEach((b, i) => { const k = gl.getUniformBlockIndex(p, b); if (k !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, k, i); });
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) {
      const u = gl.getActiveUniform(p, i), at = gl.getUniformLocation(p, u.name), key = u.name.replace('[0]', ''); if (!at) continue;
      if (UNITS.includes(key)) gl.uniform1i(at, UNITS.indexOf(key));
      else set[key] = { [gl.FLOAT]: (v) => gl.uniform1f(at, v), [gl.INT]: (v) => gl.uniform1i(at, v), [gl.FLOAT_VEC2]: (v) => gl.uniform2fv(at, v), [gl.FLOAT_VEC3]: (v) => gl.uniform3fv(at, v), [gl.FLOAT_VEC4]: (v) => gl.uniform4fv(at, v), [gl.FLOAT_MAT4]: (v) => gl.uniformMatrix4fv(at, false, v) }[u.type];
    }
    prog[name] = (values) => { gl.useProgram(p); for (const k in set) if (k in values) set[k](values[k]); };
  }

  // ---- geometry: one vertex buffer, one index buffer
  const mesh = gl.createVertexArray(), none = gl.createVertexArray(), nv = scene.nv; gl.bindVertexArray(mesh);
  const index = new Int32Array(geometry, nv * 20); for (let i = 1; i < index.length; i++) index[i] += index[i - 1]; // stored as differences
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(geometry, 0, nv * 20), gl.STATIC_DRAW);
  [[4, gl.SHORT, 0], [4, gl.BYTE, 8], [2, gl.UNSIGNED_SHORT, 12], [2, gl.UNSIGNED_SHORT, 16, true]].forEach(([n, type, at, norm = false], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 0, at * nv); });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  const draw = (from, to = from) => { const a = scene.ranges[from], b = scene.ranges[to]; gl.drawElements(gl.TRIANGLES, b[0] + b[1] - a[0], gl.UNSIGNED_INT, a[0] * 4); };
  const parts = new Float32Array(64 * 16), part = Array.from({ length: 64 }, (_, i) => parts.subarray(i * 16, i * 16 + 16)), partBuffer = gl.createBuffer();
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, partBuffer); gl.bufferData(gl.UNIFORM_BUFFER, parts, gl.DYNAMIC_DRAW);
  const mats = new Float32Array(512); mats.set(scene.mats); gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, gl.createBuffer()); gl.bufferData(gl.UNIFORM_BUFFER, mats, gl.STATIC_DRAW);

  // ---- textures
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const texture = (unit, target, filter, wrap, fill) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); fill(); gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? filter : gl.LINEAR); gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap); return t; };
  const sharp = (t) => { gl.generateMipmap(t); if (aniso) gl.texParameterf(t, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); }, size = tiles.width, layers = tiles.height / size;
  const cut = await Promise.all(Array.from({ length: layers }, (_, i) => createImageBitmap(tiles, 0, i * size, size, size)));
  texture(0, gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.MIRRORED_REPEAT, () => { gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.SRGB8_ALPHA8, size, size, layers); cut.forEach((b, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)); sharp(gl.TEXTURE_2D_ARRAY); });
  texture(1, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.MIRRORED_REPEAT, () => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, floor); sharp(gl.TEXTURE_2D); });
  const lightMap = texture(2, gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, light));
  const SHADOW = 1024, shadowMap = texture(4, gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE, () => { gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); });
  const shadowTarget = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
  const mirror = { target: gl.createFramebuffer(), depth: gl.createRenderbuffer(), w: 0, h: 0 };
  const resizeMirror = (w, h) => {
    if (mirror.w === w && mirror.h === h) return; Object.assign(mirror, { w, h }); gl.deleteTexture(mirror.map);
    mirror.map = texture(3, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE, () => gl.texStorage2D(gl.TEXTURE_2D, 3, gl.SRGB8_ALPHA8, w, h));
    gl.bindRenderbuffer(gl.RENDERBUFFER, mirror.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror.map, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mirror.depth);
  };
  resizeMirror(16, 16);
  const uploadLog = (log) => {
    if (log.map) return; const n = log.chunks.length;
    log.map = [texture(5, gl.TEXTURE_2D, gl.NEAREST, gl.CLAMP_TO_EDGE, () => { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16I, 80, n, 0, gl.RGB_INTEGER, gl.SHORT, log.keys.subarray(0, 240 * n)); }),
      texture(6, gl.TEXTURE_2D, gl.NEAREST, gl.CLAMP_TO_EDGE, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(log.chunks.flatMap((c) => [c.on, c.off, c.age, 0]))))];
  };

  // ---- the scene at control step s (50 per second)
  const track = (log, name, s, rest) => { const t = log.tracks[name]; if (!t) return rest; const x = clamp(s / 2, 0, t.length - 1.001), i = x | 0, w = spline(x - i), row = (k) => t[clamp(i + k, 0, t.length - 1)]; return t[i].map((_, k) => w[0] * row(-1)[k] + w[1] * row(0)[k] + w[2] * row(1)[k] + w[3] * row(2)[k]); };
  // where the log's own frame sits in the room: x, y, yaw, camera pitch
  const placeOf = (log, s) => { const K = log.reg, i = max(0, K.findLastIndex((k) => k[0] <= s)), a = K[i], b = K[i + 1] ?? a, u = b === a ? 0 : ease((s - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, k) => mix(v, b[k + 1], u)); };
  const [xl, xr, seam] = scene.curtain, world = { cloth: new Float32Array(16), hold: [0, 0, 0, 0], hand: [0, 0, 0, 0] }, joints = [], jq = new Float32Array(16), jt = new Float32Array(16);
  const pose = (log, s) => {
    const { q, nq } = log, x = clamp(s / 2, 0, log.frames - 1.001), i = x | 0, w = spline(x - i), [i0, i1, i2, i3] = [-1, 0, 1, 2].map((d) => clamp(i + d, 0, log.frames - 1) * nq), at = (k) => w[0] * q[i0 + k] + w[1] * q[i1 + k] + w[2] * q[i2 + k] + w[3] * q[i3 + k], [px, py, pw] = placeOf(log, s);
    world.toRoom = yaw(px, py, 0, pw);
    scene.bodies.forEach(([parent, j, x, y, z, a, b, c, d, ax, ay, az], k) => {
      const o = joints[k] ??= part[10 + k];
      if (!k) return mul(world.toRoom, rigid(at(0) / 4000, at(1) / 4000, at(2) / 4000, at(4), at(5), at(6), at(3), jt), o);
      rigid(x, y, z, a, b, c, d, jt); if (j >= 0) { const h = at(j) / 16000, n = sin(h); mul(jt, rigid(0, 0, 0, ax * n, ay * n, az * n, cos(h), jq), jt.next ??= new Float32Array(16)); mul(joints[parent - 1], jt.next, o); } else mul(joints[parent - 1], jt, o);
    });
    world.body = [joints[0][12], joints[0][13], 0.7];
    const [bx, by] = log.bin, lid = track(log, 'lid', s, [0])[0], bottle = track(log, 'bottle', s, [2.7001, 1.8291, 0.76, 0, 0, 0, 1]), chair = track(log, 'chair', s, [-1.44, 1.73, 0]);
    yaw(-1.53, -0.052, 0, track(log, 'door', s, [0])[0], part[1]); rigid(1.98 + bx, 2.775 + by, 0, 0, 0, 0, 1, part[2]); rigid(1.98 + bx, 2.533 + by, 0.028 - 0.02 * min(1, lid * 3), 0, 0, 0, 1, part[3]);
    rigid(1.98 + bx, 2.938 + by, 0.68, -sin(lid / 2), 0, 0, cos(lid / 2), part[4]); yaw(chair[0], chair[1], 0, chair[2], part[5]); rigid(...bottle, part[6]);
    [['l', xl, seam + 0.02], ['r', xr, seam - 0.02]].forEach(([k, fixed, rest], i) => { const [tip, ring, y, z, grip] = track(log, k, s, [rest, rest, 2.8, 1, 0]); world.cloth.set([fixed, tip, ring, y, z, grip, seam, 0], i * 8); });
    if (log.grab) { const h = track(log, 'shirt', s); world.hold = [...track(log, 'shirt', min(s, 640)), s < 640 ? 0 : 1]; world.hand = [...h, ease(clamp((s - log.grab[0]) / (log.grab[1] - log.grab[0]), 0, 1))]; } else world.hold = [0, 0, 0, 0];
    const c = log.chunkAt(s), k = log.chunks[c], [cw, sw] = [cos(pw), sin(pw)]; world.anchor = [px + k.x * cw - k.y * sw, py + k.x * sw + k.y * cw]; world.odd = c % 2; world.now = c; world.s = s;
    gl.bindBuffer(gl.UNIFORM_BUFFER, partBuffer); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, parts);
    const [X, Y] = world.body; world.SP = mul(box(1.9, 0.5, 8), lookAt([X * 0.55 + 0.1, Y * 0.55 + 0.001, 4.3], world.body));
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(mesh); prog.shadow({ ...world, VP: world.SP }); draw('head', 'move');
  };
  const surface = (target, w, h, u, first = 'head') => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(mesh);
    prog[u.wipe > 0 ? 'split' : 'surface']({ ...world, wipe: -1, fade: [90, 99], gloss: 0, res: [w, h], ...u }); draw(first, 'room'); const [x, y] = u.eye;
    if (y < 3) draw('N'); if (x < 3.1) draw('E'); if (y > -3.4) draw('S'); if (x > -2.2) draw('W'); if (u.wipe > 0) draw('marks');
    gl.enable(gl.BLEND); gl.depthMask(false); draw('glass'); gl.depthMask(true); gl.disable(gl.BLEND);
  };
  gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  // the calibrated head camera, at the moment of every second logged image
  const drawEye = (view) => {
    const i = max(0, view.log.eye.findLastIndex((t) => t <= view.s)) & ~1; if (view.eyeFrame === i && view.eyeLog === view.log) return; view.eyeFrame = i; view.eyeLog = view.log;
    const c = view.eye, w = min(c.width, canvas.width, canvas.height * 300 / 224 | 0), h = w * 224 / 300 | 0, t = view.log.eye[i], { p, q, fov } = scene.cam, tilt = placeOf(view.log, t)[3]; pose(view.log, t);
    const cam = mul(mul(joints[scene.torso], rigid(...p, ...q)), rigid(0, 0, 0, sin(tilt / 2), 0, 0, cos(tilt / 2)));
    surface(null, w, h, { VP: mul(lens(fov, 300 / 224), invert(cam)), eye: [cam[12], cam[13], cam[14]] }, 'move');
    c.getContext('2d').drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, c.width, c.height); view.onEye?.(i);
  };

  // ---- camera: every view eases from `cam` to `goal` (target, azimuth, height angle, distance, screen offset)
  const settle = (view, dt) => {
    const { cam, goal } = view, k = 1 - Math.exp(-dt * (view.pace ?? 3)); if (view.follow) { goal.x = world.body[0]; goal.y = world.body[1]; }
    if (view.spin && !view.held) goal.az += dt * view.spin * cos((view.clock = (view.clock ?? 0) + dt) * 0.25);
    let move = 0; for (const n in goal) { const d = (goal[n] - cam[n]) * k; cam[n] += d; move += Math.abs(d); } return move > 1e-5;
  };
  // Each level: shortest time between frames in ms, pixels per frame. Late frames move one level down; the last one also drops reflections.
  const LEVELS = [[0, 2.6e6], [12, 2.6e6], [12, 1.7e6], [12, 1e6]]; let level = 0, gaps = [], live = null, raf = 0, last = 0, step = 1 / 60; const views = new Set();
  const render = (view, dt) => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const ratio = min(devicePixelRatio, 2, Math.sqrt(LEVELS[level][1] / (w * h))), W = w * ratio | 0, H = h * ratio | 0; if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; view.dirty = true; }
    if (view.eye) drawEye(view); pose(view.log, view.s); if (!settle(view, dt) && !view.playing && !view.dirty) return; view.dirty = false;
    const { cam, log } = view, narrow = w < 900, d = cam.d * (narrow ? view.far ?? 1.25 : 1), t = [cam.x, cam.y, cam.z], eye = [t[0] + d * cos(cam.el) * cos(cam.az), t[1] + d * cos(cam.el) * sin(cam.az), t[2] + d * sin(cam.el)];
    const V = lookAt(eye, t), P = lens(narrow ? 44 : 33, w / h, narrow ? 0 : cam.ox, narrow ? view.oyNarrow ?? 0 : cam.oy), VP = mul(P, V), u = { VP, eye, wipe: view.wipe ? view.wipe * W : -1, fade: view.fade ?? [90, 99] }, shiny = level < 3;
    if (shiny) { const w2 = W / 3 | 0, h2 = H / 3 | 0; resizeMirror(w2, h2); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, lightMap); surface(mirror.target, w2, h2, { ...u, VP: mul(VP, FLIP), wipe: u.wipe / 3, res: [-1, -1] }); gl.bindTexture(gl.TEXTURE_2D, mirror.map); gl.generateMipmap(gl.TEXTURE_2D); }
    surface(null, W, H, { ...u, gloss: shiny ? 1 : 0 });
    if (view.ribbons) {
      uploadLog(log); log.map.forEach((m, i) => { gl.activeTexture(gl.TEXTURE5 + i); gl.bindTexture(gl.TEXTURE_2D, m); }); gl.bindVertexArray(none); gl.enable(gl.BLEND); gl.depthMask(false);
      for (const [test, dim] of [[gl.GREATER, 0.22], [gl.LEQUAL, 1]]) { gl.depthFunc(test); prog.ribbon({ ...world, ...u, dim }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 116, log.chunks.length * 4); }
      gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    view.onTick?.(view.s, log);
  };
  const tick = (t) => {
    raf = live ? requestAnimationFrame(tick) : 0; const gap = t - last; if (!live || gap < LEVELS[level][0]) return; last = t;
    if (gap < 200) gaps.push(gap); if (gaps.length === 30) { gaps.sort((a, b) => a - b); if (gaps[26] > gaps[5] * 1.5 && level < 3) level++; gaps = []; } // an even 30 fps is not lateness
    step = mix(step, min(0.05, gap / 1000), 0.12); if (live.playing) live.s = (live.s + step * 50 * SPEED) % (live.log.rows - 2); canvas.style.opacity = min(1, live.s / 18, (live.log.rows - 2 - live.s) / 18); render(live, step); // fade over the loop; an evened-out clock hides single late frames
  };
  const choose = () => {
    const next = [...views].filter((v) => v.log && v.cam && v.area > 0).sort((a, b) => b.area - a.area)[0] ?? null; if (next === live) return;
    if (live && next) { render(live, 0); live.still ??= live.host.appendChild(document.createElement('canvas')); live.still.className = 'gl'; live.still.width = canvas.width; live.still.height = canvas.height; live.still.getContext('2d').drawImage(canvas, 0, 0); }
    canvas.style.opacity = 1; live?.onRest?.(); live = next; if (!live) return; const { host } = live; host.prepend(canvas); setTimeout(() => { host.style.backgroundImage = 'none'; }, 700); live.still?.remove(); live.still = null; live.dirty = true; live.eyeLog = null; render(live, 0); if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  };
  const watch = new IntersectionObserver((es) => { for (const e of es) e.target.view.area = e.intersectionRect.width * e.intersectionRect.height; choose(); }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });

  return {
    // host: an element; options: see main.js. Returns the view, which can be changed at any time.
    add(host, options) {
      const view = { host, s: 0, playing: true, area: 0, goal: {}, ...options, aim(goal, jump) { Object.assign(view.goal, goal); if (view.cam) view.goal.az += Math.round((view.cam.az - view.goal.az) / (2 * PI)) * 2 * PI; if (jump || !view.cam) view.cam = { ...view.goal }; view.held = false; view.dirty = true; choose(); },
        async load(name) { view.want = name; const log = await loadLog(name); if (view.want !== name) return false; view.log = log; view.s = 0; view.dirty = true; return true; } };
      host.onpointerdown = (e) => { if (e.target !== canvas && e.target !== host) return; let { clientX: x, clientY: y } = e; host.setPointerCapture(e.pointerId); view.held = true; host.onpointermove = (m) => { view.goal.az -= (m.clientX - x) * 0.005; view.goal.el = clamp(view.goal.el + (m.clientY - y) * 0.004, 0.04, 1.3); x = m.clientX; y = m.clientY; }; };
      host.onpointerup = host.onpointercancel = () => { host.onpointermove = null; };
      host.view = view; views.add(view); watch.observe(host); return view;
    },
  };
}
