# ASTRAL LINK ― オンライン・パチスロ（Supabase）

オリジナル3機種（ASTRAL LINK 初代 / ASTRAL LINK PARTY / IRON SIGHT）を遊べるブラウザ版パチスロホールです。
コイン残高・レバーオン時の抽選・停止結果の確定・台データはすべて **Supabase（DB + Edge Function）側** で管理します。

> 実在機種（例: 他社の版権パチスロ）のキャラクター・映像・サウンド・演出を複製したものではありません。
> 6号機AT機に近いゲーム性（CZ → AT → 上位AT、ボーナス、上乗せ特化、天井、有利区間）をオリジナルで実装しています。

## 公開URL
- ゲーム: https://astral-link-slot.onrender.com
- 管理コンソール: https://astral-link-slot.onrender.com/admin.html

## 機種（3種類）
| 機種 | 台番(初期) | 概要 |
|---|---|---|
| ASTRAL LINK 初代 (`v1`) | 101〜106 | ネオン筐体。DIVE ZONE → LINK RUSH(G数管理) → OVERDRIVE / ASTRAL RUSH(セット継続) / LAST JUDGE、BIG/REG |
| ASTRAL LINK PARTY (`v2`) | 107〜113 | パステル筐体。デュオミッション → 差枚数管理AT → シュートチャンス3勝 → ファイナルジャッジ → 上位AT |
| IRON SIGHT (`gun`) | 114〜120 | ガンメタ×サンド筐体。液晶G数モード(A〜D/天国)・ゾーン・弾丸カウンター・ガンチャージ → スクワッドバトル(10+4G) → IRON RUSH(3.6枚/G, 150枚+α) → ターゲットチャンス/ラストチャンス/特化4種 → ファントムバトル → IRON RUSH ∞(7.2枚/G)。天井3種・セット継続/裏継続・50G引き戻し・ターゲットサークル演出・終了画面/トロフィー設定示唆 |

管理コンソールで台ごとに機種を変更できます（変更時は台の状態と統計を初期化）。

## 主な機能
| 機能 | 内容 |
|---|---|
| ホール | 台一覧（データカウンタ・履歴・空き/遊技中）から台を選んで着席。1人1台、5分無操作で自動解放 |
| 抽選 | **レバーオン時にサーバーで抽選**（暗号論的乱数）。成立役・ボーナス・CZ/AT/上乗せをすべてレバー時に決定し、保留として DB に保存（再レバーしても引き直し不可） |
| 目押し | 3リール×21コマ・5ライン。最大4コマのスベリ制御（引き込み・蹴飛ばし）。チェリー・クリスタル・赤7は目押しが必要。押下位置からサーバーが同じ制御で停止位置を再計算して払い出しを確定 |
| ゲーム性 | 通常(規定ゲーム数・スターチャージでゲーム数加算) → CZ デュオミッション(10G, 約50%) / メモリーエピソード(40G後AT) → AT LINK RUSH(差枚数管理, 初期150枚+α, 純増約3.6枚/G) → シュートチャンス(5G, 約50%, 勝利で差枚上乗せ or 特化スターパレード, 3勝でジャッジ権利) → ファイナルジャッジ → 上位AT ASTRAL RUSH(純増約7.2枚/G, 差枚消化後は勝率アップのジャッジへ)。BIG/REG・天井800G・フリーズ・差枚2400枚完走 |
| 設定 | 設定1〜6（機械割シミュレーション: 初代 約98〜107% / PARTY 約99.5〜108.7% / IRON SIGHT 約98.5〜117.8%。`npm run sim -- 1000000 all gun` 等で検証） |
| 演出 | 液晶（モード別ステージ・ステップアップ・カットイン・上乗せ表示・フリーズ・リール逆回転・リールフラッシュ・入賞ライン）、WebAudio効果音/BGM |
| 管理コンソール | `admin.html`：ホール概況・設定別実績、台ごとの設定変更/停止/追加/削除/データリセット、ユーザーのメダル付与・権限、遊技ログ、初期メダル設定 |

## 動かし方（ローカルデモ）
```bash
npm install
```
```bash
npm run dev
```
Supabase の環境変数が無い場合、**同じサーバーロジックをブラウザ内で実行するローカルデモ**になります（データは localStorage）。管理者: `admin@local` / `admin`。

操作: レバー = Space / Enter、ストップ = 1・2・3 または ← ↓ →（iPad はボタンをタップ）。

## Supabase で動かす
本番プロジェクト `astral-link-slot` は構築済み（`.env.production` 設定済み）。`npm run build` の成果物は本番に接続します。新規に構築する場合:

1. Supabase プロジェクトを作成し、`supabase link --project-ref <ref>`
2. マイグレーション適用: `supabase db push`（または SQL Editor で `supabase/migrations/*.sql` を実行）
3. Edge Function をデプロイ: `supabase functions deploy slot`
4. Authentication → Providers で **Anonymous sign-ins** を有効化（ゲストプレイ用）
5. `.env.example` を `.env` にコピーし `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` を設定 → `npm run build`
6. 管理者の付与（SQL Editor）:
   ```sql
   update public.profiles set is_admin = true where id = (select id from auth.users where email = 'you@example.com');
   ```

### セキュリティ設計
- 台の設定値・内部状態は RLS でプレイヤーから非公開（ホール一覧は `get_hall()` RPC で公開項目のみ）。
- コイン増減は service_role 専用の `commit_game()` が、着席確認・楽観ロック(version)・残高チェック・ログ記録を1トランザクションで実行。
- 押下位置はクライアント申告のため、改造クライアントで「常に完璧な目押し」は可能（獲得差はレア役取りこぼし程度。AT/ボーナス当選はレバー時にサーバーで確定）。

## テスト
```bash
npm test
```
```bash
npm run sim -- 2000000
```
```bash
PGHOST=/path/to/socket PGPORT=5432 PGUSER=postgres scripts/test-sql.sh
```
