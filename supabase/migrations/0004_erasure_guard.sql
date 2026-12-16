-- Sound Smooth · eliminação de contas atómica e eventos da Paddle sempre minimizados.
-- Estende a 0001–0003. Testada contra PostgreSQL 16 com um esquema `auth` simulado (supabase/tests/); NÃO testada contra um
-- projeto Supabase real. NÃO a execute em produção sem a experimentar antes num projeto de teste.
--
-- O que muda
--  1. Eventos da Paddle: o payload completo NUNCA é guardado. Um trigger reduz qualquer INSERT/UPDATE do payload a uma lista
--     de permissões de dados financeiros (a redução é idempotente: reduzir de novo não altera, e não há como "restaurar").
--  2. `record_paddle_event` regista o evento de forma idempotente e diz se pertence a um sujeito já eliminado.
--  3. A limpeza deixa de ser um passo separado: passa a ser um trigger BEFORE DELETE em `profiles`. Corre dentro da mesma
--     transação que apaga o utilizador (Supabase Auth → cascata) — ou tudo faz commit, ou nada acontece.
--  4. `erased_subjects` (só hashes SHA-256) impede que eventos de clientes eliminados voltem a ser tratados como de uma conta.
--  5. `prepare_user_erasure` só valida e regista a intenção (ids de clientes Paddle descobertos); não altera dados.
--  6. Remove `erase_user_account` (0003), que alterava dados antes de a eliminação estar confirmada.
--
-- ORDEM: aplicar esta migração ANTES de publicar o código que a usa. Se o código novo correr sem ela, o webhook responde 503
-- (a Paddle volta a tentar) e NÃO guarda nada.

create or replace function public.sha256_hex(t text) returns text
language sql immutable set search_path = pg_temp as $$ select encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;

create or replace function public.try_timestamptz(t text) returns timestamptz
language plpgsql stable set search_path = pg_temp as $$ begin return t::timestamptz; exception when others then return null; end $$;

create or replace function public.try_uuid(t text) returns uuid
language plpgsql immutable set search_path = pg_temp as $$ begin return t::uuid; exception when others then return null; end $$;

-- Redução de um evento da Paddle (lista de permissões). IDEMPOTENTE: redact(redact(x)) = redact(x).
create or replace function public.redact_paddle_event(p jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'redacted', true,
    'event_id', p->'event_id', 'event_type', p->'event_type', 'occurred_at', p->'occurred_at', 'notification_id', p->'notification_id',
    'data', jsonb_build_object(
      'id', p#>'{data,id}', 'status', p#>'{data,status}', 'customer_id', p#>'{data,customer_id}',
      'subscription_id', p#>'{data,subscription_id}', 'currency_code', p#>'{data,currency_code}', 'origin', p#>'{data,origin}',
      'created_at', p#>'{data,created_at}', 'billed_at', p#>'{data,billed_at}',
      'totals', coalesce(p#>'{data,details,totals}', p#>'{data,totals}'),
      'current_billing_period', p#>'{data,current_billing_period}',
      'scheduled_change', p#>'{data,scheduled_change}', 'canceled_at', p#>'{data,canceled_at}',
      'items', (select jsonb_agg(jsonb_build_object('price_id', coalesce(i#>'{price,id}', i->'price_id')))
                from jsonb_array_elements(case when jsonb_typeof(p#>'{data,items}') = 'array' then p#>'{data,items}' else '[]'::jsonb end) i)
    )
  ))
$$;

-- `erased`: o evento pertence a um sujeito eliminado. É MONÓTONO (nunca volta a false) e impede que o id do cliente regresse ao payload.
alter table public.paddle_events add column if not exists erased boolean not null default false;

-- Defesa em profundidade: mesmo uma escrita direta (código antigo, SQL manual) fica reduzida, e um evento `erased` nunca
-- recupera identificadores, mesmo que alguém tente gravar de novo o payload completo.
create or replace function public.paddle_events_reduce() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and old.erased then new.erased := true; end if;
  new.payload := public.redact_paddle_event(new.payload);
  if new.erased then
    new.payload := new.payload #- '{data,customer_id}';
    if new.event_type like 'customer.%' then new.payload := new.payload #- '{data,id}'; end if;
  end if;
  return new;
end $$;
drop trigger if exists paddle_events_reduce on public.paddle_events;
create trigger paddle_events_reduce before insert or update of payload, erased on public.paddle_events
  for each row execute function public.paddle_events_reduce();

create index if not exists paddle_events_customer on public.paddle_events ((payload #>> '{data,customer_id}'));

-- Sujeitos eliminados: só hashes. NUNCA se removem (uma nova associação do mesmo cliente é decidida pela "era" da entidade).
create table if not exists public.erased_subjects (
  kind text not null check (kind in ('user', 'customer')),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  erased_at timestamptz not null default now(),
  primary key (kind, subject_hash)
);
alter table public.erased_subjects enable row level security; -- sem políticas: só a service role / funções

-- Intenção de eliminação (ids de clientes Paddle descobertos durante a verificação). Apagada em cascata com o perfil.
create table if not exists public.erasure_requests (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  customer_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.erasure_requests enable row level security;

-- Serializa eventos e eliminações do mesmo sujeito (locks consultivos de transação, sempre na mesma ordem → sem deadlocks).
create or replace function public.lock_erasure_subjects(p_hashes text[]) returns void
language plpgsql set search_path = pg_temp as $$
declare k bigint;
begin
  for k in select distinct hashtextextended('ss-erasure:' || h, 0) from unnest(p_hashes) h where h is not null order by 1 loop
    perform pg_advisory_xact_lock(k);
  end loop;
end $$;

-- Regista o evento (idempotente por event_id) e classifica-o. O corpo completo só passa por aqui: o que se guarda é a versão reduzida.
--   state  : 'new' | 'retry' (já recebido, por concluir) | 'done' (já concluído)
--   erased : o evento pertence a um sujeito eliminado e NÃO pode ser associado a nenhuma conta.
-- Regra de "era": para um cliente eliminado, o evento é de um sujeito eliminado se a entidade (data.created_at) foi criada ANTES
-- da eliminação. Só entidades criadas depois (ex.: nova compra da mesma pessoa com uma conta nova) podem associar-se.
-- Sem created_at: só é nova associação com prova (custom_data.user_id de uma conta existente) e evento posterior à eliminação.
create or replace function public.record_paddle_event(p_event jsonb, p_env text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id text := p_event->>'event_id';
  v_type text := p_event->>'event_type';
  v_occurred timestamptz := public.try_timestamptz(p_event->>'occurred_at');
  v_created timestamptz := public.try_timestamptz(p_event#>>'{data,created_at}');
  v_customer text;
  v_user uuid;
  v_h_cust text;
  v_h_user text;
  v_ts timestamptz;
  v_erased boolean := false;
  v_rows int;
  v_processed boolean;
begin
  if p_env is null or p_env not in ('sandbox', 'live') then raise exception 'bad_environment'; end if;
  if v_id is null or v_type is null or v_occurred is null then raise exception 'bad_event'; end if;

  v_customer := coalesce(nullif(p_event#>>'{data,customer_id}', ''), case when v_type like 'customer.%' then nullif(p_event#>>'{data,id}', '') end);
  v_user := public.try_uuid(p_event#>>'{data,custom_data,user_id}');
  v_h_cust := case when v_customer is not null then public.sha256_hex(v_customer) end;
  v_h_user := case when v_user is not null then public.sha256_hex(v_user::text) end;

  perform public.lock_erasure_subjects(array[v_h_cust, v_h_user]);

  if v_h_user is not null and exists (select 1 from public.erased_subjects where kind = 'user' and subject_hash = v_h_user) then
    v_erased := true; -- o id de uma conta eliminada nunca volta a existir
  elsif v_h_cust is not null then
    select erased_at into v_ts from public.erased_subjects where kind = 'customer' and subject_hash = v_h_cust;
    if v_ts is not null then
      if v_created is not null then v_erased := v_created < v_ts;
      else v_erased := not (v_user is not null and exists (select 1 from public.profiles where id = v_user) and v_occurred >= v_ts);
      end if;
    end if;
  end if;

  -- o trigger paddle_events_reduce reduz o payload (e retira o cliente se erased)
  insert into public.paddle_events (event_id, environment, event_type, occurred_at, notification_id, payload, processed, erased)
  values (v_id, p_env, v_type, v_occurred, nullif(p_event->>'notification_id', ''), p_event, false, v_erased)
  on conflict (event_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 1 then return jsonb_build_object('state', 'new', 'erased', v_erased); end if;

  select processed into v_processed from public.paddle_events where event_id = v_id;
  return jsonb_build_object('state', case when coalesce(v_processed, false) then 'done' else 'retry' end, 'erased', v_erased);
end $$;

-- Validações da eliminação + registo da intenção. NÃO altera dados da conta nem eventos.
create or replace function public.prepare_user_erasure(p_user uuid, p_customer_ids text[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
  v_ids text[];
begin
  select status into v_status from public.profiles where id = p_user for update;
  if not found then raise exception 'user_not_found'; end if;
  if v_status = 'suspended' then raise exception 'account_suspended'; end if;
  if exists (select 1 from public.subscriptions where user_id = p_user and status <> 'canceled') then raise exception 'active_subscription'; end if;
  if exists (select 1 from public.admin_roles where user_id = p_user and role = 'admin')
     and (select count(*) from public.admin_roles where role = 'admin') <= 1 then raise exception 'last_admin'; end if;

  select coalesce(array_agg(distinct c), '{}'::text[]) into v_ids
    from (select c from unnest(coalesce(p_customer_ids, '{}'::text[])) c where c ~ '^[A-Za-z0-9_]{3,64}$' limit 20) s;
  insert into public.erasure_requests (user_id, customer_ids) values (p_user, v_ids)
  on conflict (user_id) do update set customer_ids = excluded.customer_ids, created_at = now();
  return jsonb_build_object('ok', true, 'customers', coalesce(array_length(v_ids, 1), 0));
end $$;

-- A LIMPEZA. Corre na mesma transação que apaga o perfil (cascata do Supabase Auth, ou DELETE manual).
create or replace function public.profile_before_delete() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash text := public.sha256_hex(old.id::text);
  v_email text := old.email;
  v_customers text[];
  v_hashes text[];
  v_c text;
  v_events int := 0;
  v_audit int := 0;
  v_errors int := 0;
begin
  select coalesce(array_agg(distinct c), '{}'::text[]) into v_customers from (
    select paddle_customer_id c from public.paddle_customers where user_id = old.id
    union
    select unnest(customer_ids) from public.erasure_requests where user_id = old.id
  ) s;
  select array[v_hash] || coalesce(array_agg(public.sha256_hex(c)), '{}'::text[]) into v_hashes from unnest(v_customers) c;
  perform public.lock_erasure_subjects(v_hashes);

  -- barreira final, atómica com a eliminação: nunca apagar com uma subscrição por cancelar
  if exists (select 1 from public.subscriptions where user_id = old.id and status <> 'canceled') then raise exception 'active_subscription'; end if;

  insert into public.erased_subjects (kind, subject_hash, erased_at) values ('user', v_hash, now())
  on conflict (kind, subject_hash) do update set erased_at = greatest(public.erased_subjects.erased_at, excluded.erased_at);
  foreach v_c in array v_customers loop
    insert into public.erased_subjects (kind, subject_hash, erased_at) values ('customer', public.sha256_hex(v_c), now())
    on conflict (kind, subject_hash) do update set erased_at = greatest(public.erased_subjects.erased_at, excluded.erased_at);
  end loop;

  -- remove dos eventos o identificador do cliente (fica só o essencial financeiro)
  update public.paddle_events
     set erased = true -- o trigger paddle_events_reduce retira o identificador do cliente
   where payload #>> '{data,customer_id}' = any (v_customers)
      or (event_type like 'customer.%' and payload #>> '{data,id}' = any (v_customers));
  get diagnostics v_events = row_count;

  update public.audit_log set target_user_id = null, detail = jsonb_build_object('redacted', true) where target_user_id = old.id;
  get diagnostics v_audit = row_count;

  update public.error_log set message = '[removido]', detail = null
   where detail::text like '%' || old.id::text || '%'
      or (v_email is not null and v_email <> '' and (message ilike '%' || v_email || '%' or detail::text ilike '%' || v_email || '%'));
  get diagnostics v_errors = row_count;

  insert into public.audit_log (actor, action, target_user_id, detail)
  values (null, 'account.erased', null,
          jsonb_build_object('subject', v_hash, 'source', 'database', 'customers', coalesce(array_length(v_customers, 1), 0), 'events_stripped', v_events, 'audit_anonymised', v_audit, 'errors_cleaned', v_errors));
  return old;
end $$;
drop trigger if exists profiles_before_delete on public.profiles;
create trigger profiles_before_delete before delete on public.profiles for each row execute function public.profile_before_delete();

drop function if exists public.erase_user_account(uuid, text);

-- Só o backend (service role) executa; o cliente (anon/authenticated) nunca.
revoke all on function public.record_paddle_event(jsonb, text) from public, anon, authenticated;
revoke all on function public.prepare_user_erasure(uuid, text[]) from public, anon, authenticated;
revoke all on function public.profile_before_delete() from public, anon, authenticated;
revoke all on function public.lock_erasure_subjects(text[]) from public, anon, authenticated;
grant execute on function public.record_paddle_event(jsonb, text) to service_role;
grant execute on function public.prepare_user_erasure(uuid, text[]) to service_role;

-- Eventos já guardados (anteriores a esta migração): reduz também. IRREVERSÍVEL para o payload completo (a Paddle conserva o
-- registo das notificações no painel dela). Comente este UPDATE se quiser manter os payloads antigos.
update public.paddle_events set payload = public.redact_paddle_event(payload) where coalesce(payload->>'redacted', 'false') <> 'true';
