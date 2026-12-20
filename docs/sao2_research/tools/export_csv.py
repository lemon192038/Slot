import json,csv,sys,numpy as np
S='/tmp/claude-0/s/735152562549/scratchpad/'; O='/home/user/Slot/docs/sao2_research/'
L=['BL','RP','W7','CH','SU','BL','RP','G7','G7','SU','BL','RP','P7','CH','SU','BL','RP','BA','CH','SU']
C=['SU','BT','BL','W7','RP','SU','BT','BL','G7','RP','CH','BT','BL','P7','RP','SU','BT','BL','BA','RP']
R=['RP','BT','BL','W7','SU','RP','BT','BL','G7','SU','RP','BT','BL','P7','SU','RP','BT','BL','BA','SU']
ST=[L,C,R]
def m(t): t=int(t); return f"{t//60}:{t%60:02d}"
SEG={'v1':[(0,248,'導入解説(状態ラベルなし)'),(249,316,'カスタム機能'),(317,785,'通常時'),(786,790,'章カード'),(791,900,'CZ スコードロンバトル')],
'v2':[(0,222,'CZ スコードロンバトル'),(223,290,'通常時'),(291,343,'ダイジェスト(ゲーム省略)'),(344,427,'CZ スコードロンバトル'),(428,433,'章カード'),(434,900,'AT バレット・オブ・バレッツ')],
'v3':[(0,250,'AT バレット・オブ・バレッツ'),(251,366,'通常時(AT後)'),(367,900,'AT バレット・オブ・バレッツ')],
'v4':[(0,92,'AT バレット・オブ・バレッツ'),(93,97,'章カード'),(98,339,'上位CZ デス・ガンバトル'),(340,506,'上乗せ特化 ウルティマナイトバトル'),(507,511,'章カード'),(512,636,'上位AT フルダイブ'),(637,733,'上位CZ デス・ガンバトル'),(734,851,'上乗せ特化 絶剣'),(852,857,'章カード'),(858,1000,'エンディング解説')]}
def st(v,t):
  for a,b,n in SEG[v]:
    if a<=t<=b+0.99: return n
  return '?'
# 手動確認での訂正・注記
NOTE={('v1',4):'中リール自動判定P7-RP-SUだが目視ではW7-RP-SUの可能性が高い',('v2',2):'中リール自動判定CH-BT-BLだが目視ではSU-BT-BLの可能性',
('v2',4):'目視: 中段G7-G7-G7揃い(CZ中・背景キラ演出)',('v4',8):'目視: 中段G7-BA-G7 暗転中',('v4',32):'目視: 中段G7-BA-G7 暗転中',
('v4',33):'目視: 中段W7-W7-W7揃い',('v4',37):'目視: 中段P7揃い(絶剣中)',('v4',41):'目視: 中段P7-P7-P7揃い',('v1',33):'CZ中 リール前面暗転帯+緑破線サークル',
('v2',22):'目視: 中リール中段チェリー',('v2',24):'目視: 左リール上段チェリー',('v2',29):'目視: 中リール中段チェリー',('v1',0):'手動確認済み(テンプレート基準)',('v1',1):'手動確認済み(テンプレート基準)',('v1',2):'手動確認済み(テンプレート基準)'}
d=json.load(open(S+'st/decoded.json'))
with open(O+'reel_records.csv','w',newline='') as f:
  w=csv.writer(f); w.writerow(['動画','停止No','時刻','ゲーム状態(ラベル)','左(上/中/下)','中(上/中/下)','右(上/中/下)','左idx','中idx','右idx','信頼度L/C/R','低信頼','中段ライン','注記','根拠フレーム'])
  for e in d:
    v,k,t=e['tag'],e['k'],e['t']; cols=[]; lo=[]
    for r in range(3):
      if e['conf'][r] is None or e['conf'][r]<0.08 or e['idx'][r] is None: cols.append('?/?/?'); lo.append('LCR'[r])
      else: i=e['idx'][r]; cols.append('/'.join(ST[r][(i+j)%20] for j in range(3)))
    mid='-'.join(c.split('/')[1] for c in cols)
    w.writerow([v,k,m(t),st(v,t)]+cols+['|'.join(map(str,c)) for c in e['cand']]+['/'.join(f"{x:.2f}" if x is not None else '-' for x in e['conf']),''.join(lo),mid,NOTE.get((v,k),''),f"{v} {m(t)}"])
print('reel rows',len(d))
# 音声
with open(O+'audio_timeline.csv','w',newline='') as f:
  w=csv.writer(f); w.writerow(['動画','開始','終了','種類','長さ秒','ゲーム状態(ラベル)','備考'])
  for i in range(1,5):
    v=f'v{i}'; db=np.load(S+f'au/{v}_db.npy')
    for line in open(S+f'au/{v}_sil.txt'):
      a,b=map(float,line.split()[1].split('-'))
      w.writerow([v,m(a),m(b),'無音(-38dBFS未満,0.6s以上)',round(b-a,1),st(v,a),''])
    med=np.median(db); 
    for t in np.where(db>med+9)[0]:
      if t>0 and db[t-1]>med+9: continue
      w.writerow([v,m(t),m(t+1),f'音量ピーク(中央値+9dB超 {db[t]:.1f}dBFS)','',st(v,t),''])
print('audio done')
