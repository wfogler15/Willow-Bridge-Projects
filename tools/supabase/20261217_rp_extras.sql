-- Submarket Targets: RealPage submarket-level extras (asset class, deliveries, lease-up, pipeline, zip lists), one row per market and kind.
-- Applied Dec 17 2026 via the Supabase MCP (migration rp_extras_for_submarket_targets).
create table if not exists market.rp_extras (
  market_id text not null, kind text not null, data jsonb not null, as_of text,
  created_at timestamptz default now(), created_by text, updated_at timestamptz default now(), updated_by text,
  primary key (market_id, kind)
);
alter table market.rp_extras enable row level security;
create policy ma_select on market.rp_extras for select using (('*' = any((select core.viewable_markets())::text[])) or (market_id = any((select core.viewable_markets())::text[])));
create policy ma_insert on market.rp_extras for insert with check (core.can_edit(market_id));
create policy ma_update on market.rp_extras for update using (core.can_edit(market_id)) with check (core.can_edit(market_id));
create policy ma_delete on market.rp_extras for delete using (core.can_edit(market_id));
grant select, insert, update, delete on market.rp_extras to authenticated;
