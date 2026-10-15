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

create function quiz_private.api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid(); ishost boolean=quiz_private.is_host(); s quiz_private.sessions; d quiz_private.decks;
 e quiz_private.entries; a quiz_private.attempts; response_record quiz_private.responses; slide jsonb; current_slide jsonb; result jsonb; ids jsonb;
 submitted jsonb; points integer=0; elapsed integer; i integer; n integer; allocation_value numeric; total numeric=0; phase text;
 arrival timestamptz=clock_timestamp(); sid uuid; existing jsonb; nextindex integer; deckinput jsonb; score_rows jsonb;
 expected integer; answered integer; completed_at timestamptz; closing_at timestamptz; transition_at timestamptz; closing_reason text;
begin
 if uid is null then raise exception 'Join or sign in before continuing' using errcode='42501';end if;
 if payload is null then payload='{}';end if;

 if action='library' then
  if not ishost then raise exception 'Your account does not have host access' using errcode='42501';end if;
  return jsonb_build_object('decks',coalesce((select jsonb_agg(to_jsonb(q) order by q.updated_at desc) from (select id,title,slides,settings,updated_at,revision from quiz_private.decks where owner_id=uid and not archived) q),'[]'),
   'sessions',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select id,title,code,mode,status,created_at from quiz_private.sessions where owner_id=uid) q),'[]'));
 elsif action='save_deck' then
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
  if not found then raise exception 'Recovery link is invalid or expired';end if;
  select * into e from quiz_private.entries where session_id=s.id and recovery_token=(payload->>'token')::uuid and recovery_expires_at>clock_timestamp() for update;
  if not found then raise exception 'Recovery link is invalid or expired';end if;
  if exists(select 1 from quiz_private.entries other where other.session_id=s.id and other.user_id=uid and other.id<>e.id) then raise exception 'This device already belongs to another team. Use a different browser profile.';end if;
  update quiz_private.entries set user_id=uid,recovery_token=null,recovery_expires_at=null where id=e.id;
  perform quiz_private.notify(s.id);
  return jsonb_build_object('id',s.id);
 elsif action='join' then
  select * into s from quiz_private.sessions where code=upper(trim(payload->>'code')) for share;
  if not found then raise exception 'That event code was not found';end if;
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
 if not found then raise exception 'Event not found';end if;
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
 select exists(select 1 from quiz_private.sessions s where 'quiz:'||s.id::text=topic and
  ((s.owner_id=auth.uid() and quiz_private.is_host()) or exists(select 1 from quiz_private.entries e where e.session_id=s.id and e.user_id=auth.uid()) or exists(select 1 from quiz_private.viewers v where v.session_id=s.id and v.user_id=auth.uid())));
$$;
revoke execute on function quiz_private.can_watch(text) from public,anon;
grant execute on function quiz_private.can_watch(text) to authenticated;
create policy quiz_receive on realtime.messages for select to authenticated using (quiz_private.can_watch(realtime.topic()));

create function quiz_private.can_read_media(path text) returns boolean language sql stable security definer set search_path='' as $$
 select (quiz_private.is_host() and split_part(path,'/',1)=auth.uid()::text) or exists(
 select 1 from quiz_private.sessions s where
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
 select exists(select 1 from quiz_private.entries e join quiz_private.sessions s on s.id=e.session_id where e.user_id=auth.uid() and s.status<>'finished' and split_part(path,'/',1)=s.id::text and split_part(path,'/',2)=e.id::text and array_length(string_to_array(path,'/'),1)=3 and
 (split_part(path,'/',3)='avatar.webp' or exists(select 1 from quiz_private.round_runs r where r.session_id=s.id and split_part(path,'/',3)=r.round_id||'.webp' and r.kind='pour' and r.stage='submissions' and r.closed_at is null and clock_timestamp()<r.deadline and e.id=any(r.eligible_entries) and not exists(select 1 from quiz_private.round_entries re where re.run_id=r.id and re.entry_id=e.id))));
$$;
create function quiz_private.can_read_team_media(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from quiz_private.sessions s where s.id::text=split_part(path,'/',1) and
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
