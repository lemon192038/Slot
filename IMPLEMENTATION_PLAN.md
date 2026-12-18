# 実装計画

## 構成
- `supabase/functions/_shared/core/` … リール配列・入賞判定・スベリ制御(control)・抽選テーブル(roles)・状態遷移(machine)
- `supabase/functions/_shared/server.ts` … GameServer（state / lever / settle / leave）。Store インターフェース越しに DB 操作
- `supabase/functions/slot/` … Edge Function（Supabase Store 実装）
- `supabase/migrations/` … テーブル・RLS・RPC（get_hall / sit_machine / commit_game / admin_*）
- `src/backend/` … Backend 抽象（Supabase / ローカルデモ）
- `src/game/` … 図柄描画・リール・液晶演出・サウンド・遊技画面
- `src/main.ts` … ログイン・ホール、`src/admin/` … 管理コンソール

## 依存順
1. core（制御・抽選・状態遷移）→ テスト・シミュレータで検証
2. server.ts → DB スキーマ/RPC → Edge Function
3. Backend 抽象 → ローカルデモ → 画面（ホール・遊技・管理）
4. Supabase 実環境へのデプロイと結合確認

## 今後の拡張候補
- 押下タイミングのサーバー検証（リール回転開始時刻からの推定）による目押し不正対策
- 演出バリエーション追加、キャラクター素材（オリジナル）
- 負荷試験（同時接続数）とレート制限
