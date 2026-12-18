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
  - Edge Function `slot` v1 デプロイ（ACTIVE, verify_jwt）
  - `.env.production` に URL / publishable key を設定（`npm run build` で本番接続）
- [x] バグ修正: ボーナス後AT抽選が反映されない不具合 → 修正後に機械割再調整（設定1≈99.1% 〜 設定6≈109.4%）

## 未検証・未実施
- [ ] 本番 Supabase での結合テスト（このコンテナからは *.supabase.co への通信が許可されておらず未実施）
- [ ] 匿名サインイン（ゲスト）の有効化: ダッシュボード Authentication → Sign In / Providers で手動設定が必要
- [ ] 管理者アカウントの付与（README の SQL）
- [ ] 実機 iPad Safari での操作確認（音・タッチ遅延）
- [ ] 100人規模の同時接続・負荷試験（未実施。台単位の行ロック + 楽観ロック設計のみ）
- [ ] 管理コンソールの Supabase 環境での動作（ローカルデモでは台設定変更・台追加・メダル付与・ログ・設定画面を Playwright で確認済み）

## 次の作業
1. 匿名サインイン有効化 → `npm run dev -- --mode production` か build 版で本番接続の動作確認 → Edge Function ログ確認
2. 実機 iPad での操作感の調整
