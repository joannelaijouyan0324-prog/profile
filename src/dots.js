// Reads assets/dots.bin, made from Yuzo's photo by tools/build_dots.py.
// Layout: uint32 N | int16 pos*1000 (N*3) | int8 normal*127 (N*3) | int8 ridge*127 | uint8 thin*255
//         | uint8 tone*200 | uint8 head*255 | uint8 part   (part: 1 body, 2 head, 3 tail)
export function parseDots(buf) {
  const N = new DataView(buf).getUint32(0, true);
  let o = 4;
  const pos16 = new Int16Array(buf, o, N * 3); o += N * 6;
  const nrm8 = new Int8Array(buf, o, N * 3); o += N * 3;
  const ridge8 = new Int8Array(buf, o, N); o += N;
  const thin8 = new Uint8Array(buf, o, N); o += N;
  const tone8 = new Uint8Array(buf, o, N); o += N;
  const head8 = new Uint8Array(buf, o, N); o += N;
  const part8 = new Uint8Array(buf, o, N);

  const wp = new Float32Array(N * 3), mn = new Float32Array(N * 3);
  const shade = new Float32Array(N * 2), tone = new Float32Array(N), head = new Float32Array(N);
  const part = new Float32Array(N), rand = new Float32Array(N);
  let minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < N; i++) {
    const k = i * 3;
    wp[k] = pos16[k] / 1000; wp[k + 1] = pos16[k + 1] / 1000; wp[k + 2] = pos16[k + 2] / 1000;
    const nx = nrm8[k] / 127, ny = nrm8[k + 1] / 127, nz = nrm8[k + 2] / 127;
    const l = Math.hypot(nx, ny, nz) || 1;
    mn[k] = nx / l; mn[k + 1] = ny / l; mn[k + 2] = nz / l;
    shade[i * 2] = ridge8[i] / 127;
    shade[i * 2 + 1] = thin8[i] / 255;
    tone[i] = tone8[i] / 200;
    head[i] = head8[i] / 255;
    part[i] = part8[i];
    rand[i] = Math.random();
    if (part8[i] === 2) { minX = Math.min(minX, wp[k]); maxX = Math.max(maxX, wp[k]); }
  }
  return { count: N, wp, mn, shade, tone, head, part, rand, minX, maxX };
}

// Reads assets/proxy.bin: a coarse copy of his body, shrunk just inside the dots.
// Layout: uint32 nv | uint32 nf | int16 vert*1000 (nv*3) | uint8 head*255 (nv) | uint16 index (nf*3)
export function parseProxy(buf) {
  const dv = new DataView(buf);
  const nv = dv.getUint32(0, true), nf = dv.getUint32(4, true);
  let o = 8;
  const v16 = new Int16Array(buf, o, nv * 3); o += nv * 6;
  const h8 = new Uint8Array(buf, o, nv); o += nv;
  const idx = new Uint16Array(buf.slice(o, o + nf * 6));
  const pos = new Float32Array(nv * 3), head = new Float32Array(nv);
  for (let i = 0; i < nv * 3; i++) pos[i] = v16[i] / 1000;
  for (let i = 0; i < nv; i++) head[i] = h8[i] / 255;
  return { pos, head, index: idx };
}
