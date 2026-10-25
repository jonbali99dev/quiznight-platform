-- Local contract harness: Supabase infrastructure interfaces only.
-- Engine schemas, grants, functions and migrations are the actual application SQL.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
create schema realtime;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(path text) returns text[] language sql immutable as $$select string_to_array(regexp_replace(path,'/[^/]+$',''),'/')$$;
create table realtime.messages(id bigint,topic text);
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$select current_setting('realtime.topic',true)$$;
create function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language plpgsql as $$begin return;end$$;
