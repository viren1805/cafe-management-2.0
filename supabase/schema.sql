create table if not exists public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  table_number smallint not null check (table_number between 1 and 50),
  bill_requested_at timestamptz,
  paid_at timestamptz,
  closed_at timestamptz
);

create unique index if not exists table_sessions_open_table_idx
  on public.table_sessions (table_number)
  where closed_at is null;

create table if not exists public.table_session_access (
  session_id uuid not null references public.table_sessions(id) on delete cascade,
  token_hash text primary key check (char_length(token_hash) = 64),
  created_at timestamptz not null default now()
);

create index if not exists table_session_access_session_idx
  on public.table_session_access (session_id);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  table_number smallint not null check (table_number between 1 and 50),
  session_id uuid references public.table_sessions(id),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  total integer not null check (total >= 0),
  special_instructions text not null default '' check (char_length(special_instructions) <= 500),
  status text not null default 'new'
    check (status in ('new', 'preparing', 'ready', 'served', 'completed', 'cancelled')),
  bill_requested_at timestamptz,
  customer_token_hash text unique check (char_length(customer_token_hash) = 64)
);

alter table public.orders add column if not exists session_id uuid references public.table_sessions(id);
alter table public.orders alter column customer_token_hash drop not null;

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_session_idx on public.orders (session_id);
create index if not exists orders_bill_requested_idx on public.orders (bill_requested_at)
  where bill_requested_at is not null;

alter table public.orders enable row level security;
alter table public.table_sessions enable row level security;
alter table public.table_session_access enable row level security;

revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;
grant update (status, bill_requested_at) on public.orders to authenticated;
revoke all on public.table_sessions, public.table_session_access from anon, authenticated;
grant select on public.table_sessions to authenticated;

drop policy if exists "Staff can read orders" on public.orders;
create policy "Staff can read orders"
  on public.orders for select
  to authenticated
  using (auth.role() = 'authenticated');

drop policy if exists "Staff can update orders" on public.orders;
create policy "Staff can update orders"
  on public.orders for update
  to authenticated
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

drop policy if exists "Staff can read table sessions" on public.table_sessions;
create policy "Staff can read table sessions"
  on public.table_sessions for select
  to authenticated
  using (auth.role() = 'authenticated');

create or replace function public.join_or_create_table_session(
  p_table_number smallint,
  p_token_hash text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  session_uuid uuid;
begin
  if p_table_number not between 1 and 50 or char_length(p_token_hash) <> 64 then
    raise exception 'Invalid table session request';
  end if;

  perform pg_advisory_xact_lock(p_table_number::integer);

  select id
    into session_uuid
    from public.table_sessions
    where table_number = p_table_number
      and closed_at is null
    order by created_at desc
    limit 1;

  if session_uuid is null then
    insert into public.table_sessions (table_number)
      values (p_table_number)
      returning id into session_uuid;
  end if;

  insert into public.table_session_access (session_id, token_hash)
    values (session_uuid, p_token_hash);

  return session_uuid;
end
$$;

create or replace function public.close_table_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.role() <> 'authenticated' then
    raise exception 'Staff sign-in required';
  end if;

  if exists (
    select 1
      from public.orders
      where session_id = p_session_id
        and status not in ('served', 'completed', 'cancelled')
  ) then
    raise exception 'All orders must be served or cancelled before closing the bill';
  end if;

  update public.table_sessions
    set paid_at = coalesce(paid_at, now()),
        closed_at = now()
    where id = p_session_id
      and bill_requested_at is not null
      and closed_at is null;

  if not found then
    raise exception 'This table bill is no longer open';
  end if;

  update public.orders
    set status = 'completed'
    where session_id = p_session_id
      and status not in ('completed', 'cancelled');
end
$$;

create or replace function public.create_table_session_order(
  p_session_id uuid,
  p_items jsonb,
  p_total integer,
  p_special_instructions text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  table_number smallint;
  order_uuid uuid;
begin
  select s.table_number
    into table_number
    from public.table_sessions s
    where s.id = p_session_id
      and s.closed_at is null
      and s.bill_requested_at is null
    for update;

  if not found then
    raise exception 'Table visit has ended';
  end if;

  if jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) = 0
    or p_total < 0
    or char_length(p_special_instructions) > 500 then
    raise exception 'Invalid table order';
  end if;

  insert into public.orders (
    table_number,
    session_id,
    items,
    total,
    special_instructions,
    status,
    bill_requested_at,
    customer_token_hash
  )
  values (
    table_number,
    p_session_id,
    p_items,
    p_total,
    p_special_instructions,
    'new',
    null,
    null
  )
  returning id into order_uuid;

  return order_uuid;
end
$$;

revoke all on function public.join_or_create_table_session(smallint, text) from public, anon, authenticated;
grant execute on function public.join_or_create_table_session(smallint, text) to service_role;
revoke all on function public.close_table_session(uuid) from public, anon;
grant execute on function public.close_table_session(uuid) to authenticated;
revoke all on function public.create_table_session_order(uuid, jsonb, integer, text) from public, anon, authenticated;
grant execute on function public.create_table_session_order(uuid, jsonb, integer, text) to service_role;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'table_sessions'
  ) then
    alter publication supabase_realtime add table public.table_sessions;
  end if;
end
$$;
