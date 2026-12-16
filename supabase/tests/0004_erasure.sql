-- Testes SQL da migração 0004 (PostgreSQL real). Corre com supabase/tests/run.sh numa base DESCARTÁVEL.
\set ON_ERROR_STOP on
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALHOU: %', m; end if; end $$;
create or replace function pg_temp.fails(sql text, expected text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'FALHOU: devia ter falhado com % (%)', expected, sql;
  exception when others then if sqlerrm <> expected then raise exception 'FALHOU: esperado % mas foi % (%)', expected, sqlerrm, sql; end if; end;
end $$;

insert into public.plans(id,name) values ('free','Free'),('vip','VIP') on conflict do nothing;
insert into auth.users(id,email) values
 ('a0000000-0000-4000-8000-00000000000a','ana@ex.com'), ('b0000000-0000-4000-8000-00000000000b','bia@ex.com'),
 ('c0000000-0000-4000-8000-00000000000c','adm@ex.com'), ('d0000000-0000-4000-8000-00000000000d','dan@ex.com');
insert into public.admin_roles values ('c0000000-0000-4000-8000-00000000000c','admin');
insert into public.paddle_customers(user_id,paddle_customer_id,environment) values
 ('a0000000-0000-4000-8000-00000000000a','ctm_A','sandbox'), ('b0000000-0000-4000-8000-00000000000b','ctm_B','sandbox');
insert into public.subscriptions(paddle_subscription_id,environment,user_id,plan_id,paddle_price_id,status,status_changed_at,last_event_at) values
 ('sub_A','sandbox','a0000000-0000-4000-8000-00000000000a','vip','p','canceled',now(),now()),
 ('sub_B','sandbox','b0000000-0000-4000-8000-00000000000b','vip','p','active',now(),now());
insert into public.transactions values ('txn_A','sandbox','a0000000-0000-4000-8000-00000000000a','sub_A','completed','web','599','USD',now());

-- payload completo com dados pessoais (como a Paddle o envia)
create or replace function pg_temp.full(id text, typ text, cust text, usr text, created text) returns jsonb language sql as $$
  select jsonb_build_object('event_id',id,'event_type',typ,'occurred_at',to_jsonb(now()),'notification_id','ntf_'||id,
    'data', jsonb_build_object('id','txn_'||id,'status','completed','customer_id',cust,'currency_code','USD','created_at',created,
       'custom_data', jsonb_build_object('user_id',usr), 'email','pessoa@ex.com','name','Pessoa Real',
       'details', jsonb_build_object('totals', jsonb_build_object('total','599'), 'line_items', jsonb_build_array(jsonb_build_object('x',1))),
       'payments', jsonb_build_array(jsonb_build_object('method_details', jsonb_build_object('card', jsonb_build_object('last4','4242')))),
       'address', jsonb_build_object('city','Luanda'),
       'items', jsonb_build_array(jsonb_build_object('price', jsonb_build_object('id','pri_1')))))
$$;

-- T1 redução: permissões, idempotência
do $$ declare f jsonb := pg_temp.full('t1','transaction.completed','ctm_A','a0000000-0000-4000-8000-00000000000a', to_char(now() - interval '1 day','YYYY-MM-DD"T"HH24:MI:SS"Z"')); r jsonb := public.redact_paddle_event(f); begin
  perform pg_temp.ok(public.redact_paddle_event(r) = r, 'redact idempotente');
  perform pg_temp.ok(r::text !~* 'pessoa|4242|Luanda|custom_data|a0000000|email|last4|line_items', 'sem dados pessoais: '||r::text);
  perform pg_temp.ok(r#>>'{data,totals,total}' = '599' and r#>>'{data,items,0,price_id}' = 'pri_1' and r#>>'{data,customer_id}' = 'ctm_A', 'mantém o essencial financeiro');
end $$;

-- T2 escrita direta e UPDATE com payload completo ficam reduzidos (não há como restaurar)
insert into public.paddle_events(event_id,environment,event_type,occurred_at,payload) values ('t2','sandbox','transaction.completed',now(), pg_temp.full('t2','transaction.completed','ctm_B','b0000000-0000-4000-8000-00000000000b', '2026-12-01T00:00:00Z'));
update public.paddle_events set payload = pg_temp.full('t2','transaction.completed','ctm_B','b0000000-0000-4000-8000-00000000000b','2026-12-01T00:00:00Z') where event_id='t2';
do $$ begin perform pg_temp.ok((select payload::text !~* 'pessoa|4242|Luanda|custom_data|email' from public.paddle_events where event_id='t2'), 'insert/update diretos ficam reduzidos'); end $$;

-- T3 record_paddle_event: new / retry / done, e um duplicado com corpo diferente não altera o armazenado
do $$ declare e jsonb := pg_temp.full('t3','transaction.completed','ctm_B','b0000000-0000-4000-8000-00000000000b','2026-12-02T00:00:00Z'); r jsonb; before jsonb; begin
  r := public.record_paddle_event(e,'sandbox'); perform pg_temp.ok(r->>'state'='new' and (r->>'erased')::boolean = false, 'novo: '||r::text);
  before := (select payload from public.paddle_events where event_id='t3');
  perform pg_temp.ok(before::text !~* 'pessoa|4242|Luanda|custom_data|email', 'guardado reduzido');
  r := public.record_paddle_event(e,'sandbox'); perform pg_temp.ok(r->>'state'='retry', 'repetido por concluir = retry');
  r := public.record_paddle_event(jsonb_set(e,'{data,email}','"outro@ex.com"'),'sandbox'); perform pg_temp.ok((select payload from public.paddle_events where event_id='t3') = before, 'repetição não altera o payload');
  update public.paddle_events set processed = true where event_id='t3';
  r := public.record_paddle_event(e,'sandbox'); perform pg_temp.ok(r->>'state'='done', 'concluído = done');
  perform pg_temp.fails($q$select public.record_paddle_event('{"event_type":"x"}'::jsonb,'sandbox')$q$, 'bad_event');
  perform pg_temp.fails($q$select public.record_paddle_event('{"event_id":"z","event_type":"x","occurred_at":"2026-01-01T00:00:00Z"}'::jsonb,'prod')$q$, 'bad_environment');
end $$;

-- T5 prepare_user_erasure: validações e que NÃO altera dados
select pg_temp.fails($q$select public.prepare_user_erasure('b0000000-0000-4000-8000-00000000000b', '{}')$q$, 'active_subscription');
select pg_temp.fails($q$select public.prepare_user_erasure('c0000000-0000-4000-8000-00000000000c', '{}')$q$, 'last_admin');
select pg_temp.fails($q$select public.prepare_user_erasure('99999999-9999-4999-8999-999999999999', '{}')$q$, 'user_not_found');
update public.profiles set status='suspended' where id='d0000000-0000-4000-8000-00000000000d';
select pg_temp.fails($q$select public.prepare_user_erasure('d0000000-0000-4000-8000-00000000000d', '{}')$q$, 'account_suspended');
update public.profiles set status='active' where id='d0000000-0000-4000-8000-00000000000d';
select public.prepare_user_erasure('a0000000-0000-4000-8000-00000000000a', array['ctm_A','ctm_EXTRA','mau id!','x']);
do $$ begin
  perform pg_temp.ok((select customer_ids = array['ctm_A','ctm_EXTRA'] from public.erasure_requests where user_id='a0000000-0000-4000-8000-00000000000a'), 'ids sanitizados na intenção');
  perform pg_temp.ok((select count(*) from public.erased_subjects)=0 and (select count(*) from public.subscriptions)=2, 'prepare não altera dados');
end $$;
-- evento do cliente EXTRA (nunca ligado a paddle_customers) já guardado antes da eliminação
select public.record_paddle_event(pg_temp.full('ex1','transaction.completed','ctm_EXTRA','a0000000-0000-4000-8000-00000000000a','2026-12-01T00:00:00Z'),'sandbox');
select public.record_paddle_event(pg_temp.full('a1','transaction.completed','ctm_A','a0000000-0000-4000-8000-00000000000a','2026-12-01T00:00:00Z'),'sandbox');
select public.record_paddle_event(jsonb_build_object('event_id','ca','event_type','customer.updated','occurred_at',to_jsonb(now()),'data',jsonb_build_object('id','ctm_A','created_at','2026-11-01T00:00:00Z','email','ana@ex.com','name','Ana')),'sandbox');
insert into public.audit_log(actor,action,target_user_id,detail) values ('c0000000-0000-4000-8000-00000000000c','admin.suspend','a0000000-0000-4000-8000-00000000000a','{"reason":"nota privada"}'),('c0000000-0000-4000-8000-00000000000c','admin.suspend','b0000000-0000-4000-8000-00000000000b','{"reason":"outra"}');
insert into public.error_log(source,message,detail) values ('x','falha de ana@ex.com',null),('x','ok','{"u":"a0000000-0000-4000-8000-00000000000a"}'),('x','neutro',null);

-- T6 eliminação (cascata a partir de auth.users → trigger)
delete from auth.users where id='a0000000-0000-4000-8000-00000000000a';
do $$ begin
  perform pg_temp.ok((select count(*) from public.profiles where id='a0000000-0000-4000-8000-00000000000a')=0, 'perfil removido');
  perform pg_temp.ok((select count(*) from public.subscriptions where user_id='a0000000-0000-4000-8000-00000000000a')=0 and (select count(*) from public.paddle_customers where user_id='a0000000-0000-4000-8000-00000000000a')=0 and (select count(*) from public.erasure_requests)=0, 'cascata + intenção removidas');
  perform pg_temp.ok((select count(*) from public.transactions where paddle_transaction_id='txn_A' and user_id is null)=1, 'transação mantida sem utilizador');
  perform pg_temp.ok((select count(*) from public.erased_subjects where kind='user')=1 and (select count(*) from public.erased_subjects where kind='customer')=2, 'tombstones: 1 utilizador + 2 clientes (incl. o descoberto na Paddle)');
  perform pg_temp.ok(not exists (select 1 from public.erased_subjects where subject_hash ~ 'ctm|a0000000'), 'tombstones só com hashes');
  perform pg_temp.ok((select bool_and(erased and payload #>> '{data,customer_id}' is null) from public.paddle_events where event_id in ('ex1','a1','ca')), 'eventos do sujeito sem id de cliente e marcados erased');
  perform pg_temp.ok((select payload #>> '{data,id}' from public.paddle_events where event_id='ca') is null, 'customer.* sem data.id');
  perform pg_temp.ok((select payload #>> '{data,customer_id}' from public.paddle_events where event_id='t3') = 'ctm_B' and not (select erased from public.paddle_events where event_id='t3'), 'eventos de outro cliente intactos');
  perform pg_temp.ok((select count(*) from public.audit_log where action='admin.suspend' and target_user_id is null and detail = '{"redacted": true}')=1 and (select detail->>'reason' from public.audit_log where action='admin.suspend' and target_user_id is not null)='outra', 'auditoria anonimizada só da conta eliminada');
  perform pg_temp.ok((select count(*) from public.error_log where message='[removido]')=2 and (select count(*) from public.error_log where message='neutro')=1, 'erros limpos');
  perform pg_temp.ok((select count(*) from public.audit_log where action='account.erased' and detail ? 'subject' and detail::text !~ 'ana@|a0000000|ctm_')=1, 'registo da eliminação só com hash');
  perform pg_temp.ok((select count(*) from public.profiles where id='b0000000-0000-4000-8000-00000000000b')=1, 'outra conta intacta');
end $$;

-- T7/T8 eventos depois da eliminação: antigos, atrasados, repetidos, nova associação
do $$ declare r jsonb; ts timestamptz := (select erased_at from public.erased_subjects where kind='customer' limit 1); begin
  -- antigo (entidade criada antes): erased, sem id de cliente
  r := public.record_paddle_event(pg_temp.full('o1','subscription.updated','ctm_A','a0000000-0000-4000-8000-00000000000a','2026-12-01T00:00:00Z'),'sandbox');
  perform pg_temp.ok((r->>'erased')::boolean and r->>'state'='new', 'antigo é erased '||r::text);
  perform pg_temp.ok((select payload #>> '{data,customer_id}' is null from public.paddle_events where event_id='o1'), 'sem id de cliente');
  -- repetido / atrasado com corpo completo: continua erased, payload não muda
  r := public.record_paddle_event(pg_temp.full('o1','subscription.updated','ctm_A','a0000000-0000-4000-8000-00000000000a','2026-12-01T00:00:00Z'),'sandbox');
  perform pg_temp.ok((r->>'erased')::boolean and r->>'state'='retry', 'repetido continua erased');
  perform pg_temp.ok((select payload::text !~* 'ctm_A|pessoa|email' from public.paddle_events where event_id='o1'), 'repetição não restaura');
  -- tentativa direta de restaurar o payload completo de um evento erased
  update public.paddle_events set payload = pg_temp.full('o1','subscription.updated','ctm_A','a0000000-0000-4000-8000-00000000000a','2026-12-01T00:00:00Z'), erased = false where event_id='o1';
  perform pg_temp.ok((select erased and payload::text !~* 'ctm_A|pessoa|email' from public.paddle_events where event_id='o1'), 'UPDATE não restaura nem repõe erased=false');
  -- o id do utilizador eliminado nunca volta a ser uma conta, mesmo com entidade "nova"
  r := public.record_paddle_event(pg_temp.full('o2','transaction.completed','ctm_OUTRO','a0000000-0000-4000-8000-00000000000a', to_char(now()+interval '1 day','YYYY-MM-DD"T"HH24:MI:SS"Z"')),'sandbox');
  perform pg_temp.ok((r->>'erased')::boolean, 'custom_data com id eliminado é erased');
  -- outro cliente: nada muda
  r := public.record_paddle_event(pg_temp.full('o3','transaction.completed','ctm_B','b0000000-0000-4000-8000-00000000000b','2026-12-01T00:00:00Z'),'sandbox');
  perform pg_temp.ok(not (r->>'erased')::boolean and (select payload #>> '{data,customer_id}' from public.paddle_events where event_id='o3')='ctm_B', 'isolamento entre clientes');
  -- RE-REGISTO: conta nova (Dan), mesmo cliente Paddle reutilizado
  r := public.record_paddle_event(pg_temp.full('n1','subscription.created','ctm_A','d0000000-0000-4000-8000-00000000000d', to_char(now()+interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS"Z"')),'sandbox');
  perform pg_temp.ok(not (r->>'erased')::boolean, 'entidade criada depois da eliminação pode associar-se '||r::text);
  insert into public.paddle_customers(user_id,paddle_customer_id,environment) values ('d0000000-0000-4000-8000-00000000000d','ctm_A','sandbox');
  -- evento ANTIGO atrasado, depois da nova associação: continua erased (não passa a ser da nova conta)
  r := public.record_paddle_event(pg_temp.full('o4','subscription.canceled','ctm_A','a0000000-0000-4000-8000-00000000000a','2026-12-01T00:00:00Z'),'sandbox');
  perform pg_temp.ok((r->>'erased')::boolean, 'antigo atrasado após re-associação continua erased');
  -- antigo sem custom_data do novo utilizador, mesmo cliente relinkado
  r := public.record_paddle_event(jsonb_build_object('event_id','o5','event_type','transaction.updated','occurred_at',to_jsonb(now()),'data',jsonb_build_object('id','txn_old','customer_id','ctm_A','created_at','2026-11-20T00:00:00Z')),'sandbox');
  perform pg_temp.ok((r->>'erased')::boolean, 'transação antiga (created_at < eliminação) erased');
  -- sem created_at: sem prova → erased; com prova (conta existente) e evento posterior → associa
  r := public.record_paddle_event(jsonb_build_object('event_id','o6','event_type','adjustment.created','occurred_at',to_jsonb(now()),'data',jsonb_build_object('id','adj_1','customer_id','ctm_A')),'sandbox');
  perform pg_temp.ok((r->>'erased')::boolean, 'sem created_at e sem prova: erased');
  r := public.record_paddle_event(jsonb_build_object('event_id','o7','event_type','subscription.updated','occurred_at',to_jsonb(now()+interval '1 minute'),'data',jsonb_build_object('id','sub_N','customer_id','ctm_A','custom_data',jsonb_build_object('user_id','d0000000-0000-4000-8000-00000000000d'))),'sandbox');
  perform pg_temp.ok(not (r->>'erased')::boolean, 'sem created_at mas com prova e evento posterior: associa');
  r := public.record_paddle_event(jsonb_build_object('event_id','o8','event_type','subscription.updated','occurred_at',to_jsonb(ts - interval '1 hour'),'data',jsonb_build_object('id','sub_N','customer_id','ctm_A','custom_data',jsonb_build_object('user_id','d0000000-0000-4000-8000-00000000000d'))),'sandbox');
  perform pg_temp.ok((r->>'erased')::boolean, 'com prova mas anterior à eliminação: erased');
end $$;

-- segunda eliminação do mesmo cliente: erased_at avança; entidade da 2.ª vida fica erased
update public.subscriptions set status='canceled' where user_id='d0000000-0000-4000-8000-00000000000d';
select pg_sleep(0.05);
delete from auth.users where id='d0000000-0000-4000-8000-00000000000d';
do $$ declare r jsonb; begin
  perform pg_temp.ok((select erased_at from public.erased_subjects where kind='customer' and subject_hash=public.sha256_hex('ctm_A')) > (select min(erased_at) from public.erased_subjects where kind='user'), 'erased_at do cliente avançou (greatest)');
  r := public.record_paddle_event(pg_temp.full('n2','subscription.updated','ctm_A','d0000000-0000-4000-8000-00000000000d', to_char(now()-interval '1 second','YYYY-MM-DD"T"HH24:MI:SS"Z"')),'sandbox');
  perform pg_temp.ok((r->>'erased')::boolean, 'entidade da 2.ª vida (criada antes da 2.ª eliminação) é erased');
end $$;

-- T9 barreira atómica: subscrição por cancelar → a eliminação aborta e NADA muda
do $$ declare n_before int := (select count(*) from public.erased_subjects); a_before int := (select count(*) from public.audit_log); begin
  begin delete from auth.users where id='b0000000-0000-4000-8000-00000000000b'; raise exception 'FALHOU: devia abortar';
  exception when others then if sqlerrm <> 'active_subscription' then raise; end if; end;
  perform pg_temp.ok((select count(*) from auth.users where id='b0000000-0000-4000-8000-00000000000b')=1 and (select count(*) from public.profiles where id='b0000000-0000-4000-8000-00000000000b')=1, 'utilizador intacto');
  perform pg_temp.ok((select count(*) from public.erased_subjects)=n_before and (select count(*) from public.audit_log)=a_before, 'sem tombstones nem auditoria parciais');
end $$;

-- T10 permissões
do $$ begin
  perform pg_temp.ok(not has_function_privilege('anon','public.record_paddle_event(jsonb,text)','execute') and not has_function_privilege('authenticated','public.record_paddle_event(jsonb,text)','execute') and has_function_privilege('service_role','public.record_paddle_event(jsonb,text)','execute'), 'record_paddle_event só service_role');
  perform pg_temp.ok(not has_function_privilege('anon','public.prepare_user_erasure(uuid,text[])','execute') and has_function_privilege('service_role','public.prepare_user_erasure(uuid,text[])','execute'), 'prepare só service_role');
  perform pg_temp.ok(not exists (select 1 from pg_proc where proname='erase_user_account'), 'função antiga removida');
end $$;
\echo TESTES SQL 0004: OK
