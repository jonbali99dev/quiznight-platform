-- Validate host and sponsor logos.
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

-- Return compact theme and coffee previews in the owner library.
create or replace function quiz_private.event_management(action text,payload jsonb) returns jsonb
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
