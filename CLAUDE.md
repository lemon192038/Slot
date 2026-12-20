# CLAUDE.md（常に守るルール）
- 返答・進捗報告は日本語で簡潔に。ソースやログを大量に貼らない。
- 抽選ロジックは `supabase/functions/_shared/core/` に一本化（クライアント・Edge Function・ローカルデモ・シミュレータで共有）。重複実装しない。
- 抽選はレバーオン時（`lever()`）、払い出し確定は全停止後（`settle()`）。どちらもサーバー（GameServer）で実行。
- リール配列/制御を変えたら `npm test`（全押し位置検査）を必ず通す。確率を変えたら `npm run sim` で機械割を確認する。
- DB 変更は新しいマイグレーションファイルを追加（既存ファイルは編集しない／冪等に書く）。`scripts/test-sql.sh` で検証。
- 実在機種の版権要素（キャラ・名称・映像・音）は使わない。オリジナル演出のみ。
- iPad Safari を考慮（pointerdown・タッチ領域・AudioContext のユーザー操作解錠）。
- 作業状況は PROGRESS.md に記録。
- Edge Function の本番デプロイは、push 済みコミットの SHA を使い index.ts から `https://raw.githubusercontent.com/lemon192038/slot/<sha>/supabase/functions/_shared/server.ts` を import して MCP で deploy する（リポジトリは公開）。
