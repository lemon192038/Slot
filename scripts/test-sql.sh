#!/usr/bin/env bash
# ローカル PostgreSQL でマイグレーションとRPCのスモークテストを実行する
# 使い方: PGHOST=/path/to/socket PGPORT=5499 PGUSER=postgres scripts/test-sql.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=slot_test_$$
psql -q -c "create database $DB"
trap 'psql -q -c "drop database $DB"' EXIT
psql -q -d "$DB" -v ON_ERROR_STOP=0 -f supabase/tests/stub.sql >/dev/null 2>&1 || true
for f in supabase/migrations/*.sql; do psql -q -d "$DB" -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>&1 || { echo "FAILED: $f"; exit 1; }; done
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/smoke.sql | grep -q ALL_OK && echo "SQL smoke test: OK"
