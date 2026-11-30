"""Sculpt Yuzo in 3D and write assets/dots.bin (66,000 dots).

Usage: python3 tools/build_dots.py path/to/photo.png [assets/dots.bin]
Needs: numpy, opencv-python, scipy, scikit-image.

He is built from smooth rounded shapes (head, muzzle, cheeks, ears, chest, body,
legs, paws, tail) matched to the sitting, front-facing photo (652 x 1156 px), so
he has real sides and a back. The photo's light and dark are painted onto the
parts that face the camera; the rest is his white fur, and his tail is grey.

It also writes assets/proxy.bin: a coarse copy of his body, shrunk 5 px inside the
dots, that the page draws invisibly so his near side hides the dots behind it.
  uint32 nv | uint32 nf | int16 vert*1000 (nv*3) | uint8 head*255 (nv) | uint16 index (nf*3)

dots.bin layout (little endian):
  uint32  N
  int16   N*3   position * 1000 (world units)
  int8    N*3   normal * 127
  int8    N     ridge * 127      (-1..1, fur that stands proud)
  uint8   N     thin * 255       (0..1, loose fur, ear and tail tips)
  uint8   N     tone * 200       (0..~1.27, brightness: eyes, nose, tail)
  uint8   N     head * 255       (0..1, how much the dot turns with the head)
  uint8   N     part             (1 body, 2 head, 3 tail)
"""
import sys, struct
import numpy as np, cv2
from skimage import measure

N = 66000
HEIGHT = 3.7                 # world units, ear tips to paws
rng = np.random.default_rng(7)
HEAD_C = np.array([312, 705, 40.0])
NECK = np.array([318, 815, 10.0])

# ---------- Shapes (photo pixels; x right, y down, z toward the camera) ----------
def ell(P, c, r):
    q = (P - np.array(c)) / np.array(r); k0 = np.linalg.norm(q, axis=-1); k1 = np.linalg.norm(q / np.array(r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def cap(P, a, b, ra, rb):
    a = np.array(a, float); b = np.array(b, float); ba = b - a; pa = P - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)[..., None]
    return np.linalg.norm(pa - ba * h, axis=-1) - (ra + (rb - ra) * h[..., 0])
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def ear(P, base, tip, r):
    Q = P.copy(); Q[..., 2] = base[2] + (P[..., 2] - base[2]) * 2.2
    return cap(Q, base, tip, r, 4) / 1.6
TAIL = [(300,1000,-150),(240,985,-90),(185,960,-20),(155,940,40),(160,985,85),(195,1005,110)]
def tail_sdf(P):
    t = None
    for a, b in zip(TAIL[:-1], TAIL[1:]):
        c = cap(P, a, b, 30, 28); t = c if t is None else smin(t, c, 12)
    return t
def sdf(P):
    d = ell(P, HEAD_C, (100, 90, 82))                               # head
    d = smin(d, ell(P, (312,752,108), (40,26,26)), 14)              # muzzle
    d = smin(d, ell(P, (262,742,92), (38,34,30)), 14)               # cheeks
    d = smin(d, ell(P, (362,742,92), (38,34,30)), 14)
    d = smin(d, ear(P, (252,652,30), (222,600,20), 30), 10)         # ears
    d = smin(d, ear(P, (372,652,30), (410,601,20), 30), 10)
    d = smin(d, ell(P, (305,880,40), (100,135,92)), 40)             # chest
    d = smin(d, ell(P, (440,905,-45), (138,148,118)), 50)           # body
    d = smin(d, ell(P, (470,1000,-20), (105,80,110)), 40)           # hind leg
    d = smin(d, cap(P, (265,900,70), (245,1030,80), 32, 30), 25)    # front legs
    d = smin(d, cap(P, (350,915,70), (345,1035,82), 32, 30), 25)
    d = smin(d, ell(P, (232,1048,100), (40,22,42)), 16)             # paws
    d = smin(d, ell(P, (338,1050,102), (38,22,40)), 16)
    d = smin(d, ell(P, (410,1058,70), (36,20,36)), 16)
    d = smin(d, ell(P, (470,1052,55), (36,22,36)), 16)
    return smin(d, tail_sdf(P), 10)

# ---------- Mesh ----------
st = 3
xs = np.arange(100, 620, st); ys = np.arange(570, 1100, st); zs = np.arange(-260, 220, st)
G = np.stack(np.meshgrid(xs, ys, zs, indexing='ij'), -1).astype(np.float32)
D = np.concatenate([sdf(G[i:i + 20]) for i in range(0, len(xs), 20)], 0)
V, F, _, _ = measure.marching_cubes(D, 0, spacing=(st, st, st)); V += np.array([xs[0], ys[0], zs[0]])

# ---------- Photo tone, seen from the front ----------
im = cv2.imread(sys.argv[1]); H, W = im.shape[:2]
gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(10, 10))
lumC = cv2.GaussianBlur(clahe.apply(gray).astype(np.float32), (0, 0), 1.2)
lum = cv2.GaussianBlur(gray.astype(np.float32), (0, 0), 1.2)
hp = lum - cv2.GaussianBlur(lum, (0, 0), 6)
inside = np.zeros((H, W), np.uint8)
for tri in F: cv2.fillConvexPoly(inside, V[tri][:, :2].round().astype(np.int32), 1)
refC = np.percentile(lumC[inside > 0], 85)
toneMap = np.clip(lumC / refC, 0, 1.27)
zbuf = np.full((H, W), -1e9, np.float32)                 # front depth, for visibility
for tri in F:
    p = V[tri]; x0, y0 = np.floor(p[:, :2].min(0)).astype(int); x1, y1 = np.ceil(p[:, :2].max(0)).astype(int)
    zbuf[max(y0,0):y1 + 1, max(x0,0):x1 + 1] = np.maximum(zbuf[max(y0,0):y1 + 1, max(x0,0):x1 + 1], p[:, 2].max())

# ---------- Sample the surface (area-weighted, then stippled by tone) ----------
a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
area = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
M = N * 4
fi = rng.choice(len(F), size=M, p=area / area.sum())
u, v = rng.random(M), rng.random(M); flip = u + v > 1; u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
P = a[fi] + (b[fi] - a[fi]) * u[:, None] + (c[fi] - a[fi]) * v[:, None]

e = 1.0
def grad(P):
    g = np.stack([sdf(P + np.array(o)) - sdf(P - np.array(o)) for o in ([e,0,0],[0,e,0],[0,0,e])], -1)
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-6)
Nrm = grad(P)
lap = sum(sdf(P + np.array(o)) + sdf(P - np.array(o)) for o in ([4,0,0],[0,4,0],[0,0,4])) / 16.0  # ~curvature

ix = np.clip(P[:, 0].round().astype(int), 0, W - 1); iy = np.clip(P[:, 1].round().astype(int), 0, H - 1)
visible = (P[:, 2] >= zbuf[iy, ix] - 8) & (Nrm[:, 2] > 0.05)
isTail = tail_sdf(P) < 3
facing = np.clip(Nrm[:, 2], 0, 1)
fur = 0.95 + rng.random(M) * 0.1
photo = toneMap[iy, ix]
blend = np.where(visible, np.clip((facing - 0.05) / 0.35, 0, 1), 0)
tone = photo * blend + np.where(isTail, 0.32, fur) * (1 - blend)
keep_w = 0.14 + np.clip(tone, 0, 1) ** 2.5
sel = rng.choice(M, size=N, replace=False, p=keep_w / keep_w.sum())
P, Nrm, tone, lap, visible, isTail = P[sel], Nrm[sel], tone[sel], lap[sel], visible[sel], isTail[sel]
ix, iy = ix[sel], iy[sel]

# loose fur: most dots sit on the skin, some float a little proud
fuzz = np.abs(rng.normal(0, 1.6, N)) + (rng.random(N) < 0.06) * rng.random(N) * 9
P = P + Nrm * fuzz[:, None]
thin = np.clip(fuzz / 7.0, 0, 1)
ridge = np.clip(lap / (np.percentile(np.abs(lap), 90) + 1e-6), -1, 1) * 0.4 \
      + np.where(visible, np.clip(hp[iy, ix] / 25.0, -1, 1), rng.normal(0, 0.45, N)) * 0.6
ridge = np.clip(ridge / (np.percentile(np.abs(ridge), 90) + 1e-6), -1, 1)

dh = np.linalg.norm((P - HEAD_C) * np.array([1, 1.1, 1]), axis=1)
head = np.clip((140 - dh) / 50.0, 0, 1); head = head * head * (3 - 2 * head)
part = np.ones(N, np.uint8); part[head > 0.5] = 2; part[isTail] = 3

# ---------- World space: ear tips to paws = HEIGHT, centred on (0, -0.15, 0) ----------
S = HEIGHT / (V[:, 1].max() - V[:, 1].min())
cx, cy, cz = (V[:, 0].max() + V[:, 0].min()) / 2, (V[:, 1].max() + V[:, 1].min()) / 2, (V[:, 2].max() + V[:, 2].min()) / 2
toW = lambda Q: np.stack([(Q[..., 0] - cx) * S, -(Q[..., 1] - cy) * S - 0.15, (Q[..., 2] - cz) * S], -1)
Pw = toW(P); Nw = Nrm * np.array([1, -1, 1])

out = sys.argv[2] if len(sys.argv) > 2 else 'assets/dots.bin'
with open(out, 'wb') as f:
    f.write(struct.pack('<I', N))
    f.write((Pw * 1000).round().astype('<i2').tobytes())
    f.write((Nw * 127).round().astype('i1').tobytes())
    f.write((ridge * 127).round().astype('i1').tobytes())
    f.write((thin * 255).round().astype('u1').tobytes())
    f.write((np.clip(tone, 0, 1.27) * 200).round().astype('u1').tobytes())
    f.write((head * 255).round().astype('u1').tobytes())
    f.write(part.astype('u1').tobytes())

# ---------- Occluder: coarse body shrunk 5 px inside the dots ----------
sc = 7
xs2 = np.arange(100, 620, sc); ys2 = np.arange(570, 1100, sc); zs2 = np.arange(-260, 220, sc)
G2 = np.stack(np.meshgrid(xs2, ys2, zs2, indexing='ij'), -1).astype(np.float32)
Vp, Fp, _, _ = measure.marching_cubes(sdf(G2), -5.0, spacing=(sc, sc, sc)); Vp += np.array([xs2[0], ys2[0], zs2[0]])
dhp = np.linalg.norm((Vp - HEAD_C) * np.array([1, 1.1, 1]), axis=1)
hp_ = np.clip((140 - dhp) / 50.0, 0, 1); hp_ = hp_ * hp_ * (3 - 2 * hp_)
proxy_out = out.replace('dots.bin', 'proxy.bin')
with open(proxy_out, 'wb') as f:
    f.write(struct.pack('<II', len(Vp), len(Fp)))
    f.write((toW(Vp) * 1000).round().astype('<i2').tobytes())
    f.write((hp_ * 255).round().astype('u1').tobytes())
    f.write(Fp[:, ::-1].astype('<u2').tobytes())   # wind toward the camera
print('proxy verts', len(Vp), 'faces', len(Fp))

nk = toW(NECK); bc = toW(np.array([cx, cy + 100, -40.0]))
print('dots', N, 'parts', np.bincount(part)[1:], 'x', Pw[:,0].min().round(2), Pw[:,0].max().round(2),
      'y', Pw[:,1].min().round(2), Pw[:,1].max().round(2), 'z', Pw[:,2].min().round(2), Pw[:,2].max().round(2),
      'neck', nk.round(3), 'bodyPivot', bc.round(3))
