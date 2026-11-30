"""Turn a photo of Yuzo into assets/dots.bin (66,000 dots).

Usage: python3 tools/build_dots.py path/to/photo.png [assets/dots.bin]
Needs: numpy, opencv-python, scipy.

The outline and face positions below are traced for the sitting, front-facing
photo (652 x 1156 px). A different photo needs a new outline.

Binary layout (little endian):
  uint32  N
  int16   N*3   position * 1000 (world units)
  int8    N*3   normal * 127
  int8    N     ridge * 127      (-1..1, fur that stands proud)
  uint8   N     thin * 255       (0..1, loose edges, ear and tail tips)
  uint8   N     tone * 200       (0..~1.27, photo brightness: eyes, nose, tail)
  uint8   N     head * 255       (0..1, how much the dot turns with the head)
  uint8   N     part             (1 body, 2 head, 3 tail)
"""
import sys, struct
import numpy as np, cv2
from scipy import ndimage

N = 66000
HEIGHT = 3.7            # world units from ear tips to paws
rng = np.random.default_rng(7)

# ---- Traced for this photo (pixels) ----
BODY = [(215,597),(270,628),(330,622),(365,628),(412,598),(418,660),(420,720),(470,730),(530,760),(570,820),
        (582,900),(575,980),(545,1030),(500,1060),(500,1080),(440,1080),(380,1078),(320,1050),(262,1062),
        (200,1056),(192,1030),(225,1000),(242,975),(244,915),(215,905),(210,840),(210,760),(208,700),(212,650)]
TAIL = [(143,935),(160,905),(195,897),(230,905),(246,930),(246,985),(228,1008),(195,1010),(165,995),(147,968)]
FACE = (312, 705)       # centre of the face
HEAD_R = 112            # head radius
NECK = (318, 815)       # pivot for the head turn

im = cv2.imread(sys.argv[1])
H, W = im.shape[:2]
k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r))

# ---- Outline: traced polygon refined by GrabCut in a narrow band; tail kept as traced ----
m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.array(BODY, np.int32)], 1)
tailM = np.zeros((H, W), np.uint8); cv2.fillPoly(tailM, [np.array(TAIL, np.int32)], 1)
# his tail is dark grey: keep only dark pixels inside the traced tail, not the light floor beside it
tailM &= (cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (0, 0), 3) < 150).astype(np.uint8)
tailM = cv2.morphologyEx(tailM, cv2.MORPH_CLOSE, k(9))
gc = np.full((H, W), cv2.GC_BGD, np.uint8)
gc[cv2.dilate(m, k(31)) > 0] = cv2.GC_PR_BGD
gc[m > 0] = cv2.GC_PR_FGD
gc[cv2.erode(m, k(41)) > 0] = cv2.GC_FGD
cv2.grabCut(im, gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_MASK)
body = (((gc == 1) | (gc == 3)).astype(np.uint8)) & cv2.dilate(m, k(13)) & (1 - tailM)
mask = body | tailM
n, lab, st, _ = cv2.connectedComponentsWithStats(mask)
mask = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k(11))
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k(7))
mask[1078:] = 0   # floor under the paws
ff = mask.copy(); cv2.floodFill(ff, np.zeros((H + 2, W + 2), np.uint8), (0, 0), 1); mask = mask | (1 - ff)
cv2.imwrite('/tmp/yuzo_mask.png', mask * 255)

# ---- Framing: centred on (0, -0.15) ----
ys, xs = np.nonzero(mask)
y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
S = HEIGHT / (y1 - y0)
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
toW = lambda px, py: ((np.asarray(px) - cx) * S, -(np.asarray(py) - cy) * S - 0.15)

# ---- Relief: puffy body from the outline, a rounder dome for the head ----
gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
lum = cv2.GaussianBlur(gray.astype(np.float32), (0, 0), 1.2)
hp = lum - cv2.GaussianBlur(lum, (0, 0), 6)                    # fur clumps
dist = ndimage.distance_transform_edt(mask)
hgt = np.sqrt(np.clip(dist / 120.0, 0, 1)) * 0.5
yy, xx = np.mgrid[0:H, 0:W]
dh = np.hypot(xx - FACE[0], (yy - FACE[1]) * 1.1) / HEAD_R
dome = np.sqrt(np.clip(1 - dh ** 2, 0, 1)) * 0.38 + 0.22
hgt = np.where(dh < 1, np.maximum(hgt, dome), hgt)
hgt += np.clip(hp / 40.0, -1, 1) * 0.01
hgt = (cv2.GaussianBlur(hgt.astype(np.float32), (0, 0), 2.5) * (mask > 0)).astype(np.float32)
gy, gx = np.gradient(hgt)
gx /= S; gy /= S

# ---- Stipple: denser where he is brighter (local contrast keeps eyes, nose, paws) ----
clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(10, 10))
lumC = cv2.GaussianBlur(clahe.apply(gray).astype(np.float32), (0, 0), 1.2)
refC = np.percentile(lumC[mask > 0], 85)
toneMap = np.clip(lumC / refC, 0, 1.27)
w = (mask > 0) * np.sqrt(1 + gx ** 2 + gy ** 2) * (0.14 + np.clip(toneMap, 0, 1) ** 2.5)
p = (w / w.sum()).ravel()
idx = rng.choice(H * W, size=N, p=p)
py = (idx // W).astype(np.float64) + rng.random(N)
px = (idx % W).astype(np.float64) + rng.random(N)
iy = np.clip(py.astype(int), 0, H - 1); ix = np.clip(px.astype(int), 0, W - 1)

X, Y = toW(px, py)
Z = hgt[iy, ix] + rng.normal(0, 0.004, N)
nx, ny, nz = -gx[iy, ix], gy[iy, ix], np.ones(N)
nl = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2); nx, ny, nz = nx / nl, ny / nl, nz / nl

lap = cv2.Laplacian(cv2.GaussianBlur(hgt, (0, 0), 6), cv2.CV_32F)
ridge = np.clip(hp / 25.0, -1, 1) * 0.75 + np.clip(-lap / (np.abs(lap[mask > 0]).max() + 1e-6) * 4, -1, 1) * 0.25
ridge = ridge[iy, ix]; ridge = np.clip(ridge / (np.percentile(np.abs(ridge), 90) + 1e-6), -1, 1)
thin = np.clip(1 - dist[iy, ix] / 9.0, 0, 1)
tone = toneMap[iy, ix]

dface = np.hypot(px - FACE[0], (py - FACE[1]) * 1.1)
head = np.clip((HEAD_R + 30 - dface) / 50.0, 0, 1); head = head * head * (3 - 2 * head)
part = np.ones(N, np.uint8)
part[head > 0.5] = 2
part[tailM[iy, ix] > 0] = 3

out = sys.argv[2] if len(sys.argv) > 2 else 'assets/dots.bin'
with open(out, 'wb') as f:
    f.write(struct.pack('<I', N))
    f.write((np.stack([X, Y, Z], 1) * 1000).round().astype('<i2').tobytes())
    f.write((np.stack([nx, ny, nz], 1) * 127).round().astype('i1').tobytes())
    f.write((ridge * 127).round().astype('i1').tobytes())
    f.write((thin * 255).round().astype('u1').tobytes())
    f.write((tone * 200).round().astype('u1').tobytes())
    f.write((head * 255).round().astype('u1').tobytes())
    f.write(part.astype('u1').tobytes())

nkx, nky = toW(*NECK)
print('dots', N, 'parts', np.bincount(part)[1:], 'x', X.min().round(2), X.max().round(2),
      'y', Y.min().round(2), Y.max().round(2), 'z', Z.max().round(2),
      'neck', round(float(nkx), 3), round(float(nky), 3), 'neckZ', round(float(hgt[NECK[1], NECK[0]]), 3))
