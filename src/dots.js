import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

export const TOTAL = 66000;

/* ---------- Helpers ---------- */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}
// Yuzo's leaf sprig sits beside his right-hand ear (as you face him), a little behind it
const isLeaf = (x, y, z) => x > 0.305 && y > 0.5;

/* ---------- Build the 66,000 dots ---------- */
export function buildDots(gltf) {
  gltf.scene.updateMatrixWorld(true);
  let mesh = null;
  gltf.scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
  if (!mesh) throw new Error('No mesh in model');
  const geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geo)).build();

  // Candidates
  const NC = TOTAL * 5;
  const cp = new Float32Array(NC * 3);
  const cn = new Float32Array(NC * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < NC; i++) {
    sampler.sample(p, n);
    n.normalize();
    cp[i * 3] = p.x; cp[i * 3 + 1] = p.y; cp[i * 3 + 2] = p.z;
    cn[i * 3] = n.x; cn[i * 3 + 1] = n.y; cn[i * 3 + 2] = n.z;
  }

  // Final dots, in model units
  const mp = new Float32Array(TOTAL * 3);
  const mn = new Float32Array(TOTAL * 3);
  const part = new Float32Array(TOTAL);
  let count = 0;
  const push = (x, y, z, nx, ny, nz, pt) => {
    const k = count * 3;
    mp[k] = x; mp[k + 1] = y; mp[k + 2] = z;
    mn[k] = nx; mn[k + 1] = ny; mn[k + 2] = nz;
    part[count] = pt;
    count++;
  };

  /* --- Visor (parts 3 and 4) --- */
  const HX0 = -0.32, HY0 = 0.2, HC = 0.01, HW = 64, HH = 25;
  const hm = new Float32Array(HW * HH).fill(-Infinity);
  for (let i = 0; i < NC; i++) {
    const x = cp[i * 3], y = cp[i * 3 + 1], z = cp[i * 3 + 2];
    if (cn[i * 3 + 2] < 0.2 || x < -0.32 || x > 0.32 || y < 0.2 || y > 0.45) continue;
    const ix = Math.min(HW - 1, Math.floor((x - HX0) / HC));
    const iy = Math.min(HH - 1, Math.floor((y - HY0) / HC));
    const k = iy * HW + ix;
    if (z > hm[k]) hm[k] = z;
  }
  const faceH = (x, y) => {
    const ix = Math.floor((x - HX0) / HC), iy = Math.floor((y - HY0) / HC);
    let best = -Infinity;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const jx = ix + dx, jy = iy + dy;
      if (jx < 0 || jy < 0 || jx >= HW || jy >= HH) continue;
      const v = hm[jy * HW + jx];
      if (v > best) best = v;
    }
    return best;
  };

  // Fitted to Yuzo's face: across where his eyes would be, just above the muzzle
  const W = 0.235, CLR = 0.028;
  const topY = x => 0.367 - 0.022 * (x / W) ** 2;
  const lowY = x => 0.271 + 0.032 * Math.exp(-((x / 0.04) ** 2)) + 0.026 * (x / W) ** 4;

  let front = -Infinity;
  for (let x = -0.06; x <= 0.0601; x += 0.01)
    for (let y = 0.28; y <= 0.3401; y += 0.01) front = Math.max(front, faceH(x, y));
  front += CLR;

  let wrap = Infinity;
  for (let x = -W; x <= W + 1e-6; x += 0.01) {
    if (Math.abs(x) < 0.05) continue;
    let need = -Infinity;
    for (let y = lowY(x); y <= topY(x) + 1e-6; y += 0.01) need = Math.max(need, faceH(x, y));
    if (!isFinite(need)) continue;
    wrap = Math.min(wrap, (front - need - 0.7 * CLR) / (x * x));
  }
  if (!isFinite(front) || !(wrap > 0) || !isFinite(wrap)) {
    wrap = 2.4;
    if (!isFinite(front)) front = 0.42;
  }
  const lensZ = x => front - wrap * x * x;
  const jit = () => (Math.random() - 0.5) * 0.003;
  const visorDot = (x, y, z, pt) => {
    const nx = 2 * wrap * x, l = Math.hypot(nx, 1);
    push(x + jit(), y + jit(), z + jit(), nx / l, 0, 1 / l, pt);
  };
  const U = () => -W + Math.random() * 2 * W;

  for (let i = 0; i < 950; i++) {           // top bar
    const x = U();
    const y = topY(x) - Math.random() ** 2 * 0.016;
    visorDot(x, y, lensZ(x) + 0.004, 3);
  }
  for (let i = 0; i < 380; i++) {           // lower edge
    const x = U();
    visorDot(x, lowY(x), lensZ(x) + 0.002, 3);
  }
  for (const s of [-1, 1]) {                // end caps
    const x = s * W;
    for (let i = 0; i < 70; i++) {
      const y = lowY(x) + Math.random() * (topY(x) - lowY(x));
      visorDot(x, y, lensZ(x), 3);
    }
  }
  for (let i = 0; i < 1500; i++) {          // lens
    const x = U();
    const y = lowY(x) + Math.random() * (topY(x) - lowY(x));
    visorDot(x, y, lensZ(x), 4);
  }
  for (const s of [-1, 1]) {                // arms
    const zE = lensZ(W), yE = topY(W) - 0.008;
    for (let i = 0; i < 70; i++) {
      const t = Math.random();
      push(s * (W + 0.03 * t) + jit(), yE + jit(), zE - 0.15 * t + jit(), s, 0, 0, 3);
    }
  }

  /* --- Leaf sprig (part 2) --- */
  const leafIdx = [], bustIdx = [];
  for (let i = 0; i < NC; i++) {
    (isLeaf(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2]) ? leafIdx : bustIdx).push(i);
  }
  const leafKeep = Math.min(Math.floor(leafIdx.length * 0.6), TOTAL - count);
  for (let j = 0; j < leafKeep; j++) {
    const i = leafIdx[j];
    push(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2], cn[i * 3], cn[i * 3 + 1], cn[i * 3 + 2], 2);
  }

  /* --- Bust (part 1), voxel-thinned for even density --- */
  const need = TOTAL - count;
  const V = 0.022, VK = 128;
  const vkey = i => {
    const ix = Math.max(0, Math.min(VK - 1, Math.floor((cp[i * 3] + 1.4) / V)));
    const iy = Math.max(0, Math.min(VK - 1, Math.floor((cp[i * 3 + 1] + 1.4) / V)));
    const iz = Math.max(0, Math.min(VK - 1, Math.floor((cp[i * 3 + 2] + 1.4) / V)));
    return ix + iy * VK + iz * VK * VK;
  };
  const vcount = new Map();
  const keys = new Int32Array(bustIdx.length);
  for (let j = 0; j < bustIdx.length; j++) {
    const k = vkey(bustIdx[j]);
    keys[j] = k;
    vcount.set(k, (vcount.get(k) || 0) + 1);
  }
  const counts = [...vcount.values()];
  const goal = 1.8 * need;
  const sumCap = cap => { let s = 0; for (const c of counts) s += Math.min(c, cap); return s; };
  let lo = 1, hi = Math.max(...counts);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sumCap(mid) >= goal) hi = mid; else lo = mid + 1;
  }
  const cap = lo;
  const used = new Map();
  const pool = [];
  for (let j = 0; j < bustIdx.length; j++) {
    const u = used.get(keys[j]) || 0;
    if (u < cap) { used.set(keys[j], u + 1); pool.push(bustIdx[j]); }
  }
  shuffle(pool);
  for (let j = 0; j < need; j++) {
    const i = pool[j % pool.length];
    push(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2], cn[i * 3], cn[i * 3 + 1], cn[i * 3 + 2], 1);
  }

  /* --- Depth values (aShade) --- */
  const R = 0.03, R2 = R * R, GK = 100, G0 = 1.5;
  const half = NC >> 1;
  const cellOf = (x, y, z) => {
    const ix = Math.max(0, Math.min(GK - 1, Math.floor((x + G0) / R)));
    const iy = Math.max(0, Math.min(GK - 1, Math.floor((y + G0) / R)));
    const iz = Math.max(0, Math.min(GK - 1, Math.floor((z + G0) / R)));
    return [ix, iy, iz];
  };
  const cellStart = new Int32Array(GK * GK * GK + 1);
  const cellIdx = new Int32Array(half);
  const cellKey = new Int32Array(half);
  for (let i = 0; i < half; i++) {
    const [ix, iy, iz] = cellOf(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2]);
    const k = ix + iy * GK + iz * GK * GK;
    cellKey[i] = k;
    cellStart[k + 1]++;
  }
  for (let k = 0; k < GK * GK * GK; k++) cellStart[k + 1] += cellStart[k];
  const fill = cellStart.slice(0, GK * GK * GK);
  for (let i = 0; i < half; i++) cellIdx[fill[cellKey[i]]++] = i;

  const ridgeRaw = new Float32Array(TOTAL);
  const nCount = new Float32Array(TOTAL);
  for (let d = 0; d < TOTAL; d++) {
    const x = mp[d * 3], y = mp[d * 3 + 1], z = mp[d * 3 + 2];
    const [cx, cy, cz] = cellOf(x, y, z);
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (let dz = -1; dz <= 1; dz++) {
      const kz = cz + dz; if (kz < 0 || kz >= GK) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const ky = cy + dy; if (ky < 0 || ky >= GK) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const kx = cx + dx; if (kx < 0 || kx >= GK) continue;
          const k = kx + ky * GK + kz * GK * GK;
          for (let q = cellStart[k], e = cellStart[k + 1]; q < e; q++) {
            const i = cellIdx[q];
            const ox = cp[i * 3] - x, oy = cp[i * 3 + 1] - y, oz = cp[i * 3 + 2] - z;
            if (ox * ox + oy * oy + oz * oz < R2) { sx += ox; sy += oy; sz += oz; c++; }
          }
        }
      }
    }
    nCount[d] = c;
    if (c > 0) {
      ridgeRaw[d] = -((sx / c) * mn[d * 3] + (sy / c) * mn[d * 3 + 1] + (sz / c) * mn[d * 3 + 2]) / R;
    }
  }
  const absSorted = Float32Array.from(ridgeRaw, Math.abs).sort();
  const p90 = absSorted[Math.floor(absSorted.length * 0.9)] || 1;
  const median = Float32Array.from(nCount).sort()[TOTAL >> 1] || 1;
  const shade = new Float32Array(TOTAL * 2);
  for (let d = 0; d < TOTAL; d++) {
    shade[d * 2] = Math.max(-1, Math.min(1, ridgeRaw[d] / p90));
    shade[d * 2 + 1] = Math.max(0, Math.min(1, 1 - nCount[d] / (0.55 * median)));
  }

  /* --- Place in world space --- */
  const wp = new Float32Array(TOTAL * 3);
  const rand = new Float32Array(TOTAL);
  let minX = Infinity, maxX = -Infinity;
  for (let d = 0; d < TOTAL; d++) {
    wp[d * 3] = mp[d * 3] * 2.8;
    wp[d * 3 + 1] = mp[d * 3 + 1] * 2.8 + 0.2;    // ear tips near the top, paws in view
    wp[d * 3 + 2] = mp[d * 3 + 2] * 2.8;
    rand[d] = Math.random();
    if (part[d] >= 2) { minX = Math.min(minX, wp[d * 3]); maxX = Math.max(maxX, wp[d * 3]); }
  }
  geo.dispose();
  return { wp, mn, rand, shade, part, minX, maxX, count };
}
