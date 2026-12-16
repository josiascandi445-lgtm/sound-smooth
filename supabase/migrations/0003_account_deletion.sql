-- Sound Smooth · eliminação segura de contas (autosserviço).
-- Estende a 0001 e a 0002 (não altera tabelas existentes). Testada contra PostgreSQL 16 com um esquema `auth` simulado;
-- NÃO testada contra um projeto Supabase real: aplicar primeiro num projeto de teste (ver docs/ACCOUNTS_AND_ADMIN.md).
--
-- O que faz: prepara a eliminação de uma conta dentro de UMA transação (tudo ou nada):
--   • reduz os eventos da Paddle ligados ao utilizador aos dados financeiros essenciais (sem e-mail, nome, morada, custom_data…);
--   • anonimiza as entradas de auditoria sobre a conta (sem motivo livre e sem identificador do utilizador);
--   • limpa do registo de erros o que mencione o utilizador;
--   • regista a operação com um identificador em hash (nunca o e-mail nem o id).
-- Não apaga o utilizador: isso é feito a seguir pelo backend através do Supabase Auth (Admin API), o que elimina em cascata
-- o perfil, as preferências, as subscrições, a ligação ao cliente Paddle e as concessões de plano. As `transactions` ficam
-- (user_id passa a NULL por `on delete set null`).

-- Redução de um evento da Paddle: lista de permissões (só o que serve para faturação/contabilidade).
create or replace function public.redact_paddle_event(p jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'redacted', true,
    'event_id', p->'event_id', 'event_type', p->'event_type', 'occurred_at', p->'occurred_at', 'notification_id', p->'notification_id',
    'data', jsonb_build_object(
      'id', p#>'{data,id}', 'status', p#>'{data,status}', 'customer_id', p#>'{data,customer_id}',
      'subscription_id', p#>'{data,subscription_id}', 'currency_code', p#>'{data,currency_code}', 'origin', p#>'{data,origin}',
      'billed_at', p#>'{data,billed_at}', 'totals', p#>'{data,details,totals}', 'current_billing_period', p#>'{data,current_billing_period}',
      'scheduled_change', p#>'{data,scheduled_change}', 'canceled_at', p#>'{data,canceled_at}',
      'items', (select jsonb_agg(jsonb_build_object('price_id', i#>'{price,id}'))
                from jsonb_array_elements(case when jsonb_typeof(p#>'{data,items}') = 'array' then p#>'{data,items}' else '[]'::jsonb end) i)
    )
  ))
$$;

create or replace function public.erase_user_account(p_user uuid, p_subject_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status text;
  v_email text;
  v_customers text[];
  v_events int := 0;
  v_audit int := 0;
  v_errors int := 0;
begin
  if p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad_subject_hash'; end if;

  -- bloqueia a linha do perfil: uma eliminação de cada vez por conta
  select status, email into v_status, v_email from public.profiles where id = p_user for update;
  if v_status = 'suspended' then raise exception 'account_suspended'; end if;

  -- última barreira (o backend já verificou na Paddle): nunca avançar com uma subscrição por cancelar
  if exists (select 1 from public.subscriptions where user_id = p_user and status <> 'canceled') then raise exception 'active_subscription'; end if;

  -- nunca ficar sem administradores
  if exists (select 1 from public.admin_roles where user_id = p_user and role = 'admin')
     and (select count(*) from public.admin_roles where role = 'admin') <= 1 then raise exception 'last_admin'; end if;

  select coalesce(array_agg(paddle_customer_id), '{}'::text[]) into v_customers from public.paddle_customers where user_id = p_user;

  update public.paddle_events e set payload = public.redact_paddle_event(e.payload)
   where coalesce(e.payload->>'redacted', 'false') <> 'true'
     and (e.payload #>> '{data,custom_data,user_id}' = p_user::text
          or e.payload #>> '{data,customer_id}' = any (v_customers)
          or (e.event_type like 'customer.%' and e.payload #>> '{data,id}' = any (v_customers)));
  get diagnostics v_events = row_count;

  update public.audit_log set target_user_id = null, detail = jsonb_build_object('redacted', true) where target_user_id = p_user;
  get diagnostics v_audit = row_count;

  update public.error_log set message = '[removido]', detail = null
   where detail::text like '%' || p_user::text || '%'
      or (v_email is not null and v_email <> '' and (message ilike '%' || v_email || '%' or detail::text ilike '%' || v_email || '%'));
  get diagnostics v_errors = row_count;

  insert into public.audit_log (actor, action, target_user_id, detail)
  values (null, 'account.erasure_started', null,
          jsonb_build_object('subject', p_subject_hash, 'source', 'self_service', 'events_redacted', v_events, 'audit_anonymised', v_audit, 'errors_cleaned', v_errors));

  return jsonb_build_object('events_redacted', v_events, 'audit_anonymised', v_audit, 'errors_cleaned', v_errors);
end $$;

-- Só o backend (service role) pode executar. Nunca o cliente (anon/authenticated).
revoke all on function public.erase_user_account(uuid, text) from public, anon, authenticated;
grant execute on function public.erase_user_account(uuid, text) to service_role;
