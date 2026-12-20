// Edge Function 用のサーバー共通モジュール（_shared/server.ts と抽選コア）を1ファイルにまとめ、
// 公開サイトに内容ハッシュ付きの固定名で置く（dist/edge/server-<hash>.js）。
// MCP 経由のデプロイでは index.ts からこのURLを import する（デプロイ時に取り込まれ固定される）。
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
const r = await build({ entryPoints: ['supabase/functions/_shared/server.ts'], bundle: true, format: 'esm', platform: 'neutral', minify: true, write: false });
const code = r.outputFiles[0].text;
const h = createHash('sha256').update(code).digest('hex').slice(0, 12);
mkdirSync('dist/edge', { recursive: true });
writeFileSync(`dist/edge/server-${h}.js`, code);
console.log(`edge module: /edge/server-${h}.js (${code.length} bytes)`);
