-- Additive event theme metadata; existing events retain their current appearance.
-- No table, scoring, policy or subscription changes.

create or replace function quiz_private.validate_appearance(value jsonb) returns void language plpgsql set search_path='' as $$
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

create or replace function quiz_private.validate_tasting(c jsonb) returns void language plpgsql set search_path='' as $$
declare q jsonb;o jsonb;coffee jsonb;s jsonb;ids text[]='{}';options text[];
begin
 if c ? 'eventTheme' and (jsonb_typeof(c->'eventTheme') is distinct from 'string' or c->>'eventTheme' !~ '^[a-z][a-z0-9-]{0,47}$') then raise exception 'Choose a valid event theme';end if;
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

create or replace function quiz_private.tasting_public_config(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select quiz_private.tasting_public_config_v1(c)||jsonb_strip_nulls(jsonb_build_object('eventTheme',c->'eventTheme','questions',c->'questions','ratings',c->'ratings','choiceDetails',c->'choiceDetails','presentation',c->'presentation'))||jsonb_build_object('samples',(select jsonb_agg(jsonb_build_object('id',s->>'id','label',s->>'label','altitudeThreshold',coalesce(coffee->'altitudeThreshold',c->'fields'->'altitudeThreshold')) order by n) from jsonb_array_elements(c->'samples') with ordinality a(s,n) join jsonb_array_elements(c->'coffees') b(coffee) on coffee->>'id'=s->>'coffeeId'));
$$;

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
 insert into quiz_private.event_reports(owner_id,source_type,source_id,snapshot,show_names) values(uid,kind,eid,jsonb_build_object('title',title,'type',kind,'eventTheme',case when kind='tasting' then ev.config->>'eventTheme' else s.deck->'settings'->>'eventTheme' end,'publishedAt',clock_timestamp(),'standings',rows,'summary',summary),names)
 on conflict(source_type,source_id) do update set snapshot=excluded.snapshot,show_names=excluded.show_names returning * into report;
 return jsonb_build_object('token',report.token);
end;$$;
