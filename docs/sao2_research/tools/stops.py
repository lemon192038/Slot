# メインカメラ構図でリールが全停止した場面を検出し、拡大タイルを作る
import subprocess, sys, os, numpy as np
from PIL import Image, ImageDraw
src, tag, out = sys.argv[1], sys.argv[2], sys.argv[3]
X, Y, W, H = 218, 190, 204, 104   # リール窓＋下の情報帯
FPS = 4
raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', src, '-vf', f'fps={FPS},crop={W}:{H}:{X}:{Y}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
n = len(raw) // (W * H * 3)
fr = np.frombuffer(raw, np.uint8)[: n * W * H * 3].reshape(n, H, W, 3)
g = fr.mean(axis=3)
reel = g[8:84]                     if False else g[:, 8:84, :]
def rs(x0, x1): return np.abs(np.diff(reel[:, :, x0:x1], axis=1)).mean(axis=(1, 2))
per = np.stack([rs(16, 66), rs(76, 126), rs(136, 186)], 1)      # リール別の縦方向シャープさ
# メイン構図判定: locate.py の結果（筐体テンプレートが基準位置で一致）
loc = np.load(sys.argv[4])
m_ok = (loc[:, 0] > 0.2) & (loc[:, 1] == 1.0) & (np.abs(loc[:, 2] - 164) <= 8) & (np.abs(loc[:, 3] - 20) <= 8)
main = np.zeros(n, bool); main[:min(n, len(m_ok))] = m_ok[:n]
allstop = (per.min(1) > 8.5) & main
spinning = (per.min(1) < 7.0) & main        # どれか1本以上が回転中
events = []; seen_spin = True; i = 0
while i < n:
    if spinning[i]: seen_spin = True; i += 1; continue
    if allstop[i] and seen_spin:
        j = i
        while j + 1 < n and allstop[j + 1]: j += 1
        if j - i + 1 >= 2:
            events.append((i, j, max(i, j - 1))); seen_spin = False
        i = j + 1; continue
    i += 1
os.makedirs(out, exist_ok=True)
with open(f'{out}/{tag}_stops.tsv', 'w') as f:
    for k, (a, b, m) in enumerate(events): f.write(f'{k}\t{a/FPS:.2f}\t{b/FPS:.2f}\n')
tiles = []
for k, (a, b, m) in enumerate(events):
    im = Image.fromarray(fr[m]).resize((W * 2, H * 2), Image.LANCZOS)
    d = ImageDraw.Draw(im); t = m / FPS
    d.rectangle([0, 0, 110, 14], fill=(0, 0, 0)); d.text((2, 1), f'#{k} {int(t//60)}:{t%60:05.2f}', fill=(255, 255, 0))
    tiles.append(im)
C, R = 5, 6
for p in range(0, len(tiles), C * R):
    chunk = tiles[p:p + C * R]
    sh = Image.new('RGB', (C * W * 2, ((len(chunk) + C - 1) // C) * H * 2))
    for k, im in enumerate(chunk): sh.paste(im, ((k % C) * W * 2, (k // C) * H * 2))
    sh.save(f'{out}/{tag}_stops_{p // (C * R):02d}.jpg', quality=88)
print(tag, 'frames', n, 'main', int(main.sum()), 'stops', len(events))
