// The video section: placeholder clips, real clips when a file is given, and a
// top-down Yuzo drawn in dots who walks over every video as the page scrolls.

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const section = document.querySelector('.work');
const canvas = document.querySelector('.walker');
const endEl = document.querySelector('.work__end');
const ctx = canvas.getContext('2d');
const reels = [...document.querySelectorAll('.reel')];
const screens = reels.map(r => r.querySelector('.reel__screen'));

/* ---------- Videos: a real clip replaces the placeholder when data-video is set ---------- */
for (const reel of reels) {
  const src = reel.dataset.video;
  if (!src) continue;
  const v = document.createElement('video');
  v.src = src;
  v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'metadata';
  v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  reel.querySelector('.reel__screen').appendChild(v);
  reel.classList.add('has-video');
}
const videoWatch = new IntersectionObserver(entries => {
  for (const e of entries) {
    const v = e.target.querySelector('video');
    if (!v || reduced) continue;
    if (e.isIntersecting) v.play().catch(() => {}); else v.pause();
  }
}, { threshold: 0.25 });
screens.forEach(s => videoWatch.observe(s));

// Placeholder timecodes loop 00:00 → 00:12, in step with the CSS progress bar
const LOOP = 12;
const times = screens.map(s => s.querySelector('.reel__time'));
const fmt = s => '00:' + String(Math.floor(s)).padStart(2, '0');
function tickTimes(now) {
  times.forEach((el, i) => {
    if (!el) return;
    const t = reduced ? 0 : ((now / 1000 + i * 2.3) % LOOP);
    const txt = fmt(t);
    if (el.textContent !== txt) el.textContent = txt;
  });
}

/* ---------- The cat, top-down, in dots ---------- */
let seed = 20261130;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const disk = () => { for (;;) { const a = rnd() * 2 - 1, b = rnd() * 2 - 1; if (a * a + b * b <= 1) return [a, b]; } };

// Shapes in cat space: x points forward, y to his right, units are px at scale 1.
const PAWS = [
  { x: 36, y: -41, off: 0 },          // front left
  { x: 36, y: 41, off: Math.PI },     // front right
  { x: -38, y: -44, off: Math.PI },   // back left
  { x: -38, y: 44, off: 0 },          // back right
];
const dots = [];
const add = (kind, n, extra = {}) => { for (let i = 0; i < n; i++) dots.push({ kind, ...extra, d: disk(), j: rnd(), s: 0.75 + rnd() * 0.6 }); };
PAWS.forEach((p, i) => add('paw', 44, { paw: i }));
for (let i = 0; i < 320; i++) dots.push({ kind: 'tail', a: rnd(), b: rnd() * 2 - 1, j: rnd(), s: 0.75 + rnd() * 0.6 });
add('body', 1500);
add('chest', 380);
add('head', 520);
add('cheeks', 180);
for (const side of [-1, 1]) for (let i = 0; i < 110; i++) {
  let a = rnd(), b = rnd(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
  dots.push({ kind: 'ear', side, a, b, j: rnd(), s: 0.7 + rnd() * 0.5 });
}

// Cheek tufts: little spikes of fur at the sides of his face
for (const side of [-1, 1]) for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) {
  dots.push({ kind: 'tuft', side, k, a: rnd(), b: rnd() * 2 - 1, j: rnd(), s: 0.6 + rnd() * 0.4 });
}
// Leaf sprig beside his left ear (the ear on your right when he faces you): a stem and five leaves
for (let i = 0; i < 40; i++) dots.push({ kind: 'stem', a: rnd(), b: rnd() * 2 - 1, j: rnd(), s: 0.55 + rnd() * 0.3 });
for (let k = 0; k < 5; k++) for (let i = 0; i < 26; i++) dots.push({ kind: 'leaf', k, d: disk(), j: rnd(), s: 0.6 + rnd() * 0.4 });
// Visor: a bar wrapped round the front of his face, a faint lens, and short arms
for (let i = 0; i < 170; i++) dots.push({ kind: 'visor', a: rnd(), b: rnd() * 2 - 1, j: rnd(), s: 0.6 + rnd() * 0.35 });
for (let i = 0; i < 120; i++) dots.push({ kind: 'lens', a: rnd(), b: rnd(), j: rnd(), s: 0.55 + rnd() * 0.3 });
for (const side of [-1, 1]) for (let i = 0; i < 24; i++) dots.push({ kind: 'arm', side, a: rnd(), j: rnd(), s: 0.55 + rnd() * 0.3 });

// A soft round dot, drawn once and stamped many times
const SPR = 32;
function makeSprite(r, g, b) {
  const c = document.createElement('canvas');
  c.width = c.height = SPR;
  const x = c.getContext('2d');
  const grd = x.createRadialGradient(SPR / 2, SPR / 2, 0, SPR / 2, SPR / 2, SPR / 2);
  grd.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grd.addColorStop(0.35, `rgba(${r},${g},${b},0.8)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grd; x.fillRect(0, 0, SPR, SPR);
  return c;
}
const spriteInk = makeSprite(0xc9, 0xd4, 0xb8);    // --color-dots, the portrait's ink
const spriteSage = makeSprite(0x7f, 0xa8, 0xa3);   // --color-tech, visor lens and glint
const spriteCream = makeSprite(0xf0, 0xe5, 0xc8);  // --color-paper, where the glint passes

// Where one dot sits this frame, and how bright it is
function place(dot, pose, out) {
  const { phase, amp, t, bend, breathe } = pose;
  let x, y, br;
  switch (dot.kind) {
    case 'body': {
      x = -4 + dot.d[0] * 60; y = dot.d[1] * 46 * breathe;
      br = 1 - (dot.d[0] ** 2 + dot.d[1] ** 2) * 0.45; break;
    }
    case 'chest': {
      x = 34 + dot.d[0] * 28; y = dot.d[1] * 39 * breathe;
      br = 0.92 - (dot.d[0] ** 2 + dot.d[1] ** 2) * 0.5 - Math.max(0, dot.d[0]) * 0.18; break;
    }
    case 'head': {
      x = 80 + dot.d[0] * 26; y = dot.d[1] * 27;
      br = 1.02 - (dot.d[0] ** 2 + dot.d[1] ** 2) * 0.45; break;
    }
    case 'cheeks': {
      x = 82 + dot.d[0] * 14; y = dot.d[1] * 31;
      br = 0.85 - Math.abs(dot.d[1]) * 0.25; break;
    }
    case 'ear': {
      // tip, front base, back base
      const s = dot.side;
      const p0 = [90, 47 * s], p1 = [92, 17 * s], p2 = [68, 30 * s];
      x = p0[0] + dot.a * (p1[0] - p0[0]) + dot.b * (p2[0] - p0[0]);
      y = p0[1] + dot.a * (p1[1] - p0[1]) + dot.b * (p2[1] - p0[1]);
      br = 0.95; break;
    }
    case 'paw': {
      const p = PAWS[dot.paw];
      const g = phase + p.off;
      const lift = Math.max(0, Math.cos(g)) * amp;
      x = p.x + Math.sin(g) * 13 * amp + dot.d[0] * 10;
      y = p.y * (1 + lift * 0.08) + dot.d[1] * 7.5;
      br = 0.78 + lift * 0.2; break;
    }
    case 'tuft': {
      // three small spikes per side, pointing outward from the cheeks
      const ang = (-0.5 + dot.k * 0.5) * 0.55, base = [74 + dot.k * 6, 30 * dot.side];
      const len = 10 + dot.k % 2 * 4;
      x = base[0] + Math.sin(ang) * len * dot.a + dot.b * 1.5 * (1 - dot.a);
      y = base[1] + dot.side * Math.cos(ang) * len * dot.a;
      br = 0.75 + dot.a * 0.35; break;
    }
    case 'stem': {
      // from the ear, out and back
      x = 84 - dot.a * 34; y = -40 - dot.a * 30 + dot.b * 1.2;
      br = 0.8; break;
    }
    case 'leaf': {
      const along = (dot.k + 1) / 6;
      const sx = 84 - along * 34, sy = -40 - along * 30;
      const side = dot.k % 2 ? 1 : -1;
      x = sx + 4 * side + dot.d[0] * 6; y = sy - 3 + side * 5 + dot.d[1] * 3.5;
      br = 0.9; break;
    }
    case 'visor': {
      // bar on the front of his head: an arc from one cheek to the other
      const ang = (dot.a - 0.5) * 2.3;
      const rad = 29 + dot.b * 1.6;
      x = 80 + Math.cos(ang) * rad; y = Math.sin(ang) * rad;
      br = 1.05; break;
    }
    case 'lens': {
      const ang = (dot.a - 0.5) * 2.1;
      const rad = 24 + dot.b * 4.5;
      x = 80 + Math.cos(ang) * rad; y = Math.sin(ang) * rad;
      br = 0.6; break;
    }
    case 'arm': {
      const end = 1.15 * 1.0;
      x = 80 + Math.cos(end) * 29 - dot.a * 20; y = dot.side * (Math.sin(end) * 29 + dot.a * 3);
      br = 0.85; break;
    }
    case 'tail': {
      const a = dot.a;
      const sway = Math.sin(t * 1.7 - a * 2.6) * (8 + 26 * a) * (0.55 + 0.45 * amp) + Math.sin(phase * 0.5) * 6 * amp * a;
      x = -58 - a * 74;
      y = sway + dot.b * (10.5 - 3 * a);
      br = 1; break;
    }
  }
  if (dot.kind !== 'tail') {
    // body bends with the path and sways a little with each step
    const u = x / 85;
    y += bend * u * u + Math.sin(phase) * 3 * amp * u;
  } else {
    y += bend * 0.9;
  }
  out.x = x; out.y = y; out.br = br;
}

/* ---------- The path over the videos ---------- */
let px = new Float32Array(0), py = new Float32Array(0), ymon = new Float32Array(0);
const STEP = 2;
function buildPath() {
  const sy = window.scrollY;
  const secTop = section.getBoundingClientRect().top + sy;
  const W = window.innerWidth;
  const narrow = W < 700;
  const pts = [[W * 0.5, secTop + 170]];
  screens.forEach((s, i) => {
    const r = s.getBoundingClientRect();
    const f = narrow ? (i % 2 ? 0.38 : 0.62) : (i % 2 ? 0.34 : 0.66);
    pts.push([r.left + r.width * f, r.top + sy + r.height * 0.5]);
  });
  const e = endEl.getBoundingClientRect();
  pts.push([W * 0.5, e.top + sy - 50]);

  // Catmull-Rom through the points, then resample evenly by distance
  const raw = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < 80; k++) {
      const t = k / 80, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  raw.push(pts[pts.length - 1]);
  const xs = [raw[0][0]], ys = [raw[0][1]];
  let carry = 0;
  for (let i = 1; i < raw.length; i++) {
    let [ax, ay] = raw[i - 1]; const [bx, by] = raw[i];
    let seg = Math.hypot(bx - ax, by - ay);
    while (carry + seg >= STEP) {
      const f = (STEP - carry) / seg;
      ax += (bx - ax) * f; ay += (by - ay) * f;
      xs.push(ax); ys.push(ay);
      seg = Math.hypot(bx - ax, by - ay); carry = 0;
    }
    carry += seg;
  }
  px = Float32Array.from(xs); py = Float32Array.from(ys);
  ymon = new Float32Array(py.length);
  let m = -Infinity;
  for (let i = 0; i < py.length; i++) { m = Math.max(m, py[i]); ymon[i] = m; }
}
function indexForY(y) {
  let lo = 0, hi = ymon.length - 1;
  if (y <= ymon[0]) return 0;
  if (y >= ymon[hi]) return hi;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ymon[mid] < y) lo = mid + 1; else hi = mid; }
  return lo;
}
const at = (arr, i) => arr[Math.max(0, Math.min(arr.length - 1, i))];

/* ---------- Canvas ---------- */
let W = 0, H = 0, dpr = 1, scale = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  scale = W < 700 ? 0.62 : W < 1100 ? 0.82 : 1;
  buildPath();
}
window.addEventListener('resize', resize);
new ResizeObserver(() => buildPath()).observe(section);
resize();
document.fonts?.ready?.then(buildPath);

/* ---------- Walk ---------- */
let s = 0;               // where he is along the path, in samples
let phase = 0, amp = 0, heading = Math.PI / 2, facing = 1, bend = 0, last = performance.now();
const tmp = { x: 0, y: 0, br: 0 };
const angLerp = (a, b, f) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  tickTimes(now);
  if (!px.length) return;

  // He walks to the point on the path level with a little below the middle of the screen
  const target = indexForY(window.scrollY + H * 0.56);
  const prev = s;
  s = reduced ? target : s + (target - s) * (1 - Math.exp(-dt * 5));
  const ds = (s - prev) * STEP * scale ** -1;          // px of walking, in cat units
  const speed = Math.abs(ds) / Math.max(dt, 1e-3);
  if (speed > 25) facing = Math.sign(s - prev) || facing;
  amp += ((reduced ? 0 : Math.min(1, speed / 90)) - amp) * (1 - Math.exp(-dt * 8));
  if (!reduced) phase += Math.min(Math.abs(ds), 30) / 48 * Math.PI * 2;

  const i = Math.round(s);
  const tx = at(px, i + 4) - at(px, i - 4), ty = at(py, i + 4) - at(py, i - 4);
  let want = Math.atan2(ty, tx); if (facing < 0) want += Math.PI;
  heading = reduced ? want : angLerp(heading, want, 1 - Math.exp(-dt * 6));
  // curvature → body bend
  const a1 = Math.atan2(at(py, i) - at(py, i - 12), at(px, i) - at(px, i - 12));
  const a2 = Math.atan2(at(py, i + 12) - at(py, i), at(px, i + 12) - at(px, i));
  const turn = Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1)) * facing;
  bend += (Math.max(-1, Math.min(1, turn * 3)) * -16 - bend) * (1 - Math.exp(-dt * 4));

  const cx = at(px, i), cy = at(py, i) - window.scrollY;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (cy < -260 || cy > H + 260) return;

  const t = reduced ? 0 : now / 1000;
  const pose = { phase, amp, t, bend, breathe: 1 + (reduced ? 0 : Math.sin(t * 2.1) * 0.015) };
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, cx * dpr, cy * dpr);
  ctx.rotate(heading);

  // soft shadow on the floor (or the video) under him
  ctx.save();
  ctx.translate(6, 9);
  ctx.scale(1, 0.72);
  const sh = ctx.createRadialGradient(10, 0, 10, 10, 0, 92);
  sh.addColorStop(0, 'rgba(0,0,0,0.5)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.beginPath(); ctx.ellipse(10, 0, 120, 92, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Glint: every 4.2 s a sage light runs across the visor, then the leaves (as in the portrait)
  const gp = reduced ? -1 : ((t + 0.6) % 4.2) / 0.9;
  const glintY = gp >= 0 && gp <= 1 ? 40 - gp * 120 : 999;   // sweeps from his right cheek to the leaf tip

  ctx.globalCompositeOperation = 'lighter';
  for (const dot of dots) {
    place(dot, pose, tmp);
    const r = 2.0 * dot.s;
    const special = dot.kind === 'visor' || dot.kind === 'lens' || dot.kind === 'arm' || dot.kind === 'leaf' || dot.kind === 'stem';
    const glint = special ? Math.max(0, 1 - Math.abs(tmp.y - glintY) / 14) : 0;
    let alpha = tmp.br * (0.3 + dot.j * 0.32) * (dot.kind === 'tail' ? 0.9 : 1) * (dot.kind === 'ear' ? 1.6 : 1);
    let spr = spriteInk;
    if (dot.kind === 'lens') spr = spriteSage;
    if (glint > 0.05) { spr = glint > 0.6 ? spriteCream : spriteSage; alpha += glint * 0.8; }
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(spr, tmp.x - r, tmp.y - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}
requestAnimationFrame(frame);
