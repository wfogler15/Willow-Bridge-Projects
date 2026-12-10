-- Canopy access separated from the Market Intel Demo (Dec 10 2026). Already applied; kept for the record.
-- Demo access lives in core.market_access; Canopy access lives in core.canopy_access. Admins (core.is_admin) see everything.
create table if not exists core.canopy_access (email text not null, market_id text not null, role text not null check (role in ('view','edit')), created_at timestamptz not null default now(), primary key (email, market_id));
alter table core.canopy_access enable row level security;
create policy ca_admin on core.canopy_access for all to authenticated using (core.is_admin()) with check (core.is_admin());
create policy ca_self on core.canopy_access for select to authenticated using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
create or replace function core.canopy_viewable() returns text[] language sql stable security definer set search_path to '' as $f$
  select case when core.is_admin() then array['*'] else coalesce((select array_agg(distinct a.market_id) from core.canopy_access a where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))), '{}') end $f$;
create or replace function core.canopy_can_edit(p_market text) returns boolean language sql stable security definer set search_path to '' as $f$
  select core.is_admin() or exists (select 1 from core.canopy_access a where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', '')) and a.role = 'edit' and (a.market_id = p_market or a.market_id = '*')) $f$;
grant execute on function core.canopy_viewable() to authenticated;
-- The ma_select / ma_insert / ma_update / ma_delete policies on pipeline.deals, deal_log, deal_parcels, meeting_agenda,
-- market.dev_projects, dev_events, weekly_highlights, core.parcels, core.pois now call core.canopy_viewable() / core.canopy_can_edit()
-- instead of the Demo's core.viewable_markets() / core.can_edit().
insert into core.canopy_access (email, market_id, role) values
 ('mduke@willowbridgepc.com','*','view'),('mduke@willowbridgepc.com','dfw','edit'),('mduke@willowbridgepc.com','aus','edit'),
 ('mduke@willowbridgepc.com','denver','edit'),('mduke@willowbridgepc.com','phoenix','edit') on conflict do nothing;
