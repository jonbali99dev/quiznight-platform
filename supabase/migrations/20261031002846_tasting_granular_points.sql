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
