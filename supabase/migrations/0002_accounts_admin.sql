-- Sound Smooth · contas, preferências, concessões manuais e administração.
-- Estende a 0001 (não duplica tabelas). NÃO TESTADO contra uma base real: aplicar primeiro num projeto de teste.

-- Perfis: nome e estado da conta
alter table public.profiles add column if not exists name text;
alter table public.profiles add column if not exists status text not null default 'active';
alter table public.profiles add column if not exists suspended_at timestamptz;
alter table public.profiles add column if not exists suspended_reason text;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_status_check') then
    alter table public.profiles add constraint profiles_status_check check (status in ('active','suspended'));
  end if;
end $$;
create index if not exists profiles_email_idx on public.profiles (lower(email));

-- O nome vem do registo (metadata) e é guardado no perfil
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, nullif(left(btrim(coalesce(new.raw_user_meta_data->>'name','')), 80), ''))
  on conflict (id) do nothing;
  return new;
end $$;

-- Preferências do utilizador (fonte, efeito, layout...). Conteúdo livre mas validado no backend.
create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
create policy "preferences: ler as próprias" on public.user_preferences for select using (auth.uid() = user_id);

-- Concessões manuais de plano feitas por administradores (cada uma fica registada; a revogação não apaga).
create table if not exists public.manual_plan_grants (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id text not null references public.plans(id),
  granted_by uuid not null,
  reason text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid
);
create index if not exists manual_plan_grants_user on public.manual_plan_grants (user_id) where revoked_at is null;
alter table public.manual_plan_grants enable row level security;
-- sem políticas: só a service role (backend)

-- Auditoria: quem fez o quê a quem
alter table public.audit_log add column if not exists target_user_id uuid;
create index if not exists audit_log_target on public.audit_log (target_user_id, at desc);
create index if not exists audit_log_at on public.audit_log (at desc);

-- Garantia: um utilizador comum não consegue escrever nestas tabelas pelo cliente (RLS ligada, sem políticas de escrita).
-- Primeiro administrador: ver docs/ACCOUNTS_AND_ADMIN.md (variável protegida ou SQL manual).
