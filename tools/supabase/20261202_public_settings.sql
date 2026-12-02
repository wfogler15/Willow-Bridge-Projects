-- Settings that signed-in users may read (the Market Map's Mapbox public token). Applied Dec 2, 2026.
create table if not exists core.public_settings (key text primary key, value text not null, note text, updated_at timestamptz not null default now());
alter table core.public_settings enable row level security;
create policy ps_read on core.public_settings for select to authenticated using (true);
grant select on core.public_settings to authenticated;
revoke all on core.public_settings from anon;
-- the token value is set in the database, not here (keeps it out of the public repo):
-- insert into core.public_settings (key, value, note) values ('mapbox_token', '<pk. token>', 'Mapbox public token');
