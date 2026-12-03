-- Occupancy history (Dec 3, 2026). Run once in the Supabase SQL editor (project wmydniiakotcliraajaa).
-- Every time a property's occupancy is entered or pasted from CoStar, a dated reading is logged automatically,
-- so the lease-up chart can plot each reading (e.g. CoStar's May number, then today's update) and the pace between them.
-- Also backfills the occupancy already entered on each property.

create table if not exists market.occ_readings (
  id bigint generated always as identity primary key,
  property_id uuid not null references core.properties(id) on delete cascade,
  as_of date not null,
  occ numeric not null,
  source text not null default 'Hand entry',
  created_at timestamptz not null default now(),
  created_by text default (auth.jwt() ->> 'email')
);
create index if not exists occ_readings_prop on market.occ_readings (property_id, as_of);
alter table market.occ_readings enable row level security;
drop policy if exists occ_select on market.occ_readings;
drop policy if exists occ_insert on market.occ_readings;
drop policy if exists occ_delete on market.occ_readings;
create policy occ_select on market.occ_readings for select to authenticated using (('*'::text = any ((select core.viewable_markets())::text[])) or (core.m_property(property_id) = any ((select core.viewable_markets())::text[])));
create policy occ_insert on market.occ_readings for insert to authenticated with check (core.can_edit(core.m_property(property_id)));
create policy occ_delete on market.occ_readings for delete to authenticated using (core.can_edit(core.m_property(property_id)));
grant select, insert, delete on market.occ_readings to authenticated;

create or replace function market.log_occ_reading() returns trigger language plpgsql security definer set search_path = market, public as $$
declare v numeric; ov numeric; d date; src text;
begin
  v := nullif(new.edits ->> 'vacancy', '')::numeric;
  if v is null then return new; end if;
  if tg_op = 'UPDATE' then ov := nullif(old.edits ->> 'vacancy', '')::numeric; if ov is not distinct from v then return new; end if; end if;
  d := coalesce(to_timestamp(nullif(new.edits -> '_meta' -> 'vacancy' ->> 'at', '')::double precision / 1000), to_timestamp(nullif(new.edits ->> '_updatedAt', '')::double precision / 1000), now())::date;
  src := coalesce(new.edits -> '_meta' -> 'vacancy' ->> 'src', 'Hand entry');
  delete from market.occ_readings where property_id = new.property_id and as_of = d;   -- one reading per day: the latest wins
  insert into market.occ_readings (property_id, as_of, occ, source, created_by) values (new.property_id, d, round(100 - v, 2), src, coalesce(new.updated_by, auth.jwt() ->> 'email'));
  return new;
end $$;
drop trigger if exists trg_log_occ on market.property_overrides;
create trigger trg_log_occ after insert or update of edits on market.property_overrides for each row execute function market.log_occ_reading();

-- backfill: the occupancy already entered on each property (skips any already logged)
insert into market.occ_readings (property_id, as_of, occ, source, created_by)
select o.property_id,
  coalesce(to_timestamp(nullif(o.edits -> '_meta' -> 'vacancy' ->> 'at', '')::double precision / 1000), to_timestamp(nullif(o.edits ->> '_updatedAt', '')::double precision / 1000), o.updated_at)::date,
  round(100 - (o.edits ->> 'vacancy')::numeric, 2), coalesce(o.edits -> '_meta' -> 'vacancy' ->> 'src', 'Hand entry'), o.updated_by
from market.property_overrides o
where nullif(o.edits ->> 'vacancy', '') is not null
  and not exists (select 1 from market.occ_readings r where r.property_id = o.property_id);
