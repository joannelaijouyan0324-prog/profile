"""Turn a photo of Yuzo into assets/dots.bin (66,000 dots).

Usage: python3 tools/build_dots.py path/to/photo.png
Needs: numpy, opencv-python, scipy.

Binary layout (little endian):
  uint32  N
  int16   N*3   position * 1000 (world units)
  int8    N*3   normal * 127
  int8    N     ridge * 127      (-1..1, fur clumps that stand proud)
  uint8   N     thin * 255       (0..1, loose edges, ear and tail tips)
  uint8   N     tone * 200       (0..~1.27, photo brightness: dark tail, eyes)
  uint8   N     head * 255       (0..1, how much the dot turns with the head)
  uint8   N     part             (1 body, 2 head, 3 tail)
"""
import sys, struct
import numpy as np, cv2
from scipy import ndimage

N = 66000
rng = np.random.default_rng(7)
im = cv2.imread(sys.argv[1])
H, W = im.shape[:2]

# --- Outline: hand-traced polygon refined by GrabCut inside a narrow band ---
poly = np.array([(180,112),(250,118),(300,150),(380,170),(470,200),(540,240),(575,290),(565,340),(590,420),(605,520),(600,650),(605,780),(590,880),(570,950),(560,1005),(520,1000),(450,950),(400,960),(300,920),(250,870),(200,960),(150,1040),(100,1050),(65,1000),(80,900),(150,800),(240,760),(260,700),(265,600),(290,500),(300,400),(290,370),(230,370),(180,340),(145,330),(150,300),(165,250),(170,200)], np.int32)
m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [poly], 1)
k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r))
gc = np.full((H, W), cv2.GC_BGD, np.uint8)
gc[cv2.dilate(m, k(31)) > 0] = cv2.GC_PR_BGD
gc[m > 0] = cv2.GC_PR_FGD
gc[cv2.erode(m, k(51)) > 0] = cv2.GC_FGD
cv2.grabCut(im, gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_MASK)
mask = (((gc == 1) | (gc == 3)).astype(np.uint8)) & cv2.dilate(m, k(25))
n, lab, st, _ = cv2.connectedComponentsWithStats(mask)
mask = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k(15))
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k(9))
ff = mask.copy(); cv2.floodFill(ff, np.zeros((H + 2, W + 2), np.uint8), (0, 0), 1); mask = mask | (1 - ff)

# --- Framing: cat is 4.0 world units tall, centred on (0, -0.15) ---
ys, xs = np.nonzero(mask)
y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
S = 4.0 / (y1 - y0)
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
toW = lambda px, py: ((px - cx) * S, -(py - cy) * S - 0.15)

# --- Relief: a soft, puffy height field from the outline ---
dist = ndimage.distance_transform_edt(mask)
gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
lum = cv2.GaussianBlur(gray, (0, 0), 1.2)
# local contrast so eyes, nose, mouth and paw lines survive as dots
clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(10, 10))
lumC = cv2.GaussianBlur(clahe.apply(gray.astype(np.uint8)).astype(np.float32), (0, 0), 1.5)
hp = lum - cv2.GaussianBlur(lum, (0, 0), 6)          # fur clumps
hgt = np.sqrt(np.clip(dist / 140.0, 0, 1)) * 0.55     # world units
hgt += np.clip(hp / 40.0, -1, 1) * 0.012 * (mask > 0)
hgt = cv2.GaussianBlur(hgt.astype(np.float32), (0, 0), 2.0) * (mask > 0)
gy, gx = np.gradient(hgt)                             # per pixel
gx /= S; gy /= S                                      # per world unit (image y is down)

# --- Sample dots like a stipple: denser where he is brighter and where the surface slopes ---
refC = np.percentile(lumC[mask > 0], 85)
toneMap = np.clip(lumC / refC, 0, 1.27)
w = (mask > 0) * np.sqrt(1 + gx ** 2 + gy ** 2) * (0.12 + np.clip(toneMap, 0, 1) ** 2.5)
p = (w / w.sum()).ravel()
idx = rng.choice(H * W, size=N, p=p)
py = (idx // W).astype(np.float64) + rng.random(N)
px = (idx % W).astype(np.float64) + rng.random(N)
iy = np.clip(py.astype(int), 0, H - 1); ix = np.clip(px.astype(int), 0, W - 1)

X, Y = toW(px, py)
Z = hgt[iy, ix] + rng.normal(0, 0.004, N)
nx, ny, nz = -gx[iy, ix], gy[iy, ix], np.ones(N)
nl = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2); nx, ny, nz = nx / nl, ny / nl, nz / nl

# ridge: fur that is brighter than its surroundings stands proud; curvature adds the rest
lap = cv2.Laplacian(cv2.GaussianBlur(hgt, (0, 0), 6), cv2.CV_32F)
ridge = np.clip(hp / 25.0, -1, 1) * 0.75 + np.clip(-lap / (np.abs(lap[mask > 0]).max() + 1e-6) * 4, -1, 1) * 0.25
ridge = ridge[iy, ix]; ridge = np.clip(ridge / (np.percentile(np.abs(ridge), 90) + 1e-6), -1, 1)
thin = np.clip(1 - dist[iy, ix] / 10.0, 0, 1)

# tone: photo brightness relative to his white fur
tone = toneMap[iy, ix]

# parts and head weight
face = np.array([235.0, 245.0]); neck = np.array([300.0, 400.0])
dface = np.hypot(px - face[0], py - face[1])
head = np.clip((175 - dface) / 60.0, 0, 1)
head = head * head * (3 - 2 * head)
part = np.ones(N, np.uint8)
part[head > 0.5] = 2
tail = (py > 740) & (px < 270) & (tone < 0.55)
part[tail] = 3

nxW, nyW = toW(*neck)
with open(sys.argv[2] if len(sys.argv) > 2 else 'assets/dots.bin', 'wb') as f:
    f.write(struct.pack('<I', N))
    f.write((np.stack([X, Y, Z], 1) * 1000).round().astype('<i2').tobytes())
    f.write((np.stack([nx, ny, nz], 1) * 127).round().astype('i1').tobytes())
    f.write((ridge * 127).round().astype('i1').tobytes())
    f.write((thin * 255).round().astype('u1').tobytes())
    f.write((tone * 200).round().astype('u1').tobytes())
    f.write((head * 255).round().astype('u1').tobytes())
    f.write(part.astype('u1').tobytes())

print('dots', N, 'parts', np.bincount(part)[1:], 'x', X.min().round(2), X.max().round(2),
      'y', Y.min().round(2), Y.max().round(2), 'z max', Z.max().round(2),
      'neck', round(nxW, 3), round(nyW, 3))
