-- Canopy: market-based access for Radar, Opportunities and the Thursday agenda (Dec 10, 2026).
-- Same rule as Sale Comps: anyone with view access to a market can read it; edit access lets them add and change rows.
-- The admin policy (canopy_owner) stays as it is.

drop policy if exists ma_select on market.dev_projects;
create policy ma_select on market.dev_projects for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or (market_id = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on market.dev_projects;
create policy ma_insert on market.dev_projects for insert to authenticated with check (core.can_edit(market_id));
drop policy if exists ma_update on market.dev_projects;
create policy ma_update on market.dev_projects for update to authenticated using (core.can_edit(market_id)) with check (core.can_edit(market_id));
drop policy if exists ma_delete on market.dev_projects;
create policy ma_delete on market.dev_projects for delete to authenticated using (core.can_edit(market_id));

drop policy if exists ma_select on market.weekly_highlights;
create policy ma_select on market.weekly_highlights for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or (market_id = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on market.weekly_highlights;
create policy ma_insert on market.weekly_highlights for insert to authenticated with check (core.can_edit(market_id));
drop policy if exists ma_update on market.weekly_highlights;
create policy ma_update on market.weekly_highlights for update to authenticated using (core.can_edit(market_id)) with check (core.can_edit(market_id));
drop policy if exists ma_delete on market.weekly_highlights;
create policy ma_delete on market.weekly_highlights for delete to authenticated using (core.can_edit(market_id));

drop policy if exists ma_select on pipeline.meeting_agenda;
create policy ma_select on pipeline.meeting_agenda for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or (market_id = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on pipeline.meeting_agenda;
create policy ma_insert on pipeline.meeting_agenda for insert to authenticated with check (core.can_edit(market_id));
drop policy if exists ma_update on pipeline.meeting_agenda;
create policy ma_update on pipeline.meeting_agenda for update to authenticated using (core.can_edit(market_id)) with check (core.can_edit(market_id));
drop policy if exists ma_delete on pipeline.meeting_agenda;
create policy ma_delete on pipeline.meeting_agenda for delete to authenticated using (core.can_edit(market_id));

drop policy if exists ma_select on pipeline.deals;
create policy ma_select on pipeline.deals for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or (market_id = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on pipeline.deals;
create policy ma_insert on pipeline.deals for insert to authenticated with check (core.can_edit(market_id));
drop policy if exists ma_update on pipeline.deals;
create policy ma_update on pipeline.deals for update to authenticated using (core.can_edit(market_id)) with check (core.can_edit(market_id));
drop policy if exists ma_delete on pipeline.deals;
create policy ma_delete on pipeline.deals for delete to authenticated using (core.can_edit(market_id));

drop policy if exists ma_select on core.parcels;
create policy ma_select on core.parcels for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or (market_id = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on core.parcels;
create policy ma_insert on core.parcels for insert to authenticated with check (core.can_edit(market_id));
drop policy if exists ma_update on core.parcels;
create policy ma_update on core.parcels for update to authenticated using (core.can_edit(market_id)) with check (core.can_edit(market_id));
drop policy if exists ma_delete on core.parcels;
create policy ma_delete on core.parcels for delete to authenticated using (core.can_edit(market_id));

drop policy if exists ma_select on core.pois;
create policy ma_select on core.pois for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or (market_id = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on core.pois;
create policy ma_insert on core.pois for insert to authenticated with check (core.can_edit(market_id));
drop policy if exists ma_update on core.pois;
create policy ma_update on core.pois for update to authenticated using (core.can_edit(market_id)) with check (core.can_edit(market_id));
drop policy if exists ma_delete on core.pois;
create policy ma_delete on core.pois for delete to authenticated using (core.can_edit(market_id));

drop policy if exists ma_select on market.dev_events;
create policy ma_select on market.dev_events for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or ((select d.market_id from market.dev_projects d where d.id = project_id) = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on market.dev_events;
create policy ma_insert on market.dev_events for insert to authenticated with check (core.can_edit((select d.market_id from market.dev_projects d where d.id = project_id)));
drop policy if exists ma_update on market.dev_events;
create policy ma_update on market.dev_events for update to authenticated using (core.can_edit((select d.market_id from market.dev_projects d where d.id = project_id))) with check (core.can_edit((select d.market_id from market.dev_projects d where d.id = project_id)));
drop policy if exists ma_delete on market.dev_events;
create policy ma_delete on market.dev_events for delete to authenticated using (core.can_edit((select d.market_id from market.dev_projects d where d.id = project_id)));

drop policy if exists ma_select on pipeline.deal_log;
create policy ma_select on pipeline.deal_log for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or ((select d.market_id from pipeline.deals d where d.id = deal_id) = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on pipeline.deal_log;
create policy ma_insert on pipeline.deal_log for insert to authenticated with check (core.can_edit((select d.market_id from pipeline.deals d where d.id = deal_id)));
drop policy if exists ma_update on pipeline.deal_log;
create policy ma_update on pipeline.deal_log for update to authenticated using (core.can_edit((select d.market_id from pipeline.deals d where d.id = deal_id))) with check (core.can_edit((select d.market_id from pipeline.deals d where d.id = deal_id)));
drop policy if exists ma_delete on pipeline.deal_log;
create policy ma_delete on pipeline.deal_log for delete to authenticated using (core.can_edit((select d.market_id from pipeline.deals d where d.id = deal_id)));

drop policy if exists ma_select on pipeline.deal_parcels;
create policy ma_select on pipeline.deal_parcels for select to authenticated using ((('*' = any((select core.viewable_markets())::text[])) or ((select d.market_id from pipeline.deals d where d.id = deal_id) = any((select core.viewable_markets())::text[]))));
drop policy if exists ma_insert on pipeline.deal_parcels;
create policy ma_insert on pipeline.deal_parcels for insert to authenticated with check (core.can_edit((select d.market_id from pipeline.deals d where d.id = deal_id)));
drop policy if exists ma_update on pipeline.deal_parcels;
create policy ma_update on pipeline.deal_parcels for update to authenticated using (core.can_edit((select d.market_id from pipeline.deals d where d.id = deal_id))) with check (core.can_edit((select d.market_id from pipeline.deals d where d.id = deal_id)));
drop policy if exists ma_delete on pipeline.deal_parcels;
create policy ma_delete on pipeline.deal_parcels for delete to authenticated using (core.can_edit((select d.market_id from pipeline.deals d where d.id = deal_id)));
