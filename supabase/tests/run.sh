#!/usr/bin/env bash
# Corre os testes SQL da migração 0004 contra um PostgreSQL LOCAL e DESCARTÁVEL (cria e apaga a base `sstest`).
# Nunca aponte isto para o Supabase real. Uso:  PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
P="psql -X -q -v ON_ERROR_STOP=1"
$P -d postgres -c "drop database if exists sstest" -c "create database sstest" >/dev/null
trap '$P -d postgres -c "drop database if exists sstest" >/dev/null 2>&1 || true' EXIT
for f in supabase/tests/stub_auth.sql supabase/migrations/0001_foundation.sql supabase/migrations/0002_accounts_admin.sql supabase/migrations/0003_account_deletion.sql supabase/migrations/0004_erasure_guard.sql; do $P -d sstest -f "$f" 2>&1 | grep -v "NOTICE" || true; done
# a 0004 tem de ser repetível
$P -d sstest -f supabase/migrations/0004_erasure_guard.sql 2>&1 | grep -v NOTICE || true
$P -d sstest -f supabase/tests/0004_erasure.sql 2>&1 | grep -v NOTICE
bash supabase/tests/concurrency.sh
