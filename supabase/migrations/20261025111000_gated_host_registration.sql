-- Keep self-service studio access closed until Supabase email confirmation and CAPTCHA are enabled.
create table quiz_private.host_registration (enabled boolean not null default false);
insert into quiz_private.host_registration(enabled) values(false);
alter table quiz_private.host_registration enable row level security;
revoke all on quiz_private.host_registration from public,anon,authenticated;
create or replace function quiz_private.is_host() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and u.is_anonymous is not true and (exists(select 1 from quiz_private.host_emails h where h.email=lower(u.email)) or exists(select 1 from quiz_private.host_registration r where r.enabled)));
$$;
