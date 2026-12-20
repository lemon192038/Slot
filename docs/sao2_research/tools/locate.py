# 筐体（ロゴ〜リール窓）の位置と拡大率をエッジのテンプレート照合で求め、リール窓を正規化して切り出す
import subprocess, sys, os, numpy as np
from PIL import Image, ImageDraw
from numpy.fft import rfft2, irfft2
src, tag, out, refp = sys.argv[1:5]
FPS = 4; D = 4                       # 解析は 1/4 縮小
FW, FH = 640, 360
raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', src, '-vf', f'fps={FPS}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
n = len(raw) // (FW * FH * 3)
frames = np.frombuffer(raw, np.uint8)[: n * FW * FH * 3].reshape(n, FH, FW, 3)
def edges(gray):
    gx = np.abs(np.diff(gray, axis=1, append=gray[:, -1:])); gy = np.abs(np.diff(gray, axis=0, append=gray[-1:]))
    return gx + gy
def small(img, w, h): return np.asarray(Image.fromarray(img).convert('L').resize((w, h), Image.BILINEAR), np.float32)
ref = np.asarray(Image.open(refp).convert('RGB'))
# 基準: f520 で筐体上部 x165-475, y20-300（リール窓 x222-414, y194-292 を含む）
TX0, TY0, TX1, TY1 = 165, 20, 475, 300
RX0, RY0, RX1, RY1 = 222, 194, 414, 292
best_all = []
fsw, fsh = FW // D, FH // D
F = np.stack([edges(small(f, fsw, fsh)) for f in frames])
results = []
scales = [1.0, 1.12, 1.25, 1.4]
temps = []
for s in scales:
    tw, th = int((TX1 - TX0) * s / D), int((TY1 - TY0) * s / D)
    t = edges(small(ref[TY0:TY1, TX0:TX1], tw, th)); t = t - t.mean(); t /= np.sqrt((t * t).sum()) + 1e-6
    temps.append((s, tw, th, t))
for i in range(n):
    f = F[i]; best = (-1, 0, 0, 0)
    for s, tw, th, t in temps:
        if tw >= fsw or th >= fsh: continue
        pad = np.zeros_like(f); pad[:th, :tw] = t
        cor = irfft2(rfft2(f) * np.conj(rfft2(pad)), s=f.shape)
        # 局所エネルギーで正規化（積分画像）
        ii = np.pad((f * f).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        H2, W2 = fsh - th, fsw - tw
        en = ii[th:th + H2 + 1, tw:tw + W2 + 1] - ii[0:H2 + 1, tw:tw + W2 + 1] - ii[th:th + H2 + 1, 0:W2 + 1] + ii[0:H2 + 1, 0:W2 + 1]
        su = np.pad(f.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        sm = su[th:th + H2 + 1, tw:tw + W2 + 1] - su[0:H2 + 1, tw:tw + W2 + 1] - su[th:th + H2 + 1, 0:W2 + 1] + su[0:H2 + 1, 0:W2 + 1]
        var = en - sm * sm / (tw * th)
        c = cor[:H2 + 1, :W2 + 1] / (np.sqrt(np.maximum(var, 1e-6)))
        k = np.unravel_index(np.argmax(c), c.shape)
        if c[k] > best[0]: best = (c[k], s, k[1] * D, k[0] * D)
    results.append(best)
np.save(f'{out}/{tag}_loc.npy', np.array(results))
sc = np.array([r[0] for r in results])
print(tag, n, 'score pct', np.percentile(sc, [10, 50, 90]).round(2))
