# 動画左上の状態ラベル領域を1fpsで取得し、変化点を検出してタイル化する
import subprocess, sys, numpy as np, os
from PIL import Image, ImageDraw
src, tag, out = sys.argv[1], sys.argv[2], sys.argv[3]
W, H = 160, 72
cmd = ['ffmpeg', '-loglevel', 'error', '-i', src, '-vf', f'fps=1,crop={W}:{H}:0:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
raw = subprocess.run(cmd, capture_output=True).stdout
n = len(raw) // (W * H * 3)
fr = np.frombuffer(raw, np.uint8)[: n * W * H * 3].reshape(n, H, W, 3).astype(np.int16)
# ラベルの下半分（状態名）で差分
segs = []; start = 0
for i in range(1, n):
    d = np.abs(fr[i, 30:70] - fr[i - 1, 30:70]).mean()
    if d > 18:
        segs.append((start, i - 1)); start = i
segs.append((start, n - 1))
# 短すぎる区間（カメラ切替の一瞬）は除外せず記録、代表フレームは区間中央
os.makedirs(out, exist_ok=True)
tiles = []
with open(f'{out}/{tag}_segs.tsv', 'w') as f:
    for a, b in segs:
        f.write(f'{a}\t{b}\n')
        m = (a + b) // 2
        im = Image.fromarray(fr[m].astype(np.uint8)).resize((W * 2, H * 2))
        dr = ImageDraw.Draw(im); dr.rectangle([0, 0, 150, 18], fill=(0, 0, 0)); dr.text((2, 2), f'{a//60}:{a%60:02d}-{b//60}:{b%60:02d}', fill=(255, 255, 0))
        tiles.append(im)
cols = 6
rows = (len(tiles) + cols - 1) // cols
for p in range(0, rows, 10):
    sheet = Image.new('RGB', (cols * W * 2, min(10, rows - p) * H * 2))
    for k, im in enumerate(tiles[p * cols:(p + 10) * cols]):
        sheet.paste(im, ((k % cols) * W * 2, (k // cols) * H * 2))
    sheet.save(f'{out}/{tag}_labels_{p//10}.png')
print(tag, 'frames', n, 'segments', len(segs))
