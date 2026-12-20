# 停止フレームのリール窓から各リールの停止コマ（窓上段の配列番号）を推定する
# 実機配列（ユーザー提供のリール配列画像。上から順）
import subprocess, sys, json, numpy as np
from PIL import Image, ImageDraw
STRIPS = [
 ['BL','RP','W7','CH','SU','BL','RP','G7','G7','SU','BL','RP','P7','CH','SU','BL','RP','BA','CH','SU'],
 ['SU','BT','BL','W7','RP','SU','BT','BL','G7','RP','CH','BT','BL','P7','RP','SU','BT','BL','BA','RP'],
 ['RP','BT','BL','W7','SU','RP','BT','BL','G7','SU','RP','BT','BL','P7','SU','RP','BT','BL','BA','SU'],
]
SRC = json.loads(sys.argv[1])            # {tag: path}
REELX = [(12, 64), (74, 126), (136, 188)]; ROWY = [(9, 33), (34, 58), (59, 83)]
X, Y, W, H = 218, 190, 204, 104
def frame(path, t):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', f'{t:.2f}', '-i', path, '-frames:v', '1', '-vf', f'crop={W}:{H}:{X}:{Y}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(H, W, 3)
def feat(img, r, row):
    x0, x1 = REELX[r]; y0, y1 = ROWY[row]
    c = np.asarray(Image.fromarray(img[y0:y1, x0:x1]).resize((6, 6), Image.BILINEAR), np.float32)
    c = c - c.mean(axis=(0, 1), keepdims=True) * 0.5          # 明るさの影響を半分に
    return c.ravel()
events = {}
for tag in SRC:
    rows = [l.split('\t') for l in open(f'st/{tag}_stops.tsv').read().split('\n') if l]
    events[tag] = [(int(k), (float(a) + float(b)) / 2, float(b)) for k, a, b in rows]
def ftime(tag, k):
    k, a, b = events[tag][k]; return max(a, b - 0.25)
# 見本（目視で確認済み）: (tag, 事象番号, [左,中,右の上段コマ番号 or None])
EX = [('v1', 0, [6, 7, 7]), ('v1', 1, [15, 16, 14]), ('v1', 2, [15, 4, 11]), ('v1', 5, [None, None, 1]), ('v1', 10, [14, None, None]), ('v1', 15, [None, 10, None])]
acc = {}
for tag, k, idxs in EX:
    img = frame(SRC[tag], ftime(tag, k))
    for r, i in enumerate(idxs):
        if i is None: continue
        for row in range(3):
            acc.setdefault(STRIPS[r][(i + row) % 20], []).append(feat(img, r, row))
T = {s: np.mean(v, axis=0) for s, v in acc.items()}
print('templates', sorted(T))
out = []
for tag in SRC:
    for k in range(len(events[tag])):
        t = ftime(tag, k); img = frame(SRC[tag], t)
        res = []
        for r in range(3):
            fs = [feat(img, r, row) for row in range(3)]
            sc = []
            for i in range(20):
                d = 0
                for row in range(3):
                    s = STRIPS[r][(i + row) % 20]
                    d += np.linalg.norm(fs[row] - T[s]) if s in T else 999
                sc.append(d)
            o = np.argsort(sc)
            win = lambda i: tuple(STRIPS[r][(i + j) % 20] for j in range(3))
            b = int(o[0]); alt = next((int(i) for i in o[1:] if win(int(i)) != win(b)), b)
            res.append((b, float(sc[alt] - sc[b]) / (sc[b] + 1e-6)))
        cand = [[i for i in range(20) if all(STRIPS[r][(i + j) % 20] == STRIPS[r][(res[r][0] + j) % 20] for j in range(3))] for r in range(3)]
        out.append({'tag': tag, 'k': k, 't': round(t, 2), 'idx': [r[0] for r in res], 'cand': cand, 'conf': [round(float(r[1]), 3) for r in res]})
json.dump(out, open('st/decoded.json', 'w'))
# 検証用タイル（推定結果を重ねる）
for tag in SRC:
    tiles = []
    for e in [o for o in out if o['tag'] == tag]:
        im = Image.fromarray(frame(SRC[tag], e['t'])).resize((W * 2, H * 2), Image.LANCZOS); d = ImageDraw.Draw(im)
        lab = ' / '.join('-'.join(STRIPS[r][(e['idx'][r] + j) % 20] for j in range(3)) + ('?' if e['conf'][r] < 0.08 else '') for r in range(3))
        d.rectangle([0, 0, W * 2, 14], fill=(0, 0, 0)); d.text((2, 1), f"#{e['k']} {int(e['t']//60)}:{e['t']%60:05.2f}  {lab}", fill=(255, 255, 0))
        tiles.append(im)
    C = 5
    for p in range(0, len(tiles), 30):
        ch = tiles[p:p + 30]; sh = Image.new('RGB', (C * W * 2, ((len(ch) + C - 1) // C) * H * 2))
        for j, im in enumerate(ch): sh.paste(im, ((j % C) * W * 2, (j // C) * H * 2))
        sh.save(f'st/{tag}_dec_{p // 30:02d}.jpg', quality=88)
low = sum(1 for o in out for c in o['conf'] if c < 0.08)
print('events', len(out), 'low-confidence reels', low, 'of', len(out) * 3)
