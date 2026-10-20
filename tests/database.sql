-- Runs against the deployed engine; every fixture is rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values('00000000-0000-4000-8000-000000000001','quiz-test-host@example.invalid',now(),false);
insert into quiz_private.host_emails values('quiz-test-host@example.invalid');
insert into auth.users(id,is_anonymous)
select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,true from generate_series(2,52) i;
set local role authenticated;
do $$
declare hostid text='00000000-0000-4000-8000-000000000001';
 playerid text='00000000-0000-4000-8000-000000000002';
 q3id text='00000000-0000-4000-8000-000000000105';
 qid text='00000000-0000-4000-8000-000000000101';
 q2id text='00000000-0000-4000-8000-000000000102';
 pid text='00000000-0000-4000-8000-000000000103';
 bid text='00000000-0000-4000-8000-000000000104';
 did text='00000000-0000-4000-8000-000000000100';
 slides jsonb; q jsonb; saved jsonb; created jsonb; sid text; code text; aid text; state jsonb; result jsonb; failed boolean; i integer; original bigint; existing jsonb;
 published jsonb; teamid text; firstscore bigint; firstcolor integer; firsttime jsonb;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 q=jsonb_build_object('id',qid,'kind','question','title','Which answer?','body','','notes','SECRET HOST NOTE','image','media:'||hostid||'/current.png','segment','Round 1','options',jsonb_build_array('Correct','Incorrect'),'correct',jsonb_build_array(0),'duration',30,'scoring','speed','delivery','single','theme','cream','preferenceMode','single');
 slides=jsonb_build_array(q,q||jsonb_build_object('id',q2id,'delivery','round','image','media:'||hostid||'/future.png'),q||jsonb_build_object('id',q3id),q||jsonb_build_object('id',pid,'kind','preference','preferenceMode','allocation'),q||jsonb_build_object('id',bid,'kind','leaderboard'));
 saved=public.quiz_api('save_deck',jsonb_build_object('deck',jsonb_build_object('id',did,'title','Rollback test','slides',slides,'settings',jsonb_build_object('background','#123456','backgroundImage','media:'||hostid||'/global.png','chartColors',jsonb_build_array('#795ad6','#dca145','#319e90','#e47987','#508ccb'),'motion','animated'),'revision',0)));
 assert (saved->>'revision')::integer=1,'Deck creation failed';assert saved->'settings'->>'background'='#123456','Deck settings not saved';
 -- Theme is additive to saved appearance settings and frozen in hosted sessions.
 saved=public.quiz_api('save_deck',jsonb_build_object('deck',saved||jsonb_build_object('settings',(saved->'settings')||'{"eventTheme":"halloween"}')));
 created=public.quiz_api('create_session',jsonb_build_object('deckId',did,'title','Rollback test night','mode','team'));sid=created->>'id';code=created->>'code';
 -- Fifty independently identified team entries, one after another. This is
 -- capacity coverage, not a network concurrency benchmark.
 for i in 2..51 loop
  perform set_config('request.jwt.claims',jsonb_build_object('sub','00000000-0000-4000-8000-'||lpad(i::text,12,'0'),'role','authenticated')::text,true);
  perform public.quiz_api('join',jsonb_build_object('code',code,'name','Team '||i,'players',jsonb_build_array('Player '||i)));
 end loop;
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert (state->>'entryCount')::integer=50,'Expected fifty entries';
 assert state->'settings'->>'background'='#123456','Session lost appearance snapshot';assert quiz_private.can_read_media(hostid||'/global.png'),'Global background inaccessible';
 assert state->'settings'->>'eventTheme'='halloween','Session lost event theme';
 assert saved->'settings'->'chartColors'=state->'settings'->'chartColors','Session lost the saved graph palette';
 assert state->'settings'->'chartColors'->>0='#795ad6','Graph palette did not persist';
 assert state->'settings'->>'motion'='animated','Session lost animation setting';
 assert jsonb_array_length(state->'slide'->'options')=0,'Choices exposed before Play';
 assert quiz_private.can_read_media(hostid||'/current.png'),'Current image inaccessible';assert not quiz_private.can_read_media(hostid||'/future.png'),'Future image exposed';
 assert not (state->'slide' ? 'correct'),'Answer key leaked';assert not (state->'slide' ? 'notes'),'Notes leaked';assert not (state ? 'slides'),'Future deck leaked';assert jsonb_array_length(state->'standings')=0,'Unreleased standings leaked';
 failed=false;begin perform public.quiz_api('library');exception when insufficient_privilege then failed=true;end;assert failed,'Participant accessed the library';
 failed=false;begin perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','begin'));exception when insufficient_privilege then failed=true;end;assert failed,'Participant started a question';
 assert not has_table_privilege('authenticated','quiz_private.sessions','SELECT'),'Raw sessions exposed';assert not has_table_privilege('authenticated','quiz_private.decks','SELECT'),'Raw decks exposed';
 -- Unjoined identity cannot fetch state or media, even knowing the session ID.
 perform set_config('request.jwt.claims',jsonb_build_object('sub','00000000-0000-4000-8000-000000000052','role','authenticated')::text,true);
 failed=false;begin perform public.quiz_api('state',jsonb_build_object('id',sid));exception when insufficient_privilege then failed=true;end;assert failed,'Unjoined user accessed state';
 assert not quiz_private.can_read_media(hostid||'/future.png'),'Unjoined user accessed media';
 failed=false;begin perform public.quiz_api('state',jsonb_build_object('id',sid,'token','bad-token'));exception when insufficient_privilege then failed=true;end;assert failed,'Invalid display token accepted';
 -- Reject appearance assets owned by someone else; accept and score map slides.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 failed=false;begin perform public.quiz_api('save_deck',jsonb_build_object('deck',jsonb_build_object('id',gen_random_uuid(),'title','Bad background','slides',jsonb_build_array(q),'settings',jsonb_build_object('backgroundImage','media:'||playerid||'/private.png'),'revision',0)));exception when raise_exception then failed=true;end;assert failed,'Foreign background accepted';
 saved=public.quiz_api('save_deck',jsonb_build_object('deck',jsonb_build_object('id','00000000-0000-4000-8000-000000000110','title','Map test','slides',jsonb_build_array(q||jsonb_build_object('kind','map','mapCountries',jsonb_build_array('340','320'))),'revision',0)));
 created=public.quiz_api('create_session',jsonb_build_object('deckId',saved->>'id','title','Map test night','mode','solo'));
 perform public.quiz_api('host_action',jsonb_build_object('id',created->>'id','command','begin'));
 result=public.quiz_api('state',jsonb_build_object('id',created->>'id'));
 assert jsonb_array_length(result->'slide'->'mapCountries')=0,'Map choices leaked during countdown';
 execute 'reset role';
 update quiz_private.attempts set opened_at=clock_timestamp()-interval '1 second',deadline=clock_timestamp()+interval '29 seconds' where id=(result->>'attempt')::uuid;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 perform public.quiz_api('join',jsonb_build_object('code',created->>'code','name','Map player','players','[]'::jsonb));
 perform public.quiz_api('answer',jsonb_build_object('id',created->>'id','attempt',result->>'attempt','slideId',qid,'answer',0));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 result=public.quiz_api('state',jsonb_build_object('id',created->>'id'));assert (result->'responses'->0->>'points')::integer between 950 and 1000,'Map answer did not score';
 -- Host starts and freezes scoring; participant retries cannot change answers.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','begin'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));aid=state->>'attempt';
 assert state->>'phase'='countdown','Expected countdown';
 assert jsonb_array_length(state->'slide'->'options')=0,'Countdown exposed choices';
 assert extract(epoch from ((state->>'deadline')::timestamptz-(state->>'openedAt')::timestamptz))=30,'Countdown shortened answering window';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 failed=false;begin perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',CASE WHEN state->>'index'='0' THEN qid ELSE q2id END,'answer',0));exception when raise_exception then failed=true;end;assert failed,'Countdown accepted an answer';
 -- Advance fixture time without slowing the test; the session user is postgres.
 execute 'reset role';
 update quiz_private.attempts set opened_at=clock_timestamp()-interval '1 millisecond',deadline=clock_timestamp()+interval '30 seconds' where id=aid::uuid;
 execute 'set local role authenticated';

 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 result=public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',qid,'answer',0));assert not result ? 'points','Early correctness leaked';
 result=public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',qid,'answer',1));assert result->>'duplicate'='true','Retry was not idempotent';
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert jsonb_array_length(state->'myAnswers')=1,'Duplicate answer created';assert state->'myAnswers'->0->>'answer'='0','Retry replaced the locked answer';assert state->'myAnswers'->0->'points'='null'::jsonb,'Points leaked before reveal';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 failed=false;begin perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','reveal'));exception when raise_exception then failed=true;end;assert failed,'Early reveal allowed';
 failed=false;begin perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','goto','index',1));exception when raise_exception then failed=true;end;assert failed,'Navigation while answering allowed';
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','close'));
 perform set_config('request.jwt.claims',jsonb_build_object('sub','00000000-0000-4000-8000-000000000003','role','authenticated')::text,true);
 failed=false;begin perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',qid,'answer',0));exception when raise_exception then failed=true;end;assert failed,'Closed question accepted an answer';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert not (state ? 'results'),'Counts appeared before host reveal';
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','reveal'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->>'phase'='revealing','Expected answer-count stage';
 assert extract(epoch from((state->>'revealAt')::timestamptz-(state->>'serverTime')::timestamptz)) between 2.9 and 3,'Reveal buffer should be three seconds';
 existing=state->'revealAt';
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','reveal'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->'revealAt'=existing,'Repeated reveal restarted the timer';
 failed=false;begin perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','goto','index',1));exception when raise_exception then failed=true;end;assert failed,'Navigation interrupted the reveal';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert not(state->'slide' ? 'correct'),'Answer key leaked during count animation';assert state->'myAnswers'->0->'points'='null'::jsonb,'Score leaked during count animation';assert state->'results'->0->>'total'='1','Count stage missing votes';
 execute 'reset role';
 update quiz_private.sessions set reveal_at=clock_timestamp()-interval '1 millisecond' where id=sid::uuid;
 execute 'set local role authenticated';
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->>'phase'='revealed','Correct answer did not auto-reveal';assert state->'slide' ? 'correct','Correct answer absent after reveal';assert (state->'myAnswers'->0->>'points')::integer between 500 and 1000,'Speed score out of range';
 -- Voiding removes points but retains audit history; restarting gets a new ID.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','void'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert (state->'standings'->0->>'score')::integer=0,'Voided points remained';
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','goto','index',1));
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','begin'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));aid=state->>'attempt';
 assert state->>'phase'='countdown','Expected countdown';
 assert jsonb_array_length(state->'slide'->'options')=0,'Countdown exposed choices';
 assert extract(epoch from ((state->>'deadline')::timestamptz-(state->>'openedAt')::timestamptz))=30,'Countdown shortened answering window';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 failed=false;begin perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',CASE WHEN state->>'index'='0' THEN qid ELSE q2id END,'answer',0));exception when raise_exception then failed=true;end;assert failed,'Countdown accepted an answer';
 -- Advance fixture time without slowing the test; the session user is postgres.
 execute 'reset role';
 update quiz_private.attempts set opened_at=clock_timestamp()-interval '1 millisecond',deadline=clock_timestamp()+interval '30 seconds' where id=aid::uuid;
 execute 'set local role authenticated';

 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',q2id,'answer',0));
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert jsonb_array_length(state->'roundSlides')=2,'Whole segment did not include both questions';assert state->>'answeredCount'='0','Partial segment reported as complete';
 perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',q3id,'answer',0));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->'responses'->0->>'points'='1000','Round delivery did not use fixed scoring';assert state->>'answeredCount'='1','Completed segment not counted';
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','close'));
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','reveal'));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->>'phase'='revealing','Round reveal skipped the count stage';
 assert not exists(select 1 from jsonb_array_elements(state->'roundSlides') item where item ? 'correct'),'Round answer keys leaked during animation';
 execute 'reset role';update quiz_private.sessions set reveal_at=clock_timestamp()-interval '1 millisecond' where id=sid::uuid;execute 'set local role authenticated';
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert not exists(select 1 from jsonb_array_elements(state->'roundSlides') item where not(item ? 'correct')),'Round keys not revealed together';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','goto','index',3));
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','begin'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));aid=state->>'attempt';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 failed=false;begin perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',pid,'answer',jsonb_build_array(25,25)));exception when raise_exception then failed=true;end;assert failed,'Allocation under 100 accepted';
 failed=false;begin perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',pid,'answer',jsonb_build_array(-10,110)));exception when raise_exception then failed=true;end;assert failed,'Negative allocation accepted';
 perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId',pid,'answer',jsonb_build_array(25,75)));
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->'results'->0->>'total'='25','Live vote total absent';assert state->>'phase'='answering','Vote unexpectedly required countdown';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','close'));
 failed=false;begin perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','reveal'));exception when raise_exception then failed=true;end;assert failed,'Non-scored vote had a reveal';
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->'responses'->0->>'points'='0','Preference vote affected competition';assert state->'results'->0->>'total'='25','Allocation aggregation failed';
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','goto','index',4));
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','reveal'));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert jsonb_array_length(state->'standings')=50,'Leaderboard did not publish';assert state->'standings'->0->>'name'='Team 2','Team names not in standings';
 published=state->'standings';teamid=published->0->>'id';firstscore=(published->0->>'score')::bigint;firstcolor=(published->0->>'colorIndex')::integer;
 assert published->0->>'previousScore'='0','First leaderboard should start from zero';
 assert not has_function_privilege('authenticated','quiz_private.published_standings(uuid,jsonb)','execute'),'Snapshot helper exposed';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 perform public.quiz_api('adjust',jsonb_build_object('id',sid,'entryId',teamid,'points',600,'reason','Next round fixture'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->'publishedStandings'=published,'Host lost published snapshot';assert (state->'standings'->0->>'score')::bigint=firstscore+600,'Host current scores stale';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',playerid,'role','authenticated')::text,true);
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->'standings'=published,'Unpublished adjustment leaked';
 perform set_config('request.jwt.claims',jsonb_build_object('sub','00000000-0000-4000-8000-000000000052','role','authenticated')::text,true);
 perform public.quiz_api('join',jsonb_build_object('code',code,'name','New team','players',jsonb_build_array('New player')));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',hostid,'role','authenticated')::text,true);
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','goto','index',3));
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','goto','index',4));
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','reveal'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));result=state->'publishedStandings';firsttime=state->'revealAt';
 assert result->0->>'id'=teamid,'Actual rank changed unexpectedly';
 assert (result->0->>'previousScore')::bigint=firstscore,'Growth lost previous publication score';
 assert (result->0->>'score')::bigint=firstscore+600,'Publication lost next round points';
 assert (result->0->>'colorIndex')::integer=firstcolor,'Team colour changed';
 assert exists(select 1 from jsonb_array_elements(result) item where item->>'name'='New team' and item->>'previousScore'='0'),'New team did not start from zero';
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','reveal'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->'publishedStandings'=result and state->'revealAt'=firsttime,'Duplicate reveal overwrote growth baseline';
 perform public.quiz_api('adjust',jsonb_build_object('id',sid,'entryId',teamid,'points',-3000,'reason','Negative score fixture'));
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','finish'));
 state=public.quiz_api('state',jsonb_build_object('id',sid));
 assert exists(select 1 from jsonb_array_elements(state->'publishedStandings') item where item->>'id'=teamid and (item->>'previousScore')::bigint=firstscore+600 and (item->>'score')::bigint=firstscore-2400 and (item->>'colorIndex')::integer=firstcolor),'Final snapshot lost decrease, baseline or colour';
 created=public.quiz_api('create_session',jsonb_build_object('deckId',did,'title','Timer rollback test','mode','team'));sid=created->>'id';
 perform public.quiz_api('host_action',jsonb_build_object('id',sid,'command','begin'));state=public.quiz_api('state',jsonb_build_object('id',sid));
 perform set_config('quiz_test.sid',sid,true);perform set_config('quiz_test.code',created->>'code',true);perform set_config('quiz_test.aid',state->>'attempt',true);
 raise notice 'Database integration checks passed: 50 entries, ownership, privacy, locking, fixed/speed scoring, voting, voiding and leaderboard release.';
end;$$;
reset role;
update quiz_private.attempts set opened_at=clock_timestamp()-interval '15 seconds',deadline=clock_timestamp()+interval '15 seconds' where id=current_setting('quiz_test.aid')::uuid;
set local role authenticated;
do $$
declare sid text=current_setting('quiz_test.sid'); aid text=current_setting('quiz_test.aid'); state jsonb; failed boolean=false;
begin
 perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
 perform public.quiz_api('join',jsonb_build_object('code',current_setting('quiz_test.code'),'name','Timer team','players',jsonb_build_array('Timer player')));
 perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId','00000000-0000-4000-8000-000000000101','answer',0));
 perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
 state=public.quiz_api('state',jsonb_build_object('id',sid));assert (state->'responses'->0->>'points')::integer between 749 and 751,'Mid-window score not approximately 750';
end;$$;
reset role;
update quiz_private.attempts set opened_at=clock_timestamp()-interval '31 seconds',deadline=clock_timestamp()-interval '1 second' where id=current_setting('quiz_test.aid')::uuid;
set local role authenticated;
do $$
declare sid text=current_setting('quiz_test.sid'); aid text=current_setting('quiz_test.aid'); state jsonb; failed boolean=false;
begin
 perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
 perform public.quiz_api('join',jsonb_build_object('code',current_setting('quiz_test.code'),'name','Late team','players',jsonb_build_array('Late player')));
 begin perform public.quiz_api('answer',jsonb_build_object('id',sid,'attempt',aid,'slideId','00000000-0000-4000-8000-000000000101','answer',0));exception when raise_exception then failed=true;end;
 assert failed,'Expired deadline accepted an answer';state=public.quiz_api('state',jsonb_build_object('id',sid));assert state->>'phase'='closed','Expired window not closed';
end;$$;
rollback;
