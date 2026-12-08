create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  table_number smallint not null check (table_number between 1 and 50),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  total integer not null check (total >= 0),
  special_instructions text not null default '' check (char_length(special_instructions) <= 500),
  status text not null default 'new'
    check (status in ('new', 'preparing', 'ready', 'served', 'completed', 'cancelled')),
  bill_requested_at timestamptz,
  customer_token_hash text not null unique check (char_length(customer_token_hash) = 64)
);

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_bill_requested_idx on public.orders (bill_requested_at)
  where bill_requested_at is not null;

alter table public.orders enable row level security;

revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;
grant update (status, bill_requested_at) on public.orders to authenticated;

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
end
$$;
