-- Stable question blocks, private text keys, fixed-stage paging.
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
   elsif o->>'key'='cardLayout' then
    if o->>'value' not in ('fit','paged') then raise exception 'Choose fit or paged cards';end if;
   elsif o->>'key'='cardsPerPage' then
    if jsonb_typeof(o->'value')<>'number' or o->>'value' not in ('4','6','9') then raise exception 'Choose 4, 6 or 9 cards';end if;
   elsif o->>'key' not in ('showJoin','showProgress','showCoffees','showFavourites','showStandings') or jsonb_typeof(o->'value')<>'boolean' then raise exception 'Choose valid presentation settings';end if;
  end loop;
 end if;
end;$$;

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

