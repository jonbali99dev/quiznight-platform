-- The public API is invoker-only. Privileged operations live in a non-exposed
-- schema, have a fixed empty search_path, and check host/event identity.
create schema if not exists quiz_private;
revoke all on schema quiz_private from public, anon, authenticated;
grant usage on schema quiz_private to authenticated;
alter default privileges in schema quiz_private revoke execute on functions from public;

create table quiz_private.host_emails (email text primary key);
insert into quiz_private.host_emails values ('jonbali99dev@gmail.com');
create table quiz_private.decks (
 id uuid primary key, owner_id uuid not null references auth.users(id), title text not null,
 settings jsonb not null default '{}', slides jsonb not null, revision integer not null default 1, archived boolean not null default false,
 updated_at timestamptz not null default now()
);
create table quiz_private.sessions (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id),
 title text not null, code text not null unique, mode text not null check(mode in ('team','solo')),
 deck jsonb not null, display_token uuid not null default gen_random_uuid(),
 status text not null default 'lobby' check(status in ('lobby','live','finished')),
 phase text not null default 'ready' check(phase in ('ready','answering','closed','revealing','revealed')),
 reveal_at timestamptz,
 slide_index integer not null default 0, attempt_id uuid, registration_open boolean not null default true,
 leaderboard jsonb not null default '[]', created_at timestamptz not null default now()
);
create table quiz_private.entries (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references quiz_private.sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id), name text not null check(length(name) between 1 and 60),
 players jsonb not null default '[]', created_at timestamptz not null default now(), unique(session_id,user_id)
);
create unique index entries_name_unique on quiz_private.entries(session_id,lower(name));
create index entries_user_idx on quiz_private.entries(user_id);
create table quiz_private.viewers (
 session_id uuid not null references quiz_private.sessions(id) on delete cascade, user_id uuid not null references auth.users(id),
 primary key(session_id,user_id)
);
create index viewers_user_idx on quiz_private.viewers(user_id);
create table quiz_private.attempts (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references quiz_private.sessions(id) on delete cascade,
 slide_ids jsonb not null, opened_at timestamptz not null, deadline timestamptz not null, voided boolean not null default false,
 whole_round boolean not null default false
);
create index attempts_session_idx on quiz_private.attempts(session_id);
create table quiz_private.responses (
 id uuid primary key default gen_random_uuid(), attempt_id uuid not null references quiz_private.attempts(id) on delete cascade,
 entry_id uuid not null references quiz_private.entries(id) on delete cascade, slide_id text not null,
 answer jsonb not null, points integer not null, elapsed_ms integer not null, received_at timestamptz not null,
 unique(attempt_id,entry_id,slide_id)
);
create index responses_entry_idx on quiz_private.responses(entry_id);
create table quiz_private.adjustments (
 id uuid primary key default gen_random_uuid(), entry_id uuid not null references quiz_private.entries(id) on delete cascade,
 points integer not null, reason text not null, owner_id uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create index adjustments_entry_idx on quiz_private.adjustments(entry_id);
create index decks_owner_idx on quiz_private.decks(owner_id);
create index sessions_owner_idx on quiz_private.sessions(owner_id);

alter table quiz_private.sessions add column auto_flow boolean not null default false;
alter table quiz_private.entries add column avatar text not null default 'face-01' check(length(avatar)<=250);
alter table quiz_private.entries add column active boolean not null default true;
alter table quiz_private.entries add column recovery_token uuid;
alter table quiz_private.entries add column recovery_expires_at timestamptz;
create unique index entries_recovery_idx on quiz_private.entries(recovery_token) where recovery_token is not null;
alter table quiz_private.attempts add column eligible_entries uuid[];
alter table quiz_private.attempts add column auto_flow boolean not null default false;
alter table quiz_private.attempts add column closed_at timestamptz;

alter table quiz_private.host_emails enable row level security;
alter table quiz_private.decks enable row level security;
alter table quiz_private.sessions enable row level security;
alter table quiz_private.entries enable row level security;
alter table quiz_private.viewers enable row level security;
alter table quiz_private.attempts enable row level security;
alter table quiz_private.responses enable row level security;
alter table quiz_private.adjustments enable row level security;
-- No table grants: all data access goes through the narrowly checked RPC.
revoke all on all tables in schema quiz_private from anon, authenticated, public;

create function quiz_private.is_host() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u join quiz_private.host_emails h on h.email=lower(u.email)
 where u.id=auth.uid() and u.email_confirmed_at is not null and u.is_anonymous is not true);
$$;
-- Public registration remains closed until CAPTCHA and confirmed email are configured.
create table quiz_private.host_registration (enabled boolean not null default false);
insert into quiz_private.host_registration(enabled) values(false);
alter table quiz_private.host_registration enable row level security;
revoke all on quiz_private.host_registration from public,anon,authenticated;
create or replace function quiz_private.is_host() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and u.is_anonymous is not true and (exists(select 1 from quiz_private.host_emails h where h.email=lower(u.email)) or exists(select 1 from quiz_private.host_registration r where r.enabled)));
$$;
create function quiz_private.clean_slide(s jsonb, reveal boolean default false) returns jsonb language sql immutable set search_path='' as $$
 select (case when reveal then s-'notes' else s-'notes'-'correct' end) || case when s ? 'formItems' then jsonb_build_object('formItems',(select jsonb_agg(case when reveal then item else item-'correct' end) from jsonb_array_elements(s->'formItems') item)) else '{}'::jsonb end;
$$;
-- Special rounds use one saved form/ballot per team. No per-keystroke writes or
-- submission broadcasts. The session lock serializes host transitions with saves.
create table quiz_private.round_runs (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references quiz_private.sessions(id) on delete cascade,
 round_id text not null, kind text not null check(kind in ('form','pour')),
 stage text not null check(stage in ('submissions','voting','closed','revealed')),
 opened_at timestamptz not null, deadline timestamptz not null, closed_at timestamptz,
 eligible_entries uuid[] not null, released boolean not null default false, reveal_at timestamptz,
 revision integer not null default 1, unique(session_id,round_id)
);
create table quiz_private.round_entries (
 run_id uuid not null references quiz_private.round_runs(id) on delete cascade,
 entry_id uuid not null references quiz_private.entries(id) on delete cascade,
 answers jsonb, photo text, points integer not null default 0, submitted_at timestamptz not null default clock_timestamp(),
 tie_order integer, primary key(run_id,entry_id)
);
create index round_entries_entry_idx on quiz_private.round_entries(entry_id);
create table quiz_private.round_ballots (
 run_id uuid not null references quiz_private.round_runs(id) on delete cascade,
 entry_id uuid not null references quiz_private.entries(id) on delete cascade,
 choices uuid[] not null, submitted_at timestamptz not null default clock_timestamp(), primary key(run_id,entry_id)
);
create index round_ballots_entry_idx on quiz_private.round_ballots(entry_id);
alter table quiz_private.round_runs enable row level security;
alter table quiz_private.round_entries enable row level security;
alter table quiz_private.round_ballots enable row level security;
revoke all on quiz_private.round_runs,quiz_private.round_entries,quiz_private.round_ballots from public,anon,authenticated;

create function quiz_private.round_scores(rid uuid) returns jsonb language sql stable set search_path='' as $$
 with run as (select * from quiz_private.round_runs where id=rid),
 votes as (select choice,sum(4-ordinality)::integer tally from quiz_private.round_ballots b cross join lateral unnest(b.choices) with ordinality c(choice,ordinality) where b.run_id=rid group by choice),
 ranked as (select re.entry_id,e.name,e.avatar,re.points,re.tie_order,coalesce(v.tally,0) tally,
  rank() over(order by coalesce(v.tally,0) desc,re.tie_order nulls last) place
  from quiz_private.round_entries re join quiz_private.entries e on e.id=re.entry_id left join votes v on v.choice=re.entry_id where re.run_id=rid),
 config as (select coalesce((slide->>'awardStart')::integer,10000) start,coalesce((slide->>'awardDrop')::integer,1000) drop
  from run join quiz_private.sessions s on s.id=run.session_id cross join lateral jsonb_array_elements(s.deck->'slides') slide where slide->>'roundId'=run.round_id and slide->>'kind'='pour-submit' limit 1),
 scores as (select r.*,case when run.kind='form' then r.points else greatest(0,coalesce(config.start,10000)-(r.place::integer-1)*coalesce(config.drop,1000)) end score
  from ranked r cross join run left join config on true),
 ordered as (select *,case when (select kind from run)='form' then rank() over(order by score desc) else place end final_place from scores)
 select coalesce(jsonb_agg(jsonb_build_object('id',entry_id,'name',name,'avatar',avatar,'score',score,'rank',final_place,'votes',tally,'colorIndex',(final_place-1)%5) order by final_place,lower(name)),'[]') from ordered;
$$;
revoke execute on function quiz_private.round_scores(uuid) from public,anon,authenticated;


create function quiz_private.standings(sid uuid) returns jsonb language sql stable set search_path='' as $$
 with scores as (select r.entry_id,sum(r.points) points from quiz_private.responses r join quiz_private.attempts a on a.id=r.attempt_id where a.session_id=sid and not a.voided group by r.entry_id),
 adjustments as (select ad.entry_id,sum(ad.points) points from quiz_private.adjustments ad join quiz_private.entries e on e.id=ad.entry_id where e.session_id=sid group by ad.entry_id),
 rounds as (select (v->>'id')::uuid entry_id,sum((v->>'score')::bigint) points from quiz_private.round_runs run cross join lateral jsonb_array_elements(quiz_private.round_scores(run.id)) v where run.session_id=sid and run.released and run.reveal_at<=clock_timestamp() group by v->>'id'),
 totals as (select e.id,e.name,e.avatar,coalesce(sc.points,0)+coalesce(ad.points,0)+coalesce(rs.points,0) score from quiz_private.entries e left join scores sc on sc.entry_id=e.id left join adjustments ad on ad.entry_id=e.id left join rounds rs on rs.entry_id=e.id where e.session_id=sid),
 ranked as (select *,rank() over(order by score desc) place from totals)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'score',score,'rank',place,'avatar',avatar) order by place,lower(name)),'[]') from ranked;
$$;
create function quiz_private.published_standings(p_session_id uuid,p_previous jsonb) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(curr.value || jsonb_build_object(
  'previousScore',coalesce((prev.value->>'score')::bigint,0),
  'previousRank',(prev.value->>'rank')::integer,
  'colorIndex',coalesce((prev.value->>'colorIndex')::integer,((prev.ordinality-1)%5)::integer,((curr.ordinality-1)%5)::integer)
 ) order by curr.ordinality),'[]'::jsonb)
 from jsonb_array_elements(quiz_private.standings(p_session_id)) with ordinality curr(value,ordinality)
 left join jsonb_array_elements(coalesce(p_previous,'[]'::jsonb)) with ordinality prev(value,ordinality)
 on prev.value->>'id'=curr.value->>'id';
$$;
revoke execute on function quiz_private.published_standings(uuid,jsonb) from public,anon,authenticated;
create function quiz_private.notify(sid uuid) returns void language plpgsql set search_path='' as $$
 begin perform realtime.send(jsonb_build_object('session',sid),'changed','quiz:'||sid::text,true); end;
$$;
create function quiz_private.validate_appearance(value jsonb) returns void language plpgsql set search_path='' as $$
declare key text; img text; logo jsonb;
begin
 if jsonb_typeof(value) is distinct from 'object' then raise exception 'Invalid appearance settings';end if;
 if value ? 'eventTheme' and (jsonb_typeof(value->'eventTheme') is distinct from 'string' or value->>'eventTheme' !~ '^[a-z][a-z0-9-]{0,47}$') then raise exception 'Choose a valid event theme';end if;
 foreach key in array array['background','textColor','accentColor'] loop
  if value ? key and value->>key !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Choose a valid colour';end if;
 end loop;
 img=coalesce(value->>'backgroundImage','');
 if length(img)>2000 or (img<>'' and img not like 'https://%' and img not like 'media:%') then raise exception 'Use an uploaded background or HTTPS URL';end if;
 if img like 'media:%' and split_part(substring(img from 7),'/',1)<>auth.uid()::text then raise exception 'This background belongs to another host';end if;
 if value ? 'logos' then
  if jsonb_typeof(value->'logos') is distinct from 'array' or jsonb_array_length(value->'logos')>4 then raise exception 'Use up to four partner logos';end if;
  for logo in select v from jsonb_array_elements(value->'logos') v loop
   img=logo->>'image';
   if img is null or length(img)>2000 or img not like 'media:%' or split_part(substring(img from 7),'/',1)<>auth.uid()::text or logo->>'position' not in ('left','right') or logo->>'shape' not in ('circle','rounded') or length(coalesce(logo->>'name',''))>80 then raise exception 'Choose your own uploaded partner logo and a valid corner/shape';end if;
  end loop;
 end if;
 if value ? 'font' and value->>'font' not in ('sans','serif') then raise exception 'Invalid font';end if;
 if value ? 'imageLayout' and value->>'imageLayout' not in ('left','right','large','fullscreen','background') then raise exception 'Invalid image layout';end if;
 if value ? 'imageFit' and value->>'imageFit' not in ('contain','cover') then raise exception 'Invalid image fit';end if;
 if value ? 'align' and value->>'align' not in ('left','center') then raise exception 'Invalid alignment';end if;
 if length(coalesce(value->>'brand',''))>120 or length(coalesce(value->>'footer',''))>300 then raise exception 'Appearance text is too long';end if;
 if value ? 'titleSize' and (value->>'titleSize')::numeric not between 20 and 90 then raise exception 'Invalid title size';end if;
 if value ? 'bodySize' and (value->>'bodySize')::numeric not between 12 and 36 then raise exception 'Invalid body size';end if;
 if value ? 'padding' and (value->>'padding')::numeric not between 16 and 80 then raise exception 'Invalid padding';end if;
end;$$;
create function quiz_private.visible_slide(slide jsonb,phase text) returns jsonb language sql immutable set search_path='' as $$
 select case when slide->>'kind' in ('question','map') and phase in ('ready','countdown') then quiz_private.clean_slide(slide,false)||jsonb_build_object('options','[]'::jsonb,'mapCountries','[]'::jsonb) else quiz_private.clean_slide(slide,phase='revealed') end;
$$;

create function quiz_private.validate_slides(slides jsonb) returns void language plpgsql set search_path='' as $$
declare s jsonb; ids text[]='{}'; n integer; c integer; item jsonb;
begin
 if jsonb_typeof(slides) is distinct from 'array' or jsonb_array_length(slides) not between 1 and 200 then raise exception 'Use between 1 and 200 slides'; end if;
 for s in select value from jsonb_array_elements(slides) loop
  if s->>'id' is null then raise exception 'Every slide needs an ID';end if; perform (s->>'id')::uuid;
  if s->>'id'=any(ids) then raise exception 'Slide IDs must be unique'; end if; ids=array_append(ids,s->>'id');
  if s->>'kind' is null or s->>'kind' not in ('title','content','round','question','preference','leaderboard','join','map','form','form-reveal','round-results','pour-submit','pour-vote','pour-results') then raise exception 'Unsupported slide type'; end if;
  if length(coalesce(s->>'title','')) not between 1 and 300 or length(coalesce(s->>'body',''))>6000 or length(coalesce(s->>'notes',''))>6000 or length(coalesce(s->>'segment',''))>120 then raise exception 'Slide text is too long or missing'; end if;
  if coalesce(s->>'image','')<>'' and s->>'image' not like 'https://%' and s->>'image' not like 'media:%' then raise exception 'Use an uploaded image or HTTPS image URL'; end if;
  if s->>'image' like 'media:%' and split_part(substring(s->>'image' from 7),'/',1)<>auth.uid()::text then raise exception 'This image belongs to another host'; end if;
  if coalesce((s->>'duration')::integer,0) not between 5 and (case when s->>'kind' in ('form','pour-submit','pour-vote') then 3600 else 300 end) or coalesce(s->>'scoring','') not in ('speed','fixed') or coalesce(s->>'delivery','') not in ('single','round') or coalesce(s->>'theme','') not in ('cream','violet','dark') or coalesce(s->>'preferenceMode','') not in ('single','allocation') then raise exception 'Invalid slide settings'; end if;
  if s->>'kind' in ('question','map','preference') then
   if jsonb_typeof(s->'options') is distinct from 'array' then raise exception 'Answer options are required'; end if;
   n=jsonb_array_length(s->'options');if n not between 2 and 12 then raise exception 'Use 2 to 12 options'; end if;
   if exists(select 1 from jsonb_array_elements_text(s->'options') o where length(trim(o)) not between 1 and 300) then raise exception 'Answer options cannot be empty'; end if;
  end if;
  if s->>'kind' in ('form','form-reveal','round-results','pour-submit','pour-vote','pour-results') then
   if s->>'roundId' is null then raise exception 'Add this slide through a round workflow';end if;perform (s->>'roundId')::uuid;
   if s ? 'awardStart' and (s->>'awardStart')::integer not between 0 and 100000 or s ? 'awardDrop' and (s->>'awardDrop')::integer not between 0 and 100000 then raise exception 'Use round awards from 0 to 100000';end if;
  end if;
  if s->>'kind'='form' then
   if jsonb_typeof(s->'formItems') is distinct from 'array' or jsonb_array_length(s->'formItems') not between 1 and 24 then raise exception 'Use 1 to 24 form questions';end if;
   for item in select v from jsonb_array_elements(s->'formItems') v loop
    perform (item->>'id')::uuid;
    if length(trim(coalesce(item->>'title',''))) not between 1 and 300 or jsonb_typeof(item->'options') is distinct from 'array' or jsonb_array_length(item->'options') not between 2 and 12 or exists(select 1 from jsonb_array_elements_text(item->'options') o where length(trim(o)) not between 1 and 300) or coalesce((item->>'correct')::integer,-1) not between 0 and jsonb_array_length(item->'options')-1 or coalesce((item->>'points')::integer,-1) not between 0 and 10000 then raise exception 'Invalid form question or points';end if;
   end loop;
  end if;
  perform quiz_private.validate_appearance(s);
  if s->>'kind'='map' and (jsonb_typeof(s->'mapCountries') is distinct from 'array' or jsonb_array_length(s->'mapCountries')<>n or exists(select 1 from jsonb_array_elements_text(s->'mapCountries') country_code where country_code !~ '^[0-9]{3}$') or (select count(distinct country_code) from jsonb_array_elements_text(s->'mapCountries') country_code)<>n) then raise exception 'Choose unique countries for each map option';end if;
  if s->>'kind' in ('question','map') then
   if jsonb_typeof(s->'correct') is distinct from 'array' or jsonb_array_length(s->'correct') not between 1 and n then raise exception 'Choose at least one correct answer'; end if;
   if exists(select 1 from jsonb_array_elements_text(s->'correct') ci where ci::integer<0 or ci::integer>=n) then raise exception 'Correct answer is outside the options';end if;
  end if;
 end loop;
end;$$;

create function quiz_private.round_api(action text,payload jsonb,s quiz_private.sessions,e quiz_private.entries,host boolean) returns jsonb language plpgsql set search_path='' as $$
declare run quiz_private.round_runs; own quiz_private.round_entries; sl jsonb=s.deck->'slides'->s.slide_index;
 form_slide jsonb; item jsonb; answers jsonb; answer_value numeric; pts integer=0; i integer; cnt integer; done integer; voted integer; expected integer;
 phase text='ready'; closes timestamptz; transition timestamptz; reason text; result jsonb; gallery jsonb='[]'; scores jsonb='[]'; ties jsonb='[]'; choices uuid[]; ord uuid[];
 allowed boolean=host and s.owner_id=auth.uid(); cmd text=payload->>'command'; img text; rid text=sl->>'roundId'; now_at timestamptz=clock_timestamp();
begin
 if action='set_avatar' then
  if e.id is null then raise exception 'Join this event first' using errcode='42501';end if;
  img=payload->>'avatar';
  if img is distinct from 'team-media:'||s.id::text||'/'||e.id::text||'/avatar.webp' or not exists(select 1 from storage.objects where bucket_id='quiz-team-media' and name=substring(img from 12)) then raise exception 'Upload your own team photo first';end if;
  update quiz_private.entries set avatar=img where id=e.id;return '{"ok":true}';
 end if;
 if sl->>'kind' not in ('form','form-reveal','round-results','pour-submit','pour-vote','pour-results') then
  if action in ('round_submit','round_vote') then raise exception 'This round is not open';end if;
  return null;
 end if;
 if action in ('state','pulse') then select * into run from quiz_private.round_runs where session_id=s.id and round_id=rid for share;
 else select * into run from quiz_private.round_runs where session_id=s.id and round_id=rid for update;end if;
 if action in ('round_submit','round_vote') and e.id is null then raise exception 'Join this event first' using errcode='42501';end if;
 if action='host_action' and not allowed then raise exception 'Only this event’s host can do that' using errcode='42501';end if;
 select count(*)::integer into cnt from quiz_private.round_entries where run_id=run.id;
 select count(*)::integer into voted from quiz_private.round_ballots where run_id=run.id;
 expected=coalesce(cardinality(run.eligible_entries),0);
 done=case when run.stage='voting' then voted else cnt end;
 closes=least(run.deadline,run.closed_at);
 if run.id is not null then
  select * into own from quiz_private.round_entries where run_id=run.id and entry_id=e.id;
  phase=case when run.released then case when now_at<run.reveal_at then 'revealing' else 'revealed' end
   when now_at<closes and run.stage in ('submissions','voting') then 'answering'
   when now_at<closes+interval '2 seconds' and run.stage in ('submissions','voting') then 'celebrating' else 'closed' end;
  transition=case when phase='answering' then closes when phase='celebrating' then closes+interval '2 seconds' when phase='revealing' then run.reveal_at end;
  reason=case when run.closed_at is not null and done>=expected and expected>0 then 'all' when run.closed_at is not null then 'host' else 'time' end;
 end if;
 if action='host_action' then
  if s.status='finished' then raise exception 'This event is finished';end if;
  case cmd
  when 'begin' then
   if run.released then raise exception 'This round is already published';end if;
   if sl->>'kind' in ('form','pour-submit') then
    if run.id is not null then raise exception 'This round was already started';end if;
    insert into quiz_private.round_runs(session_id,round_id,kind,stage,opened_at,deadline,eligible_entries)
     values(s.id,rid,case when sl->>'kind'='form' then 'form' else 'pour' end,'submissions',now_at,now_at+make_interval(secs=>(sl->>'duration')::integer),array(select id from quiz_private.entries where session_id=s.id and active)) returning * into run;
   elsif sl->>'kind'='pour-vote' then
    if run.id is null or run.kind<>'pour' or cnt<2 then raise exception 'Collect at least two pour photos first';end if;
    if run.stage<>'submissions' then raise exception 'Voting was already started';end if;
    update quiz_private.round_runs set stage='voting',opened_at=now_at,deadline=now_at+make_interval(secs=>(sl->>'duration')::integer),closed_at=null,revision=revision+1 where id=run.id;
   else raise exception 'Use Reveal on the results slide';end if;
   update quiz_private.sessions set phase='answering',status='live',attempt_id=null,reveal_at=null where id=s.id;
  when 'close' then
   if run.id is null or run.released then raise exception 'No open round';end if;
   update quiz_private.round_runs set closed_at=coalesce(closed_at,now_at),revision=revision+1 where id=run.id;
   update quiz_private.sessions set phase='closed' where id=s.id;
  when 'entry_active' then
   update quiz_private.entries set active=(payload->>'active')::boolean where id=(payload->>'entryId')::uuid and session_id=s.id returning * into e;
   if not found then raise exception 'Team not found';end if;
   if not e.active and run.id is not null and phase='answering' then
    update quiz_private.round_runs set eligible_entries=array_remove(eligible_entries,e.id),revision=revision+1 where id=run.id returning * into run;
    expected=cardinality(run.eligible_entries);
    select count(*)::integer into done from (select re.entry_id from quiz_private.round_entries re where re.run_id=run.id and run.stage='submissions' union all select b.entry_id from quiz_private.round_ballots b where b.run_id=run.id and run.stage='voting') q where q.entry_id=any(run.eligible_entries);
    if expected>0 and done>=expected then update quiz_private.round_runs set closed_at=coalesce(closed_at,clock_timestamp()) where id=run.id;end if;
   end if;
  when 'break_ties' then
   if run.kind<>'pour' or phase not in ('closed','revealed') or run.released then raise exception 'Close voting before resolving ties';end if;
   if jsonb_typeof(payload->'order') is distinct from 'array' or jsonb_array_length(payload->'order')<>cnt then raise exception 'Include every pour once';end if;
   select array_agg(v::uuid order by n) into ord from jsonb_array_elements_text(payload->'order') with ordinality a(v,n);
   if cardinality(array(select distinct unnest(ord)))<>cnt or exists(select 1 from unnest(ord) v where not exists(select 1 from quiz_private.round_entries re where re.run_id=run.id and re.entry_id=v)) then raise exception 'Choose each pour once';end if;
   update quiz_private.round_entries re set tie_order=t.n from unnest(ord) with ordinality t(id,n) where re.run_id=run.id and re.entry_id=t.id;
   update quiz_private.round_runs set revision=revision+1 where id=run.id;
  when 'reveal' then
   if sl->>'kind' not in ('form-reveal','round-results','pour-results') or run.id is null then raise exception 'Open this round’s results slide first';end if;
   if phase in ('answering','celebrating') then raise exception 'Close this round first';end if;
   if run.released then return '{"ok":true}';end if;
   if run.kind='pour' then
    if run.stage<>'voting' then raise exception 'Run voting before revealing';end if;
    scores=quiz_private.round_scores(run.id);
    if exists(select 1 from jsonb_array_elements(scores) v group by v->>'votes' having count(*)>1) and exists(select 1 from quiz_private.round_entries where run_id=run.id and tie_order is null) then raise exception 'Resolve tied pours with the crowd, then save their order';end if;
   end if;
   update quiz_private.round_runs set released=true,stage='revealed',reveal_at=now_at+interval '3 seconds',revision=revision+1 where id=run.id;
   update quiz_private.sessions set phase='revealing',reveal_at=now_at+interval '3 seconds',attempt_id=null where id=s.id;
  when 'void' then
   if run.released then raise exception 'Published rounds are final; use a recorded score adjustment';end if;
   -- Preserve uploaded objects/paths, avoiding stale photos being attached to a new run.
   raise exception 'Close the round or create a new event to restart';
  when 'goto' then
   if phase in ('answering','celebrating','revealing') then raise exception 'Close this round and wait for its transition before moving on';end if;
   update quiz_private.sessions set phase='closed' where id=s.id;
   return null;
  when 'finish' then
   if phase in ('answering','celebrating','revealing') then raise exception 'Close this round before finishing';end if;
   update quiz_private.sessions set phase='closed' where id=s.id;
   return null;
  else return null;end case;
  perform quiz_private.notify(s.id);return '{"ok":true}';
 elsif action in ('round_submit','round_vote') then
  if run.id is null or s.status<>'live' then raise exception 'This round is not open';end if;
  perform 1 from quiz_private.entries where id=e.id for update;
  if action='round_submit' and own.entry_id is not null then return '{"accepted":true,"duplicate":true}';end if;
  if action='round_vote' and exists(select 1 from quiz_private.round_ballots where run_id=run.id and entry_id=e.id) then return '{"accepted":true,"duplicate":true}';end if;
  if phase<>'answering' or not(e.id=any(run.eligible_entries)) then raise exception 'This round is closed or you join from the next round';end if;
  if action='round_submit' then
   if run.stage<>'submissions' or sl->>'kind' not in ('form','pour-submit') then raise exception 'Submissions are closed';end if;
   if run.kind='form' then
    answers=payload->'answers';
    if jsonb_typeof(answers) is distinct from 'array' or jsonb_array_length(answers)<>jsonb_array_length(sl->'formItems') then raise exception 'Answer every question before submitting';end if;
    for item,i in select v,n::integer-1 from jsonb_array_elements(sl->'formItems') with ordinality a(v,n) loop
     if jsonb_typeof(answers->i) is distinct from 'number' then raise exception 'Choose an answer for every sample';end if;
     answer_value=(answers->>i)::numeric;
     if answer_value<>trunc(answer_value) or answer_value<0 or answer_value>=jsonb_array_length(item->'options') then raise exception 'Choose an available answer';end if;
     if answer_value=(item->>'correct')::integer then pts=pts+(item->>'points')::integer;end if;
    end loop;
    insert into quiz_private.round_entries(run_id,entry_id,answers,points) values(run.id,e.id,answers,pts);
   else
    img=payload->>'photo';
    if img is distinct from 'team-media:'||s.id::text||'/'||e.id::text||'/'||rid||'.webp' or not exists(select 1 from storage.objects where bucket_id='quiz-team-media' and name=substring(img from 12)) then raise exception 'Upload your own pour photo first';end if;
    insert into quiz_private.round_entries(run_id,entry_id,photo) values(run.id,e.id,img);
   end if;
  else
   if run.kind<>'pour' or run.stage<>'voting' or sl->>'kind'<>'pour-vote' then raise exception 'Voting is closed';end if;
   if jsonb_typeof(payload->'choices') is distinct from 'array' then raise exception 'Rank your favourite pours';end if;
   select array_agg(v::uuid order by n) into choices from jsonb_array_elements_text(payload->'choices') with ordinality a(v,n);
   choices=coalesce(choices,'{}');
   if cardinality(choices)<>least(3,cnt-case when own.entry_id is not null then 1 else 0 end) or e.id=any(choices) or cardinality(array(select distinct unnest(choices)))<>cardinality(choices) or exists(select 1 from unnest(choices) v where not exists(select 1 from quiz_private.round_entries re where re.run_id=run.id and re.entry_id=v)) then raise exception 'Rank different pours, excluding your own';end if;
   insert into quiz_private.round_ballots(run_id,entry_id,choices) values(run.id,e.id,choices);
  end if;
  select count(*)::integer into done from (select entry_id from quiz_private.round_entries where run_id=run.id and run.stage='submissions' union all select entry_id from quiz_private.round_ballots where run_id=run.id and run.stage='voting') q where q.entry_id=any(run.eligible_entries);
  update quiz_private.round_runs set revision=revision+1,closed_at=case when expected>0 and done>=expected then coalesce(closed_at,clock_timestamp()) else closed_at end where id=run.id;
  return '{"accepted":true}';
 elsif action in ('state','pulse') then
  -- Navigating to the next stage does not silently reopen the previous one.
  if sl->>'kind' in ('form-reveal','round-results','pour-results') and not coalesce(run.released,false) then phase='ready';transition=null;end if;
  if sl->>'kind'='pour-vote' and run.stage='submissions' then phase='ready';transition=null;done=0;end if;
  if s.status='finished' then phase='revealed';transition=null;end if;
  result=jsonb_build_object('id',s.id,'title',s.title,'code',s.code,'mode',s.mode,'status',s.status,'phase',phase,'index',s.slide_index,'attempt',null,'autoFlow',true,'serverTime',now_at,'transitionAt',transition,'openedAt',run.opened_at,'deadline',run.deadline,'revealAt',case when s.status='finished' then s.reveal_at else run.reveal_at end,'closeReason',reason,'answeredCount',coalesce(done,0),'expectedCount',expected,'entryCount',(select count(*) from quiz_private.entries where session_id=s.id),'roundRevision',coalesce(run.revision,0));
  if action='pulse' then return result;end if;
  if payload->>'token' is not null then insert into quiz_private.viewers(session_id,user_id) values(s.id,auth.uid()) on conflict do nothing;end if;
  if run.kind='pour' and (sl->>'kind' in ('pour-vote','pour-results') or allowed) then
   select coalesce(jsonb_agg(jsonb_build_object('entryId',re.entry_id,'image',re.photo,'number',re.n) order by re.n),'[]') into gallery from (select entry_id,photo,row_number() over(order by entry_id) n from quiz_private.round_entries where run_id=run.id) re;
  end if;
  if run.id is not null and (allowed or phase='revealed') then scores=quiz_private.round_scores(run.id);end if;
  if allowed and run.kind='pour' then
   select coalesce(jsonb_agg(jsonb_build_object('entryId',v->>'id','name',v->>'name','votes',v->'votes','order',n) order by n),'[]') into ties from jsonb_array_elements(scores) with ordinality a(v,n);
  end if;
  select v into form_slide from jsonb_array_elements(s.deck->'slides') v where v->>'roundId'=rid and v->>'kind'='form' limit 1;
  result=result||jsonb_build_object('slide',quiz_private.clean_slide(sl,run.released and now_at>=run.reveal_at),'settings',coalesce(s.deck->'settings','{}'),'slideCount',jsonb_array_length(s.deck->'slides'),'registrationOpen',s.registration_open,'roundSlides','[]'::jsonb,'myAnswers','[]'::jsonb,'standings',case when allowed then quiz_private.standings(s.id) else s.leaderboard end,
   'round',jsonb_build_object('id',run.id,'kind',coalesce(run.kind,case when sl->>'kind' in ('form','form-reveal','round-results') then 'form' else 'pour' end),'stage',coalesce(run.stage,'submissions'),'submitted',own.entry_id is not null,'myPhoto',own.photo,'myForm',own.answers,'ballot',(select to_jsonb(rb.choices) from quiz_private.round_ballots rb where rb.run_id=run.id and rb.entry_id=e.id),'gallery',gallery,'standings',case when run.released and now_at>=run.reveal_at then scores else '[]'::jsonb end,'items',quiz_private.clean_slide(form_slide,run.released and now_at>=run.reveal_at)->'formItems','submittedCount',cnt,'votedCount',voted,'ties',ties));
  if e.id is not null then result=result||jsonb_build_object('entry',jsonb_build_object('id',e.id,'name',e.name,'avatar',e.avatar,'eligible',run.id is null or e.id=any(run.eligible_entries)));end if;
  if allowed then result=result||jsonb_build_object('publishedStandings',s.leaderboard,'displayToken',s.display_token,'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'players',players,'avatar',avatar,'active',active)) from quiz_private.entries where session_id=s.id),'[]'))||case when coalesce((payload->>'compact')::boolean,false) then '{}'::jsonb else jsonb_build_object('slides',s.deck->'slides') end;end if;
  return result;
 end if;
 return null;
end;$$;
revoke execute on function quiz_private.round_api(text,jsonb,quiz_private.sessions,quiz_private.entries,boolean) from public,anon,authenticated;

create table quiz_private.tasting_events (
 id uuid primary key, owner_id uuid not null references auth.users(id),
 title text not null, config jsonb not null, revision integer not null default 1,
 code text not null unique check(code ~ '^T[0-9A-F]{5}$'),
 status text not null default 'draft' check(status in ('draft','open','closed','revealed')),
 display_token uuid not null default gen_random_uuid(), opened_at timestamptz, deadline timestamptz,
 closed_at timestamptz, revealed_at timestamptz, created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create index tasting_events_owner_idx on quiz_private.tasting_events(owner_id);
create table quiz_private.tasting_entries (
 id uuid primary key default gen_random_uuid(), event_id uuid not null references quiz_private.tasting_events(id) on delete cascade,
 user_id uuid not null references auth.users(id), name text not null check(length(name) between 1 and 60),
 email text not null check(length(email) between 3 and 254), answers jsonb, score integer,
 submitted_at timestamptz, registered_at timestamptz not null default clock_timestamp(),
 recovery_token uuid, recovery_expires_at timestamptz, unique(event_id,user_id)
);
create index tasting_entries_user_idx on quiz_private.tasting_entries(user_id);
create index tasting_entries_ranking_idx on quiz_private.tasting_entries(event_id,score desc,submitted_at) where submitted_at is not null;
create unique index tasting_entries_recovery_idx on quiz_private.tasting_entries(recovery_token) where recovery_token is not null;
alter table quiz_private.tasting_events enable row level security;
alter table quiz_private.tasting_entries enable row level security;
revoke all on quiz_private.tasting_events,quiz_private.tasting_entries from public,anon,authenticated;

create function quiz_private.validate_tasting(c jsonb) returns void language plpgsql set search_path='' as $$
declare coffee jsonb; sample jsonb; field text; ids text[]='{}'; sample_ids text[]='{}'; labels text[]='{}';
begin
 if jsonb_typeof(c) is distinct from 'object' or pg_column_size(c)>100000 then raise exception 'Tasting setup is missing or too large';end if;
 if coalesce(c->>'mode','') not in ('identify','match') or coalesce(c->>'labelStyle','') not in ('letters','numbers') or coalesce(c->>'durationMinutes','') !~ '^[0-9]+$' or (c->>'durationMinutes')::integer not between 5 and 180 or length(coalesce(c->>'instructions',''))>3000 then raise exception 'Choose a format and a duration from 5 to 180 minutes';end if;
 if jsonb_typeof(c->'fields') is distinct from 'object' or jsonb_typeof(c->'points') is distinct from 'object' then raise exception 'Question settings are required';end if;
 foreach field in array array['process','fermentation','altitude'] loop
  if jsonb_typeof(c->'fields'->field) is distinct from 'boolean' then raise exception 'Choose the identification questions';end if;
 end loop;
 if coalesce(c->'fields'->>'origin','') not in ('none','country','continent') or coalesce(c->'fields'->>'altitudeThreshold','') !~ '^[0-9]+$' or (c->'fields'->>'altitudeThreshold')::integer not between 0 and 6000 then raise exception 'Choose an origin prompt and altitude threshold';end if;
 if c->>'mode'='identify' and c->'fields'->>'process'='false' and c->'fields'->>'fermentation'='false' and c->'fields'->>'origin'='none' and c->'fields'->>'altitude'='false' then raise exception 'Enable at least one identification question';end if;
 foreach field in array array['process','fermentation','origin','altitude','match'] loop
  if coalesce(c->'points'->>field,'') !~ '^[0-9]+$' or (c->'points'->>field)::integer not between 0 and 1000 then raise exception 'Use fixed whole points from 0 to 1000';end if;
 end loop;
 if jsonb_typeof(c->'coffees') is distinct from 'array' or jsonb_array_length(c->'coffees') not between 1 and 30 or jsonb_typeof(c->'samples') is distinct from 'array' or jsonb_array_length(c->'samples') not between 1 and 30 then raise exception 'Use 1 to 30 coffees and samples';end if;
 for coffee in select value from jsonb_array_elements(c->'coffees') loop
  if coffee->>'id' is null then raise exception 'Coffee ID is required';end if;perform (coffee->>'id')::uuid;
  if coffee->>'id'=any(ids) then raise exception 'Coffee IDs must be unique';end if;ids=array_append(ids,coffee->>'id');
  if length(trim(coalesce(coffee->>'name',''))) not between 1 and 160 or length(coalesce(coffee->>'roaster',''))>120 or length(coalesce(coffee->>'origin',''))>240 or length(coalesce(coffee->>'varietal',''))>240 or length(coalesce(coffee->>'notes',''))>1000 then raise exception 'Coffee details are missing or too long';end if;
  if coalesce(coffee->>'process','') not in ('washed','honey','natural') or coalesce(coffee->>'fermentation','') not in ('traditional','advanced') or coalesce(coffee->>'country','') !~ '^[0-9]{3}$' or coalesce(coffee->>'continent','') not in ('Africa','Asia','Europe','North America','South America','Oceania') or coalesce(coffee->>'altitude','') !~ '^[0-9]+$' or (coffee->>'altitude')::integer not between 0 and 6000 then raise exception 'Choose valid coffee answers';end if;
 end loop;
 for sample in select value from jsonb_array_elements(c->'samples') loop
  if sample->>'id' is null then raise exception 'Sample ID is required';end if;perform (sample->>'id')::uuid;
  if sample->>'id'=any(ids) or sample->>'id'=any(sample_ids) or upper(sample->>'label')=any(labels) or coalesce(sample->>'label','') !~ '^[A-Za-z0-9]{1,3}$' or not coalesce(sample->>'coffeeId','')=any(ids) then raise exception 'Use unique sample labels and separate sample IDs linked to a coffee';end if;
  sample_ids=array_append(sample_ids,sample->>'id');labels=array_append(labels,upper(sample->>'label'));
 end loop;
end;$$;

create function quiz_private.tasting_coffee(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',c->>'id','name',c->>'name','roaster',c->>'roaster','origin',c->>'origin','process',c->>'process','fermentation',c->>'fermentation','varietal',c->>'varietal','notes',c->>'notes');
$$;
create function quiz_private.tasting_public_config(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('mode',c->>'mode','durationMinutes',c->'durationMinutes','labelStyle',c->>'labelStyle','instructions',c->>'instructions',
 'fields',jsonb_build_object('process',c->'fields'->'process','fermentation',c->'fields'->'fermentation','origin',c->'fields'->>'origin','altitude',c->'fields'->'altitude','altitudeThreshold',c->'fields'->'altitudeThreshold'),
 'points',jsonb_build_object('process',c->'points'->'process','fermentation',c->'points'->'fermentation','origin',c->'points'->'origin','altitude',c->'points'->'altitude','match',c->'points'->'match'),
 'samples',(select jsonb_agg(jsonb_build_object('id',s->>'id','label',s->>'label') order by n) from jsonb_array_elements(c->'samples') with ordinality a(s,n)),
 'coffees',case when c->>'mode'='match' then (select jsonb_agg(quiz_private.tasting_coffee(v) order by lower(v->>'roaster'),lower(v->>'name'),v->>'id') from jsonb_array_elements(c->'coffees') v) else '[]'::jsonb end);
$$;
create function quiz_private.tasting_status(t quiz_private.tasting_events) returns text language sql volatile set search_path='' as $$
 select case when t.status='open' and clock_timestamp()>=t.deadline then 'closed' else t.status end;
$$;
create function quiz_private.score_tasting(c jsonb,guesses jsonb) returns integer language plpgsql immutable set search_path='' as $$
declare sample jsonb; coffee jsonb; guess jsonb; seen text[]='{}'; score integer=0; field text; answer text;
begin
 if jsonb_typeof(guesses) is distinct from 'array' or jsonb_array_length(guesses)>jsonb_array_length(c->'samples') then raise exception 'Submit a valid sample form';end if;
 for guess in select value from jsonb_array_elements(guesses) loop
  if jsonb_typeof(guess) is distinct from 'object' or guess-array['sampleId','coffeeId','process','fermentation','origin','altitude']<>'{}'::jsonb then raise exception 'Only guesses may be submitted; keep personal notes on your device';end if;
  select v into sample from jsonb_array_elements(c->'samples') v where v->>'id'=guess->>'sampleId';
  if sample is null or sample->>'id'=any(seen) then raise exception 'Choose each available sample once';end if;seen=array_append(seen,sample->>'id');
  select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=sample->>'coffeeId';
  if c->>'mode'='match' then
   answer=coalesce(guess->>'coffeeId','');
   if answer<>'' and not exists(select 1 from jsonb_array_elements(c->'coffees') v where v->>'id'=answer) then raise exception 'Choose an available coffee';end if;
   if answer=coffee->>'id' then score=score+(c->'points'->>'match')::integer;end if;
  else
   foreach field in array array['process','fermentation','origin','altitude'] loop
    answer=coalesce(guess->>field,'');if answer='' then continue;end if;
    if field='process' and answer not in ('washed','honey','natural') or field='fermentation' and answer not in ('traditional','advanced') or field='altitude' and answer not in ('higher','lower') then raise exception 'Choose a valid identification answer';end if;
    if field='origin' and c->'fields'->>'origin'='country' and answer !~ '^[0-9]{3}$' or field='origin' and c->'fields'->>'origin'='continent' and answer not in ('Africa','Asia','Europe','North America','South America','Oceania') then raise exception 'Choose a valid origin';end if;
    if (field in ('process','fermentation') and c->'fields'->>field='true' and answer=coffee->>field)
     or (field='origin' and c->'fields'->>'origin' in ('country','continent') and answer=coffee->>(c->'fields'->>'origin'))
     or (field='altitude' and c->'fields'->>'altitude'='true' and answer=case when (coffee->>'altitude')::integer >= (c->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end)
    then score=score+(c->'points'->>field)::integer;end if;
   end loop;
  end if;
 end loop;
 return score;
end;$$;
create function quiz_private.tasting_standings(eid uuid) returns jsonb language sql stable set search_path='' as $$
 with ranked as (select en.id,en.name,en.score,en.submitted_at,rank() over(order by en.score desc,en.submitted_at) place,
 greatest(0,floor(extract(epoch from(en.submitted_at-ev.opened_at))*1000)) elapsed
 from quiz_private.tasting_entries en join quiz_private.tasting_events ev on ev.id=en.event_id where en.event_id=eid and en.submitted_at is not null)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'score',score,'rank',place,'submittedAt',submitted_at,'elapsedMs',elapsed) order by place,id),'[]'::jsonb) from ranked;
$$;

create function quiz_private.tasting_api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid(); event quiz_private.tasting_events; entry quiz_private.tasting_entries; cfg jsonb; incoming jsonb=payload->'event';
 owner boolean; phase text; result jsonb; arrival timestamptz=clock_timestamp(); new_id uuid; new_code text; sample jsonb; coffee jsonb;
begin
 if uid is null then raise exception 'Join or sign in first' using errcode='42501';end if;
 if action='tasting_save' then
  if not quiz_private.is_host() then raise exception 'Host access is required' using errcode='42501';end if;
  if length(trim(coalesce(incoming->>'title',''))) not between 1 and 160 then raise exception 'Name this tasting';end if;
  cfg=incoming->'config';perform quiz_private.validate_tasting(cfg);new_id=(incoming->>'id')::uuid;if new_id is null then raise exception 'Event ID is required';end if;
  select * into event from quiz_private.tasting_events where id=new_id for update;
  if found then
   if event.owner_id<>uid then raise exception 'This tasting belongs to another organiser' using errcode='42501';end if;
   if event.status<>'draft' then raise exception 'Started tastings keep their original setup. Duplicate this event to make changes.';end if;
   if event.revision is distinct from (incoming->>'revision')::integer then raise exception 'This setup changed in another window. Reload it before saving.';end if;
   update quiz_private.tasting_events set title=trim(incoming->>'title'),config=cfg,revision=revision+1,updated_at=arrival where id=new_id returning * into event;
  else
   loop
    new_code='T'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,5));
    begin insert into quiz_private.tasting_events(id,owner_id,title,config,code) values(new_id,uid,trim(incoming->>'title'),cfg,new_code) returning * into event;exit;
    exception when unique_violation then
     if exists(select 1 from quiz_private.tasting_events where id=new_id) then raise exception 'This event ID already exists';end if;
    end;
   end loop;
  end if;
  return (to_jsonb(event)-'owner_id'-'display_token')||jsonb_build_object('mode',cfg->>'mode');
 end if;
 if action in ('tasting_action','tasting_duplicate','tasting_recover') then
  select * into event from quiz_private.tasting_events where id=(payload->>'id')::uuid or code=upper(trim(payload->>'code')) for update;
 else select * into event from quiz_private.tasting_events where id=(payload->>'id')::uuid or code=upper(trim(payload->>'code')) for share;end if;
 if not found then raise exception 'Tasting not found';end if;
 cfg=event.config;owner=event.owner_id=uid and quiz_private.is_host();phase=quiz_private.tasting_status(event);
 select * into entry from quiz_private.tasting_entries where event_id=event.id and user_id=uid;
 if action='tasting_info' then
  return jsonb_build_object('id',event.id,'title',event.title,'code',event.code,'status',phase,'mode',cfg->>'mode','instructions',cfg->>'instructions','durationMinutes',cfg->'durationMinutes','serverTime',clock_timestamp(),'deadline',event.deadline);
 elsif action='tasting_join' then
  if entry.id is not null then return jsonb_build_object('id',event.id,'entry',entry.id);end if;
  if phase not in ('draft','open') then raise exception 'This tasting is closed';end if;
  if length(trim(coalesce(payload->>'name',''))) not between 1 and 60 then raise exception 'Enter your name (up to 60 characters)';end if;
  if length(trim(coalesce(payload->>'email',''))) not between 3 and 254 or trim(payload->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'Enter a valid email address. Verification is not required.';end if;
  insert into quiz_private.tasting_entries(event_id,user_id,name,email) values(event.id,uid,trim(payload->>'name'),lower(trim(payload->>'email'))) on conflict(event_id,user_id) do nothing;
  select * into entry from quiz_private.tasting_entries where event_id=event.id and user_id=uid;
  return jsonb_build_object('id',event.id,'entry',entry.id);
 elsif action='tasting_recover' then
  select * into entry from quiz_private.tasting_entries where event_id=event.id and recovery_token=(payload->>'token')::uuid and recovery_expires_at>clock_timestamp() for update;
  if not found then raise exception 'Recovery link is invalid or expired';end if;
  if exists(select 1 from quiz_private.tasting_entries en where en.event_id=event.id and en.user_id=uid and en.id<>entry.id) then raise exception 'This browser is already registered for this tasting';end if;
  update quiz_private.tasting_entries set user_id=uid,recovery_token=null,recovery_expires_at=null where id=entry.id;
  return jsonb_build_object('id',event.id);
 elsif action in ('tasting_action','tasting_duplicate','tasting_export') then
  if not owner then raise exception 'Only this tasting’s organiser can do that' using errcode='42501';end if;
  if action='tasting_export' then return jsonb_build_object('title',event.title,'standings',quiz_private.tasting_standings(event.id),'entries',coalesce((select jsonb_agg(jsonb_build_object('id',en.id,'name',en.name,'email',en.email,'answers',en.answers,'score',en.score,'submittedAt',en.submitted_at)) from quiz_private.tasting_entries en where en.event_id=event.id),'[]'));end if;
  if action='tasting_duplicate' then
   loop
    new_id=gen_random_uuid();new_code='T'||upper(substr(replace(new_id::text,'-',''),1,5));
    begin insert into quiz_private.tasting_events(id,owner_id,title,config,code) values(new_id,uid,left(event.title||' · copy',160),cfg,new_code);exit;exception when unique_violation then null;end;
   end loop;
   return jsonb_build_object('id',new_id);
  end if;
  case payload->>'command'
  when 'start' then
   if event.status<>'draft' then raise exception 'This tasting was already started';end if;
   update quiz_private.tasting_events set status='open',opened_at=arrival,deadline=arrival+make_interval(mins=>(cfg->>'durationMinutes')::integer),revision=revision+1 where id=event.id;
  when 'close' then
   if phase<>'open' then raise exception 'Only an open tasting can be closed';end if;
   update quiz_private.tasting_events set status='closed',closed_at=arrival,revision=revision+1 where id=event.id;
  when 'reveal' then
   if phase not in ('closed','revealed') then raise exception 'Close the tasting before publishing results';end if;
   if event.status<>'revealed' then update quiz_private.tasting_events set status='revealed',revealed_at=arrival,revision=revision+1 where id=event.id;end if;
  when 'recover_entry' then
   update quiz_private.tasting_entries set recovery_token=gen_random_uuid(),recovery_expires_at=arrival+interval '10 minutes' where id=(payload->>'entryId')::uuid and event_id=event.id returning * into entry;
   if not found then raise exception 'Participant not found';end if;
   return jsonb_build_object('token',entry.recovery_token);
  else raise exception 'Unsupported tasting command';end case;
  return '{"ok":true}';
 elsif action='tasting_submit' then
  if entry.id is null then raise exception 'Join this tasting first' using errcode='42501';end if;
  select * into entry from quiz_private.tasting_entries where id=entry.id for update;
  if entry.submitted_at is not null then return jsonb_build_object('accepted',true,'duplicate',true,'submittedAt',entry.submitted_at);end if;
  if phase<>'open' or arrival<event.opened_at or arrival>=event.deadline then raise exception 'The submission window is closed';end if;
  update quiz_private.tasting_entries set answers=payload->'answers',score=quiz_private.score_tasting(cfg,payload->'answers'),submitted_at=arrival where id=entry.id;
  return jsonb_build_object('accepted',true,'submittedAt',arrival);
 elsif action in ('tasting_state','tasting_pulse') then
  if not owner and entry.id is null and coalesce(payload->>'token','')<>event.display_token::text then raise exception 'Join this tasting first' using errcode='42501';end if;
  if payload ? 'token' and payload->>'token' is distinct from event.display_token::text then raise exception 'Invalid results link' using errcode='42501';end if;
  result=jsonb_build_object('id',event.id,'title',event.title,'code',event.code,'status',phase,'mode',cfg->>'mode','revision',event.revision,'serverTime',clock_timestamp(),'deadline',event.deadline,'openedAt',event.opened_at,'entryCount',(select count(*) from quiz_private.tasting_entries en where en.event_id=event.id),'submittedCount',(select count(*) from quiz_private.tasting_entries en where en.event_id=event.id and en.submitted_at is not null),'submitted',entry.submitted_at is not null);
  if action='tasting_pulse' then return result;end if;
  result=result||jsonb_build_object('config',quiz_private.tasting_public_config(cfg),'standings',case when owner or phase='revealed' then quiz_private.tasting_standings(event.id) else '[]'::jsonb end);
  if entry.id is not null then result=result||jsonb_build_object('entry',jsonb_build_object('id',entry.id,'name',entry.name,'email',entry.email,'submittedAt',entry.submitted_at,'answers',coalesce(entry.answers,'[]'::jsonb))||case when phase='revealed' then jsonb_build_object('score',entry.score) else '{}'::jsonb end);end if;
  if phase='revealed' then
   select jsonb_agg(jsonb_build_object('sampleId',s->>'id','coffee',quiz_private.tasting_coffee(c),'country',c->>'country','continent',c->>'continent','altitude',case when (c->>'altitude')::integer >= (cfg->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end) order by n) into coffee
    from jsonb_array_elements(cfg->'samples') with ordinality samples(s,n) join jsonb_array_elements(cfg->'coffees') coffees(c) on c->>'id'=s->>'coffeeId';
   result=result||jsonb_build_object('reveal',coffee);
  end if;
  if owner then result=result||jsonb_build_object('owner',true,'hostConfig',cfg,'displayToken',event.display_token,'hostEntries',coalesce((select jsonb_agg(jsonb_build_object('id',en.id,'name',en.name,'email',en.email,'submittedAt',en.submitted_at,'score',en.score) order by en.registered_at) from quiz_private.tasting_entries en where en.event_id=event.id),'[]'));end if;
  return result;
 end if;
 raise exception 'Unsupported tasting action';
end;$$;
revoke execute on function quiz_private.validate_tasting(jsonb),quiz_private.tasting_coffee(jsonb),quiz_private.tasting_public_config(jsonb),quiz_private.tasting_status(quiz_private.tasting_events),quiz_private.score_tasting(jsonb,jsonb),quiz_private.tasting_standings(uuid),quiz_private.tasting_api(text,jsonb) from public,anon,authenticated;

create function quiz_private.validate_tasting_v1(c jsonb) returns void language plpgsql set search_path='' as $$
declare coffee jsonb; sample jsonb; field text; ids text[]='{}'; sample_ids text[]='{}'; labels text[]='{}';
begin
 if jsonb_typeof(c) is distinct from 'object' or pg_column_size(c)>100000 then raise exception 'Tasting setup is missing or too large';end if;
 if coalesce(c->>'mode','') not in ('identify','match') or coalesce(c->>'labelStyle','') not in ('letters','numbers') or coalesce(c->>'durationMinutes','') !~ '^[0-9]+$' or (c->>'durationMinutes')::integer not between 5 and 180 or length(coalesce(c->>'instructions',''))>3000 then raise exception 'Choose a format and a duration from 5 to 180 minutes';end if;
 if jsonb_typeof(c->'fields') is distinct from 'object' or jsonb_typeof(c->'points') is distinct from 'object' then raise exception 'Question settings are required';end if;
 foreach field in array array['process','fermentation','altitude'] loop
  if jsonb_typeof(c->'fields'->field) is distinct from 'boolean' then raise exception 'Choose the identification questions';end if;
 end loop;
 if coalesce(c->'fields'->>'origin','') not in ('none','country','continent') or coalesce(c->'fields'->>'altitudeThreshold','') !~ '^[0-9]+$' or (c->'fields'->>'altitudeThreshold')::integer not between 0 and 6000 then raise exception 'Choose an origin prompt and altitude threshold';end if;
 if c->>'mode'='identify' and c->'fields'->>'process'='false' and c->'fields'->>'fermentation'='false' and c->'fields'->>'origin'='none' and c->'fields'->>'altitude'='false' then raise exception 'Enable at least one identification question';end if;
 foreach field in array array['process','fermentation','origin','altitude','match'] loop
  if coalesce(c->'points'->>field,'') !~ '^[0-9]+$' or (c->'points'->>field)::integer not between 0 and 1000 then raise exception 'Use fixed whole points from 0 to 1000';end if;
 end loop;
 if jsonb_typeof(c->'coffees') is distinct from 'array' or jsonb_array_length(c->'coffees') not between 1 and 30 or jsonb_typeof(c->'samples') is distinct from 'array' or jsonb_array_length(c->'samples') not between 1 and 30 then raise exception 'Use 1 to 30 coffees and samples';end if;
 for coffee in select value from jsonb_array_elements(c->'coffees') loop
  if coffee->>'id' is null then raise exception 'Coffee ID is required';end if;perform (coffee->>'id')::uuid;
  if coffee->>'id'=any(ids) then raise exception 'Coffee IDs must be unique';end if;ids=array_append(ids,coffee->>'id');
  if length(trim(coalesce(coffee->>'name',''))) not between 1 and 160 or length(coalesce(coffee->>'roaster',''))>120 or length(coalesce(coffee->>'origin',''))>240 or length(coalesce(coffee->>'varietal',''))>240 or length(coalesce(coffee->>'notes',''))>1000 then raise exception 'Coffee details are missing or too long';end if;
  if coalesce(coffee->>'process','') not in ('washed','honey','natural') or coalesce(coffee->>'fermentation','') not in ('traditional','advanced') or coalesce(coffee->>'country','') !~ '^[0-9]{3}$' or coalesce(coffee->>'continent','') not in ('Africa','Asia','Europe','North America','South America','Oceania') or coalesce(coffee->>'altitude','') !~ '^[0-9]+$' or (coffee->>'altitude')::integer not between 0 and 6000 then raise exception 'Choose valid coffee answers';end if;
 end loop;
 for sample in select value from jsonb_array_elements(c->'samples') loop
  if sample->>'id' is null then raise exception 'Sample ID is required';end if;perform (sample->>'id')::uuid;
  if sample->>'id'=any(ids) or sample->>'id'=any(sample_ids) or upper(sample->>'label')=any(labels) or coalesce(sample->>'label','') !~ '^[A-Za-z0-9]{1,3}$' or not coalesce(sample->>'coffeeId','')=any(ids) then raise exception 'Use unique sample labels and separate sample IDs linked to a coffee';end if;
  sample_ids=array_append(sample_ids,sample->>'id');labels=array_append(labels,upper(sample->>'label'));
 end loop;
end;$$;
create function quiz_private.score_tasting_v1(c jsonb,guesses jsonb) returns integer language plpgsql immutable set search_path='' as $$
declare sample jsonb; coffee jsonb; guess jsonb; seen text[]='{}'; score integer=0; field text; answer text;
begin
 if jsonb_typeof(guesses) is distinct from 'array' or jsonb_array_length(guesses)>jsonb_array_length(c->'samples') then raise exception 'Submit a valid sample form';end if;
 for guess in select value from jsonb_array_elements(guesses) loop
  if jsonb_typeof(guess) is distinct from 'object' or guess-array['sampleId','coffeeId','process','fermentation','origin','altitude']<>'{}'::jsonb then raise exception 'Only guesses may be submitted; keep personal notes on your device';end if;
  select v into sample from jsonb_array_elements(c->'samples') v where v->>'id'=guess->>'sampleId';
  if sample is null or sample->>'id'=any(seen) then raise exception 'Choose each available sample once';end if;seen=array_append(seen,sample->>'id');
  select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=sample->>'coffeeId';
  if c->>'mode'='match' then
   answer=coalesce(guess->>'coffeeId','');
   if answer<>'' and not exists(select 1 from jsonb_array_elements(c->'coffees') v where v->>'id'=answer) then raise exception 'Choose an available coffee';end if;
   if answer=coffee->>'id' then score=score+(c->'points'->>'match')::integer;end if;
  else
   foreach field in array array['process','fermentation','origin','altitude'] loop
    answer=coalesce(guess->>field,'');if answer='' then continue;end if;
    if field='process' and answer not in ('washed','honey','natural') or field='fermentation' and answer not in ('traditional','advanced') or field='altitude' and answer not in ('higher','lower') then raise exception 'Choose a valid identification answer';end if;
    if field='origin' and c->'fields'->>'origin'='country' and answer !~ '^[0-9]{3}$' or field='origin' and c->'fields'->>'origin'='continent' and answer not in ('Africa','Asia','Europe','North America','South America','Oceania') then raise exception 'Choose a valid origin';end if;
    if (field in ('process','fermentation') and c->'fields'->>field='true' and answer=coffee->>field)
     or (field='origin' and c->'fields'->>'origin' in ('country','continent') and answer=coffee->>(c->'fields'->>'origin'))
     or (field='altitude' and c->'fields'->>'altitude'='true' and answer=case when (coffee->>'altitude')::integer >= (c->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end)
    then score=score+(c->'points'->>field)::integer;end if;
   end loop;
  end if;
 end loop;
 return score;
end;$$;
create function quiz_private.tasting_public_config_v1(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('mode',c->>'mode','durationMinutes',c->'durationMinutes','labelStyle',c->>'labelStyle','instructions',c->>'instructions',
 'fields',jsonb_build_object('process',c->'fields'->'process','fermentation',c->'fields'->'fermentation','origin',c->'fields'->>'origin','altitude',c->'fields'->'altitude','altitudeThreshold',c->'fields'->'altitudeThreshold'),
 'points',jsonb_build_object('process',c->'points'->'process','fermentation',c->'points'->'fermentation','origin',c->'points'->'origin','altitude',c->'points'->'altitude','match',c->'points'->'match'),
 'samples',(select jsonb_agg(jsonb_build_object('id',s->>'id','label',s->>'label') order by n) from jsonb_array_elements(c->'samples') with ordinality a(s,n)),
 'coffees',case when c->>'mode'='match' then (select jsonb_agg(quiz_private.tasting_coffee(v) order by lower(v->>'roaster'),lower(v->>'name'),v->>'id') from jsonb_array_elements(c->'coffees') v) else '[]'::jsonb end);
$$;
-- Reusable tasting setups and hosted snapshots live beside decks/sessions in the
-- same private schema. Existing IDs/codes/entries remain hosted-run identities.
create table quiz_private.tasting_setups (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id),
 title text not null,
 config jsonb not null,
 revision integer not null default 1,
 archived boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table quiz_private.tasting_setups enable row level security;
revoke all on quiz_private.tasting_setups from public,anon,authenticated;
create index tasting_setups_owner on quiz_private.tasting_setups(owner_id,updated_at desc);
alter table quiz_private.tasting_events add column setup_id uuid references quiz_private.tasting_setups(id), add column archived boolean not null default false;
create index tasting_events_setup on quiz_private.tasting_events(setup_id);
alter table quiz_private.sessions add column archived boolean not null default false;
insert into quiz_private.tasting_setups(id,owner_id,title,config,revision,created_at,updated_at)
 select id,owner_id,title,config,revision,created_at,updated_at from quiz_private.tasting_events;
update quiz_private.tasting_events set setup_id=id;


create function quiz_private.tasting_api_v1(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid(); event quiz_private.tasting_events; entry quiz_private.tasting_entries; cfg jsonb; incoming jsonb=payload->'event';
 owner boolean; phase text; result jsonb; arrival timestamptz=clock_timestamp(); new_id uuid; new_code text; sample jsonb; coffee jsonb;
begin
 if uid is null then raise exception 'Join or sign in first' using errcode='42501';end if;
 if action='tasting_save' then
  if not quiz_private.is_host() then raise exception 'Host access is required' using errcode='42501';end if;
  if length(trim(coalesce(incoming->>'title',''))) not between 1 and 160 then raise exception 'Name this tasting';end if;
  cfg=incoming->'config';perform quiz_private.validate_tasting(cfg);new_id=(incoming->>'id')::uuid;if new_id is null then raise exception 'Event ID is required';end if;
  select * into event from quiz_private.tasting_events where id=new_id for update;
  if found then
   if event.archived or event.owner_id<>uid then raise exception 'This tasting belongs to another organiser' using errcode='42501';end if;
   if event.status<>'draft' then raise exception 'Started tastings keep their original setup. Duplicate this event to make changes.';end if;
   if event.revision is distinct from (incoming->>'revision')::integer then raise exception 'This setup changed in another window. Reload it before saving.';end if;
   update quiz_private.tasting_events set title=trim(incoming->>'title'),config=cfg,revision=revision+1,updated_at=arrival where id=new_id returning * into event;
  else
   loop
    new_code='T'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,5));
    begin insert into quiz_private.tasting_events(id,owner_id,title,config,code) values(new_id,uid,trim(incoming->>'title'),cfg,new_code) returning * into event;exit;
    exception when unique_violation then
     if exists(select 1 from quiz_private.tasting_events where id=new_id) then raise exception 'This event ID already exists';end if;
    end;
   end loop;
  end if;
  return (to_jsonb(event)-'owner_id'-'display_token')||jsonb_build_object('mode',cfg->>'mode');
 end if;
 if action in ('tasting_action','tasting_duplicate','tasting_recover') then
  select * into event from quiz_private.tasting_events where id=(payload->>'id')::uuid or code=upper(trim(payload->>'code')) for update;
 else select * into event from quiz_private.tasting_events where id=(payload->>'id')::uuid or code=upper(trim(payload->>'code')) for share;end if;
 if not found or event.archived then raise exception 'Tasting not found';end if;
 cfg=event.config;owner=event.owner_id=uid and quiz_private.is_host();phase=quiz_private.tasting_status(event);
 select * into entry from quiz_private.tasting_entries where event_id=event.id and user_id=uid;
 if action='tasting_info' then
  return jsonb_build_object('id',event.id,'title',event.title,'code',event.code,'status',phase,'mode',cfg->>'mode','instructions',cfg->>'instructions','durationMinutes',cfg->'durationMinutes','serverTime',clock_timestamp(),'deadline',event.deadline,'eventTheme',cfg->>'eventTheme');
 elsif action='tasting_join' then
  if entry.id is not null then return jsonb_build_object('id',event.id,'entry',entry.id);end if;
  if phase not in ('draft','open') then raise exception 'This tasting is closed';end if;
  if length(trim(coalesce(payload->>'name',''))) not between 1 and 60 then raise exception 'Enter your name (up to 60 characters)';end if;
  if length(trim(coalesce(payload->>'email',''))) not between 3 and 254 or trim(payload->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'Enter a valid email address. Verification is not required.';end if;
  insert into quiz_private.tasting_entries(event_id,user_id,name,email) values(event.id,uid,trim(payload->>'name'),lower(trim(payload->>'email'))) on conflict(event_id,user_id) do nothing;
  select * into entry from quiz_private.tasting_entries where event_id=event.id and user_id=uid;
  return jsonb_build_object('id',event.id,'entry',entry.id);
 elsif action='tasting_recover' then
  select * into entry from quiz_private.tasting_entries where event_id=event.id and recovery_token=(payload->>'token')::uuid and recovery_expires_at>clock_timestamp() for update;
  if not found then raise exception 'Recovery link is invalid or expired';end if;
  if exists(select 1 from quiz_private.tasting_entries en where en.event_id=event.id and en.user_id=uid and en.id<>entry.id) then raise exception 'This browser is already registered for this tasting';end if;
  update quiz_private.tasting_entries set user_id=uid,recovery_token=null,recovery_expires_at=null where id=entry.id;
  return jsonb_build_object('id',event.id);
 elsif action in ('tasting_action','tasting_duplicate','tasting_export') then
  if not owner then raise exception 'Only this tasting’s organiser can do that' using errcode='42501';end if;
  if action='tasting_export' then return jsonb_build_object('title',event.title,'standings',quiz_private.tasting_standings(event.id),'entries',coalesce((select jsonb_agg(jsonb_build_object('id',en.id,'name',en.name,'email',en.email,'answers',en.answers,'score',en.score,'submittedAt',en.submitted_at)) from quiz_private.tasting_entries en where en.event_id=event.id),'[]'));end if;
  if action='tasting_duplicate' then
   loop
    new_id=gen_random_uuid();new_code='T'||upper(substr(replace(new_id::text,'-',''),1,5));
    begin insert into quiz_private.tasting_events(id,owner_id,title,config,code) values(new_id,uid,left(event.title||' · copy',160),cfg,new_code);exit;exception when unique_violation then null;end;
   end loop;
   return jsonb_build_object('id',new_id);
  end if;
  case payload->>'command'
  when 'start' then
   if event.status<>'draft' then raise exception 'This tasting was already started';end if;
   update quiz_private.tasting_events set status='open',opened_at=arrival,deadline=arrival+make_interval(mins=>(cfg->>'durationMinutes')::integer),revision=revision+1 where id=event.id;
  when 'close' then
   if phase<>'open' then raise exception 'Only an open tasting can be closed';end if;
   update quiz_private.tasting_events set status='closed',closed_at=arrival,revision=revision+1 where id=event.id;
  when 'reveal' then
   if phase not in ('closed','revealed') then raise exception 'Close the tasting before publishing results';end if;
   if event.status<>'revealed' then update quiz_private.tasting_events set status='revealed',revealed_at=arrival,revision=revision+1 where id=event.id;end if;
  when 'recover_entry' then
   update quiz_private.tasting_entries set recovery_token=gen_random_uuid(),recovery_expires_at=arrival+interval '10 minutes' where id=(payload->>'entryId')::uuid and event_id=event.id returning * into entry;
   if not found then raise exception 'Participant not found';end if;
   return jsonb_build_object('token',entry.recovery_token);
  else raise exception 'Unsupported tasting command';end case;
  return '{"ok":true}';
 elsif action='tasting_submit' then
  if entry.id is null then raise exception 'Join this tasting first' using errcode='42501';end if;
  select * into entry from quiz_private.tasting_entries where id=entry.id for update;
  if entry.submitted_at is not null then return jsonb_build_object('accepted',true,'duplicate',true,'submittedAt',entry.submitted_at);end if;
  if phase<>'open' or arrival<event.opened_at or arrival>=event.deadline then raise exception 'The submission window is closed';end if;
  update quiz_private.tasting_entries set answers=payload->'answers',score=quiz_private.score_tasting(cfg,payload->'answers'),submitted_at=arrival where id=entry.id;
  return jsonb_build_object('accepted',true,'submittedAt',arrival);
 elsif action in ('tasting_state','tasting_pulse') then
  if not owner and entry.id is null and coalesce(payload->>'token','')<>event.display_token::text then raise exception 'Join this tasting first' using errcode='42501';end if;
  if payload ? 'token' and payload->>'token' is distinct from event.display_token::text then raise exception 'Invalid results link' using errcode='42501';end if;
  result=jsonb_build_object('id',event.id,'title',event.title,'code',event.code,'status',phase,'mode',cfg->>'mode','revision',event.revision,'serverTime',clock_timestamp(),'deadline',event.deadline,'openedAt',event.opened_at,'entryCount',(select count(*) from quiz_private.tasting_entries en where en.event_id=event.id),'submittedCount',(select count(*) from quiz_private.tasting_entries en where en.event_id=event.id and en.submitted_at is not null),'submitted',entry.submitted_at is not null);
  if action='tasting_pulse' then return result;end if;
  result=result||jsonb_build_object('config',quiz_private.tasting_public_config(cfg),'standings',case when owner or phase='revealed' then quiz_private.tasting_standings(event.id) else '[]'::jsonb end);
  if entry.id is not null then result=result||jsonb_build_object('entry',jsonb_build_object('id',entry.id,'name',entry.name,'email',entry.email,'submittedAt',entry.submitted_at,'answers',coalesce(entry.answers,'[]'::jsonb))||case when phase='revealed' then jsonb_build_object('score',entry.score) else '{}'::jsonb end);end if;
  if phase='revealed' then
   select jsonb_agg(jsonb_build_object('sampleId',s->>'id','coffee',quiz_private.tasting_coffee(c),'country',c->>'country','continent',c->>'continent','altitude',case when (c->>'altitude')::integer >= (cfg->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end) order by n) into coffee
    from jsonb_array_elements(cfg->'samples') with ordinality samples(s,n) join jsonb_array_elements(cfg->'coffees') coffees(c) on c->>'id'=s->>'coffeeId';
   result=result||jsonb_build_object('reveal',coffee);
  end if;
  if owner then result=result||jsonb_build_object('owner',true,'hostConfig',cfg,'displayToken',event.display_token,'hostEntries',coalesce((select jsonb_agg(jsonb_build_object('id',en.id,'name',en.name,'email',en.email,'submittedAt',en.submitted_at,'score',en.score) order by en.registered_at) from quiz_private.tasting_entries en where en.event_id=event.id),'[]'));end if;
  return result;
 end if;
 raise exception 'Unsupported tasting action';
end;$$;
revoke execute on function quiz_private.validate_tasting_v1(jsonb),quiz_private.score_tasting_v1(jsonb,jsonb),quiz_private.tasting_public_config_v1(jsonb),quiz_private.tasting_api_v1(text,jsonb) from public,anon,authenticated;
alter table quiz_private.tasting_entries add column ratings jsonb not null default '{}', add column rated_at timestamptz;
alter table quiz_private.tasting_events add column presentation_section text not null default 'join';
create table quiz_private.event_reports(token uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id),source_type text not null check(source_type in ('quiz','tasting')),source_id uuid not null,snapshot jsonb not null,show_names boolean not null default false,unique(source_type,source_id));
create index event_reports_owner_idx on quiz_private.event_reports(owner_id);
alter table quiz_private.event_reports enable row level security;
revoke all on quiz_private.event_reports from public,anon,authenticated;
create function quiz_private.tasting_expected(q jsonb,c jsonb,config jsonb) returns text language sql immutable set search_path='' as $$
 select case q->>'kind' when 'custom' then coalesce(c->'answers'->>(q->>'id'),'') when 'decaf' then case when c->>'decaf'='true' then 'yes' else 'no' end when 'altitude' then case when (c->>'altitude')::integer>=coalesce(c->>'altitudeThreshold',config->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end else c->>(q->>'kind') end;
$$;
create function quiz_private.tasting_response(q jsonb,a jsonb) returns text language sql immutable set search_path='' as $$
 select coalesce(a->'responses'->>(q->>'id'),a->>(case when q->>'kind' in ('country','continent') then 'origin' else q->>'kind' end),'');
$$;
create or replace function quiz_private.validate_tasting(c jsonb) returns void language plpgsql set search_path='' as $$
declare q jsonb;o jsonb;coffee jsonb;s jsonb;ids text[]='{}';options text[];
begin
 if c ? 'eventTheme' and (jsonb_typeof(c->'eventTheme') is distinct from 'string' or c->>'eventTheme' !~ '^[a-z][a-z0-9-]{0,47}$') then raise exception 'Choose a valid event theme';end if;
 if exists(select 1 from jsonb_array_elements(c->'coffees') v where v ? 'processingDescription' and (jsonb_typeof(v->'processingDescription')<>'string' or length(v->>'processingDescription')>400)) then raise exception 'Use a processing description of up to 400 characters';end if;
 perform quiz_private.validate_tasting_v1(case when c ? 'questions' then jsonb_set(c,'{fields,process}','true') else c end);
 if c ? 'personalNotes' and jsonb_typeof(c->'personalNotes') is distinct from 'boolean' then raise exception 'Choose whether personal notes are enabled';end if;
 if c ? 'questionBlocks' then
  if jsonb_typeof(c->'questionBlocks') is distinct from 'array' or jsonb_array_length(c->'questionBlocks')>20 then raise exception 'Use up to 20 question blocks';end if;
  ids='{}';
  for q in select value from jsonb_array_elements(c->'questionBlocks') loop
   if jsonb_typeof(q)<>'object' or q-array['id','title','afterSample']<>'{}'::jsonb or length(coalesce(q->>'id','')) not between 1 and 100 or q->>'id'=any(ids) or length(trim(coalesce(q->>'title',''))) not between 1 and 80 or coalesce(q->>'afterSample','') not in ('start','end') and not exists(select 1 from jsonb_array_elements(c->'samples') sample_row where sample_row->>'id'=q->>'afterSample') then raise exception 'Choose unique blocks with available positions';end if;
   ids=array_append(ids,q->>'id');
  end loop;ids='{}';
 end if;
 if c ? 'ratings' and jsonb_typeof(c->'ratings')<>'boolean' then raise exception 'Choose whether ratings are enabled';end if;
 if c ? 'questions' then
  if jsonb_typeof(c->'questions')<>'array' or jsonb_array_length(c->'questions')>20 then raise exception 'Use up to 20 questions';end if;
  if c->>'mode'='identify' and not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'enabled'='true') then raise exception 'Enable at least one question';end if;
  for q in select value from jsonb_array_elements(c->'questions') loop
   if q-array['id','kind','label','enabled','points','input','options','sampleIds','scope','blockTitle','afterSample','blockId','marking']<>'{}'::jsonb or length(coalesce(q->>'id','')) not between 1 and 80 or q->>'id'=any(ids) or length(trim(coalesce(q->>'label',''))) not between 1 and 160 or coalesce(q->>'kind','') not in ('process','fermentation','country','continent','altitude','decaf','custom') or jsonb_typeof(q->'enabled') is distinct from 'boolean' or coalesce(q->>'input','') not in ('select','buttons','text') or coalesce(q->>'points','') !~ '^[0-9]+$' or (q->>'points')::integer not between 0 and 1000 then raise exception 'Choose valid question rows and points';end if;
   if q ? 'scope' and coalesce(q->>'scope','') not in ('sample','event') then raise exception 'Choose a question placement';end if;
   if q ? 'blockTitle' and (jsonb_typeof(q->'blockTitle') is distinct from 'string' or length(trim(q->>'blockTitle')) not between 1 and 80) then raise exception 'Name this question block';end if;
   if q->>'scope'='event' and (q->>'kind'<>'custom' or q ? 'sampleIds') then raise exception 'Use a custom question without sample restrictions for an event block';end if;
   if q ? 'afterSample' and (jsonb_typeof(q->'afterSample') is distinct from 'string' or q->>'afterSample' not in ('start','end') and not exists(select 1 from jsonb_array_elements(c->'samples') v where v->>'id'=q->>'afterSample')) then raise exception 'Choose an available block position';end if;
   if q ? 'blockId' and (q->>'scope' is distinct from 'event' or not exists(select 1 from jsonb_array_elements(coalesce(c->'questionBlocks','[]')) block_row where block_row->>'id'=q->>'blockId')) then raise exception 'Choose an available question block';end if;
   if q ? 'marking' and (q->>'input'<>'text' or coalesce(q->>'marking','') not in ('automatic','unscored')) then raise exception 'Choose a text marking mode';end if;
   if q->>'input'='text' and (q->>'scope' is distinct from 'event' or q->>'kind'<>'custom' or coalesce(q->>'marking','') not in ('automatic','unscored') or q->>'marking'='unscored' and (q->>'points')::integer<>0) then raise exception 'Use automatic or unscored text in event blocks';end if;
   ids=array_append(ids,q->>'id');options='{}';
   if jsonb_typeof(q->'options') is distinct from 'array' or jsonb_array_length(q->'options')>60 or q->>'input'<>'text' and jsonb_array_length(q->'options')<2 then raise exception 'Choose 2 to 60 options';end if;
   for o in select value from jsonb_array_elements(q->'options') loop
    if o-array['id','label']<>'{}'::jsonb or length(coalesce(o->>'id','')) not between 1 and 80 or o->>'id'=any(options) or length(trim(coalesce(o->>'label',''))) not between 1 and 120 then raise exception 'Use distinct option IDs and labels';end if;options=array_append(options,o->>'id');
   end loop;
   if q ? 'sampleIds' then
    if jsonb_typeof(q->'sampleIds')<>'array' or jsonb_array_length(q->'sampleIds')>30 then raise exception 'Choose available samples';end if;
    for o in select value from jsonb_array_elements(q->'sampleIds') loop
     if not exists(select 1 from jsonb_array_elements(c->'samples') v where v->'id'=o) then raise exception 'Choose available samples';end if;
    end loop;
   end if;
   if q->>'scope'='event' then
    if q->>'enabled'='true' and q->>'marking' is distinct from 'unscored' and (case when q->>'input'='text' then length(trim(coalesce(c->'eventAnswerKeys'->>(q->>'id'),'')))=0 else not(coalesce(c->'eventAnswerKeys'->>(q->>'id'),'')=any(options)) end) then raise exception 'Choose a correct answer for %',q->>'label';end if;
   elsif q->>'enabled'='true' then for s in select value from jsonb_array_elements(c->'samples') loop
    if q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;
    select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=s->>'coffeeId';
    if not(quiz_private.tasting_expected(q,coffee,c)=any(options)) then raise exception 'Correct answer for % must be in the available choices',q->>'label';end if;
   end loop;end if;
  end loop;
 end if;
 if c ? 'eventAnswerKeys' then
  if jsonb_typeof(c->'eventAnswerKeys') is distinct from 'object' or pg_column_size(c->'eventAnswerKeys')>45000 then raise exception 'Use valid event answer keys';end if;
  if exists(select 1 from jsonb_each(c->'eventAnswerKeys') x where jsonb_typeof(x.value)<>'string' or length(x.value#>>'{}')>2000 or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'id'=x.key and v->>'scope'='event')) then raise exception 'Choose keys for event questions only';end if;
 end if;
 for coffee in select value from jsonb_array_elements(c->'coffees') loop
  if coffee ? 'color' and coffee->>'color' !~ '^#[0-9A-Fa-f]{6}$' or length(coalesce(coffee->>'originCode',''))>12 or coffee ? 'decaf' and jsonb_typeof(coffee->'decaf')<>'boolean' then raise exception 'Choose a valid coffee colour and details';end if;
  if coffee ? 'altitudeThreshold' and (coalesce(coffee->>'altitudeThreshold','') !~ '^[0-9]+$' or (coffee->>'altitudeThreshold')::integer not between 0 and 6000) then raise exception 'Choose a threshold from 0 to 6000 metres';end if;
 end loop;
 if c ? 'choiceDetails' and (jsonb_typeof(c->'choiceDetails')<>'object' or exists(select 1 from jsonb_each(c->'choiceDetails') x where x.key not in ('roaster','name','origin','process') or jsonb_typeof(x.value)<>'boolean')) then raise exception 'Choose valid dropdown details';end if;
 if c ? 'presentation' then
  if jsonb_typeof(c->'presentation') is distinct from 'object' or length(coalesce(c->'presentation'->>'intro',''))>2000 or length(coalesce(c->'presentation'->>'footer',''))>300 then raise exception 'Choose valid presentation settings';end if;
  for o in select jsonb_build_object('key',x.key,'value',x.value) from jsonb_each(c->'presentation') x loop
   if o->>'key' in ('intro','footer') then
    if jsonb_typeof(o->'value')<>'string' then raise exception 'Use presentation text';end if;
   elsif o->>'key'='partnerLogos' then
    if jsonb_typeof(o->'value')<>'array' or jsonb_array_length(o->'value')>4 or exists(select 1 from jsonb_array_elements(o->'value') logo where jsonb_typeof(logo.value)<>'object' or logo.value-array['name','url']<>'{}'::jsonb or jsonb_typeof(logo.value->'name')<>'string' or length(trim(logo.value->>'name')) not between 1 and 60 or jsonb_typeof(logo.value->'url')<>'string' or length(logo.value->>'url')>500 or logo.value->>'url' !~ '^https://[^[:space:]]+$') then raise exception 'Choose up to four public HTTPS logos with names';end if;
   elsif o->>'key'='cardLayout' then
    if o->>'value' not in ('fit','paged') then raise exception 'Choose fit or paged cards';end if;
   elsif o->>'key'='cardsPerPage' then
    if jsonb_typeof(o->'value')<>'number' or o->>'value' not in ('4','6','9') then raise exception 'Choose 4, 6 or 9 cards';end if;
   elsif o->>'key' not in ('showJoin','showProgress','showCoffees','showFavourites','showStandings') or jsonb_typeof(o->'value')<>'boolean' then raise exception 'Choose valid presentation settings';end if;
  end loop;
 end if;
end;$$;
create or replace function quiz_private.tasting_coffee(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',c->>'id','name',c->>'name','roaster',c->>'roaster','origin',c->>'origin','process',c->>'process','fermentation',c->>'fermentation','varietal',c->>'varietal','notes',c->>'notes','color',c->>'color','originCode',c->>'originCode','processingDescription',c->>'processingDescription');
$$;
create or replace function quiz_private.tasting_public_config(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select quiz_private.tasting_public_config_v1(c)||jsonb_strip_nulls(jsonb_build_object('questionBlocks',c->'questionBlocks','personalNotes',c->'personalNotes','eventTheme',c->'eventTheme','questions',c->'questions','ratings',c->'ratings','choiceDetails',c->'choiceDetails','presentation',c->'presentation'))||jsonb_build_object('samples',(select jsonb_agg(jsonb_build_object('id',s->>'id','label',s->>'label','altitudeThreshold',coalesce(coffee->'altitudeThreshold',c->'fields'->'altitudeThreshold')) order by n) from jsonb_array_elements(c->'samples') with ordinality a(s,n) join jsonb_array_elements(c->'coffees') b(coffee) on coffee->>'id'=s->>'coffeeId'));
$$;
create or replace function quiz_private.normalize_tasting_text(value text) returns text language sql immutable set search_path='' as $$
 select lower(trim(regexp_replace(normalize(value,NFKC),'[[:space:]]+',' ','g')));
$$;
revoke all on function quiz_private.normalize_tasting_text(text) from public,anon,authenticated;
create or replace function quiz_private.score_tasting(c jsonb,guesses jsonb) returns integer language plpgsql immutable set search_path='' as $$
declare q jsonb;a jsonb;s jsonb;coffee jsonb;seen text[]='{}';score integer=0;response text;sample_guesses jsonb='[]';bonus integer=0;
begin
 if jsonb_typeof(guesses) is distinct from 'array' or jsonb_array_length(guesses)>jsonb_array_length(c->'samples')+1 then raise exception 'Submit a valid form';end if;
 for a in select value from jsonb_array_elements(guesses) loop
  if jsonb_typeof(a)<>'object' or a-array['sampleId','responses','process','fermentation','origin','altitude','coffeeId']<>'{}'::jsonb or a ? 'responses' and jsonb_typeof(a->'responses')<>'object' then raise exception 'Submit scored guesses only';end if;
  if a->>'sampleId'='event' then
   if 'event'=any(seen) or a-array['sampleId','responses']<>'{}'::jsonb or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'scope'='event' and v->>'enabled'='true') then raise exception 'Submit the event questions once';end if;
   seen=array_append(seen,'event');
   if exists(select 1 from jsonb_each(coalesce(a->'responses','{}')) x where jsonb_typeof(x.value)<>'string' or length(x.value#>>'{}')>1000 or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'id'=x.key and v->>'scope'='event' and v->>'enabled'='true')) then raise exception 'Choose available event questions';end if;
   for q in select value from jsonb_array_elements(c->'questions') loop
    if q->>'scope' is distinct from 'event' or q->>'enabled'<>'true' then continue;end if;
    response=coalesce(a->'responses'->>(q->>'id'),'');if response='' then continue;end if;
    if q->>'input'='text' then
     if q->>'marking'='automatic' and exists(select 1 from unnest(string_to_array(c->'eventAnswerKeys'->>(q->>'id'),E'\n')) accepted(value) where quiz_private.normalize_tasting_text(accepted.value)=quiz_private.normalize_tasting_text(response) and trim(accepted.value)<>'') then bonus=bonus+(q->>'points')::integer;end if;
    else
     if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=response) then raise exception 'Choose an available event answer';end if;
     if response=c->'eventAnswerKeys'->>(q->>'id') then bonus=bonus+(q->>'points')::integer;end if;
    end if;
   end loop;
  else sample_guesses=sample_guesses||jsonb_build_array(a);end if;
 end loop;
 if not(c ? 'questions') or c->>'mode'='match' then return quiz_private.score_tasting_v1(c,sample_guesses)+bonus;end if;
 seen='{}';
 for a in select value from jsonb_array_elements(sample_guesses) loop
  if a-array['sampleId','responses','process','fermentation','origin','altitude']<>'{}'::jsonb then raise exception 'Submit scored guesses only';end if;
  select v into s from jsonb_array_elements(c->'samples') v where v->>'id'=a->>'sampleId';if s is null or s->>'id'=any(seen) then raise exception 'Choose each sample once';end if;seen=array_append(seen,s->>'id');
  if exists(select 1 from jsonb_each(coalesce(a->'responses','{}')) x join jsonb_array_elements(c->'questions') question_row(value) on question_row.value->>'id'=x.key where question_row.value->>'scope'='event') then raise exception 'Answer event questions in their own block';end if;
  if exists(select 1 from jsonb_each(coalesce(a->'responses','{}')) x where jsonb_typeof(x.value)<>'string' or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'id'=x.key)) then raise exception 'Choose available questions';end if;
  select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=s->>'coffeeId';
  for q in select value from jsonb_array_elements(c->'questions') loop
   if q->>'enabled'<>'true' or q->>'scope'='event' or q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;
   response=quiz_private.tasting_response(q,a);if response='' then continue;end if;
   if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=response) then raise exception 'Choose an available answer';end if;
   if response=quiz_private.tasting_expected(q,coffee,c) then score=score+(q->>'points')::integer;end if;
  end loop;
 end loop;return score+bonus;
end;$$;
create function quiz_private.tasting_summary(eid uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare cfg jsonb;s jsonb;c jsonb;en record;a jsonb;q jsonb;total integer;correct integer;positive integer;negative integer;attrs jsonb;rows jsonb='[]';n integer;all_correct boolean;
begin
 select t.config into cfg from quiz_private.tasting_events t where t.id=eid;
 select count(*) into total from quiz_private.tasting_entries x where x.event_id=eid and x.submitted_at is not null;
 for s in select value from jsonb_array_elements(cfg->'samples') loop
  select v into c from jsonb_array_elements(cfg->'coffees') v where v->>'id'=s->>'coffeeId';correct=0;positive=0;negative=0;attrs='[]';
  for en in select * from quiz_private.tasting_entries x where x.event_id=eid loop
   positive=positive+greatest(0,coalesce(en.ratings->>(s->>'id'),'0')::integer);negative=negative+greatest(0,-coalesce(en.ratings->>(s->>'id'),'0')::integer);
   if en.submitted_at is null then continue;end if;
   select v into a from jsonb_array_elements(en.answers) v where v->>'sampleId'=s->>'id';
   if cfg->>'mode'='match' then all_correct=coalesce(a->>'coffeeId' = s->>'coffeeId',false);
   elsif cfg ? 'questions' then all_correct=exists(select 1 from jsonb_array_elements(cfg->'questions') v where v->>'enabled'='true' and v->>'scope' is distinct from 'event' and (not(v ? 'sampleIds') or v->'sampleIds' ? (s->>'id')));for q in select value from jsonb_array_elements(cfg->'questions') loop
    if q->>'enabled'='true' and q->>'scope' is distinct from 'event' and (not(q ? 'sampleIds') or q->'sampleIds' ? (s->>'id')) and quiz_private.tasting_response(q,a) is distinct from quiz_private.tasting_expected(q,c,cfg) then all_correct=false;end if;
   end loop;
   else all_correct=a is not null and (cfg->'fields'->>'process'<>'true' or a->>'process'=c->>'process') and (cfg->'fields'->>'fermentation'<>'true' or a->>'fermentation'=c->>'fermentation') and (cfg->'fields'->>'origin'='none' or a->>'origin'=c->>(cfg->'fields'->>'origin')) and (cfg->'fields'->>'altitude'<>'true' or a->>'altitude'=(case when (c->>'altitude')::integer>=(cfg->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end));
   end if;
   if all_correct then correct=correct+1;end if;
  end loop;
  if cfg ? 'questions' and cfg->>'mode'='identify' then for q in select value from jsonb_array_elements(cfg->'questions') loop
   if q->>'enabled'<>'true' or q->>'scope'='event' or q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;n=0;
   for en in select * from quiz_private.tasting_entries x where x.event_id=eid and x.submitted_at is not null loop
    select v into a from jsonb_array_elements(en.answers) v where v->>'sampleId'=s->>'id';if quiz_private.tasting_response(q,a)=quiz_private.tasting_expected(q,c,cfg) then n=n+1;end if;
   end loop;attrs=attrs||jsonb_build_array(jsonb_build_object('label',q->>'label','correct',n,'total',total,'answer',(select o->>'label' from jsonb_array_elements(q->'options') o where o->>'id'=quiz_private.tasting_expected(q,c,cfg))));
  end loop;end if;
  rows=rows||jsonb_build_array(jsonb_build_object('id',s->>'id','label',s->>'label','coffee',quiz_private.tasting_coffee(c),'correct',correct,'total',total,'attributes',attrs,'positive',positive,'negative',negative,'net',positive-negative));
 end loop;return jsonb_build_object('submitted',total,'ratings',coalesce(cfg->'ratings','false'::jsonb),'samples',rows);
end;$$;
alter table quiz_private.tasting_events add column presentation_page integer not null default 0 check(presentation_page between 0 and 29);
create or replace function quiz_private.tasting_api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare ev quiz_private.tasting_events;en quiz_private.tasting_entries;r jsonb;uid uuid=auth.uid();v record;pos integer=0;neg integer=0;amount integer;
begin
 if uid is null then raise exception 'Join or sign in first' using errcode='42501';end if;
 if action in ('tasting_rate','tasting_present') then
  select * into ev from quiz_private.tasting_events t where t.id=(payload->>'id')::uuid for update;
  if not found or ev.archived then raise exception 'Tasting not found';end if;
  if action='tasting_present' then
   if ev.owner_id<>uid or not quiz_private.is_host() then raise exception 'Organiser only' using errcode='42501';end if;
   if coalesce(payload->>'section','') not in ('join','progress','coffees','favourites','standings') then raise exception 'Choose a presentation section';end if;
   if payload->>'section' in ('coffees','favourites','standings') and ev.status<>'revealed' then raise exception 'Publish results before presenting them';end if;
   if payload ? 'page' and (jsonb_typeof(payload->'page')<>'number' or coalesce(payload->>'page','') !~ '^[0-9]+$' or (payload->>'page')::integer not between 0 and 29) then raise exception 'Choose a presentation page';end if;
   update quiz_private.tasting_events set presentation_section=payload->>'section',presentation_page=coalesce((payload->>'page')::integer,0),revision=revision+1 where id=ev.id;return '{"ok":true}';
  end if;
  select * into en from quiz_private.tasting_entries x where x.event_id=ev.id and x.user_id=uid for update;
  if not found then raise exception 'Join this tasting first' using errcode='42501';end if;
  if en.rated_at is not null then return '{"accepted":true,"duplicate":true}';end if;
  if ev.config->>'ratings' is distinct from 'true' or quiz_private.tasting_status(ev)<>'open' then raise exception 'Coffee ratings are closed';end if;
  if jsonb_typeof(payload->'ratings') is distinct from 'object' or pg_column_size(payload->'ratings')>5000 then raise exception 'Submit valid ratings';end if;
  for v in select * from jsonb_each_text(payload->'ratings') loop
   if not exists(select 1 from jsonb_array_elements(ev.config->'samples') s where s->>'id'=v.key) or v.value !~ '^-?[0-3]$' then raise exception 'Rate available samples from -3 to +3';end if;
   amount=v.value::integer;pos=pos+greatest(0,amount);neg=neg+greatest(0,-amount);
  end loop;
  if pos>6 or neg>6 then raise exception 'Use up to 6 positive and 6 negative points';end if;
  update quiz_private.tasting_entries set ratings=payload->'ratings',rated_at=clock_timestamp() where id=en.id;return '{"accepted":true}';
 end if;
 r=quiz_private.tasting_api_v1(action,payload);
 if action='tasting_save' then
  select * into ev from quiz_private.tasting_events t where t.id=(r->>'id')::uuid;
  insert into quiz_private.tasting_setups(id,owner_id,title,config,revision) values(ev.id,ev.owner_id,ev.title,ev.config,ev.revision) on conflict(id) do nothing;
  update quiz_private.tasting_events set setup_id=coalesce(setup_id,ev.id) where id=ev.id;
 end if;
 if action='tasting_state' then
  select * into ev from quiz_private.tasting_events t where t.id=(r->>'id')::uuid;
  r=r||jsonb_build_object('presentationSection',ev.presentation_section,'presentationPage',ev.presentation_page);
  if r ? 'entry' then select * into en from quiz_private.tasting_entries x where x.id=(r->'entry'->>'id')::uuid;r=r||jsonb_build_object('myRatings',en.ratings,'ratedAt',en.rated_at);end if;
  if r->>'owner'='true' or r->>'status'='revealed' and payload->>'token'=ev.display_token::text then r=r||jsonb_build_object('summary',quiz_private.tasting_summary(ev.id));end if;
  if r->>'owner'='true' or r->>'status'='revealed' then r=r||jsonb_build_object('eventAnswerKeys',coalesce(ev.config->'eventAnswerKeys','{}'::jsonb));end if;
  -- Phones receive their form/review, not aggregate presentation cards or their computation.
  if r->>'status'='revealed' and r ? 'reveal' and ev.config->>'mode'='identify' and ev.config ? 'questions' then
   r=jsonb_set(r,'{reveal}',(select coalesce(jsonb_agg(review.value||jsonb_build_object('answers',(select coalesce(jsonb_object_agg(question_row.value->>'id',quiz_private.tasting_expected(question_row.value,coffee_row.value,ev.config)),'{}'::jsonb) from jsonb_array_elements(ev.config->'questions') question_row(value) where question_row.value->>'enabled'='true' and question_row.value->>'scope' is distinct from 'event' and (not(question_row.value ? 'sampleIds') or question_row.value->'sampleIds' ? (sample_row.value->>'id')))) order by review.n),'[]'::jsonb)
    from jsonb_array_elements(r->'reveal') with ordinality review(value,n)
    join jsonb_array_elements(ev.config->'samples') sample_row(value) on sample_row.value->>'id'=review.value->>'sampleId'
    join jsonb_array_elements(ev.config->'coffees') coffee_row(value) on coffee_row.value->>'id'=sample_row.value->>'coffeeId'));
  end if;
  if r->>'owner'='true' then r=r||jsonb_build_object('setupId',(select t.id from quiz_private.tasting_setups t where t.id=ev.setup_id and not t.archived),'shareToken',(select t.token from quiz_private.event_reports t where t.source_type='tasting' and t.source_id=ev.id),'shareNames',coalesce((select t.show_names from quiz_private.event_reports t where t.source_type='tasting' and t.source_id=ev.id),false));end if;
 end if;return r;
end;$$;
create function quiz_private.event_share(payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid();eid uuid=(payload->>'id')::uuid;kind text=payload->>'type';ev quiz_private.tasting_events;s quiz_private.sessions;title text;standings jsonb;summary jsonb;rows jsonb;report quiz_private.event_reports;names boolean=coalesce((payload->>'showNames')::boolean,false);
begin
 if uid is null or not quiz_private.is_host() then raise exception 'Organiser only' using errcode='42501';end if;
 if kind='tasting' then select * into ev from quiz_private.tasting_events t where t.id=eid for update;
  if ev.archived or ev.owner_id is distinct from uid then raise exception 'Own event required' using errcode='42501';end if;
  if ev.status<>'revealed' then raise exception 'Publish results first';end if;title=ev.title;standings=quiz_private.tasting_standings(eid);summary=quiz_private.tasting_summary(eid);
 elsif kind='quiz' then select * into s from quiz_private.sessions t where t.id=eid for update;
  if s.archived or s.owner_id is distinct from uid then raise exception 'Own event required' using errcode='42501';end if;
  if s.status<>'finished' then raise exception 'Finish the event first';end if;title=s.title;standings=quiz_private.standings(eid);summary='{"samples":[]}';
 else raise exception 'Choose an event type';end if;
 if payload->>'command'='revoke' then delete from quiz_private.event_reports t where t.source_type=kind and t.source_id=eid;return '{"ok":true}';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id','rank-'||n,'rank',v->'rank','name',case when names then v->>'name' else 'Participant '||n end,'score',v->'score','elapsedMs',v->'elapsedMs') order by n),'[]') into rows from jsonb_array_elements(standings) with ordinality a(v,n);
 -- Public snapshots contain no UUID identities or individual answer sheets.
 summary=jsonb_set(summary,'{samples}',coalesce((select jsonb_agg((v-'id')||jsonb_build_object('coffee',(v->'coffee')-'id')) from jsonb_array_elements(summary->'samples') v),'[]'));
 insert into quiz_private.event_reports(owner_id,source_type,source_id,snapshot,show_names) values(uid,kind,eid,jsonb_build_object('title',title,'type',kind,'eventTheme',case when kind='tasting' then ev.config->>'eventTheme' else s.deck->'settings'->>'eventTheme' end,'publishedAt',clock_timestamp(),'standings',rows,'summary',summary),names)
 on conflict(source_type,source_id) do update set snapshot=excluded.snapshot,show_names=excluded.show_names returning * into report;
 return jsonb_build_object('token',report.token);
end;$$;
create function quiz_private.shared_event_results(token uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;begin select r.snapshot into result from quiz_private.event_reports r where r.token=shared_event_results.token;if result is null then raise exception 'Results link is unavailable';end if;return result;end;$$;
grant usage on schema quiz_private to anon;
revoke execute on function quiz_private.tasting_expected(jsonb,jsonb,jsonb),quiz_private.tasting_response(jsonb,jsonb),quiz_private.validate_tasting(jsonb),quiz_private.score_tasting(jsonb,jsonb),quiz_private.tasting_public_config(jsonb),quiz_private.tasting_summary(uuid),quiz_private.tasting_api(text,jsonb),quiz_private.event_share(jsonb),quiz_private.shared_event_results(uuid) from public,anon,authenticated;
grant execute on function quiz_private.shared_event_results(uuid) to anon,authenticated;
create function public.event_results(token uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select quiz_private.shared_event_results(token);$$;
revoke execute on function public.event_results(uuid) from public;
grant execute on function public.event_results(uuid) to anon,authenticated;

create function quiz_private.event_management(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid(); incoming jsonb=payload->'event'; cfg jsonb; new_id uuid; event_code text;
 setup quiz_private.tasting_setups; ev quiz_private.tasting_events; en quiz_private.tasting_entries;
 r jsonb; v record; pos integer=0; neg integer=0; amount integer; submitted_ratings jsonb;
begin
 if uid is null then raise exception 'Join or sign in first' using errcode='42501';end if;
 if action='tasting_submit' then
  select * into ev from quiz_private.tasting_events t where t.id=(payload->>'id')::uuid and not t.archived for share;
  if not found then raise exception 'Tasting not found';end if;
  select * into en from quiz_private.tasting_entries x where x.event_id=ev.id and x.user_id=uid for update;
  if not found then raise exception 'Join this tasting first' using errcode='42501';end if;
  -- A retry returns the original receipt without changing score, timing or ratings.
  if en.submitted_at is not null then return jsonb_build_object('accepted',true,'duplicate',true,'submittedAt',en.submitted_at);end if;
  if payload ? 'ratings' then
   submitted_ratings=payload->'ratings';
   if jsonb_typeof(submitted_ratings) is distinct from 'object' or pg_column_size(submitted_ratings)>5000 then raise exception 'Submit valid ratings';end if;
   if ev.config->>'ratings' is distinct from 'true' and submitted_ratings<>'{}'::jsonb then raise exception 'Coffee ratings are disabled';end if;
   for v in select * from jsonb_each(submitted_ratings) loop
    if not exists(select 1 from jsonb_array_elements(ev.config->'samples') s where s->>'id'=v.key) or jsonb_typeof(v.value)<>'number' or v.value::text !~ '^-?[0-3]$' then raise exception 'Rate available samples from -3 to +3';end if;
    amount=(v.value::text)::integer;pos=pos+greatest(0,amount);neg=neg+greatest(0,-amount);
   end loop;
   if pos>6 or neg>6 then raise exception 'Use up to 6 positive and 6 negative points';end if;
  end if;
  r=quiz_private.tasting_api(action,payload);
  if payload ? 'ratings' and ev.config->>'ratings'='true' and en.rated_at is null then
   update quiz_private.tasting_entries set ratings=submitted_ratings,rated_at=submitted_at where id=en.id;
  end if;
  return r;
 end if;
 if not quiz_private.is_host() then raise exception 'Host access required' using errcode='42501';end if;
 if action='library' then
  return jsonb_build_object(
   'decks',coalesce((select jsonb_agg(to_jsonb(q) order by q.updated_at desc) from (select d.id,d.title,d.slides,d.settings,d.updated_at,d.revision from quiz_private.decks d where d.owner_id=uid and not d.archived) q),'[]'),
   'sessions',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select s.id,s.title,s.code,s.mode,s.status,s.created_at from quiz_private.sessions s where s.owner_id=uid and not s.archived) q),'[]'),
   'tastings',coalesce((select jsonb_agg(to_jsonb(q) order by q.updated_at desc) from (select t.id,t.title,t.config->>'mode' as mode,t.created_at,t.updated_at,t.revision,jsonb_build_object('theme',t.config->>'eventTheme','coffees',coalesce((select jsonb_agg(jsonb_build_object('name',preview_coffee.c->>'name','color',preview_coffee.c->>'color') order by preview_coffee.n) from jsonb_array_elements(t.config->'coffees') with ordinality preview_coffee(c,n) where preview_coffee.n<=4),'[]'::jsonb),'total',jsonb_array_length(t.config->'coffees')) as preview from quiz_private.tasting_setups t where t.owner_id=uid and not t.archived) q),'[]'),
   'tastingRuns',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select t.id,t.title,t.code,t.config->>'mode' as mode,quiz_private.tasting_status(t) as status,t.created_at,t.opened_at,t.setup_id from quiz_private.tasting_events t where t.owner_id=uid and not t.archived) q),'[]'));
 elsif action='delete_hosted_event' then
  if payload->>'type'='quiz' then
   update quiz_private.sessions set archived=true,registration_open=false where id=(payload->>'id')::uuid and owner_id=uid;
  elsif payload->>'type'='tasting' then
   update quiz_private.tasting_events set archived=true,revision=revision+1 where id=(payload->>'id')::uuid and owner_id=uid;
  else raise exception 'Choose an event type';end if;
  if not found then raise exception 'Own event required' using errcode='42501';end if;
  delete from quiz_private.event_reports t where t.source_type=payload->>'type' and t.source_id=(payload->>'id')::uuid and t.owner_id=uid;
  return '{"ok":true}';
 elsif action='tasting_setup_save' then
  if length(trim(coalesce(incoming->>'title',''))) not between 1 and 160 then raise exception 'Name this tasting';end if;
  cfg=incoming->'config';perform quiz_private.validate_tasting(cfg);new_id=(incoming->>'id')::uuid;
  if new_id is null then raise exception 'Setup ID is required';end if;
  select * into setup from quiz_private.tasting_setups t where t.id=new_id for update;
  if found then
   if setup.owner_id<>uid or setup.archived then raise exception 'Own setup required' using errcode='42501';end if;
   if setup.revision is distinct from (incoming->>'revision')::integer then raise exception 'This setup changed in another window. Reload it before saving.';end if;
   update quiz_private.tasting_setups set title=trim(incoming->>'title'),config=cfg,revision=revision+1,updated_at=clock_timestamp() where id=setup.id returning * into setup;
  else
   insert into quiz_private.tasting_setups(id,owner_id,title,config) values(new_id,uid,trim(incoming->>'title'),cfg) returning * into setup;
  end if;
  return to_jsonb(setup)-'owner_id';
 end if;
 select * into setup from quiz_private.tasting_setups t where t.id=(payload->>'id')::uuid and not t.archived for update;
 if not found or setup.owner_id<>uid then raise exception 'Own setup required' using errcode='42501';end if;
 case action
 when 'tasting_setup_get' then return to_jsonb(setup)-'owner_id';
 when 'tasting_setup_delete' then
  update quiz_private.tasting_setups set archived=true,updated_at=clock_timestamp() where id=setup.id;return '{"ok":true}';
 when 'tasting_setup_duplicate' then
  new_id=gen_random_uuid();
  insert into quiz_private.tasting_setups(id,owner_id,title,config) values(new_id,uid,left(setup.title||' · copy',160),setup.config);
  return jsonb_build_object('id',new_id);
 when 'tasting_setup_host' then
  loop
   new_id=gen_random_uuid();event_code='T'||upper(substr(replace(new_id::text,'-',''),1,5));
   begin
    insert into quiz_private.tasting_events(id,owner_id,title,config,code,setup_id) values(new_id,uid,setup.title,setup.config,event_code,setup.id);exit;
   exception when unique_violation then null;end;
  end loop;
  return jsonb_build_object('id',new_id,'code',event_code);
 else raise exception 'Unsupported event management action';end case;
end;$$;
revoke execute on function quiz_private.event_management(text,jsonb) from public,anon,authenticated;

create function quiz_private.api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid(); ishost boolean=quiz_private.is_host(); s quiz_private.sessions; d quiz_private.decks;
 e quiz_private.entries; a quiz_private.attempts; response_record quiz_private.responses; slide jsonb; current_slide jsonb; result jsonb; ids jsonb;
 submitted jsonb; points integer=0; elapsed integer; i integer; n integer; allocation_value numeric; total numeric=0; phase text;
 arrival timestamptz=clock_timestamp(); sid uuid; existing jsonb; nextindex integer; deckinput jsonb; score_rows jsonb;
 expected integer; answered integer; completed_at timestamptz; closing_at timestamptz; transition_at timestamptz; closing_reason text;
begin
 if uid is null then raise exception 'Join or sign in before continuing' using errcode='42501';end if;
 if payload is null then payload='{}';end if;
 if action in ('library','delete_hosted_event','tasting_setup_get','tasting_setup_save','tasting_setup_host','tasting_setup_duplicate','tasting_setup_delete','tasting_submit') then return quiz_private.event_management(action,payload);end if;
 if action='share_results' then return quiz_private.event_share(payload);end if;
 if action like 'tasting_%' then return quiz_private.tasting_api(action,payload);end if;

 if action='save_deck' then
  if not ishost then raise exception 'Host access required' using errcode='42501';end if;
  deckinput=payload->'deck';if length(trim(coalesce(deckinput->>'title',''))) not between 1 and 160 then raise exception 'Give your deck a name of up to 160 characters';end if;
  perform quiz_private.validate_slides(deckinput->'slides');
  perform quiz_private.validate_appearance(coalesce(deckinput->'settings','{}'));
  select * into d from quiz_private.decks where id=(deckinput->>'id')::uuid for update;
  if found then
   if d.owner_id<>uid then raise exception 'This deck belongs to another host' using errcode='42501';end if;
   if d.revision is distinct from (deckinput->>'revision')::integer then raise exception 'This deck changed in another tab. Reopen it before editing.';end if;
   update quiz_private.decks set title=trim(deckinput->>'title'),slides=deckinput->'slides',settings=coalesce(deckinput->'settings','{}'),revision=revision+1,updated_at=clock_timestamp() where id=d.id returning * into d;
  else
   insert into quiz_private.decks(id,owner_id,title,slides,settings) values((deckinput->>'id')::uuid,uid,trim(deckinput->>'title'),deckinput->'slides',coalesce(deckinput->'settings','{}')) returning * into d;
  end if;
  return jsonb_build_object('id',d.id,'title',d.title,'slides',d.slides,'settings',d.settings,'revision',d.revision,'updated_at',d.updated_at);
 elsif action='archive_deck' then
  if not ishost then raise exception 'Host access required' using errcode='42501';end if;
  update quiz_private.decks set archived=true where id=(payload->>'id')::uuid and owner_id=uid;return '{}'::jsonb;
 elsif action='create_session' then
  if not ishost then raise exception 'Host access required' using errcode='42501';end if;
  select * into d from quiz_private.decks where id=(payload->>'deckId')::uuid and owner_id=uid and not archived;
  if not found then raise exception 'Save your deck before hosting';end if;
  if length(trim(coalesce(payload->>'title',''))) not between 1 and 160 or payload->>'mode' not in ('team','solo') then raise exception 'Choose an event name and competition format';end if;
  loop
   begin
    insert into quiz_private.sessions(owner_id,title,code,mode,deck,auto_flow) values(uid,trim(payload->>'title'),upper(substr(replace(gen_random_uuid()::text,'-',''),1,6)),payload->>'mode',jsonb_build_object('title',d.title,'slides',d.slides,'settings',d.settings),coalesce((payload->>'autoFlow')::boolean,false)) returning * into s;exit;
   exception when unique_violation then null;end;
  end loop;
  return jsonb_build_object('id',s.id,'code',s.code);
 elsif action='recover' then
  select * into s from quiz_private.sessions where code=upper(trim(payload->>'code')) for update;
  if not found or s.archived then raise exception 'Recovery link is invalid or expired';end if;
  select * into e from quiz_private.entries where session_id=s.id and recovery_token=(payload->>'token')::uuid and recovery_expires_at>clock_timestamp() for update;
  if not found then raise exception 'Recovery link is invalid or expired';end if;
  if exists(select 1 from quiz_private.entries other where other.session_id=s.id and other.user_id=uid and other.id<>e.id) then raise exception 'This device already belongs to another team. Use a different browser profile.';end if;
  update quiz_private.entries set user_id=uid,recovery_token=null,recovery_expires_at=null where id=e.id;
  perform quiz_private.notify(s.id);
  return jsonb_build_object('id',s.id);
 elsif action='join' then
  select * into s from quiz_private.sessions where code=upper(trim(payload->>'code')) for share;
  if not found or s.archived then raise exception 'That event code was not found';end if;
  select * into e from quiz_private.entries where session_id=s.id and user_id=uid;
  if found then return jsonb_build_object('id',s.id,'entry',e.id);end if;
  if not s.registration_open or s.status='finished' then raise exception 'Registration is closed. Ask the host to reopen it.';end if;
  if length(trim(coalesce(payload->>'name',''))) not between 1 and 60 then raise exception 'Enter a name of up to 60 characters';end if;
  if jsonb_typeof(payload->'players') is distinct from 'array' or jsonb_array_length(payload->'players')>12 then raise exception 'Use up to 12 player names';end if;
  if exists(select 1 from jsonb_array_elements_text(payload->'players') p where length(trim(p)) not between 1 and 60) then raise exception 'Player names must be 1 to 60 characters';end if;
  if s.mode='team' and jsonb_array_length(payload->'players')=0 then raise exception 'Add your player names';end if;
  if coalesce(payload->>'avatar','face-01') !~ '^face-(0[1-9]|1[0-9]|2[0-4])$' and not coalesce(payload->>'avatar','')=any(array['character-coffee','character-giraffe','character-octopus','character-frog','character-dinosaur','character-alien','character-croissant','character-avocado','character-duck','character-mushroom','character-rocket','character-cactus','character-penguin','character-shark','character-unicorn','character-crab','character-peach','character-whale','character-ghost','character-butterfly','character-otter','character-pretzel','character-robot','character-sunflower']) then raise exception 'Choose an available avatar';end if;
  begin insert into quiz_private.entries(session_id,user_id,name,players,avatar) values(s.id,uid,trim(payload->>'name'),payload->'players',coalesce(payload->>'avatar','face-01')) returning * into e;
  exception when unique_violation then raise exception 'That name is already taken. Choose another.';end;
  return jsonb_build_object('id',s.id,'entry',e.id);
 end if;

 sid=(payload->>'id')::uuid;
 if action in ('host_action','adjust') then select * into s from quiz_private.sessions where id=sid for update;
 else select * into s from quiz_private.sessions where id=sid for share;end if;
 if not found or s.archived then raise exception 'Event not found';end if;
 current_slide=s.deck->'slides'->s.slide_index;
 select * into a from quiz_private.attempts where id=s.attempt_id;
 select * into e from quiz_private.entries where session_id=s.id and user_id=uid;
 phase=case when s.phase='revealing' and clock_timestamp()>=s.reveal_at then 'revealed' when s.phase='answering' and clock_timestamp()>=a.deadline then 'closed' when s.phase='answering' and clock_timestamp()<a.opened_at then 'countdown' else s.phase end;
 if action in ('host_action','export','adjust') and (not ishost or s.owner_id<>uid) then raise exception 'Only this event’s host can do that' using errcode='42501';end if;
 if action in ('state','pulse') and not (ishost and s.owner_id=uid) and e.id is null and coalesce(payload->>'token','')<>s.display_token::text then raise exception 'Join this event first. If your team moved devices, use the new device.' using errcode='42501';end if;
 if action in ('set_avatar','round_submit','round_vote') or current_slide->>'kind' in ('form','form-reveal','round-results','pour-submit','pour-vote','pour-results') then
  result=quiz_private.round_api(action,payload,s,e,ishost);
  if result is not null then return result;end if;
  if action='host_action' and payload->>'command' in ('goto','finish') then phase='closed';end if;
 end if;
 expected=coalesce(cardinality(a.eligible_entries),(select count(*)::integer from quiz_private.entries where session_id=s.id));
 select count(*)::integer,max(done.at) into answered,completed_at from (
  select r.entry_id,max(r.received_at) at from quiz_private.responses r where r.attempt_id=a.id and (a.eligible_entries is null or r.entry_id=any(a.eligible_entries)) group by r.entry_id having count(*)=jsonb_array_length(a.slide_ids)
 ) done;
 if a.auto_flow and not a.voided and s.status='live' and current_slide->>'kind' in ('question','map','preference') then
  closing_at=least(a.deadline,a.closed_at,case when expected>0 and answered>=expected then greatest(completed_at,a.closed_at) end);
  closing_reason=case when expected>0 and answered>=expected and closing_at=greatest(completed_at,a.closed_at) then 'all' when closing_at=a.closed_at then 'host' else 'time' end;
  if clock_timestamp()<a.opened_at then phase='countdown';transition_at=a.opened_at;
  elsif clock_timestamp()<closing_at then phase='answering';transition_at=closing_at;
  elsif clock_timestamp()<closing_at+interval '2 seconds' then phase='celebrating';transition_at=closing_at+interval '2 seconds';
  elsif current_slide->>'kind'='preference' then phase='closed';
  elsif clock_timestamp()<closing_at+interval '5 seconds' then phase='revealing';transition_at=closing_at+interval '5 seconds';
  else phase='revealed';end if;
 end if;

 if action='pulse' then
  return jsonb_build_object('status',s.status,'roundRevision',0,'phase',phase,'index',s.slide_index,'attempt',a.id,'serverTime',clock_timestamp(),'transitionAt',transition_at,'deadline',a.deadline,'revealAt',case when a.auto_flow and closing_at is not null then closing_at+interval '5 seconds' else s.reveal_at end,'closeReason',closing_reason,'answeredCount',answered,'expectedCount',expected,'entryCount',(select count(*) from quiz_private.entries where session_id=s.id));
 end if;
 if action='host_action' then
  if s.status='finished' then raise exception 'This event is finished';end if;
  case payload->>'command'
  when 'recover_entry' then
   update quiz_private.entries set recovery_token=gen_random_uuid(),recovery_expires_at=clock_timestamp()+interval '10 minutes' where id=(payload->>'entryId')::uuid and session_id=s.id returning * into e;
   if not found then raise exception 'Team not found';end if;
   return jsonb_build_object('token',e.recovery_token);
  when 'entry_active' then
   update quiz_private.entries set active=(payload->>'active')::boolean where id=(payload->>'entryId')::uuid and session_id=s.id returning * into e;
   if not found then raise exception 'Team not found';end if;
   if not e.active and a.eligible_entries is not null and phase in ('answering','countdown') then
    update quiz_private.attempts set eligible_entries=array_remove(eligible_entries,e.id) where id=a.id returning * into a;
    if cardinality(a.eligible_entries)>0 and not exists(select 1 from unnest(a.eligible_entries) member(entry_id) where (select count(*) from quiz_private.responses r where r.attempt_id=a.id and r.entry_id=member.entry_id)<jsonb_array_length(a.slide_ids)) then
     update quiz_private.attempts set closed_at=clock_timestamp() where id=a.id;
    end if;
   end if;
  when 'registration' then update quiz_private.sessions set registration_open=(payload->>'open')::boolean where id=s.id;
  when 'begin' then
   if phase in ('answering','countdown','celebrating','revealing') then raise exception 'A question or reveal is already running';end if;
   if current_slide->>'kind' not in ('question','map','preference') then raise exception 'Choose a question or vote first';end if;
   ids=jsonb_build_array(current_slide->>'id');
   if current_slide->>'kind' in ('question','map') and current_slide->>'delivery'='round' then
    i=s.slide_index+1;
    while i<jsonb_array_length(s.deck->'slides') loop
     slide=s.deck->'slides'->i;
     exit when slide->>'kind' not in ('question','map') or slide->>'segment' is distinct from current_slide->>'segment';
     ids=ids||jsonb_build_array(slide->>'id');i=i+1;
    end loop;
   end if;
   if exists(select 1 from quiz_private.attempts p where p.session_id=s.id and not p.voided and exists(select 1 from jsonb_array_elements_text(p.slide_ids) x where ids ? x)) then raise exception 'This question was already run. Cancel its attempt before restarting.';end if;
   arrival=clock_timestamp()+case when current_slide->>'kind' in ('question','map') then interval '3 seconds' else interval '0 seconds' end;
   insert into quiz_private.attempts(session_id,slide_ids,opened_at,deadline,whole_round,auto_flow,eligible_entries) values(s.id,ids,arrival,arrival+make_interval(secs=>(current_slide->>'duration')::integer),current_slide->>'delivery'='round' and current_slide->>'kind' in ('question','map'),s.auto_flow,case when s.auto_flow then array(select id from quiz_private.entries where session_id=s.id and active) end) returning * into a;
   update quiz_private.sessions set attempt_id=a.id,phase='answering',reveal_at=null,status='live' where id=s.id;
  when 'close' then
   if phase in ('revealing','revealed') then raise exception 'Results are already being revealed';end if;
   update quiz_private.attempts set closed_at=coalesce(closed_at,clock_timestamp()) where id=a.id;
   update quiz_private.sessions set phase='closed' where id=s.id;
  when 'reveal' then
   if current_slide->>'kind' not in ('question','map','leaderboard') then raise exception 'Only scored quizzes and standings have a reveal';end if;
   if current_slide->>'kind' in ('question','map') and a.id is null then raise exception 'Play this question before revealing';end if;
   if phase in ('answering','countdown') then raise exception 'Close answering before revealing';end if;
   if current_slide->>'kind'='leaderboard' then
    if phase<>'revealed' then
     update quiz_private.sessions set phase='revealed',reveal_at=clock_timestamp(),leaderboard=quiz_private.published_standings(s.id,s.leaderboard) where id=s.id;
    end if;
   elsif phase not in ('revealing','revealed') then
    update quiz_private.sessions set phase='revealing',reveal_at=clock_timestamp()+interval '3 seconds' where id=s.id;
   end if;
  when 'void' then
   update quiz_private.attempts set voided=true where id=s.attempt_id;
   update quiz_private.sessions set attempt_id=null,phase='ready',reveal_at=null where id=s.id;
  when 'goto' then
   if phase in ('answering','countdown','celebrating','revealing') then raise exception 'Wait for the reveal or close/cancel the question before moving on';end if;
   nextindex=(payload->>'index')::integer;
   if nextindex is null or nextindex<0 or nextindex>=jsonb_array_length(s.deck->'slides') then raise exception 'Slide is outside this deck';end if;
   select * into a from quiz_private.attempts p where p.session_id=s.id and not p.voided and p.slide_ids ? (s.deck->'slides'->nextindex->>'id') order by opened_at desc limit 1;
   update quiz_private.sessions set slide_index=nextindex,phase=case when a.id is null then 'ready' else 'closed' end,reveal_at=null,attempt_id=a.id,status='live' where id=s.id;
  when 'finish' then
   if phase in ('answering','countdown','celebrating','revealing') then raise exception 'Wait for the reveal or close the current question before finishing';end if;
   update quiz_private.sessions set status='finished',registration_open=false,phase='revealed',reveal_at=clock_timestamp(),leaderboard=quiz_private.published_standings(s.id,s.leaderboard) where id=s.id;
  else raise exception 'Unsupported host command';end case;
  perform quiz_private.notify(s.id);return jsonb_build_object('ok',true);
 elsif action='adjust' then
  if (payload->>'points')::integer not between -100000 and 100000 or length(trim(coalesce(payload->>'reason',''))) not between 1 and 300 then raise exception 'Enter an adjustment and a reason';end if;
  if not exists(select 1 from quiz_private.entries where id=(payload->>'entryId')::uuid and session_id=s.id) then raise exception 'Competitor not found';end if;
  insert into quiz_private.adjustments(entry_id,points,reason,owner_id) values((payload->>'entryId')::uuid,(payload->>'points')::integer,trim(payload->>'reason'),uid);
  return '{}'::jsonb;
 elsif action='answer' then
  if e.id is null then raise exception 'Join this event before answering' using errcode='42501';end if;
  if a.id is null or a.id is distinct from (payload->>'attempt')::uuid or a.voided then raise exception 'This question is no longer accepting answers';end if;
  perform 1 from quiz_private.entries where id=e.id for update;
  select * into response_record from quiz_private.responses where attempt_id=a.id and entry_id=e.id and slide_id=payload->>'slideId';
  if found then return jsonb_build_object('accepted',true,'duplicate',true);end if;
  if a.eligible_entries is not null and not(e.id=any(a.eligible_entries)) then raise exception 'You will join from the next question';end if;
  if s.status<>'live' or phase<>'answering' or arrival<a.opened_at or arrival>=a.deadline then raise exception 'The answering window has closed';end if;
  if not a.slide_ids ? (payload->>'slideId') then raise exception 'This question is not open';end if;
  select value into slide from jsonb_array_elements(s.deck->'slides') where value->>'id'=payload->>'slideId';
  submitted=payload->'answer';n=jsonb_array_length(slide->'options');elapsed=greatest(0,round(extract(epoch from (arrival-a.opened_at))*1000)::integer);
  if slide->>'kind'='preference' and slide->>'preferenceMode'='allocation' then
   if jsonb_typeof(submitted) is distinct from 'array' or jsonb_array_length(submitted)<>n then raise exception 'Allocate points across all coffees';end if;
   for i in 0..n-1 loop
    if jsonb_typeof(submitted->i)<>'number' then raise exception 'Allocation must contain numbers';end if;
    allocation_value=(submitted->>i)::numeric;if allocation_value<0 or allocation_value>100 or allocation_value<>trunc(allocation_value) then raise exception 'Use whole points from 0 to 100';end if;total=total+allocation_value;
   end loop;
   if total<>100 then raise exception 'Your allocation must total 100';end if;
  else
   if jsonb_typeof(submitted) is distinct from 'number' then raise exception 'Choose one answer';end if;
   allocation_value=submitted::text::numeric;if allocation_value<>trunc(allocation_value) or allocation_value<0 or allocation_value>=n then raise exception 'Choose an available answer';end if;
   if slide->>'kind' in ('question','map') and (slide->'correct') @> jsonb_build_array(allocation_value::integer) then
    points=case when a.whole_round or slide->>'scoring'='fixed' then 1000 else greatest(500,least(1000,round(1000-500*extract(epoch from (arrival-a.opened_at))/extract(epoch from(a.deadline-a.opened_at)))::integer)) end;
   end if;
  end if;
  insert into quiz_private.responses(attempt_id,entry_id,slide_id,answer,points,elapsed_ms,received_at) values(a.id,e.id,payload->>'slideId',submitted,points,elapsed,arrival);
  return jsonb_build_object('accepted',true);
 elsif action='export' then
  return jsonb_build_object('rounds',coalesce((select jsonb_agg(jsonb_build_object('roundId',rr.round_id,'kind',rr.kind,'released',rr.released,'standings',quiz_private.round_scores(rr.id),'submissions',(select jsonb_agg(to_jsonb(re)) from quiz_private.round_entries re where re.run_id=rr.id))) from quiz_private.round_runs rr where rr.session_id=s.id),'[]'::jsonb),'standings',quiz_private.standings(s.id),'entries',coalesce((select jsonb_agg(to_jsonb(x)) from (select id,name,players from quiz_private.entries where session_id=s.id) x),'[]'),
   'responses',coalesce((select jsonb_agg(to_jsonb(x)) from (select r.*,en.name,at.voided from quiz_private.responses r join quiz_private.entries en on en.id=r.entry_id join quiz_private.attempts at on at.id=r.attempt_id where en.session_id=s.id) x),'[]'),
   'adjustments',coalesce((select jsonb_agg(to_jsonb(x)) from (select ad.*,en.name from quiz_private.adjustments ad join quiz_private.entries en on en.id=ad.entry_id where en.session_id=s.id) x),'[]'));
 elsif action='state' then
  if payload->>'token' is not null then
   if payload->>'token'<>s.display_token::text then raise exception 'Invalid display link' using errcode='42501';end if;
   insert into quiz_private.viewers(session_id,user_id) values(s.id,uid) on conflict do nothing;
  elsif not (ishost and s.owner_id=uid) and e.id is null then raise exception 'Join this event first' using errcode='42501';end if;
  ids=coalesce(a.slide_ids,'[]');
  result=jsonb_build_object('id',s.id,'title',s.title,'code',s.code,'mode',s.mode,'status',s.status,'phase',phase,'index',s.slide_index,
   'round',null,'roundRevision',0,'settings',coalesce(s.deck->'settings','{}'),'slide',quiz_private.visible_slide(current_slide,phase),'slideCount',jsonb_array_length(s.deck->'slides'),
   'serverTime',clock_timestamp(),'openedAt',a.opened_at,'deadline',a.deadline,'autoFlow',coalesce(a.auto_flow,s.auto_flow),'expectedCount',expected,'closeReason',closing_reason,'transitionAt',transition_at,'revealAt',case when a.auto_flow and closing_at is not null then closing_at+interval '5 seconds' else s.reveal_at end,'attempt',a.id,'registrationOpen',s.registration_open,
   'standings',case when ishost and s.owner_id=uid then quiz_private.standings(s.id) else s.leaderboard end,
   'entryCount',(select count(*) from quiz_private.entries where session_id=s.id),
   'answeredCount',answered,
   'roundSlides',case when a.whole_round then (select coalesce(jsonb_agg(quiz_private.visible_slide(x,phase)),'[]') from jsonb_array_elements(s.deck->'slides') x where ids ? (x->>'id')) else '[]'::jsonb end,
   'myAnswers',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'slide_id',r.slide_id,'answer',r.answer,'points',case when phase='revealed' then r.points else null end)) from quiz_private.responses r where r.entry_id=e.id and r.attempt_id=a.id),'[]'));
  if e.id is not null then result=result||jsonb_build_object('entry',jsonb_build_object('id',e.id,'name',e.name,'avatar',e.avatar,'eligible',a.eligible_entries is null or e.id=any(a.eligible_entries)));end if;
  if phase in ('revealing','revealed') or current_slide->>'kind'='preference' then
   score_rows=(select coalesce(jsonb_agg(jsonb_build_object('option',o,'total',coalesce((select sum(case when jsonb_typeof(r.answer)='array' then (r.answer->>o)::integer else case when r.answer::text::integer=o then 1 else 0 end end) from quiz_private.responses r where r.attempt_id=a.id and r.slide_id=current_slide->>'id'),0))),'[]') from generate_series(0,jsonb_array_length(current_slide->'options')-1) o);
   result=result||jsonb_build_object('results',score_rows);
  end if;
  if ishost and s.owner_id=uid then result=result||jsonb_build_object('publishedStandings',s.leaderboard,'displayToken',s.display_token,
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'players',players,'avatar',avatar,'active',active)) from quiz_private.entries where session_id=s.id),'[]'),
   'responses',coalesce((select jsonb_agg(to_jsonb(x)) from (select r.id,r.entry_id,r.slide_id,r.answer,r.points,r.elapsed_ms,en.name from quiz_private.responses r join quiz_private.entries en on en.id=r.entry_id where r.attempt_id=a.id) x),'[]')) || case when coalesce((payload->>'compact')::boolean,false) then '{}'::jsonb else jsonb_build_object('slides',s.deck->'slides') end;
  end if;
  return result;
 end if;
 raise exception 'Unsupported action';
end;$$;

revoke execute on all functions in schema quiz_private from public, anon, authenticated;
grant execute on function quiz_private.api(text,jsonb) to authenticated;
grant execute on function quiz_private.is_host() to authenticated;
create function public.quiz_api(action text,payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select quiz_private.api(action,payload);$$;
revoke execute on function public.quiz_api(text,jsonb) from public,anon;
grant execute on function public.quiz_api(text,jsonb) to authenticated;

create function quiz_private.can_watch(topic text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from quiz_private.sessions s where not s.archived and 'quiz:'||s.id::text=topic and
  ((s.owner_id=auth.uid() and quiz_private.is_host()) or exists(select 1 from quiz_private.entries e where e.session_id=s.id and e.user_id=auth.uid()) or exists(select 1 from quiz_private.viewers v where v.session_id=s.id and v.user_id=auth.uid())));
$$;
revoke execute on function quiz_private.can_watch(text) from public,anon;
grant execute on function quiz_private.can_watch(text) to authenticated;
create policy quiz_receive on realtime.messages for select to authenticated using (quiz_private.can_watch(realtime.topic()));

create function quiz_private.can_read_media(path text) returns boolean language sql stable security definer set search_path='' as $$
 select (quiz_private.is_host() and split_part(path,'/',1)=auth.uid()::text) or exists(
 select 1 from quiz_private.sessions s where not s.archived and
 (exists(select 1 from quiz_private.entries e where e.session_id=s.id and e.user_id=auth.uid()) or exists(select 1 from quiz_private.viewers v where v.session_id=s.id and v.user_id=auth.uid()))
 and (exists(select 1 from jsonb_array_elements(coalesce(s.deck->'settings'->'logos','[]')) logo where logo->>'image'='media:'||path) or s.deck->'settings'->>'backgroundImage'='media:'||path or s.deck->'slides'->s.slide_index->>'backgroundImage'='media:'||path or s.deck->'slides'->s.slide_index->>'image'='media:'||path or exists(select 1 from quiz_private.attempts a, jsonb_array_elements(s.deck->'slides') slide where a.id=s.attempt_id and a.slide_ids ? (slide->>'id') and (slide->>'image'='media:'||path or slide->>'backgroundImage'='media:'||path))));
$$;
revoke execute on function quiz_private.can_read_media(text) from public,anon;
grant execute on function quiz_private.can_read_media(text) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('quiz-media','quiz-media',false,8388608,array['image/jpeg','image/png','image/webp','image/gif']);
create policy quiz_media_read on storage.objects for select to authenticated using (bucket_id='quiz-media' and quiz_private.can_read_media(name));
create policy quiz_media_upload on storage.objects for insert to authenticated with check (bucket_id='quiz-media' and quiz_private.is_host() and (storage.foldername(name))[1]=auth.uid()::text);
-- One deterministic avatar and one pour photo per team/round. Replacements do
-- not accumulate unlimited objects. Membership follows recovered team identity.
create function quiz_private.can_write_team_media(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from quiz_private.entries e join quiz_private.sessions s on s.id=e.session_id where not s.archived and e.user_id=auth.uid() and s.status<>'finished' and split_part(path,'/',1)=s.id::text and split_part(path,'/',2)=e.id::text and array_length(string_to_array(path,'/'),1)=3 and
 (split_part(path,'/',3)='avatar.webp' or exists(select 1 from quiz_private.round_runs r where r.session_id=s.id and split_part(path,'/',3)=r.round_id||'.webp' and r.kind='pour' and r.stage='submissions' and r.closed_at is null and clock_timestamp()<r.deadline and e.id=any(r.eligible_entries) and not exists(select 1 from quiz_private.round_entries re where re.run_id=r.id and re.entry_id=e.id))));
$$;
create function quiz_private.can_read_team_media(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from quiz_private.sessions s where not s.archived and s.id::text=split_part(path,'/',1) and
 ((s.owner_id=auth.uid() and quiz_private.is_host()) or exists(select 1 from quiz_private.entries e where e.session_id=s.id and e.user_id=auth.uid()) or exists(select 1 from quiz_private.viewers v where v.session_id=s.id and v.user_id=auth.uid())) and
 (exists(select 1 from quiz_private.entries en where en.session_id=s.id and en.avatar='team-media:'||path) or exists(select 1 from quiz_private.entries en where en.session_id=s.id and en.user_id=auth.uid() and en.id::text=split_part(path,'/',2)) or exists(select 1 from quiz_private.round_entries re join quiz_private.round_runs r on r.id=re.run_id where r.session_id=s.id and re.photo='team-media:'||path and ((s.owner_id=auth.uid() and quiz_private.is_host()) or (s.deck->'slides'->s.slide_index->>'roundId'=r.round_id and s.deck->'slides'->s.slide_index->>'kind' in ('pour-vote','pour-results'))))));
$$;
revoke execute on function quiz_private.can_write_team_media(text),quiz_private.can_read_team_media(text) from public,anon;
grant execute on function quiz_private.can_write_team_media(text),quiz_private.can_read_team_media(text) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('quiz-team-media','quiz-team-media',false,180000,array['image/webp']);
create policy quiz_team_media_read on storage.objects for select to authenticated using(bucket_id='quiz-team-media' and quiz_private.can_read_team_media(name));
create policy quiz_team_media_insert on storage.objects for insert to authenticated with check(bucket_id='quiz-team-media' and quiz_private.can_write_team_media(name));
create policy quiz_team_media_update on storage.objects for update to authenticated using(bucket_id='quiz-team-media' and quiz_private.can_write_team_media(name)) with check(bucket_id='quiz-team-media' and quiz_private.can_write_team_media(name));

notify pgrst,'reload schema';

create function quiz_private.upgrade_tasting_blocks(c jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare q jsonb;b jsonb;blocks jsonb=coalesce(c->'questionBlocks','[]');questions jsonb='[]';block_id text;title text;anchor text;
begin
 if not(c ? 'questions') then return c;end if;
 for q in select value from jsonb_array_elements(c->'questions') loop
  if q->>'scope'='event' and not(q ? 'blockId') then
   title=coalesce(q->>'blockTitle','Bonus questions');anchor=coalesce(q->>'afterSample','end');
   select v->>'id' into block_id from jsonb_array_elements(blocks) v where v->>'title'=title and v->>'afterSample'=anchor limit 1;
   if block_id is null then block_id='legacy:'||(q->>'id');blocks=blocks||jsonb_build_array(jsonb_build_object('id',block_id,'title',title,'afterSample',anchor));end if;
   q=q||jsonb_build_object('blockId',block_id);
  end if;
  questions=questions||jsonb_build_array(q);
 end loop;
 return c||jsonb_build_object('questions',questions,'questionBlocks',blocks);
end;$$;
revoke all on function quiz_private.upgrade_tasting_blocks(jsonb) from public,anon,authenticated;
-- Preserve immutable scoring configurations for runs already started.
update quiz_private.tasting_setups set config=quiz_private.upgrade_tasting_blocks(config),revision=revision+1 where config is distinct from quiz_private.upgrade_tasting_blocks(config);
update quiz_private.tasting_events set config=quiz_private.upgrade_tasting_blocks(config),revision=revision+1 where status='draft' and config is distinct from quiz_private.upgrade_tasting_blocks(config);
-- Event partner logos are intentionally public display assets, never raw SVG.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('quiz-event-logos','quiz-event-logos',true,60000,array['image/webp']);
create policy quiz_event_logo_insert on storage.objects for insert to authenticated
with check(bucket_id='quiz-event-logos' and quiz_private.is_host() and (storage.foldername(name))[1]=auth.uid()::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$');
create policy quiz_event_logo_delete on storage.objects for delete to authenticated
using(bucket_id='quiz-event-logos' and quiz_private.is_host() and (storage.foldername(name))[1]=auth.uid()::text);
create policy quiz_event_logo_owner_read on storage.objects for select to authenticated
using(bucket_id='quiz-event-logos' and quiz_private.is_host() and (storage.foldername(name))[1]=auth.uid()::text);
-- Open registration accepts only server-attested host signups. Anonymous
-- participant Auth and existing confirmed allowlisted hosts are unchanged.
create or replace function quiz_private.is_host() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and u.is_anonymous is not true and (
  exists(select 1 from quiz_private.host_emails h where h.email=lower(u.email))
  or (u.raw_app_meta_data->>'host_registration_verified'='true' and exists(select 1 from quiz_private.host_registration r where r.enabled))
 ));
$$;

-- Additive settings and presenter state; existing submissions/scores remain intact.
alter table quiz_private.tasting_events add column presentation_step integer not null default 0 check(presentation_step between 0 and 50);
alter table quiz_private.tasting_entries add column avatar text check(avatar ~ '^halloween-(0[1-9]|[12][0-9]|30)$');

create or replace function quiz_private.validate_tasting(c jsonb) returns void language plpgsql set search_path='' as $$
declare q jsonb;o jsonb;coffee jsonb;s jsonb;ids text[]='{}';options text[];
begin
 if c ? 'eventTheme' and (jsonb_typeof(c->'eventTheme') is distinct from 'string' or c->>'eventTheme' !~ '^[a-z][a-z0-9-]{0,47}$') then raise exception 'Choose a valid event theme';end if;
 if exists(select 1 from jsonb_array_elements(c->'coffees') v where v ? 'processingDescription' and (jsonb_typeof(v->'processingDescription')<>'string' or length(v->>'processingDescription')>400)) then raise exception 'Use a processing description of up to 400 characters';end if;
 perform quiz_private.validate_tasting_v1(case when c ? 'questions' then jsonb_set(c,'{fields,process}','true') else c end);
 if c ? 'personalNotes' and jsonb_typeof(c->'personalNotes') is distinct from 'boolean' then raise exception 'Choose whether personal notes are enabled';end if;
 if c ? 'questionBlocks' then
  if jsonb_typeof(c->'questionBlocks') is distinct from 'array' or jsonb_array_length(c->'questionBlocks')>20 then raise exception 'Use up to 20 question blocks';end if;
  ids='{}';
  for q in select value from jsonb_array_elements(c->'questionBlocks') loop
   if jsonb_typeof(q)<>'object' or q-array['id','title','afterSample']<>'{}'::jsonb or length(coalesce(q->>'id','')) not between 1 and 100 or q->>'id'=any(ids) or length(trim(coalesce(q->>'title',''))) not between 1 and 80 or coalesce(q->>'afterSample','') not in ('start','end') and not exists(select 1 from jsonb_array_elements(c->'samples') sample_row where sample_row->>'id'=q->>'afterSample') then raise exception 'Choose unique blocks with available positions';end if;
   ids=array_append(ids,q->>'id');
  end loop;ids='{}';
 end if;
 for o in select value from jsonb_array_elements('["negativeRatings","participantIcons"]'::jsonb) loop
  if c ? (o#>>'{}') and jsonb_typeof(c->(o#>>'{}')) is distinct from 'boolean' then raise exception 'Choose valid participant settings';end if;
 end loop;
 if c ? 'sampleIconSet' and coalesce(c->>'sampleIconSet','') not in ('none','halloween') then raise exception 'Choose an available sample icon set';end if;
 if c ? 'ratings' and jsonb_typeof(c->'ratings')<>'boolean' then raise exception 'Choose whether ratings are enabled';end if;
 if c ? 'questions' then
  if jsonb_typeof(c->'questions')<>'array' or jsonb_array_length(c->'questions')>20 then raise exception 'Use up to 20 questions';end if;
  if c->>'mode'='identify' and not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'enabled'='true') then raise exception 'Enable at least one question';end if;
  for q in select value from jsonb_array_elements(c->'questions') loop
   if q-array['id','kind','label','enabled','points','input','options','sampleIds','scope','blockTitle','afterSample','blockId','marking']<>'{}'::jsonb or length(coalesce(q->>'id','')) not between 1 and 80 or q->>'id'=any(ids) or length(trim(coalesce(q->>'label',''))) not between 1 and 160 or coalesce(q->>'kind','') not in ('process','fermentation','country','continent','altitude','decaf','custom') or jsonb_typeof(q->'enabled') is distinct from 'boolean' or coalesce(q->>'input','') not in ('select','buttons','text') or coalesce(q->>'points','') !~ '^[0-9]+$' or (q->>'points')::integer not between 0 and 1000 then raise exception 'Choose valid question rows and points';end if;
   if q ? 'scope' and coalesce(q->>'scope','') not in ('sample','event') then raise exception 'Choose a question placement';end if;
   if q ? 'blockTitle' and (jsonb_typeof(q->'blockTitle') is distinct from 'string' or length(trim(q->>'blockTitle')) not between 1 and 80) then raise exception 'Name this question block';end if;
   if q->>'scope'='event' and (q->>'kind'<>'custom' or q ? 'sampleIds') then raise exception 'Use a custom question without sample restrictions for an event block';end if;
   if q ? 'afterSample' and (jsonb_typeof(q->'afterSample') is distinct from 'string' or q->>'afterSample' not in ('start','end') and not exists(select 1 from jsonb_array_elements(c->'samples') v where v->>'id'=q->>'afterSample')) then raise exception 'Choose an available block position';end if;
   if q ? 'blockId' and (q->>'scope' is distinct from 'event' or not exists(select 1 from jsonb_array_elements(coalesce(c->'questionBlocks','[]')) block_row where block_row->>'id'=q->>'blockId')) then raise exception 'Choose an available question block';end if;
   if q ? 'marking' and (q->>'input'<>'text' or coalesce(q->>'marking','') not in ('automatic','unscored')) then raise exception 'Choose a text marking mode';end if;
   if q->>'input'='text' and (q->>'scope' is distinct from 'event' or q->>'kind'<>'custom' or coalesce(q->>'marking','') not in ('automatic','unscored') or q->>'marking'='unscored' and (q->>'points')::integer<>0) then raise exception 'Use automatic or unscored text in event blocks';end if;
   ids=array_append(ids,q->>'id');options='{}';
   if jsonb_typeof(q->'options') is distinct from 'array' or jsonb_array_length(q->'options')>60 or q->>'input'<>'text' and jsonb_array_length(q->'options')<2 then raise exception 'Choose 2 to 60 options';end if;
   for o in select value from jsonb_array_elements(q->'options') loop
    if o-array['id','label']<>'{}'::jsonb or length(coalesce(o->>'id','')) not between 1 and 80 or o->>'id'=any(options) or length(trim(coalesce(o->>'label',''))) not between 1 and 120 then raise exception 'Use distinct option IDs and labels';end if;options=array_append(options,o->>'id');
   end loop;
   if q ? 'sampleIds' then
    if jsonb_typeof(q->'sampleIds')<>'array' or jsonb_array_length(q->'sampleIds')>30 then raise exception 'Choose available samples';end if;
    for o in select value from jsonb_array_elements(q->'sampleIds') loop
     if not exists(select 1 from jsonb_array_elements(c->'samples') v where v->'id'=o) then raise exception 'Choose available samples';end if;
    end loop;
   end if;
   if q->>'scope'='event' then
    if q->>'enabled'='true' and q->>'marking' is distinct from 'unscored' and (case when q->>'input'='text' then length(trim(coalesce(c->'eventAnswerKeys'->>(q->>'id'),'')))=0 else not(coalesce(c->'eventAnswerKeys'->>(q->>'id'),'')=any(options)) end) then raise exception 'Choose a correct answer for %',q->>'label';end if;
   elsif q->>'enabled'='true' then for s in select value from jsonb_array_elements(c->'samples') loop
    if q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;
    select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=s->>'coffeeId';
    if not(quiz_private.tasting_expected(q,coffee,c)=any(options)) then raise exception 'Correct answer for % must be in the available choices',q->>'label';end if;
   end loop;end if;
  end loop;
 end if;
 if c ? 'eventAnswerKeys' then
  if jsonb_typeof(c->'eventAnswerKeys') is distinct from 'object' or pg_column_size(c->'eventAnswerKeys')>45000 then raise exception 'Use valid event answer keys';end if;
  if exists(select 1 from jsonb_each(c->'eventAnswerKeys') x where jsonb_typeof(x.value)<>'string' or length(x.value#>>'{}')>2000 or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'id'=x.key and v->>'scope'='event')) then raise exception 'Choose keys for event questions only';end if;
 end if;
 for coffee in select value from jsonb_array_elements(c->'coffees') loop
  if coffee ? 'color' and coffee->>'color' !~ '^#[0-9A-Fa-f]{6}$' or length(coalesce(coffee->>'originCode',''))>12 or coffee ? 'decaf' and jsonb_typeof(coffee->'decaf')<>'boolean' then raise exception 'Choose a valid coffee colour and details';end if;
  if coffee ? 'altitudeThreshold' and (coalesce(coffee->>'altitudeThreshold','') !~ '^[0-9]+$' or (coffee->>'altitudeThreshold')::integer not between 0 and 6000) then raise exception 'Choose a threshold from 0 to 6000 metres';end if;
 end loop;
 if c ? 'choiceDetails' and (jsonb_typeof(c->'choiceDetails')<>'object' or exists(select 1 from jsonb_each(c->'choiceDetails') x where x.key not in ('roaster','name','origin','process') or jsonb_typeof(x.value)<>'boolean')) then raise exception 'Choose valid dropdown details';end if;
 if c ? 'presentation' then
  if jsonb_typeof(c->'presentation') is distinct from 'object' or length(coalesce(c->'presentation'->>'intro',''))>2000 or length(coalesce(c->'presentation'->>'footer',''))>300 then raise exception 'Choose valid presentation settings';end if;
  for o in select jsonb_build_object('key',x.key,'value',x.value) from jsonb_each(c->'presentation') x loop
   if o->>'key' in ('intro','footer') then
    if jsonb_typeof(o->'value')<>'string' then raise exception 'Use presentation text';end if;
   elsif o->>'key'='partnerLogos' then
    if jsonb_typeof(o->'value')<>'array' or jsonb_array_length(o->'value')>4 or exists(select 1 from jsonb_array_elements(o->'value') logo where jsonb_typeof(logo.value)<>'object' or logo.value-array['name','url']<>'{}'::jsonb or jsonb_typeof(logo.value->'name')<>'string' or length(trim(logo.value->>'name')) not between 1 and 60 or jsonb_typeof(logo.value->'url')<>'string' or length(logo.value->>'url')>500 or logo.value->>'url' !~ '^https://[^[:space:]]+$') then raise exception 'Choose up to four public HTTPS logos with names';end if;
   elsif o->>'key'='cardLayout' then
    if o->>'value' not in ('fit','paged') then raise exception 'Choose fit or paged cards';end if;
   elsif o->>'key'='cardsPerPage' then
    if jsonb_typeof(o->'value')<>'number' or o->>'value' not in ('4','6','9') then raise exception 'Choose 4, 6 or 9 cards';end if;
   elsif o->>'key' in ('favouriteLimit','standingsLimit','individualReveals') then
    if jsonb_typeof(o->'value') is distinct from 'number' or o->>'value' !~ '^[0-9]+$' or (o->>'value')::integer not between (case when o->>'key'='individualReveals' then 0 else 1 end) and (case o->>'key' when 'favouriteLimit' then 30 when 'standingsLimit' then 50 else 15 end) then raise exception 'Choose valid display limits';end if;
   elsif o->>'key' in ('manualReveal','showDislikes') then
    if jsonb_typeof(o->'value') is distinct from 'boolean' then raise exception 'Choose valid reveal settings';end if;
   elsif o->>'key' not in ('showJoin','showProgress','showCoffees','showFavourites','showStandings') or jsonb_typeof(o->'value')<>'boolean' then raise exception 'Choose valid presentation settings';end if;
  end loop;
 end if;
end;$$;

create or replace function quiz_private.tasting_public_config(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select quiz_private.tasting_public_config_v1(c)||jsonb_strip_nulls(jsonb_build_object('questionBlocks',c->'questionBlocks','personalNotes',c->'personalNotes','eventTheme',c->'eventTheme','questions',c->'questions','ratings',c->'ratings','negativeRatings',c->'negativeRatings','sampleIconSet',c->'sampleIconSet','participantIcons',c->'participantIcons','choiceDetails',c->'choiceDetails','presentation',c->'presentation'))||jsonb_build_object('samples',(select jsonb_agg(jsonb_build_object('id',s->>'id','label',s->>'label','altitudeThreshold',coalesce(coffee->'altitudeThreshold',c->'fields'->'altitudeThreshold')) order by n) from jsonb_array_elements(c->'samples') with ordinality a(s,n) join jsonb_array_elements(c->'coffees') b(coffee) on coffee->>'id'=s->>'coffeeId'));
$$;

create or replace function quiz_private.tasting_standings(eid uuid) returns jsonb language sql stable set search_path='' as $$
 with ranked as (select en.id,en.name,en.avatar,en.score,en.submitted_at,rank() over(order by en.score desc,en.submitted_at) place,
 greatest(0,floor(extract(epoch from(en.submitted_at-ev.opened_at))*1000)) elapsed
 from quiz_private.tasting_entries en join quiz_private.tasting_events ev on ev.id=en.event_id where en.event_id=eid and en.submitted_at is not null)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'avatar',avatar,'score',score,'rank',place,'submittedAt',submitted_at,'elapsedMs',elapsed) order by place,id),'[]'::jsonb) from ranked;
$$;

create or replace function quiz_private.tasting_api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare ev quiz_private.tasting_events;en quiz_private.tasting_entries;r jsonb;uid uuid=auth.uid();v record;pos integer=0;neg integer=0;amount integer; chosen_avatar text;
begin
 if uid is null then raise exception 'Join or sign in first' using errcode='42501';end if;
 if action in ('tasting_join','tasting_submit','tasting_info') then
  select * into ev from quiz_private.tasting_events t where (t.id=(payload->>'id')::uuid or t.code=upper(trim(payload->>'code'))) and not t.archived for share;
  if not found then raise exception 'Tasting not found';end if;
  if action='tasting_join' then
   chosen_avatar=payload->>'avatar';
   if chosen_avatar is not null and (ev.config->>'participantIcons' is distinct from 'true' or chosen_avatar !~ '^halloween-(0[1-9]|[12][0-9]|30)$') then raise exception 'Choose an available participant icon';end if;
  end if;
  if action='tasting_submit' and ev.config->>'negativeRatings'='false' and jsonb_typeof(payload->'ratings')='object' and exists(select 1 from jsonb_each(payload->'ratings') x where x.value::text ~ '^-[1-3]$') and not exists(select 1 from quiz_private.tasting_entries x where x.event_id=ev.id and x.user_id=uid and x.submitted_at is not null) then raise exception 'Dislikes are disabled';end if;
 end if;
 if action in ('tasting_rate','tasting_present') then
  select * into ev from quiz_private.tasting_events t where t.id=(payload->>'id')::uuid for update;
  if not found or ev.archived then raise exception 'Tasting not found';end if;
  if action='tasting_present' then
   if ev.owner_id<>uid or not quiz_private.is_host() then raise exception 'Organiser only' using errcode='42501';end if;
   if coalesce(payload->>'section','') not in ('join','progress','coffees','favourites','standings') then raise exception 'Choose a presentation section';end if;
   if payload->>'section' in ('coffees','favourites','standings') and ev.status<>'revealed' then raise exception 'Publish results before presenting them';end if;
   if payload ? 'page' and (jsonb_typeof(payload->'page')<>'number' or coalesce(payload->>'page','') !~ '^[0-9]+$' or (payload->>'page')::integer not between 0 and 29) then raise exception 'Choose a presentation page';end if;
   if payload ? 'step' and (jsonb_typeof(payload->'step') is distinct from 'number' or coalesce(payload->>'step','') !~ '^[0-9]+$' or (payload->>'step')::integer not between 0 and 50) then raise exception 'Choose a valid reveal step';end if;
   -- Presentation-only changes never invalidate 50 participant form snapshots.
   update quiz_private.tasting_events set presentation_section=payload->>'section',presentation_page=coalesce((payload->>'page')::integer,0),presentation_step=coalesce((payload->>'step')::integer,0) where id=ev.id;return '{"ok":true}';
  end if;
  select * into en from quiz_private.tasting_entries x where x.event_id=ev.id and x.user_id=uid for update;
  if not found then raise exception 'Join this tasting first' using errcode='42501';end if;
  if en.rated_at is not null then return '{"accepted":true,"duplicate":true}';end if;
  if ev.config->>'ratings' is distinct from 'true' or quiz_private.tasting_status(ev)<>'open' then raise exception 'Coffee ratings are closed';end if;
  if jsonb_typeof(payload->'ratings') is distinct from 'object' or pg_column_size(payload->'ratings')>5000 then raise exception 'Submit valid ratings';end if;
  for v in select * from jsonb_each_text(payload->'ratings') loop
   if not exists(select 1 from jsonb_array_elements(ev.config->'samples') s where s->>'id'=v.key) or v.value !~ '^-?[0-3]$' then raise exception 'Rate available samples from -3 to +3';end if;
   amount=v.value::integer;pos=pos+greatest(0,amount);neg=neg+greatest(0,-amount);
  end loop;
  if neg>0 and ev.config->>'negativeRatings'='false' then raise exception 'Dislikes are disabled';end if;
  if pos>6 or neg>6 then raise exception 'Use up to 6 positive and 6 negative points';end if;
  update quiz_private.tasting_entries set ratings=payload->'ratings',rated_at=clock_timestamp() where id=en.id;return '{"accepted":true}';
 end if;
 r=quiz_private.tasting_api_v1(action,payload);
 if action='tasting_join' and chosen_avatar is not null then
  update quiz_private.tasting_entries set avatar=chosen_avatar where event_id=ev.id and user_id=uid and avatar is null;
 end if;
 if action='tasting_info' then r=r||jsonb_build_object('participantIcons',coalesce(ev.config->'participantIcons','false'));end if;
 if action='tasting_pulse' then
  select * into ev from quiz_private.tasting_events t where t.id=(r->>'id')::uuid;
  if ev.owner_id=uid or payload->>'token'=ev.display_token::text then r=r||jsonb_build_object('presentationSection',ev.presentation_section,'presentationPage',ev.presentation_page,'presentationStep',ev.presentation_step);end if;
 end if;
 if action='tasting_save' then
  select * into ev from quiz_private.tasting_events t where t.id=(r->>'id')::uuid;
  insert into quiz_private.tasting_setups(id,owner_id,title,config,revision) values(ev.id,ev.owner_id,ev.title,ev.config,ev.revision) on conflict(id) do nothing;
  update quiz_private.tasting_events set setup_id=coalesce(setup_id,ev.id) where id=ev.id;
 end if;
 if action='tasting_state' then
  select * into ev from quiz_private.tasting_events t where t.id=(r->>'id')::uuid;
  r=r||jsonb_build_object('presentationSection',ev.presentation_section,'presentationPage',ev.presentation_page,'presentationStep',ev.presentation_step);
  if r ? 'entry' then select * into en from quiz_private.tasting_entries x where x.id=(r->'entry'->>'id')::uuid;r=r||jsonb_build_object('myRatings',en.ratings,'ratedAt',en.rated_at);end if;
  if r->>'owner'='true' or r->>'status'='revealed' and payload->>'token'=ev.display_token::text then r=r||jsonb_build_object('summary',quiz_private.tasting_summary(ev.id));end if;
  if r->>'owner'='true' or r->>'status'='revealed' then r=r||jsonb_build_object('eventAnswerKeys',coalesce(ev.config->'eventAnswerKeys','{}'::jsonb));end if;
  -- Phones receive their form/review, not aggregate presentation cards or their computation.
  if r->>'status'='revealed' and r ? 'reveal' and ev.config->>'mode'='identify' and ev.config ? 'questions' then
   r=jsonb_set(r,'{reveal}',(select coalesce(jsonb_agg(review.value||jsonb_build_object('answers',(select coalesce(jsonb_object_agg(question_row.value->>'id',quiz_private.tasting_expected(question_row.value,coffee_row.value,ev.config)),'{}'::jsonb) from jsonb_array_elements(ev.config->'questions') question_row(value) where question_row.value->>'enabled'='true' and question_row.value->>'scope' is distinct from 'event' and (not(question_row.value ? 'sampleIds') or question_row.value->'sampleIds' ? (sample_row.value->>'id')))) order by review.n),'[]'::jsonb)
    from jsonb_array_elements(r->'reveal') with ordinality review(value,n)
    join jsonb_array_elements(ev.config->'samples') sample_row(value) on sample_row.value->>'id'=review.value->>'sampleId'
    join jsonb_array_elements(ev.config->'coffees') coffee_row(value) on coffee_row.value->>'id'=sample_row.value->>'coffeeId'));
  end if;
  if r->>'owner'='true' then r=r||jsonb_build_object('setupId',(select t.id from quiz_private.tasting_setups t where t.id=ev.setup_id and not t.archived),'shareToken',(select t.token from quiz_private.event_reports t where t.source_type='tasting' and t.source_id=ev.id),'shareNames',coalesce((select t.show_names from quiz_private.event_reports t where t.source_type='tasting' and t.source_id=ev.id),false));end if;
 end if;return r;
end;$$;

create or replace function quiz_private.tasting_summary(eid uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare cfg jsonb;s jsonb;c jsonb;en record;a jsonb;q jsonb;total integer;correct integer;positive integer;negative integer;attrs jsonb;rows jsonb='[]';n integer;all_correct boolean;
begin
 select t.config into cfg from quiz_private.tasting_events t where t.id=eid;
 select count(*) into total from quiz_private.tasting_entries x where x.event_id=eid and x.submitted_at is not null;
 for s in select value from jsonb_array_elements(cfg->'samples') loop
  select v into c from jsonb_array_elements(cfg->'coffees') v where v->>'id'=s->>'coffeeId';correct=0;positive=0;negative=0;attrs='[]';
  for en in select * from quiz_private.tasting_entries x where x.event_id=eid loop
   positive=positive+greatest(0,coalesce(en.ratings->>(s->>'id'),'0')::integer);negative=negative+greatest(0,-coalesce(en.ratings->>(s->>'id'),'0')::integer);
   if en.submitted_at is null then continue;end if;
   select v into a from jsonb_array_elements(en.answers) v where v->>'sampleId'=s->>'id';
   if cfg->>'mode'='match' then all_correct=coalesce(a->>'coffeeId' = s->>'coffeeId',false);
   elsif cfg ? 'questions' then all_correct=exists(select 1 from jsonb_array_elements(cfg->'questions') v where v->>'enabled'='true' and v->>'scope' is distinct from 'event' and (not(v ? 'sampleIds') or v->'sampleIds' ? (s->>'id')));for q in select value from jsonb_array_elements(cfg->'questions') loop
    if q->>'enabled'='true' and q->>'scope' is distinct from 'event' and (not(q ? 'sampleIds') or q->'sampleIds' ? (s->>'id')) and quiz_private.tasting_response(q,a) is distinct from quiz_private.tasting_expected(q,c,cfg) then all_correct=false;end if;
   end loop;
   else all_correct=a is not null and (cfg->'fields'->>'process'<>'true' or a->>'process'=c->>'process') and (cfg->'fields'->>'fermentation'<>'true' or a->>'fermentation'=c->>'fermentation') and (cfg->'fields'->>'origin'='none' or a->>'origin'=c->>(cfg->'fields'->>'origin')) and (cfg->'fields'->>'altitude'<>'true' or a->>'altitude'=(case when (c->>'altitude')::integer>=(cfg->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end));
   end if;
   if all_correct then correct=correct+1;end if;
  end loop;
  if cfg ? 'questions' and cfg->>'mode'='identify' then for q in select value from jsonb_array_elements(cfg->'questions') loop
   if q->>'enabled'<>'true' or q->>'scope'='event' or q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;n=0;
   for en in select * from quiz_private.tasting_entries x where x.event_id=eid and x.submitted_at is not null loop
    select v into a from jsonb_array_elements(en.answers) v where v->>'sampleId'=s->>'id';if quiz_private.tasting_response(q,a)=quiz_private.tasting_expected(q,c,cfg) then n=n+1;end if;
   end loop;attrs=attrs||jsonb_build_array(jsonb_build_object('label',q->>'label','correct',n,'total',total,'answer',(select o->>'label' from jsonb_array_elements(q->'options') o where o->>'id'=quiz_private.tasting_expected(q,c,cfg))));
  end loop;end if;
  rows=rows||jsonb_build_array(jsonb_build_object('id',s->>'id','label',s->>'label','coffee',quiz_private.tasting_coffee(c),'correct',correct,'total',total,'attributes',attrs,'positive',positive,'negative',negative,'net',positive-negative));
 end loop;return jsonb_build_object('submitted',total,'ratings',coalesce(cfg->'ratings','false'::jsonb),'display',jsonb_build_object('favouriteLimit',coalesce(cfg->'presentation'->'favouriteLimit','3'::jsonb),'showDislikes',coalesce(cfg->'presentation'->'showDislikes',cfg->'negativeRatings','true'::jsonb)),'samples',rows);
end;$$;

-- Optional scoring overrides; no saved setups or hosted scores are rewritten.
-- Apply this migration before releasing the editor controls.

create or replace function quiz_private.validate_tasting(c jsonb) returns void language plpgsql set search_path='' as $$
declare q jsonb;o jsonb;coffee jsonb;s jsonb;ids text[]='{}';options text[];
begin
 if c ? 'eventTheme' and (jsonb_typeof(c->'eventTheme') is distinct from 'string' or c->>'eventTheme' !~ '^[a-z][a-z0-9-]{0,47}$') then raise exception 'Choose a valid event theme';end if;
 if exists(select 1 from jsonb_array_elements(c->'coffees') v where v ? 'processingDescription' and (jsonb_typeof(v->'processingDescription')<>'string' or length(v->>'processingDescription')>400)) then raise exception 'Use a processing description of up to 400 characters';end if;
 perform quiz_private.validate_tasting_v1(case when c ? 'questions' then jsonb_set(c,'{fields,process}','true') else c end);
 if c ? 'personalNotes' and jsonb_typeof(c->'personalNotes') is distinct from 'boolean' then raise exception 'Choose whether personal notes are enabled';end if;
 if c ? 'questionBlocks' then
  if jsonb_typeof(c->'questionBlocks') is distinct from 'array' or jsonb_array_length(c->'questionBlocks')>20 then raise exception 'Use up to 20 question blocks';end if;
  ids='{}';
  for q in select value from jsonb_array_elements(c->'questionBlocks') loop
   if jsonb_typeof(q)<>'object' or q-array['id','title','afterSample']<>'{}'::jsonb or length(coalesce(q->>'id','')) not between 1 and 100 or q->>'id'=any(ids) or length(trim(coalesce(q->>'title',''))) not between 1 and 80 or coalesce(q->>'afterSample','') not in ('start','end') and not exists(select 1 from jsonb_array_elements(c->'samples') sample_row where sample_row->>'id'=q->>'afterSample') then raise exception 'Choose unique blocks with available positions';end if;
   ids=array_append(ids,q->>'id');
  end loop;ids='{}';
 end if;
 for o in select value from jsonb_array_elements('["negativeRatings","participantIcons"]'::jsonb) loop
  if c ? (o#>>'{}') and jsonb_typeof(c->(o#>>'{}')) is distinct from 'boolean' then raise exception 'Choose valid participant settings';end if;
 end loop;
 if c ? 'sampleIconSet' and coalesce(c->>'sampleIconSet','') not in ('none','halloween') then raise exception 'Choose an available sample icon set';end if;
 if c ? 'ratings' and jsonb_typeof(c->'ratings')<>'boolean' then raise exception 'Choose whether ratings are enabled';end if;
 if c ? 'questions' then
  if jsonb_typeof(c->'questions')<>'array' or jsonb_array_length(c->'questions')>20 then raise exception 'Use up to 20 questions';end if;
  if c->>'mode'='identify' and not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'enabled'='true') then raise exception 'Enable at least one question';end if;
  for q in select value from jsonb_array_elements(c->'questions') loop
   if q-array['id','kind','label','enabled','points','input','options','sampleIds','scope','blockTitle','afterSample','blockId','marking']<>'{}'::jsonb or length(coalesce(q->>'id','')) not between 1 and 80 or q->>'id'=any(ids) or length(trim(coalesce(q->>'label',''))) not between 1 and 160 or coalesce(q->>'kind','') not in ('process','fermentation','country','continent','altitude','decaf','custom') or jsonb_typeof(q->'enabled') is distinct from 'boolean' or coalesce(q->>'input','') not in ('select','buttons','text') or coalesce(q->>'points','') !~ '^[0-9]+$' or (q->>'points')::integer not between 0 and 1000 then raise exception 'Choose valid question rows and points';end if;
   if q ? 'scope' and coalesce(q->>'scope','') not in ('sample','event') then raise exception 'Choose a question placement';end if;
   if q ? 'blockTitle' and (jsonb_typeof(q->'blockTitle') is distinct from 'string' or length(trim(q->>'blockTitle')) not between 1 and 80) then raise exception 'Name this question block';end if;
   if q->>'scope'='event' and (q->>'kind'<>'custom' or q ? 'sampleIds') then raise exception 'Use a custom question without sample restrictions for an event block';end if;
   if q ? 'afterSample' and (jsonb_typeof(q->'afterSample') is distinct from 'string' or q->>'afterSample' not in ('start','end') and not exists(select 1 from jsonb_array_elements(c->'samples') v where v->>'id'=q->>'afterSample')) then raise exception 'Choose an available block position';end if;
   if q ? 'blockId' and (q->>'scope' is distinct from 'event' or not exists(select 1 from jsonb_array_elements(coalesce(c->'questionBlocks','[]')) block_row where block_row->>'id'=q->>'blockId')) then raise exception 'Choose an available question block';end if;
   if q ? 'marking' and (q->>'input'<>'text' or coalesce(q->>'marking','') not in ('automatic','unscored')) then raise exception 'Choose a text marking mode';end if;
   if q->>'input'='text' and (q->>'scope' is distinct from 'event' or q->>'kind'<>'custom' or coalesce(q->>'marking','') not in ('automatic','unscored') or q->>'marking'='unscored' and (q->>'points')::integer<>0) then raise exception 'Use automatic or unscored text in event blocks';end if;
   ids=array_append(ids,q->>'id');options='{}';
   if jsonb_typeof(q->'options') is distinct from 'array' or jsonb_array_length(q->'options')>60 or q->>'input'<>'text' and jsonb_array_length(q->'options')<2 then raise exception 'Choose 2 to 60 options';end if;
   for o in select value from jsonb_array_elements(q->'options') loop
    if o ? 'points' then
     if jsonb_typeof(o->'points') is distinct from 'number' or coalesce(o->>'points','') !~ '^[0-9]+$' then raise exception 'Option points must be whole numbers from 0 to 1000';end if;
     if (o->>'points')::numeric not between 0 and 1000 then raise exception 'Option points must be whole numbers from 0 to 1000';end if;
    end if;
    if o-array['id','label','points']<>'{}'::jsonb or length(coalesce(o->>'id','')) not between 1 and 80 or o->>'id'=any(options) or length(trim(coalesce(o->>'label',''))) not between 1 and 120 then raise exception 'Use distinct option IDs and labels';end if;options=array_append(options,o->>'id');
   end loop;
   if q ? 'sampleIds' then
    if jsonb_typeof(q->'sampleIds')<>'array' or jsonb_array_length(q->'sampleIds')>30 then raise exception 'Choose available samples';end if;
    for o in select value from jsonb_array_elements(q->'sampleIds') loop
     if not exists(select 1 from jsonb_array_elements(c->'samples') v where v->'id'=o) then raise exception 'Choose available samples';end if;
    end loop;
   end if;
   if q->>'scope'='event' then
    if q->>'enabled'='true' and q->>'marking' is distinct from 'unscored' and (case when q->>'input'='text' then length(trim(coalesce(c->'eventAnswerKeys'->>(q->>'id'),'')))=0 else not(coalesce(c->'eventAnswerKeys'->>(q->>'id'),'')=any(options)) end) then raise exception 'Choose a correct answer for %',q->>'label';end if;
   elsif q->>'enabled'='true' then for s in select value from jsonb_array_elements(c->'samples') loop
    if q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;
    select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=s->>'coffeeId';
    if not(quiz_private.tasting_expected(q,coffee,c)=any(options)) then raise exception 'Correct answer for % must be in the available choices',q->>'label';end if;
   end loop;end if;
  end loop;
 end if;
 if c ? 'eventAnswerKeys' then
  if jsonb_typeof(c->'eventAnswerKeys') is distinct from 'object' or pg_column_size(c->'eventAnswerKeys')>45000 then raise exception 'Use valid event answer keys';end if;
  if exists(select 1 from jsonb_each(c->'eventAnswerKeys') x where jsonb_typeof(x.value)<>'string' or length(x.value#>>'{}')>2000 or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'id'=x.key and v->>'scope'='event')) then raise exception 'Choose keys for event questions only';end if;
 end if;
 for coffee in select value from jsonb_array_elements(c->'coffees') loop
  if coffee ? 'matchPoints' then
   if jsonb_typeof(coffee->'matchPoints') is distinct from 'number' or coalesce(coffee->>'matchPoints','') !~ '^[0-9]+$' then raise exception 'Coffee match points must be whole numbers from 0 to 1000';end if;
   if (coffee->>'matchPoints')::numeric not between 0 and 1000 then raise exception 'Coffee match points must be whole numbers from 0 to 1000';end if;
  end if;
  if coffee ? 'color' and coffee->>'color' !~ '^#[0-9A-Fa-f]{6}$' or length(coalesce(coffee->>'originCode',''))>12 or coffee ? 'decaf' and jsonb_typeof(coffee->'decaf')<>'boolean' then raise exception 'Choose a valid coffee colour and details';end if;
  if coffee ? 'altitudeThreshold' and (coalesce(coffee->>'altitudeThreshold','') !~ '^[0-9]+$' or (coffee->>'altitudeThreshold')::integer not between 0 and 6000) then raise exception 'Choose a threshold from 0 to 6000 metres';end if;
 end loop;
 if c ? 'choiceDetails' and (jsonb_typeof(c->'choiceDetails')<>'object' or exists(select 1 from jsonb_each(c->'choiceDetails') x where x.key not in ('roaster','name','origin','process') or jsonb_typeof(x.value)<>'boolean')) then raise exception 'Choose valid dropdown details';end if;
 if c ? 'presentation' then
  if jsonb_typeof(c->'presentation') is distinct from 'object' or length(coalesce(c->'presentation'->>'intro',''))>2000 or length(coalesce(c->'presentation'->>'footer',''))>300 then raise exception 'Choose valid presentation settings';end if;
  for o in select jsonb_build_object('key',x.key,'value',x.value) from jsonb_each(c->'presentation') x loop
   if o->>'key' in ('intro','footer') then
    if jsonb_typeof(o->'value')<>'string' then raise exception 'Use presentation text';end if;
   elsif o->>'key'='partnerLogos' then
    if jsonb_typeof(o->'value')<>'array' or jsonb_array_length(o->'value')>4 or exists(select 1 from jsonb_array_elements(o->'value') logo where jsonb_typeof(logo.value)<>'object' or logo.value-array['name','url']<>'{}'::jsonb or jsonb_typeof(logo.value->'name')<>'string' or length(trim(logo.value->>'name')) not between 1 and 60 or jsonb_typeof(logo.value->'url')<>'string' or length(logo.value->>'url')>500 or logo.value->>'url' !~ '^https://[^[:space:]]+$') then raise exception 'Choose up to four public HTTPS logos with names';end if;
   elsif o->>'key'='cardLayout' then
    if o->>'value' not in ('fit','paged') then raise exception 'Choose fit or paged cards';end if;
   elsif o->>'key'='cardsPerPage' then
    if jsonb_typeof(o->'value')<>'number' or o->>'value' not in ('4','6','9') then raise exception 'Choose 4, 6 or 9 cards';end if;
   elsif o->>'key' in ('favouriteLimit','standingsLimit','individualReveals') then
    if jsonb_typeof(o->'value') is distinct from 'number' or o->>'value' !~ '^[0-9]+$' or (o->>'value')::integer not between (case when o->>'key'='individualReveals' then 0 else 1 end) and (case o->>'key' when 'favouriteLimit' then 30 when 'standingsLimit' then 50 else 15 end) then raise exception 'Choose valid display limits';end if;
   elsif o->>'key' in ('manualReveal','showDislikes') then
    if jsonb_typeof(o->'value') is distinct from 'boolean' then raise exception 'Choose valid reveal settings';end if;
   elsif o->>'key' not in ('showJoin','showProgress','showCoffees','showFavourites','showStandings') or jsonb_typeof(o->'value')<>'boolean' then raise exception 'Choose valid presentation settings';end if;
  end loop;
 end if;
end;$$;

create or replace function quiz_private.tasting_question_points(q jsonb, choice text) returns integer language sql immutable set search_path='' as $$
 select case when q->>'marking'='unscored' then 0 else coalesce((select (o->>'points')::integer from jsonb_array_elements(q->'options') o where o->>'id'=choice),(q->>'points')::integer) end;
$$;
revoke all on function quiz_private.tasting_question_points(jsonb,text) from public,anon,authenticated;

create or replace function quiz_private.score_tasting_v1(c jsonb,guesses jsonb) returns integer language plpgsql immutable set search_path='' as $$
declare sample jsonb; coffee jsonb; guess jsonb; seen text[]='{}'; score integer=0; field text; answer text;
begin
 if jsonb_typeof(guesses) is distinct from 'array' or jsonb_array_length(guesses)>jsonb_array_length(c->'samples') then raise exception 'Submit a valid sample form';end if;
 for guess in select value from jsonb_array_elements(guesses) loop
  if jsonb_typeof(guess) is distinct from 'object' or guess-array['sampleId','coffeeId','process','fermentation','origin','altitude']<>'{}'::jsonb then raise exception 'Only guesses may be submitted; keep personal notes on your device';end if;
  select v into sample from jsonb_array_elements(c->'samples') v where v->>'id'=guess->>'sampleId';
  if sample is null or sample->>'id'=any(seen) then raise exception 'Choose each available sample once';end if;seen=array_append(seen,sample->>'id');
  select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=sample->>'coffeeId';
  if c->>'mode'='match' then
   answer=coalesce(guess->>'coffeeId','');
   if answer<>'' and not exists(select 1 from jsonb_array_elements(c->'coffees') v where v->>'id'=answer) then raise exception 'Choose an available coffee';end if;
   if answer=coffee->>'id' then score=score+coalesce((coffee->>'matchPoints')::integer,(c->'points'->>'match')::integer);end if;
  else
   foreach field in array array['process','fermentation','origin','altitude'] loop
    answer=coalesce(guess->>field,'');if answer='' then continue;end if;
    if field='process' and answer not in ('washed','honey','natural') or field='fermentation' and answer not in ('traditional','advanced') or field='altitude' and answer not in ('higher','lower') then raise exception 'Choose a valid identification answer';end if;
    if field='origin' and c->'fields'->>'origin'='country' and answer !~ '^[0-9]{3}$' or field='origin' and c->'fields'->>'origin'='continent' and answer not in ('Africa','Asia','Europe','North America','South America','Oceania') then raise exception 'Choose a valid origin';end if;
    if (field in ('process','fermentation') and c->'fields'->>field='true' and answer=coffee->>field)
     or (field='origin' and c->'fields'->>'origin' in ('country','continent') and answer=coffee->>(c->'fields'->>'origin'))
     or (field='altitude' and c->'fields'->>'altitude'='true' and answer=case when (coffee->>'altitude')::integer >= (c->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end)
    then score=score+(c->'points'->>field)::integer;end if;
   end loop;
  end if;
 end loop;
 return score;
end;$$;

create or replace function quiz_private.score_tasting(c jsonb,guesses jsonb) returns integer language plpgsql immutable set search_path='' as $$
declare q jsonb;a jsonb;s jsonb;coffee jsonb;seen text[]='{}';score integer=0;response text;sample_guesses jsonb='[]';bonus integer=0;
begin
 if jsonb_typeof(guesses) is distinct from 'array' or jsonb_array_length(guesses)>jsonb_array_length(c->'samples')+1 then raise exception 'Submit a valid form';end if;
 for a in select value from jsonb_array_elements(guesses) loop
  if jsonb_typeof(a)<>'object' or a-array['sampleId','responses','process','fermentation','origin','altitude','coffeeId']<>'{}'::jsonb or a ? 'responses' and jsonb_typeof(a->'responses')<>'object' then raise exception 'Submit scored guesses only';end if;
  if a->>'sampleId'='event' then
   if 'event'=any(seen) or a-array['sampleId','responses']<>'{}'::jsonb or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'scope'='event' and v->>'enabled'='true') then raise exception 'Submit the event questions once';end if;
   seen=array_append(seen,'event');
   if exists(select 1 from jsonb_each(coalesce(a->'responses','{}')) x where jsonb_typeof(x.value)<>'string' or length(x.value#>>'{}')>1000 or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'id'=x.key and v->>'scope'='event' and v->>'enabled'='true')) then raise exception 'Choose available event questions';end if;
   for q in select value from jsonb_array_elements(c->'questions') loop
    if q->>'scope' is distinct from 'event' or q->>'enabled'<>'true' then continue;end if;
    response=coalesce(a->'responses'->>(q->>'id'),'');if response='' then continue;end if;
    if q->>'input'='text' then
     if q->>'marking'='automatic' and exists(select 1 from unnest(string_to_array(c->'eventAnswerKeys'->>(q->>'id'),E'\n')) accepted(value) where quiz_private.normalize_tasting_text(accepted.value)=quiz_private.normalize_tasting_text(response) and trim(accepted.value)<>'') then bonus=bonus+(q->>'points')::integer;end if;
    else
     if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=response) then raise exception 'Choose an available event answer';end if;
     if response=c->'eventAnswerKeys'->>(q->>'id') then bonus=bonus+quiz_private.tasting_question_points(q,response);end if;
    end if;
   end loop;
  else sample_guesses=sample_guesses||jsonb_build_array(a);end if;
 end loop;
 if not(c ? 'questions') or c->>'mode'='match' then return quiz_private.score_tasting_v1(c,sample_guesses)+bonus;end if;
 seen='{}';
 for a in select value from jsonb_array_elements(sample_guesses) loop
  if a-array['sampleId','responses','process','fermentation','origin','altitude']<>'{}'::jsonb then raise exception 'Submit scored guesses only';end if;
  select v into s from jsonb_array_elements(c->'samples') v where v->>'id'=a->>'sampleId';if s is null or s->>'id'=any(seen) then raise exception 'Choose each sample once';end if;seen=array_append(seen,s->>'id');
  if exists(select 1 from jsonb_each(coalesce(a->'responses','{}')) x join jsonb_array_elements(c->'questions') question_row(value) on question_row.value->>'id'=x.key where question_row.value->>'scope'='event') then raise exception 'Answer event questions in their own block';end if;
  if exists(select 1 from jsonb_each(coalesce(a->'responses','{}')) x where jsonb_typeof(x.value)<>'string' or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'id'=x.key)) then raise exception 'Choose available questions';end if;
  select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=s->>'coffeeId';
  for q in select value from jsonb_array_elements(c->'questions') loop
   if q->>'enabled'<>'true' or q->>'scope'='event' or q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;
   response=quiz_private.tasting_response(q,a);if response='' then continue;end if;
   if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=response) then raise exception 'Choose an available answer';end if;
   if response=quiz_private.tasting_expected(q,coffee,c) then score=score+quiz_private.tasting_question_points(q,response);end if;
  end loop;
 end loop;return score+bonus;
end;$$;

create or replace function quiz_private.tasting_coffee(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',c->>'id','name',c->>'name','roaster',c->>'roaster','origin',c->>'origin','process',c->>'process','fermentation',c->>'fermentation','varietal',c->>'varietal','notes',c->>'notes','color',c->>'color','originCode',c->>'originCode','processingDescription',c->>'processingDescription') || case when c ? 'matchPoints' then jsonb_build_object('matchPoints',c->'matchPoints') else '{}'::jsonb end;
$$;
