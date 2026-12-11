-- Sound Smooth · fundação SaaS (Supabase PostgreSQL)
-- NÃO TESTADO contra uma base de dados real (sem Supabase disponível ao escrever). Aplicar primeiro num projeto de teste.
-- Regras: a lógica de permissões vive em shared/entitlements.ts; aqui só dados. Escritas sensíveis só pelo backend (service role).

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table if not exists public.plans (
  id text primary key check (id in ('free','vip')),
  name text not null,
  limits jsonb not null default '{}'::jsonb,    -- sobrepõe DEFAULT_PLANS (ex.: {"maxProjects":30})
  features jsonb not null default '{}'::jsonb
);
insert into public.plans (id, name) values ('free','FREE'), ('vip','VIP') on conflict (id) do nothing;

-- Preços Paddle por ambiente. Os valores mostrados vêm daqui (configuração de produto, nunca no código).
create table if not exists public.plan_prices (
  id bigint generated always as identity primary key,
  plan_id text not null references public.plans(id),
  interval text not null check (interval in ('month','year')),
  environment text not null check (environment in ('sandbox','live')),
  paddle_product_id text,
  paddle_price_id text not null,
  amount text,                  -- apenas para apresentação (ex.: '5.99'); a cobrança real é a do preço na Paddle
  currency_code text default 'USD',
  active boolean not null default true,
  unique (paddle_price_id, environment)
);
-- no máximo um preço ativo por plano/intervalo/ambiente
create unique index if not exists plan_prices_one_active on public.plan_prices (plan_id, interval, environment) where active;

create table if not exists public.user_limit_overrides (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  limits jsonb not null default '{}'::jsonb,
  features jsonb not null default '{}'::jsonb,
  note text,
  updated_at timestamptz not null default now()
);

create table if not exists public.paddle_customers (
  user_id uuid not null references public.profiles(id) on delete cascade,
  paddle_customer_id text not null,
  environment text not null check (environment in ('sandbox','live')),
  created_at timestamptz not null default now(),
  primary key (paddle_customer_id, environment)
);
create index if not exists paddle_customers_user on public.paddle_customers (user_id, environment);

create table if not exists public.subscriptions (
  paddle_subscription_id text not null,
  environment text not null check (environment in ('sandbox','live')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id text not null references public.plans(id),
  interval text check (interval in ('month','year')),
  paddle_price_id text not null,
  status text not null,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  scheduled_change_at timestamptz,
  canceled_at timestamptz,
  status_changed_at timestamptz not null default now(),
  last_event_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (paddle_subscription_id, environment)
);
create index if not exists subscriptions_user on public.subscriptions (user_id, environment);

-- Registo de todos os eventos recebidos: event_id único = idempotência.
create table if not exists public.paddle_events (
  event_id text primary key,
  environment text not null check (environment in ('sandbox','live')),
  event_type text not null,
  notification_id text,
  occurred_at timestamptz not null,
  payload jsonb not null,
  processed boolean not null default false,
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists paddle_events_pending on public.paddle_events (processed) where not processed;

create table if not exists public.transactions (
  paddle_transaction_id text not null,
  environment text not null check (environment in ('sandbox','live')),
  user_id uuid references public.profiles(id) on delete set null,
  paddle_subscription_id text,
  status text not null,
  origin text,
  amount text,
  currency_code text,
  occurred_at timestamptz not null,
  primary key (paddle_transaction_id, environment)
);

create table if not exists public.admin_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null check (role in ('admin','support'))
);
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  detail jsonb
);
create table if not exists public.error_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  source text not null,
  message text not null,
  detail jsonb
);

-- RLS: ativa em tudo. Sem políticas para escrita → só a service role (backend) escreve.
alter table public.profiles             enable row level security;
alter table public.plans                enable row level security;
alter table public.plan_prices          enable row level security;
alter table public.user_limit_overrides enable row level security;
alter table public.paddle_customers     enable row level security;
alter table public.subscriptions        enable row level security;
alter table public.paddle_events        enable row level security;
alter table public.transactions         enable row level security;
alter table public.admin_roles          enable row level security;
alter table public.audit_log            enable row level security;
alter table public.error_log            enable row level security;

create policy "profiles: ler o próprio"        on public.profiles      for select using (auth.uid() = id);
create policy "subscriptions: ler as próprias" on public.subscriptions for select using (auth.uid() = user_id);
create policy "transactions: ler as próprias"  on public.transactions  for select using (auth.uid() = user_id);
create policy "plans: leitura pública"         on public.plans         for select using (true);
-- plan_prices, paddle_*, overrides, admin_roles, audit_log e error_log: sem políticas → inacessíveis ao cliente.

-- Exemplo (preencher com os IDs reais da Paddle Sandbox; ver docs/PADDLE_INTEGRATION.md):
-- insert into public.plan_prices (plan_id, interval, environment, paddle_product_id, paddle_price_id, amount)
-- values ('vip','month','sandbox','pro_...','pri_...','5.99'), ('vip','year','sandbox','pro_...','pri_...','59.99');
