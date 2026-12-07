-- Whenever someone is given access (a row in core.market_access), make sure they have a confirmed login,
-- so their first sign-in sends the emailed CODE instead of the "Confirm your email" link (which 404'd for Jacob).
-- Only emails that already passed the market_access @willowbridgepc.com check ever reach this.
-- Run once in the Supabase SQL editor for project wmydniiakotcliraajaa. Safe to re-run.

create or replace function core.ensure_login_for(p_email text)
returns void
language plpgsql
security definer
set search_path = auth, public
as $$
declare
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if v_email is null or position('@' in v_email) = 0 then return; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then return; end if;
  v_id := gen_random_uuid();
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
    '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email', now(), now(), now());
end $$;

create or replace function core.ensure_login()
returns trigger
language plpgsql
security definer
set search_path = auth, public
as $$
begin
  perform core.ensure_login_for(new.email);
  return new;
end $$;

revoke all on function core.ensure_login_for(text) from public, anon, authenticated;
revoke all on function core.ensure_login() from public, anon, authenticated;

drop trigger if exists ensure_login on core.market_access;
create trigger ensure_login
  after insert on core.market_access
  for each row execute function core.ensure_login();

-- Backfill: anyone already on the access list without a login (Mike Duke today).
select core.ensure_login_for(email) from (select distinct email from core.market_access where email like '%@%') s;

-- Check: every access email should now show a confirmed date.
select a.email, u.email_confirmed_at, u.last_sign_in_at
from (select distinct lower(email) email from core.market_access where email like '%@%') a
left join auth.users u on lower(u.email) = a.email
order by 1;
