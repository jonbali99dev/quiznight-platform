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
create or replace function quiz_private.tasting_coffee(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',c->>'id','name',c->>'name','roaster',c->>'roaster','origin',c->>'origin','process',c->>'process','fermentation',c->>'fermentation','varietal',c->>'varietal','notes',c->>'notes','color',c->>'color','originCode',c->>'originCode');
$$;
create or replace function quiz_private.tasting_public_config(c jsonb) returns jsonb language sql immutable set search_path='' as $$
 select quiz_private.tasting_public_config_v1(c)||jsonb_strip_nulls(jsonb_build_object('questions',c->'questions','ratings',c->'ratings','choiceDetails',c->'choiceDetails','presentation',c->'presentation'))||jsonb_build_object('samples',(select jsonb_agg(jsonb_build_object('id',s->>'id','label',s->>'label','altitudeThreshold',coalesce(coffee->'altitudeThreshold',c->'fields'->'altitudeThreshold')) order by n) from jsonb_array_elements(c->'samples') with ordinality a(s,n) join jsonb_array_elements(c->'coffees') b(coffee) on coffee->>'id'=s->>'coffeeId'));
$$;
create or replace function quiz_private.score_tasting(c jsonb,guesses jsonb) returns integer language plpgsql immutable set search_path='' as $$
declare q jsonb;a jsonb;s jsonb;coffee jsonb;seen text[]='{}';score integer=0;response text;
begin
 if not(c ? 'questions') or c->>'mode'='match' then return quiz_private.score_tasting_v1(c,guesses);end if;
 if jsonb_typeof(guesses) is distinct from 'array' or jsonb_array_length(guesses)>jsonb_array_length(c->'samples') then raise exception 'Submit a valid form';end if;
 for a in select value from jsonb_array_elements(guesses) loop
  if jsonb_typeof(a)<>'object' or a-array['sampleId','responses','process','fermentation','origin','altitude']<>'{}'::jsonb or a ? 'responses' and jsonb_typeof(a->'responses')<>'object' then raise exception 'Submit scored guesses only';end if;
  select v into s from jsonb_array_elements(c->'samples') v where v->>'id'=a->>'sampleId';if s is null or s->>'id'=any(seen) then raise exception 'Choose each sample once';end if;seen=array_append(seen,s->>'id');
  if exists(select 1 from jsonb_each(coalesce(a->'responses','{}')) x where jsonb_typeof(x.value)<>'string' or not exists(select 1 from jsonb_array_elements(c->'questions') v where v->>'id'=x.key)) then raise exception 'Choose available questions';end if;
  select v into coffee from jsonb_array_elements(c->'coffees') v where v->>'id'=s->>'coffeeId';
  for q in select value from jsonb_array_elements(c->'questions') loop
   if q->>'enabled'<>'true' or q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;
   response=quiz_private.tasting_response(q,a);if response='' then continue;end if;
   if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=response) then raise exception 'Choose an available answer';end if;
   if response=quiz_private.tasting_expected(q,coffee,c) then score=score+(q->>'points')::integer;end if;
  end loop;
 end loop;return score;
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
   elsif cfg ? 'questions' then all_correct=exists(select 1 from jsonb_array_elements(cfg->'questions') v where v->>'enabled'='true' and (not(v ? 'sampleIds') or v->'sampleIds' ? (s->>'id')));for q in select value from jsonb_array_elements(cfg->'questions') loop
    if q->>'enabled'='true' and (not(q ? 'sampleIds') or q->'sampleIds' ? (s->>'id')) and quiz_private.tasting_response(q,a) is distinct from quiz_private.tasting_expected(q,c,cfg) then all_correct=false;end if;
   end loop;
   else all_correct=a is not null and (cfg->'fields'->>'process'<>'true' or a->>'process'=c->>'process') and (cfg->'fields'->>'fermentation'<>'true' or a->>'fermentation'=c->>'fermentation') and (cfg->'fields'->>'origin'='none' or a->>'origin'=c->>(cfg->'fields'->>'origin')) and (cfg->'fields'->>'altitude'<>'true' or a->>'altitude'=(case when (c->>'altitude')::integer>=(cfg->'fields'->>'altitudeThreshold')::integer then 'higher' else 'lower' end));
   end if;
   if all_correct then correct=correct+1;end if;
  end loop;
  if cfg ? 'questions' and cfg->>'mode'='identify' then for q in select value from jsonb_array_elements(cfg->'questions') loop
   if q->>'enabled'<>'true' or q ? 'sampleIds' and not(q->'sampleIds' ? (s->>'id')) then continue;end if;n=0;
   for en in select * from quiz_private.tasting_entries x where x.event_id=eid and x.submitted_at is not null loop
    select v into a from jsonb_array_elements(en.answers) v where v->>'sampleId'=s->>'id';if quiz_private.tasting_response(q,a)=quiz_private.tasting_expected(q,c,cfg) then n=n+1;end if;
   end loop;attrs=attrs||jsonb_build_array(jsonb_build_object('label',q->>'label','correct',n,'total',total,'answer',(select o->>'label' from jsonb_array_elements(q->'options') o where o->>'id'=quiz_private.tasting_expected(q,c,cfg))));
  end loop;end if;
  rows=rows||jsonb_build_array(jsonb_build_object('id',s->>'id','label',s->>'label','coffee',quiz_private.tasting_coffee(c),'correct',correct,'total',total,'attributes',attrs,'positive',positive,'negative',negative,'net',positive-negative));
 end loop;return jsonb_build_object('submitted',total,'ratings',coalesce(cfg->'ratings','false'::jsonb),'samples',rows);
end;$$;
create or replace function quiz_private.tasting_api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare ev quiz_private.tasting_events;en quiz_private.tasting_entries;r jsonb;uid uuid=auth.uid();v record;pos integer=0;neg integer=0;amount integer;
begin
 if uid is null then raise exception 'Join or sign in first' using errcode='42501';end if;
 if action in ('tasting_rate','tasting_present') then
  select * into ev from quiz_private.tasting_events t where t.id=(payload->>'id')::uuid for update;
  if not found then raise exception 'Tasting not found';end if;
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
 if action='tasting_state' then
  select * into ev from quiz_private.tasting_events t where t.id=(r->>'id')::uuid;
  r=r||jsonb_build_object('presentationSection',ev.presentation_section);
  if r ? 'entry' then select * into en from quiz_private.tasting_entries x where x.id=(r->'entry'->>'id')::uuid;r=r||jsonb_build_object('myRatings',en.ratings,'ratedAt',en.rated_at);end if;
  if r->>'owner'='true' or r->>'status'='revealed' then r=r||jsonb_build_object('summary',quiz_private.tasting_summary(ev.id));end if;
  if r->>'owner'='true' then r=r||jsonb_build_object('shareToken',(select t.token from quiz_private.event_reports t where t.source_type='tasting' and t.source_id=ev.id),'shareNames',coalesce((select t.show_names from quiz_private.event_reports t where t.source_type='tasting' and t.source_id=ev.id),false));end if;
 end if;return r;
end;$$;
create function quiz_private.event_share(payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid();eid uuid=(payload->>'id')::uuid;kind text=payload->>'type';ev quiz_private.tasting_events;s quiz_private.sessions;title text;standings jsonb;summary jsonb;rows jsonb;report quiz_private.event_reports;names boolean=coalesce((payload->>'showNames')::boolean,false);
begin
 if uid is null or not quiz_private.is_host() then raise exception 'Organiser only' using errcode='42501';end if;
 if kind='tasting' then select * into ev from quiz_private.tasting_events t where t.id=eid for update;
  if ev.owner_id is distinct from uid then raise exception 'Own event required' using errcode='42501';end if;
  if ev.status<>'revealed' then raise exception 'Publish results first';end if;title=ev.title;standings=quiz_private.tasting_standings(eid);summary=quiz_private.tasting_summary(eid);
 elsif kind='quiz' then select * into s from quiz_private.sessions t where t.id=eid for update;
  if s.owner_id is distinct from uid then raise exception 'Own event required' using errcode='42501';end if;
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
create function quiz_private.shared_event_results(token uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;begin select r.snapshot into result from quiz_private.event_reports r where r.token=shared_event_results.token;if result is null then raise exception 'Results link is unavailable';end if;return result;end;$$;
grant usage on schema quiz_private to anon;
revoke execute on function quiz_private.tasting_expected(jsonb,jsonb,jsonb),quiz_private.tasting_response(jsonb,jsonb),quiz_private.validate_tasting(jsonb),quiz_private.score_tasting(jsonb,jsonb),quiz_private.tasting_public_config(jsonb),quiz_private.tasting_summary(uuid),quiz_private.tasting_api(text,jsonb),quiz_private.event_share(jsonb),quiz_private.shared_event_results(uuid) from public,anon,authenticated;
grant execute on function quiz_private.shared_event_results(uuid) to anon,authenticated;
create function public.event_results(token uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select quiz_private.shared_event_results(token);$$;
revoke execute on function public.event_results(uuid) from public;
grant execute on function public.event_results(uuid) to anon,authenticated;

create or replace function quiz_private.api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid(); ishost boolean=quiz_private.is_host(); s quiz_private.sessions; d quiz_private.decks;
 e quiz_private.entries; a quiz_private.attempts; response_record quiz_private.responses; slide jsonb; current_slide jsonb; result jsonb; ids jsonb;
 submitted jsonb; points integer=0; elapsed integer; i integer; n integer; allocation_value numeric; total numeric=0; phase text;
 arrival timestamptz=clock_timestamp(); sid uuid; existing jsonb; nextindex integer; deckinput jsonb; score_rows jsonb;
 expected integer; answered integer; completed_at timestamptz; closing_at timestamptz; transition_at timestamptz; closing_reason text;
begin
 if uid is null then raise exception 'Join or sign in before continuing' using errcode='42501';end if;
 if payload is null then payload='{}';end if;
 if action='share_results' then return quiz_private.event_share(payload);end if;
 if action like 'tasting_%' then return quiz_private.tasting_api(action,payload);end if;

 if action='library' then
  if not ishost then raise exception 'Your account does not have host access' using errcode='42501';end if;
  return jsonb_build_object('decks',coalesce((select jsonb_agg(to_jsonb(q) order by q.updated_at desc) from (select id,title,slides,settings,updated_at,revision from quiz_private.decks where owner_id=uid and not archived) q),'[]'),
   'sessions',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select id,title,code,mode,status,created_at from quiz_private.sessions where owner_id=uid) q),'[]'),
   'tastings',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select t.id,t.title,t.code,t.config->>'mode' as mode,quiz_private.tasting_status(t) as status,t.created_at from quiz_private.tasting_events t where t.owner_id=uid) q),'[]'));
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
