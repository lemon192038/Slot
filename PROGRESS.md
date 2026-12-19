# 進捗

## 実装済み（テスト済み）
- [x] リール配列/5ライン/スベリ制御: 全押し位置・全押し順でリプレイ・共通ベル100%入賞、禁止役の誤入賞0（`tests/control.test.ts`）
- [x] 状態遷移: 通常/CZ/AT/OD/上位AT/LJ/BIG/REG/天井/フリーズ/有利区間上限（`tests/machine.test.ts`、10万G耐久 `tests/server.test.ts`）
- [x] 機械割調整: 設定1≈99.1% 〜 設定6≈109.4%（理想プレイ・400万G×6 シミュレーション）
- [x] GameServer: レバー時抽選・保留（引き直し不可）・停止確定・自動精算・離席
- [x] Supabase マイグレーション/RLS/RPC: ローカル PostgreSQL 16 でスモークテスト合格（`scripts/test-sql.sh`）
- [x] Edge Function `slot`: `deno check` 合格
- [x] フロント: ログイン/ゲスト、ホール台選択、遊技画面（演出・音・ナビ・目押し）、管理コンソール
- [x] ブラウザ動作確認（Playwright, ローカルデモ）: 通常遊技、AT→LAST JUDGE→終了、AT中BIG目押し入賞、フリーズ→上位AT。コンソールエラー0
- [x] iPad 縦(820x1180)/横(1180x820)レイアウト確認（スクリーンショット）

- [x] Supabase 本番プロジェクト `astral-link-slot`（ref: tmtwkmfuxlexcuezveyg, 東京）作成
  - マイグレーション2本適用（init / harden_grants）、20台・初期設定投入、関数権限を確認（anon不可・commit_gameはservice_roleのみ）
  - Edge Function `slot` v3 デプロイ（ACTIVE, verify_jwt）
  - `.env.production` に URL / publishable key を設定（`npm run build` で本番接続）
- [x] 本番結合テスト（一時テストユーザーで実施後に削除・台データもリセット済み）
  - 44項目合格: ログイン、初期1000枚付与、ホール20台、設定値非公開、RLS（machines直読み不可・commit_game不可・自分のコイン改ざん不可）、未着席レバー拒否、着席→30G 遊技でコイン整合、不正停止データ拒否、DB残高一致、ログ記録、離席、保留中の再レバーで同一抽選（引き直し不可）
  - 応答時間: Edge Function のリージョン未指定だと中央値約2.4〜2.7秒 → `ap-northeast-1` 固定で中央値約0.4秒（最大約2.9秒、コールドスタート時）。クライアントで固定済み（`VITE_SUPABASE_FUNCTION_REGION` で変更可）
- [x] バグ修正: CZ 中に天井カウンタが800を超える不具合 → CZ 中の天井到達で CZ 成功（テスト追加、11件合格、機械割 設定1≈99.0%〜設定6≈110.0%）
- [x] バグ修正: ボーナス後AT抽選が反映されない不具合 → 修正後に機械割再調整（設定1≈99.1% 〜 設定6≈109.4%）

- [x] フロント公開: Render 静的サイト https://astral-link-slot.onrender.com （管理: /admin.html）
  - ブランチ `claude/epic-franklin-nqqj3y` への push で自動デプロイ（build: `npm ci && npm run build`, publish: `dist`）
  - 公開サイトの表示・Supabase 接続・コンソールエラー0件を確認。
  - 不具合修正: region 指定で付く `x-region` ヘッダーが CORS で拒否され、ブラウザから「通信エラー」→ Edge Function の preflight で要求ヘッダーを許可（v3）。公開サイトで実ブラウザのログイン→着席→3G 遊技→DB残高一致を確認
  -ゲストはダッシュボードで匿名サインイン有効化まで不可（エラー表示は正常）

- [x] ゲーム性リニューアル（2026-12-19）: 参考フロー（規定G数CZ→CZ→差枚数管理AT→バトル3勝→ジャッジ→上位AT）をオリジナル名称で実装
  - core/machine.ts を全面改修（モード: NORMAL/CHG/CZ/EP/AT/BTL/OD/LJ/UAT/BIG/REG）。AT中ベル確率UP、上位AT中はベル15枚
  - 純増実測: AT 3.68枚/G、上位AT 7.39枚/G。機械割 設定1 99.5% 〜 設定6 108.7%（300万G×6）。CZ成功 48〜52%、バトル勝率 49〜53%
  - テスト18件（状態遷移の単体テスト追加）合格
- [x] 本番反映: Edge Function v4（新ゲーム性）をデプロイ、旧形式の台状態をリセット、公開サイトで実ブラウザ遊技（ログイン→着席→遊技→離席、残高とDB一致・エラー0）を確認
- [x] 見た目リニューアル: パステルの白×ピンク筐体（スピーカー・ロゴプレート・サイドパネル・LEFT/CENTER/RIGHTプレート・ピンクのストップボタン・十字キー・PUSHボタン）、
  サブ液晶にオリジナルのちびキャラ「ステラ」（src/game/sublcd.ts, Canvas描画）、液晶ステージをパステル化（お城・雲・バトルVS・ゲージ）
  - 版権キャラ・名称・ロゴは不使用（参考画像はレイアウトと雰囲気のみ参考）
  - ローカルデモで各モード遷移（AT→バトル→勝利/上乗せ、ジャッジ→結果、上位AT→ジャッジ、チャージ、CZ失敗）を Playwright で確認、エラー0

- [x] 3機種構成（2026-12-19）: 旧版を「ASTRAL LINK 初代」(core/v1.ts)、改善版を「ASTRAL LINK PARTY」(core/machine.ts)、新規「IRON SIGHT」(core/gun.ts) に分離
  - core/models.ts のレジストリ経由で GameServer・ローカルデモ・シミュレータが機種別に動作。machines.model 列（migration 20261219000000_models）
  - 画面は src/game/{v1,v2,gun}/ に分離（動的 import）、筐体CSSは src/game/styles/{v1,v2,gun}.css に機種別スコープ
  - IRON SIGHT: 解析資料のゲーム性をオリジナル名称で実装（名称・キャラ・銃デザインは全てオリジナル）。sim(各150万G): 設定1 98.5% / 2 102.8 / 3 99.2 / 4 106.6 / 5 110.2 / 6 117.8、AT初当たり約1/296〜1/324、CZ約1/272〜1/290、CZ成功51〜58%、純増 AT3.70/上位7.38枚/G
  - 資料との差: 7000枚突破率が低い（約0.3〜0.8%、資料27%）、GGOモード相当の特殊モード・メニュー示唆・ミニキャラ示唆は未実装、サークル内停止は抽選結果の演出（実リール制御ではない）
  - 管理コンソール: 機種選択（台ごと変更・追加時指定）、機種別モード名、gun は CZ 回数表示
  - テスト33件・SQLスモーク合格。本番: migration 適用、Edge Function v5 デプロイ（esbuild で1ファイル化）
  - 104番台は適用時に着席中だったため PARTY のまま（管理コンソールで変更可）

## 未検証・未実施
- [ ] Supabase Auth の Site URL を公開 URL に設定（メール確認リンクの戻り先。未設定だと localhost に飛ぶ）
- [ ] 本番接続のブラウザ UI 通し確認（API レベルの結合テストは合格済み）
- [ ] 匿名サインイン（ゲスト）の有効化: ダッシュボード Authentication → Sign In / Providers で手動設定が必要
- [ ] 管理者アカウントの付与（README の SQL）
- [ ] 実機 iPad Safari での操作確認（音・タッチ遅延）
- [ ] 100人規模の同時接続・負荷試験（未実施。台単位の行ロック + 楽観ロック設計のみ）
- [ ] 管理コンソールの Supabase 環境での動作（ローカルデモでは台設定変更・台追加・メダル付与・ログ・設定画面を Playwright で確認済み）

## 次の作業
1. 匿名サインイン有効化 → build 版で本番接続のブラウザ UI 確認
3. 実機 iPad での操作感の調整
