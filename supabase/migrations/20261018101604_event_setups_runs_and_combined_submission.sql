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
   'tastings',coalesce((select jsonb_agg(to_jsonb(q) order by q.updated_at desc) from (select t.id,t.title,t.config->>'mode' as mode,t.created_at,t.updated_at,t.revision from quiz_private.tasting_setups t where t.owner_id=uid and not t.archived) q),'[]'),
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


create or replace function quiz_private.tasting_api_v1(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
   update quiz_private.tasting_events set presentation_section=payload->>'section',revision=revision+1 where id=ev.id;return '{"ok":true}';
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
  r=r||jsonb_build_object('presentationSection',ev.presentation_section);
  if r ? 'entry' then select * into en from quiz_private.tasting_entries x where x.id=(r->'entry'->>'id')::uuid;r=r||jsonb_build_object('myRatings',en.ratings,'ratedAt',en.rated_at);end if;
  if r->>'owner'='true' or r->>'status'='revealed' then r=r||jsonb_build_object('summary',quiz_private.tasting_summary(ev.id));end if;
  if r->>'owner'='true' then r=r||jsonb_build_object('setupId',(select t.id from quiz_private.tasting_setups t where t.id=ev.setup_id and not t.archived),'shareToken',(select t.token from quiz_private.event_reports t where t.source_type='tasting' and t.source_id=ev.id),'shareNames',coalesce((select t.show_names from quiz_private.event_reports t where t.source_type='tasting' and t.source_id=ev.id),false));end if;
 end if;return r;
end;$$;

create or replace function quiz_private.event_share(payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
 insert into quiz_private.event_reports(owner_id,source_type,source_id,snapshot,show_names) values(uid,kind,eid,jsonb_build_object('title',title,'type',kind,'publishedAt',clock_timestamp(),'standings',rows,'summary',summary),names)
 on conflict(source_type,source_id) do update set snapshot=excluded.snapshot,show_names=excluded.show_names returning * into report;
 return jsonb_build_object('token',report.token);
end;$$;

create or replace function quiz_private.tasting_coffee(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',c->>'id','name',c->>'name','roaster',c->>'roaster','origin',c->>'origin','process',c->>'process','fermentation',c->>'fermentation','varietal',c->>'varietal','notes',c->>'notes','color',c->>'color','originCode',c->>'originCode','processingDescription',c->>'processingDescription');
$$;

create or replace function quiz_private.validate_tasting(c jsonb) returns void language plpgsql set search_path='' as $$
declare q jsonb;o jsonb;coffee jsonb;s jsonb;ids text[]='{}';options text[];
begin
 if exists(select 1 from jsonb_array_elements(c->'coffees') v where v ? 'processingDescription' and (jsonb_typeof(v->'processingDescription')<>'string' or length(v->>'processingDescription')>400)) then raise exception 'Use a processing description of up to 400 characters';end if;
 perform quiz_private.validate_tasting_v1(case when c ? 'questions' then jsonb_set(c,'{fields,process}','true') else c end);
 if c ? 'ratings' and jsonb_typeof(c->'ratings')<>'boolean' then raise exception 'Choose whether ratings are enabled';end if;
 if c ? 'questions' then
  if jsonb_typeof(c->'questions')<>'array' or jsonb_array_length(c->'questions')>20 then raise exception 'Use up to 20 questions';end if;
  if c->>'mode'='identify' and not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'enabled'='true') then raise exception 'Enable at least one question';end if;
  for q in select value from jsonb_array_elements(c->'questions') loop
   if q-array['id','kind','label','enabled','points','input','options','sampleIds']<>'{}'::jsonb or length(coalesce(q->>'id','')) not between 1 and 80 or q->>'id'=any(ids) or length(trim(coalesce(q->>'label',''))) not between 1 and 160 or coalesce(q->>'kind','') not in ('process','fermentation','country','continent','altitude','decaf','custom') or jsonb_typeof(q->'enabled') is distinct from 'boolean' or coalesce(q->>'input','') not in ('select','buttons') or coalesce(q->>'points','') !~ '^[0-9]+$' or (q->>'points')::integer not between 0 and 1000 then raise exception 'Choose valid question rows and points';end if;
   ids=array_append(ids,q->>'id');options='{}';
   if jsonb_typeof(q->'options') is distinct from 'array' or jsonb_array_length(q->'options') not between 2 and 60 then raise exception 'Choose 2 to 60 options';end if;
   for o in select value from jsonb_array_elements(q->'options') loop
    if o-array['id','label']<>'{}'::jsonb or length(coalesce(o->>'id','')) not between 1 and 80 or o->>'id'=any(options) or length(trim(coalesce(o->>'label',''))) not between 1 and 120 then raise exception 'Use distinct option IDs and labels';end if;options=array_append(options,o->>'id');
   end loop;
   if q ? 'sampleIds' then
    if jsonb_typeof(q->'sampleIds')<>'array' or jsonb_array_length(q->'sampleIds')>30 then raise exception 'Choose available samples';end if;
    for o in select value from jsonb_array_elements(q->'sampleIds') loop
     if not exists(select 1 from jsonb_array_elements(c->'samples') v where v->'id'=o) then raise exception 'Choose available samples';end if;
    end loop;
   end if;
   if q->>'enabled'='true' then for s in select value from jsonb_array_elements(c->'samples') loop
    if q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;
    select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=s->>'coffeeId';
    if not(quiz_private.tasting_expected(q,coffee,c)=any(options)) then raise exception 'Correct answer for % must be in the available choices',q->>'label';end if;
   end loop;end if;
  end loop;
 end if;
 for coffee in select value from jsonb_array_elements(c->'coffees') loop
  if coffee ? 'color' and coffee->>'color' !~ '^#[0-9A-Fa-f]{6}$' or length(coalesce(coffee->>'originCode',''))>12 or coffee ? 'decaf' and jsonb_typeof(coffee->'decaf')<>'boolean' then raise exception 'Choose a valid coffee colour and details';end if;
  if coffee ? 'altitudeThreshold' and (coalesce(coffee->>'altitudeThreshold','') !~ '^[0-9]+$' or (coffee->>'altitudeThreshold')::integer not between 0 and 6000) then raise exception 'Choose a threshold from 0 to 6000 metres';end if;
 end loop;
 if c ? 'choiceDetails' and (jsonb_typeof(c->'choiceDetails')<>'object' or exists(select 1 from jsonb_each(c->'choiceDetails') x where x.key not in ('roaster','name','origin','process') or jsonb_typeof(x.value)<>'boolean')) then raise exception 'Choose valid dropdown details';end if;
 if c ? 'presentation' and (jsonb_typeof(c->'presentation')<>'object' or length(coalesce(c->'presentation'->>'intro',''))>2000 or exists(select 1 from jsonb_each(c->'presentation') x where x.key<>'intro' and (x.key not in ('showJoin','showProgress','showCoffees','showFavourites','showStandings') or jsonb_typeof(x.value)<>'boolean'))) then raise exception 'Choose valid presentation settings';end if;
end;$$;

create or replace function quiz_private.api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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

create or replace function quiz_private.can_watch(topic text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from quiz_private.sessions s where not s.archived and 'quiz:'||s.id::text=topic and
  ((s.owner_id=auth.uid() and quiz_private.is_host()) or exists(select 1 from quiz_private.entries e where e.session_id=s.id and e.user_id=auth.uid()) or exists(select 1 from quiz_private.viewers v where v.session_id=s.id and v.user_id=auth.uid())));
$$;

create or replace function quiz_private.can_read_media(path text) returns boolean language sql stable security definer set search_path='' as $$
 select (quiz_private.is_host() and split_part(path,'/',1)=auth.uid()::text) or exists(
 select 1 from quiz_private.sessions s where not s.archived and
 (exists(select 1 from quiz_private.entries e where e.session_id=s.id and e.user_id=auth.uid()) or exists(select 1 from quiz_private.viewers v where v.session_id=s.id and v.user_id=auth.uid()))
 and (exists(select 1 from jsonb_array_elements(coalesce(s.deck->'settings'->'logos','[]')) logo where logo->>'image'='media:'||path) or s.deck->'settings'->>'backgroundImage'='media:'||path or s.deck->'slides'->s.slide_index->>'backgroundImage'='media:'||path or s.deck->'slides'->s.slide_index->>'image'='media:'||path or exists(select 1 from quiz_private.attempts a, jsonb_array_elements(s.deck->'slides') slide where a.id=s.attempt_id and a.slide_ids ? (slide->>'id') and (slide->>'image'='media:'||path or slide->>'backgroundImage'='media:'||path))));
$$;

create or replace function quiz_private.can_write_team_media(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from quiz_private.entries e join quiz_private.sessions s on s.id=e.session_id where not s.archived and e.user_id=auth.uid() and s.status<>'finished' and split_part(path,'/',1)=s.id::text and split_part(path,'/',2)=e.id::text and array_length(string_to_array(path,'/'),1)=3 and
 (split_part(path,'/',3)='avatar.webp' or exists(select 1 from quiz_private.round_runs r where r.session_id=s.id and split_part(path,'/',3)=r.round_id||'.webp' and r.kind='pour' and r.stage='submissions' and r.closed_at is null and clock_timestamp()<r.deadline and e.id=any(r.eligible_entries) and not exists(select 1 from quiz_private.round_entries re where re.run_id=r.id and re.entry_id=e.id))));
$$;

create or replace function quiz_private.can_read_team_media(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from quiz_private.sessions s where not s.archived and s.id::text=split_part(path,'/',1) and
 ((s.owner_id=auth.uid() and quiz_private.is_host()) or exists(select 1 from quiz_private.entries e where e.session_id=s.id and e.user_id=auth.uid()) or exists(select 1 from quiz_private.viewers v where v.session_id=s.id and v.user_id=auth.uid())) and
 (exists(select 1 from quiz_private.entries en where en.session_id=s.id and en.avatar='team-media:'||path) or exists(select 1 from quiz_private.entries en where en.session_id=s.id and en.user_id=auth.uid() and en.id::text=split_part(path,'/',2)) or exists(select 1 from quiz_private.round_entries re join quiz_private.round_runs r on r.id=re.run_id where r.session_id=s.id and re.photo='team-media:'||path and ((s.owner_id=auth.uid() and quiz_private.is_host()) or (s.deck->'slides'->s.slide_index->>'roundId'=r.round_id and s.deck->'slides'->s.slide_index->>'kind' in ('pour-vote','pour-results'))))));
$$;
