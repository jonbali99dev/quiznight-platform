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
