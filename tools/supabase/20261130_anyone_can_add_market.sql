-- Anyone on the access list can add a new market; whoever adds it gets edit on that market only.
-- Applied Nov 30, 2026 as migration 20261130_anyone_can_add_market.
create or replace function core.grant_market_creator() returns trigger
language plpgsql security definer set search_path = '' as $$
declare e text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if e <> '' and not core.is_admin() then
    insert into core.market_access (email, market_id, role, note)
    values (e, new.id, 'edit', 'added this market')
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function core.grant_market_creator() from public, anon, authenticated;
drop trigger if exists grant_creator on core.markets;
create trigger grant_creator after insert on core.markets for each row execute function core.grant_market_creator();
alter policy ma_admin_ins on core.markets with check (core.is_admin() or core.granted_market(id) or core.is_member());
