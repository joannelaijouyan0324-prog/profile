"""Build Yuzo in 3D from his photo and write assets/dots.bin and assets/proxy.bin.

Usage: python3 tools/build_dots.py path/to/photo.png [assets/dots.bin]
Needs: numpy, opencv-python, scipy, scikit-image.

His real outline is cut from the sitting, front-facing photo (652 x 1156 px) and
inflated into a round, chubby body: every part swells in proportion to how wide
it is, the back is deeper than the front, his face sits forward and his ears stay
thin. Seen from the front he matches the photo exactly; turned, he has real sides
and a back. The photo's light and dark are painted onto the side facing the camera.

dots.bin (little endian):
  uint32 N | int16 pos*1000 (N*3) | int8 normal*127 (N*3) | int8 ridge*127 | uint8 thin*255
  | uint8 tone*200 | uint8 head*255 | uint8 part (1 body, 2 head, 3 tail)
proxy.bin: a coarse copy of his body, 5 px inside the dots, drawn invisibly so
his near side hides the dots behind it.
  uint32 nv | uint32 nf | int16 vert*1000 (nv*3) | uint8 head*255 (nv) | uint16 index (nf*3)
"""
import sys, struct
import numpy as np, cv2
from scipy import ndimage
from skimage import measure

N = 66000
HEIGHT = 3.7              # world units, ear tips to paws
BACK_DEPTH = 1.35         # how much deeper his back is than his front (he is chubby)
rng = np.random.default_rng(7)

# ---- Traced for this photo (pixels) ----
BODY = [(215,597),(270,628),(330,622),(365,628),(412,598),(418,660),(420,720),(470,730),(530,760),(570,820),
        (582,900),(575,980),(545,1030),(500,1060),(500,1080),(440,1080),(380,1078),(320,1050),(262,1062),
        (200,1056),(192,1030),(225,1000),(242,975),(244,915),(215,905),(210,840),(210,760),(208,700),(212,650)]
TAIL = [(143,935),(160,905),(195,897),(230,905),(246,930),(246,985),(228,1008),(195,1010),(165,995),(147,968)]
FACE = (312, 705)
HEAD_R = 112
NECK = (318, 815)

im = cv2.imread(sys.argv[1]); H, W = im.shape[:2]
gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r))

# ---------- Outline from the photo ----------
m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.array(BODY, np.int32)], 1)
tailM = np.zeros((H, W), np.uint8); cv2.fillPoly(tailM, [np.array(TAIL, np.int32)], 1)
tailM &= (cv2.GaussianBlur(gray, (0, 0), 3) < 150).astype(np.uint8)
tailM = cv2.morphologyEx(tailM, cv2.MORPH_CLOSE, k(9))
gc = np.full((H, W), cv2.GC_BGD, np.uint8)
gc[cv2.dilate(m, k(31)) > 0] = cv2.GC_PR_BGD; gc[m > 0] = cv2.GC_PR_FGD; gc[cv2.erode(m, k(41)) > 0] = cv2.GC_FGD
cv2.grabCut(im, gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_MASK)
body = (((gc == 1) | (gc == 3)).astype(np.uint8)) & cv2.dilate(m, k(13)) & (1 - tailM)
mask = body | tailM
n, lab, st, _ = cv2.connectedComponentsWithStats(mask); mask = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k(11)); mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k(7))
mask[1078:] = 0
ff = mask.copy(); cv2.floodFill(ff, np.zeros((H + 2, W + 2), np.uint8), (0, 0), 1); mask = mask | (1 - ff)

# ---------- Inflate the outline into a round, chubby body ----------
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
dist = ndimage.distance_transform_edt(mask).astype(np.float32)
rloc = cv2.GaussianBlur(ndimage.grey_dilation(dist, size=(61, 61)), (0, 0), 6)
rloc = np.maximum(rloc, dist)
infl = np.sqrt(np.clip(dist * (2 * rloc - dist), 0, None))           # round cross-sections
dface = np.hypot(xx - FACE[0], (yy - FACE[1]) * 1.1)
hw = np.clip((HEAD_R + 30 - dface) / 50.0, 0, 1); hw = hw * hw * (3 - 2 * hw)
ears = ((yy < 665) & (dface > 92)).astype(np.float32)
earf = 1 - 0.65 * cv2.GaussianBlur(ears, (0, 0), 6)                    # ears stay thin
istail = cv2.GaussianBlur(tailM.astype(np.float32), (0, 0), 4)
front = infl * earf * (1 + 0.12 * hw) + 34 * hw * earf                 # face sits forward
back = -infl * earf * (BACK_DEPTH * (1 - istail) + 1.0 * istail) + 20 * hw
muzzle = 26 * np.clip(1 - np.hypot((xx - 312) / 48, (yy - 752) / 32), 0, 1) ** 1.5
front = front + muzzle
front[mask == 0] = 0; back[mask == 0] = 0

# ---------- Voxel solid -> smooth signed distance ----------
st = 3
x0, x1, y0, y1 = 100, 620, 570, 1100
zmin = float(np.floor(back.min() - 30)); zmax = float(np.ceil(front.max() + 30))
xs = np.arange(x0, x1, st); ys = np.arange(y0, y1, st); zs = np.arange(zmin, zmax, st)
fr = front[np.ix_(ys, xs)].T[:, :, None]; bk = back[np.ix_(ys, xs)].T[:, :, None]; mk = mask[np.ix_(ys, xs)].T[:, :, None] > 0
inside = mk & (zs[None, None, :] < fr) & (zs[None, None, :] > bk)
sd = (ndimage.distance_transform_edt(~inside) - ndimage.distance_transform_edt(inside)) * st
sd = ndimage.gaussian_filter(sd.astype(np.float32), 1.2)
def sample(grid, P):
    c = [(P[:, 0] - x0) / st, (P[:, 1] - y0) / st, (P[:, 2] - zmin) / st]
    return ndimage.map_coordinates(grid, c, order=1, mode='nearest')
gxg, gyg, gzg = np.gradient(sd)
lapg = ndimage.laplace(ndimage.gaussian_filter(sd, 2.0))

V, F, _, _ = measure.marching_cubes(sd, 0, spacing=(st, st, st)); V += np.array([x0, y0, zmin])

# ---------- Photo tone ----------
clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(10, 10))
lumC = cv2.GaussianBlur(clahe.apply(gray).astype(np.float32), (0, 0), 1.2)
lum = cv2.GaussianBlur(gray.astype(np.float32), (0, 0), 1.2)
hp = lum - cv2.GaussianBlur(lum, (0, 0), 6)
refC = np.percentile(lumC[mask > 0], 85)
toneMap = np.clip(lumC / refC, 0, 1.27)

# ---------- Sample the surface (area-weighted, stippled by tone, a bit denser on his face) ----------
a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
area = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
M = N * 4
fi = rng.choice(len(F), size=M, p=area / area.sum())
u, v = rng.random(M), rng.random(M); flip = u + v > 1; u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
P = a[fi] + (b[fi] - a[fi]) * u[:, None] + (c[fi] - a[fi]) * v[:, None]
Nrm = np.stack([sample(gxg, P), sample(gyg, P), sample(gzg, P)], 1)
Nrm /= np.maximum(np.linalg.norm(Nrm, axis=1, keepdims=True), 1e-6)
lap = sample(lapg, P)
ix = np.clip(P[:, 0].round().astype(int), 0, W - 1); iy = np.clip(P[:, 1].round().astype(int), 0, H - 1)
visible = (P[:, 2] >= front[iy, ix] - 10) & (Nrm[:, 2] > 0.05)
isTail = tailM[iy, ix] > 0
blend = np.where(visible, np.clip((Nrm[:, 2] - 0.05) / 0.3, 0, 1), 0)
fur = 0.95 + rng.random(M) * 0.1
tone = toneMap[iy, ix] * blend + np.where(isTail, 0.32, fur) * (1 - blend)
headw = hw[iy, ix] * (P[:, 2] > -40)
keep_w = (0.14 + np.clip(tone, 0, 1) ** 2.5) * (1 + 0.8 * headw * blend)
sel = rng.choice(M, size=N, replace=False, p=keep_w / keep_w.sum())
P, Nrm, tone, lap, visible, isTail, ix, iy = P[sel], Nrm[sel], tone[sel], lap[sel], visible[sel], isTail[sel], ix[sel], iy[sel]

fuzz = np.abs(rng.normal(0, 1.6, N)) + (rng.random(N) < 0.06) * rng.random(N) * 9
P = P + Nrm * fuzz[:, None]
thin = np.clip(fuzz / 7.0, 0, 1)
ridge = np.clip(lap / (np.percentile(np.abs(lap), 90) + 1e-6), -1, 1) * 0.4 \
      + np.where(visible, np.clip(hp[iy, ix] / 25.0, -1, 1), rng.normal(0, 0.45, N)) * 0.6
ridge = np.clip(ridge / (np.percentile(np.abs(ridge), 90) + 1e-6), -1, 1)

HC = np.array([FACE[0], FACE[1], 40.0])
dh = np.linalg.norm((P - HC) * np.array([1, 1.1, 0.8]), axis=1)
head = np.clip((HEAD_R + 30 - dh) / 50.0, 0, 1); head = head * head * (3 - 2 * head)
part = np.ones(N, np.uint8); part[head > 0.5] = 2; part[isTail] = 3

# ---------- World space ----------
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

# ---------- Occluder ----------
sd2 = sd[::2, ::2, ::2]
Vp, Fp, _, _ = measure.marching_cubes(sd2, -5.0, spacing=(st * 2,) * 3); Vp += np.array([x0, y0, zmin])
dhp = np.linalg.norm((Vp - HC) * np.array([1, 1.1, 0.8]), axis=1)
hpw = np.clip((HEAD_R + 30 - dhp) / 50.0, 0, 1); hpw = hpw * hpw * (3 - 2 * hpw)
assert len(Vp) < 65536
with open(out.replace('dots.bin', 'proxy.bin'), 'wb') as f:
    f.write(struct.pack('<II', len(Vp), len(Fp)))
    f.write((toW(Vp) * 1000).round().astype('<i2').tobytes())
    f.write((hpw * 255).round().astype('u1').tobytes())
    f.write(Fp.astype('<u2').tobytes())

nk = toW(np.array([NECK[0], NECK[1], 0.0])); bp = toW(np.array([cx, cy + 100, cz]))
print('dots', N, 'parts', np.bincount(part)[1:], 'x', Pw[:,0].min().round(2), Pw[:,0].max().round(2),
      'y', Pw[:,1].min().round(2), Pw[:,1].max().round(2), 'z', Pw[:,2].min().round(2), Pw[:,2].max().round(2),
      'neck', nk.round(3), 'bodyPivot', bp.round(3), 'proxy', len(Vp), len(Fp))
