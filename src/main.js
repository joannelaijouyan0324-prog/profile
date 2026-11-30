import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildDots, TOTAL } from './dots.js';
import { bustVert, bustFrag, lightVert, lightFrag, dustVert, dustFrag } from './shaders.js';

const GLB_URL = 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261115_071021_742152ba-5554-4270-9dc5-286bcff36a1a.glb';
const RING_DOTS = 96;
const RING_R = 92;
const TAN15 = Math.tan(Math.PI / 12);
const TARGET = new THREE.Vector3(0, -0.15, 0);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

THREE.ColorManagement.enabled = false; // keep the spec's sRGB hex values literal

const page = document.querySelector('.page');
const stage = document.querySelector('.stage');
const loaderEl = document.querySelector('.loader');
const ringEl = document.querySelector('.loader__ring');
const countEl = document.querySelector('.loader__count');
const labelEl = document.querySelector('.loader__label');

/* ---------- Loader ring ---------- */
const SVGNS = 'http://www.w3.org/2000/svg';
const ringCircles = [];
for (let i = 0; i < RING_DOTS; i++) {
  const a = (i / RING_DOTS) * Math.PI * 2 - Math.PI / 2;
  const c = document.createElementNS(SVGNS, 'circle');
  c.setAttribute('cx', (RING_R * Math.cos(a)).toFixed(2));
  c.setAttribute('cy', (RING_R * Math.sin(a)).toFixed(2));
  c.setAttribute('r', '1.6');
  ringEl.appendChild(c);
  ringCircles.push(c);
}
function setProgress(p) {
  p = Math.max(0, Math.min(1, p));
  const pct = Math.round(p * 100);
  countEl.textContent = String(pct).padStart(3, '0');
  loaderEl.setAttribute('aria-valuenow', String(pct));
  for (let i = 0; i < RING_DOTS; i++) {
    const on = i / RING_DOTS < p;
    if (on !== ringCircles[i].hasAttribute('data-on')) {
      ringCircles[i].toggleAttribute('data-on', on);
      ringCircles[i].setAttribute('r', on ? '2.2' : '1.6');
    }
  }
}

/* ---------- Download with true progress ---------- */
async function download(url) {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const len = Number(res.headers.get('Content-Length')) || 0;
  if (!res.body || !res.body.getReader) {
    const buf = await res.arrayBuffer();
    setProgress(0.99);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    const p = len ? received / len : Math.min(0.95, received / 1.5e6);
    setProgress(Math.min(0.99, p));
  }
  const out = new Uint8Array(received);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out.buffer;
}

/* ---------- Scene ---------- */
const hexV = h => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);
const dpr = Math.min(window.devicePixelRatio || 1, 2);

let renderer, scene, camera, bust, light, dust, bustU, lightU, dustU, glintMin = 0, glintMax = 0;

function initScene(d) {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x0f110d, 1);
  stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  const common = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  // Bust
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.wp, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.mn, 3));
  g.setAttribute('aRand', new THREE.BufferAttribute(d.rand, 1));
  g.setAttribute('aShade', new THREE.BufferAttribute(d.shade, 2));
  g.setAttribute('aPart', new THREE.BufferAttribute(d.part, 1));
  bustU = {
    uTime: { value: 0 }, uAssemble: { value: reduced ? 1 : 0 }, uSize: { value: 26 * dpr },
    uGlint: { value: -9 }, uShine: { value: 99 }, uHead: { value: new THREE.Vector2() },
    uLight: { value: new THREE.Vector3(-1.4, 1.2, 1.6) },
    uRingCenter: { value: TARGET.clone() }, uRingRadius: { value: 1 },
    uInk: { value: hexV(0xc9d4b8) }, uBlue: { value: hexV(0x7fa8a3) }, uCream: { value: hexV(0xf0e5c8) },
  };
  bust = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: bustU, vertexShader: bustVert, fragmentShader: bustFrag, ...common }));
  bust.frustumCulled = false;
  scene.add(bust);
  glintMin = d.minX - 0.15; glintMax = d.maxX + 0.15;

  // Light
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 3));
  lightU = { uOn: { value: reduced ? 1 : 0 }, uDpr: { value: dpr } };
  light = new THREE.Points(lg, new THREE.ShaderMaterial({ uniforms: lightU, vertexShader: lightVert, fragmentShader: lightFrag, ...common }));
  light.frustumCulled = false;
  light.position.copy(bustU.uLight.value);
  scene.add(light);

  // Dust
  const N = 900;
  const dp = new Float32Array(N * 3), dr = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    dp[i * 3] = -9 + Math.random() * 18;
    dp[i * 3 + 1] = -6 + Math.random() * 12;
    dp[i * 3 + 2] = -6 + Math.random() * 8;
    dr[i] = Math.random();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dg.setAttribute('aRand', new THREE.BufferAttribute(dr, 1));
  dustU = { uTime: { value: 0 }, uDpr: { value: dpr }, uOn: { value: reduced ? 1 : 0 }, uInk: { value: hexV(0xc9d4b8) } };
  dust = new THREE.Points(dg, new THREE.ShaderMaterial({ uniforms: dustU, vertexShader: dustVert, fragmentShader: dustFrag, ...common }));
  dust.frustumCulled = false;
  scene.add(dust);

  resize();
  window.addEventListener('resize', resize);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const aspect = w / h;
  const dist = Math.max(2.35 / TAN15, 1.7 / (TAN15 * aspect));
  camera.aspect = aspect;
  camera.position.set(0, -0.15, dist);
  camera.lookAt(TARGET);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  const px = (2 * dist * TAN15) / h;
  bustU.uRingRadius.value = RING_R * px;
  bustU.uRingCenter.value.copy(TARGET);
}

/* ---------- Pointer ---------- */
const ndc = new THREE.Vector2();
const ray = new THREE.Raycaster();
let pointerActive = false, pointerType = 'mouse', lastTouch = 0;
function onPointer(e) {
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  pointerActive = true;
  pointerType = e.pointerType;
  if (e.pointerType !== 'mouse') lastTouch = performance.now();
}
window.addEventListener('pointermove', onPointer);
window.addEventListener('pointerdown', onPointer);
document.documentElement.addEventListener('pointerleave', () => { pointerActive = false; });
window.addEventListener('blur', () => { pointerActive = false; });

/* ---------- Loop ---------- */
const lightPos = new THREE.Vector3(-1.4, 1.2, 1.6);
const lightTarget = new THREE.Vector3();
const head = new THREE.Vector2();
const headTarget = new THREE.Vector2();
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
let t0 = 0, last = 0, ready = false;

let heroVisible = true;
new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; }).observe(page);

function frame(now) {
  requestAnimationFrame(frame);
  if (!heroVisible) { last = now; return; }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = (now - t0) / 1000;

  const assemble = reduced ? 1 : Math.min(1, t / 2.6);
  bustU.uAssemble.value = assemble;
  bustU.uTime.value = reduced ? 0 : t;
  dustU.uTime.value = reduced ? 0 : t;

  if (!ready && assemble > 0.55) { ready = true; page.dataset.phase = 'ready'; }

  if (!reduced) {
    lightU.uOn.value += (Math.min(1, 1.6 * assemble) - lightU.uOn.value) * ease(dt, 4);
    dustU.uOn.value += (1 - dustU.uOn.value) * ease(dt, 0.8);

    // Shine: once, 2.34 s → 4.54 s
    if (t >= 2.34 && t <= 4.54) {
      const s = (t - 2.34) / 2.2;
      bustU.uShine.value = 2.8 - (1 - (1 - s) * (1 - s)) * 7.4;
    } else bustU.uShine.value = 99;

    // Glint: from 4.6 s, every 4.2 s, lasting 0.9 s
    if (t >= 4.6) {
      const ph = (t - 4.6) % 4.2;
      bustU.uGlint.value = ph < 0.9 ? glintMin + (glintMax - glintMin) * (ph / 0.9) : -9;
    } else bustU.uGlint.value = -9;
  }

  // Pointer or idle orbit
  const touchStale = pointerType !== 'mouse' && now - lastTouch > 1500;
  const usePointer = pointerActive && !touchStale;
  let headRate;
  if (usePointer) {
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, dir = ray.ray.direction;
    const k = (2.6 - o.z) / dir.z;
    lightTarget.set(o.x + dir.x * k, o.y + dir.y * k, 2.6);
    headTarget.set(0.5 * ndc.x, 0.18 * ndc.y);
    headRate = 3;
  } else {
    const tt = reduced ? 0 : t;
    lightTarget.set(1.9 * Math.sin(0.45 * tt), 0.5 + 0.8 * Math.cos(0.33 * tt), 2.6);
    headTarget.set(0.35 * Math.sin(0.45 * tt), 0.12 * Math.cos(0.33 * tt));
    headRate = 1.5;
  }
  if (reduced) {
    lightPos.copy(lightTarget);
    head.set(0, 0);
  } else {
    lightPos.lerp(lightTarget, ease(dt, 5));
    head.lerp(headTarget, ease(dt, headRate));
  }
  bustU.uLight.value.copy(lightPos);
  light.position.copy(lightPos);
  bustU.uHead.value.set(head.x, -head.y);

  renderer.render(scene, camera);
}

/* ---------- Boot ---------- */
(async () => {
  try {
    setProgress(0);
    const buf = await download(GLB_URL);
    const gltf = await new GLTFLoader().parseAsync(buf, '');
    const dots = buildDots(gltf);
    setProgress(1);
    if (!reduced) await new Promise(r => setTimeout(r, 380));
    initScene(dots);
    t0 = last = performance.now();
    requestAnimationFrame(frame);
  } catch (err) {
    console.warn(err);
    countEl.textContent = 'Could not load';
    labelEl.textContent = 'Refresh to try again';
  }
})();
