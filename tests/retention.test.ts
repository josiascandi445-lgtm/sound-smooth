import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// Guarda: a Política de Privacidade descreve o que é removido/conservado ao eliminar uma conta.
// Se o esquema mudar (outra tabela com dados pessoais, outra regra on delete), este teste falha e o texto tem de ser revisto.
const sql = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n');

function tables(): Map<string, string> {
  const m = new Map<string, string>();
  for (const x of sql.matchAll(/create table if not exists public\.(\w+) \(([\s\S]*?)\n\);/g)) m.set(x[1], x[2]);
  return m;
}
const rule = (body: string): string | null => {
  const r = body.match(/references public\.profiles\(id\)(?: on delete (cascade|set null))?/);
  return r ? (r[1] ?? 'no action') : null;
};

test('eliminação de conta: tabelas removidas em cascata, anonimizadas e conservadas coincidem com a Política de Privacidade', () => {
  const t = tables();
  const cascade: string[] = [], setNull: string[] = [], noFk: string[] = [];
  for (const [name, body] of t) {
    const r = rule(body);
    if (r === 'cascade') cascade.push(name);
    else if (r === 'set null') setNull.push(name);
    else if (r) assert.fail(`${name}: regra ${r} não documentada`);
    else noFk.push(name);
  }
  assert.deepEqual(cascade.sort(), ['admin_roles', 'erasure_requests', 'manual_plan_grants', 'paddle_customers', 'subscriptions', 'user_limit_overrides', 'user_preferences']);
  assert.deepEqual(setNull, ['transactions']);
  // sem ligação à conta: conservadas (a política diz que não são eliminadas automaticamente)
  for (const keep of ['paddle_events', 'audit_log', 'error_log', 'erased_subjects']) assert.ok(noFk.includes(keep), `${keep} deixou de ser independente da conta`);
  assert.match(sql, /profiles \([\s\S]*?id uuid primary key references auth\.users\(id\) on delete cascade/);
});

test('nenhuma limpeza automática de dados no esquema nem nas funções (a política diz que não há eliminação automática)', () => {
  assert.doesNotMatch(sql, /pg_cron|cron\.schedule|delete from public\.(paddle_events|audit_log|error_log|transactions)/i);
});

test('migração 0003: função de eliminação só para o backend e com as barreiras da política', () => {
  const m = readFileSync('supabase/migrations/0003_account_deletion.sql', 'utf8');
  assert.match(m, /revoke all on function public\.erase_user_account\(uuid, text\) from public, anon, authenticated/);
  assert.match(m, /grant execute on function public\.erase_user_account\(uuid, text\) to service_role/);
  for (const g of ["raise exception 'active_subscription'", "raise exception 'last_admin'", "raise exception 'account_suspended'"]) assert.ok(m.includes(g), g);
  // não apaga dados financeiros nem o utilizador (isso é feito pelo Supabase Auth, em cascata)
  assert.doesNotMatch(m, /delete\s+from\s+(public\.)?(transactions|paddle_events|subscriptions|profiles)|delete\s+from\s+auth\./i);
  assert.doesNotMatch(m, /drop\s+table|truncate/i);
});

test('migração 0004: limpeza atómica (trigger), eventos sempre reduzidos, tombstones permanentes e sem caminho que guarde payload completo', () => {
  const m = readFileSync('supabase/migrations/0004_erasure_guard.sql', 'utf8');
  assert.match(m, /create trigger profiles_before_delete before delete on public\.profiles/);
  assert.match(m, /create trigger paddle_events_reduce before insert or update of payload, erased on public\.paddle_events/);
  assert.match(m, /drop function if exists public\.erase_user_account\(uuid, text\)/);
  for (const g of ['record_paddle_event(jsonb, text)', 'prepare_user_erasure(uuid, text[])']) {
    assert.ok(m.includes(`revoke all on function public.${g} from public, anon, authenticated`), `revoke ${g}`);
    assert.ok(m.includes(`grant execute on function public.${g} to service_role`), `grant ${g}`);
  }
  // as tombstones nunca se apagam; a "nova associação" decide-se pela era da entidade
  assert.doesNotMatch(m, /delete\s+from\s+public\.erased_subjects/i);
  assert.doesNotMatch(m, /delete\s+from\s+auth\./i);
});

test('o código nunca grava eventos da Paddle fora de record_paddle_event (sem caminho que guarde o payload completo)', () => {
  const files = ['functions/_lib/paddleStore.ts', 'functions/api/webhooks/paddle.ts', 'shared/paddle.ts'];
  for (const f of files) {
    const t = readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /(insertIfAbsent|upsert|insert)\(\s*'paddle_events'/, `${f} escreve diretamente em paddle_events`);
  }
  assert.match(readFileSync('functions/_lib/paddleStore.ts', 'utf8'), /rpc<[^>]*>\('record_paddle_event'/);
});
