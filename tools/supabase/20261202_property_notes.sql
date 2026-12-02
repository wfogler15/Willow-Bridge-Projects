-- Hand-added property history events (refinance, recap, ownership/management change...). Applied Dec 2, 2026.
create table if not exists core.property_notes (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references core.properties(id) on delete cascade,
  market_id text not null references core.markets(id) on delete cascade,
  on_date date not null,
  kind text not null check (kind in ('refinance','sale','recap','ownership','management','construction','other')),
  detail text,
  source_url text check (source_url is null or source_url ~* '^https?://'),
  created_by text not null default lower(coalesce(auth.jwt() ->> 'email', 'system')),
  created_at timestamptz not null default now()
);
create index if not exists property_notes_pid on core.property_notes(property_id, on_date desc);
alter table core.property_notes enable row level security;
create policy pn_select on core.property_notes for select to authenticated
  using (('*' = any ((select core.viewable_markets())::text[])) or (market_id = any ((select core.viewable_markets())::text[])));
create policy pn_insert on core.property_notes for insert to authenticated
  with check (core.can_edit(market_id) and created_by = lower(coalesce(auth.jwt() ->> 'email', '')));
create policy pn_update on core.property_notes for update to authenticated
  using (core.can_edit(market_id)) with check (core.can_edit(market_id));
create policy pn_delete on core.property_notes for delete to authenticated
  using (core.can_edit(market_id));
grant select, insert, update, delete on core.property_notes to authenticated;
revoke all on core.property_notes from anon;

-- Dec 2: structured amount and counterparty (lender / buyer / partner); numbers typed into the note moved to amount
alter table core.property_notes add column if not exists amount numeric check (amount is null or amount > 0), add column if not exists party text;
update core.property_notes set amount = replace(replace(detail, '$', ''), ',', '')::numeric, detail = null where detail ~ '^\$?[0-9][0-9,]*(\.[0-9]+)?$';
