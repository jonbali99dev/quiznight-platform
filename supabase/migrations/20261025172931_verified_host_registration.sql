-- Open registration accepts only server-attested host signups. Anonymous
-- participant Auth and existing confirmed allowlisted hosts are unchanged.
create or replace function quiz_private.is_host() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and u.is_anonymous is not true and (
  exists(select 1 from quiz_private.host_emails h where h.email=lower(u.email))
  or (u.raw_app_meta_data->>'host_registration_verified'='true' and exists(select 1 from quiz_private.host_registration r where r.enabled))
 ));
$$;
