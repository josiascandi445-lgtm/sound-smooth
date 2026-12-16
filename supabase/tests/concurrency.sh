#!/usr/bin/env bash
# Concorrência (webhook × eliminação). Usa a base `sstest` já migrada por run.sh. Só PostgreSQL local descartável.
set -euo pipefail
cd "$(dirname "$0")/../.."
Q="psql -X -q -At -v ON_ERROR_STOP=1 -d sstest"
fail() { echo "FALHOU: $1"; exit 1; }
seed() { # $1 = sufixo (ids únicos por cenário)
  $Q <<SQL
insert into auth.users(id,email) values ('e000000$1-0000-4000-8000-00000000000e','e$1@ex.com');
insert into public.paddle_customers(user_id,paddle_customer_id,environment) values ('e000000$1-0000-4000-8000-00000000000e','ctm_E$1','sandbox');
SQL
}
EV() { echo "{\"event_id\":\"$1\",\"event_type\":\"transaction.completed\",\"occurred_at\":\"2026-12-16T10:00:00Z\",\"data\":{\"id\":\"txn_$1\",\"customer_id\":\"ctm_E$2\",\"created_at\":\"2026-12-01T00:00:00Z\",\"custom_data\":{\"user_id\":\"e000000$2-0000-4000-8000-00000000000e\"},\"email\":\"x@ex.com\"}}"; }

# --- 1) a eliminação tem o lock; o webhook chega a meio e tem de esperar, ficando classificado como erased
seed 1
( $Q -c "begin; delete from auth.users where id='e0000001-0000-4000-8000-00000000000e'; select pg_sleep(2); commit;" >/dev/null ) &
sleep 0.7
R=$($Q -c "select public.record_paddle_event('$(EV w1 1)'::jsonb,'sandbox')")
wait
echo "$R" | grep -q '"erased": true' || fail "webhook a meio da eliminação devia sair erased: $R"
[ "$($Q -c "select payload #>> '{data,customer_id}' is null and erased from public.paddle_events where event_id='w1'")" = t ] || fail "evento w1 com id de cliente"

# --- 2) o webhook tem o lock; a eliminação espera e o trigger limpa o evento acabado de gravar
seed 2
( $Q -c "begin; select public.record_paddle_event('$(EV w2 2)'::jsonb,'sandbox'); select pg_sleep(2); commit;" >/dev/null ) &
sleep 0.7
$Q -c "delete from auth.users where id='e0000002-0000-4000-8000-00000000000e'"
wait
[ "$($Q -c "select payload #>> '{data,customer_id}' is null and erased from public.paddle_events where event_id='w2'")" = t ] || fail "evento w2 gravado a meio ficou com id de cliente"

# --- 3) dois webhooks iguais em simultâneo: exatamente um 'new' (idempotência)
OUT=$( (for i in 1 2 3 4; do $Q -c "select public.record_paddle_event('$(EV dup 9)'::jsonb,'sandbox')->>'state'" & done; wait) | sort | uniq -c | tr -s ' ')
echo "$OUT" | grep -q "1 new" && echo "$OUT" | grep -q "3 retry" || fail "idempotência concorrente: $OUT"
[ "$($Q -c "select count(*) from public.paddle_events where event_id='dup'")" = 1 ] || fail "evento duplicado gravado"

# --- 4) webhook de outro cliente não é bloqueado por uma eliminação em curso
seed 4
( $Q -c "begin; delete from auth.users where id='e0000004-0000-4000-8000-00000000000e'; select pg_sleep(2.5); commit;" >/dev/null ) &
sleep 0.7
T0=$(date +%s%N)
R=$($Q -c "select public.record_paddle_event('$(EV iso 5)'::jsonb,'sandbox')->>'state'")
MS=$(( ($(date +%s%N) - T0) / 1000000 ))
wait
[ "$R" = new ] && [ "$MS" -lt 1500 ] || fail "outro cliente bloqueado ($R, ${MS}ms)"

# --- 5) webhook grava uma subscrição ativa; a eliminação espera, vê-a e aborta sem alterar nada
seed 6
$Q -c "insert into public.plans(id,name) values ('vip','VIP') on conflict do nothing"
( $Q -c "begin; insert into public.subscriptions(paddle_subscription_id,environment,user_id,plan_id,paddle_price_id,status,status_changed_at,last_event_at) values ('sub_E6','sandbox','e0000006-0000-4000-8000-00000000000e','vip','p','active',now(),now()); select pg_sleep(2); commit;" >/dev/null ) &
sleep 0.7
if $Q -c "delete from auth.users where id='e0000006-0000-4000-8000-00000000000e'" 2>/dev/null; then fail "eliminação com subscrição ativa devia abortar"; fi
wait
[ "$($Q -c "select count(*) from auth.users where id='e0000006-0000-4000-8000-00000000000e'")" = 1 ] || fail "utilizador apagado apesar da subscrição"
[ "$($Q -c "select count(*) from public.erased_subjects where subject_hash=public.sha256_hex('ctm_E6')")" = 0 ] || fail "tombstone parcial"
echo "TESTES DE CONCORRÊNCIA: OK"
