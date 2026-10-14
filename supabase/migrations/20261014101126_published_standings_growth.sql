-- Keep the prior published totals alongside the new snapshot, without changing scores.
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

create or replace function quiz_private.api(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid=auth.uid(); ishost boolean=quiz_private.is_host(); s quiz_private.sessions; d quiz_private.decks;
 e quiz_private.entries; a quiz_private.attempts; response_record quiz_private.responses; slide jsonb; current_slide jsonb; result jsonb; ids jsonb;
 submitted jsonb; points integer=0; elapsed integer; i integer; n integer; allocation_value numeric; total numeric=0; phase text;
 arrival timestamptz=clock_timestamp(); sid uuid; existing jsonb; nextindex integer; deckinput jsonb; score_rows jsonb;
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
    insert into quiz_private.sessions(owner_id,title,code,mode,deck) values(uid,trim(payload->>'title'),upper(substr(replace(gen_random_uuid()::text,'-',''),1,6)),payload->>'mode',jsonb_build_object('title',d.title,'slides',d.slides,'settings',d.settings)) returning * into s;exit;
   exception when unique_violation then null;end;
  end loop;
  return jsonb_build_object('id',s.id,'code',s.code);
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
  begin insert into quiz_private.entries(session_id,user_id,name,players) values(s.id,uid,trim(payload->>'name'),payload->'players') returning * into e;
  exception when unique_violation then raise exception 'That name is already taken. Choose another.';end;
  perform quiz_private.notify(s.id);return jsonb_build_object('id',s.id,'entry',e.id);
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

 if action='host_action' then
  if s.status='finished' then raise exception 'This event is finished';end if;
  case payload->>'command'
  when 'registration' then update quiz_private.sessions set registration_open=(payload->>'open')::boolean where id=s.id;
  when 'begin' then
   if phase in ('answering','countdown','revealing') then raise exception 'A question or reveal is already running';end if;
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
   insert into quiz_private.attempts(session_id,slide_ids,opened_at,deadline,whole_round) values(s.id,ids,arrival,arrival+make_interval(secs=>(current_slide->>'duration')::integer),current_slide->>'delivery'='round' and current_slide->>'kind' in ('question','map')) returning * into a;
   update quiz_private.sessions set attempt_id=a.id,phase='answering',reveal_at=null,status='live' where id=s.id;
  when 'close' then
   if phase in ('revealing','revealed') then raise exception 'Results are already being revealed';end if;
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
   if phase in ('answering','countdown','revealing') then raise exception 'Wait for the reveal or close/cancel the question before moving on';end if;
   nextindex=(payload->>'index')::integer;
   if nextindex is null or nextindex<0 or nextindex>=jsonb_array_length(s.deck->'slides') then raise exception 'Slide is outside this deck';end if;
   select * into a from quiz_private.attempts p where p.session_id=s.id and not p.voided and p.slide_ids ? (s.deck->'slides'->nextindex->>'id') order by opened_at desc limit 1;
   update quiz_private.sessions set slide_index=nextindex,phase=case when a.id is null then 'ready' else 'closed' end,reveal_at=null,attempt_id=a.id,status='live' where id=s.id;
  when 'finish' then
   if phase in ('answering','countdown','revealing') then raise exception 'Wait for the reveal or close the current question before finishing';end if;
   update quiz_private.sessions set status='finished',registration_open=false,phase='revealed',reveal_at=clock_timestamp(),leaderboard=quiz_private.published_standings(s.id,s.leaderboard) where id=s.id;
  else raise exception 'Unsupported host command';end case;
  perform quiz_private.notify(s.id);return jsonb_build_object('ok',true);
 elsif action='adjust' then
  if (payload->>'points')::integer not between -100000 and 100000 or length(trim(coalesce(payload->>'reason',''))) not between 1 and 300 then raise exception 'Enter an adjustment and a reason';end if;
  if not exists(select 1 from quiz_private.entries where id=(payload->>'entryId')::uuid and session_id=s.id) then raise exception 'Competitor not found';end if;
  insert into quiz_private.adjustments(entry_id,points,reason,owner_id) values((payload->>'entryId')::uuid,(payload->>'points')::integer,trim(payload->>'reason'),uid);
  perform quiz_private.notify(s.id);return '{}'::jsonb;
 elsif action='answer' then
  if e.id is null then raise exception 'Join this event before answering' using errcode='42501';end if;
  if a.id is null or a.id is distinct from (payload->>'attempt')::uuid or a.voided then raise exception 'This question is no longer accepting answers';end if;
  perform 1 from quiz_private.entries where id=e.id for update;
  select * into response_record from quiz_private.responses where attempt_id=a.id and entry_id=e.id and slide_id=payload->>'slideId';
  if found then return jsonb_build_object('accepted',true,'duplicate',true);end if;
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
  perform quiz_private.notify(s.id);return jsonb_build_object('accepted',true);
 elsif action='export' then
  return jsonb_build_object('standings',quiz_private.standings(s.id),'entries',coalesce((select jsonb_agg(to_jsonb(x)) from (select id,name,players from quiz_private.entries where session_id=s.id) x),'[]'),
   'responses',coalesce((select jsonb_agg(to_jsonb(x)) from (select r.*,en.name,at.voided from quiz_private.responses r join quiz_private.entries en on en.id=r.entry_id join quiz_private.attempts at on at.id=r.attempt_id where en.session_id=s.id) x),'[]'),
   'adjustments',coalesce((select jsonb_agg(to_jsonb(x)) from (select ad.*,en.name from quiz_private.adjustments ad join quiz_private.entries en on en.id=ad.entry_id where en.session_id=s.id) x),'[]'));
 elsif action='state' then
  if payload->>'token' is not null then
   if payload->>'token'<>s.display_token::text then raise exception 'Invalid display link' using errcode='42501';end if;
   insert into quiz_private.viewers(session_id,user_id) values(s.id,uid) on conflict do nothing;
  elsif not (ishost and s.owner_id=uid) and e.id is null then raise exception 'Join this event first' using errcode='42501';end if;
  ids=coalesce(a.slide_ids,'[]');
  result=jsonb_build_object('id',s.id,'title',s.title,'code',s.code,'mode',s.mode,'status',s.status,'phase',phase,'index',s.slide_index,
   'settings',coalesce(s.deck->'settings','{}'),'slide',quiz_private.visible_slide(current_slide,phase),'slideCount',jsonb_array_length(s.deck->'slides'),
   'serverTime',clock_timestamp(),'openedAt',a.opened_at,'deadline',a.deadline,'revealAt',s.reveal_at,'attempt',a.id,'registrationOpen',s.registration_open,
   'standings',case when ishost and s.owner_id=uid then quiz_private.standings(s.id) else s.leaderboard end,
   'entryCount',(select count(*) from quiz_private.entries where session_id=s.id),
   'answeredCount',(select count(*) from (select entry_id from quiz_private.responses where attempt_id=a.id group by entry_id having count(*)=jsonb_array_length(a.slide_ids)) complete),
   'roundSlides',case when a.whole_round then (select coalesce(jsonb_agg(quiz_private.visible_slide(x,phase)),'[]') from jsonb_array_elements(s.deck->'slides') x where ids ? (x->>'id')) else '[]'::jsonb end,
   'myAnswers',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'slide_id',r.slide_id,'answer',r.answer,'points',case when phase='revealed' then r.points else null end)) from quiz_private.responses r where r.entry_id=e.id and r.attempt_id=a.id),'[]'));
  if e.id is not null then result=result||jsonb_build_object('entry',jsonb_build_object('id',e.id,'name',e.name));end if;
  if phase in ('revealing','revealed') or current_slide->>'kind'='preference' then
   score_rows=(select coalesce(jsonb_agg(jsonb_build_object('option',o,'total',coalesce((select sum(case when jsonb_typeof(r.answer)='array' then (r.answer->>o)::integer else case when r.answer::text::integer=o then 1 else 0 end end) from quiz_private.responses r where r.attempt_id=a.id and r.slide_id=current_slide->>'id'),0))),'[]') from generate_series(0,jsonb_array_length(current_slide->'options')-1) o);
   result=result||jsonb_build_object('results',score_rows);
  end if;
  if ishost and s.owner_id=uid then result=result||jsonb_build_object('publishedStandings',s.leaderboard,'slides',s.deck->'slides','displayToken',s.display_token,
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'players',players)) from quiz_private.entries where session_id=s.id),'[]'),
   'responses',coalesce((select jsonb_agg(to_jsonb(x)) from (select r.id,r.entry_id,r.slide_id,r.answer,r.points,r.elapsed_ms,en.name from quiz_private.responses r join quiz_private.entries en on en.id=r.entry_id where r.attempt_id=a.id) x),'[]'));
  end if;
  return result;
 end if;
 raise exception 'Unsupported action';
end;$$;
notify pgrst,'reload schema';
