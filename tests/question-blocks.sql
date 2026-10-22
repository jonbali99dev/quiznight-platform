begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values('00000000-0000-4000-8000-000000010001','blocks-host@example.invalid',now(),false),('00000000-0000-4000-8000-000000010002',null,null,true);
insert into quiz_private.host_emails values('blocks-host@example.invalid');
set local role authenticated;
do $$
declare h text='00000000-0000-4000-8000-000000010001';p text='00000000-0000-4000-8000-000000010002';eid text='00000000-0000-4000-8000-000000010100';cid text='00000000-0000-4000-8000-000000010200';cid2 text='00000000-0000-4000-8000-000000010201';sid text='00000000-0000-4000-8000-000000010300';sid2 text='00000000-0000-4000-8000-000000010301';cfg jsonb;c jsonb;qs jsonb;run text;r jsonb;bad jsonb;answers jsonb;failed boolean;token text;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',h)::text,true);
 c=jsonb_build_object('id',cid,'name','Coffee','roaster','Roaster','origin','Sidama','country','231','continent','Africa','process','washed','fermentation','traditional','altitude',1800,'varietal','','notes','');
 qs=jsonb_build_array('{"id":"process","kind":"process","label":"Processing","enabled":true,"points":1,"input":"buttons","options":[{"id":"washed","label":"Washed"},{"id":"honey","label":"Honey"}]} '::jsonb,jsonb_build_object('id','bonus','kind','custom','label','Bonus','enabled',true,'points',7,'input','buttons','scope','event','blockTitle','Bonus questions','afterSample',sid,'options','[{"id":"yes","label":"Yes"},{"id":"no","label":"No"}]'::jsonb));
 cfg=jsonb_build_object('mode','identify','durationMinutes',30,'labelStyle','letters','instructions','','fields','{"process":true,"fermentation":false,"origin":"none","altitude":false,"altitudeThreshold":1700}'::jsonb,'points','{"process":1,"fermentation":1,"origin":1,"altitude":1,"match":1}'::jsonb,'questions',qs,'eventAnswerKeys','{"bonus":"yes"}'::jsonb,'coffees',jsonb_build_array(c,c||jsonb_build_object('id',cid2,'process','honey')),'samples',jsonb_build_array(jsonb_build_object('id',sid,'label','A','coffeeId',cid),jsonb_build_object('id',sid2,'label','B','coffeeId',cid2)));
 bad=cfg||'{"eventAnswerKeys":{}}';failed=false;begin perform public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',eid,'title','Invalid key','revision',0,'config',bad)));exception when raise_exception then failed=true;end;assert failed,'Event without key accepted';
 bad=jsonb_set(cfg,'{questions,1,afterSample}','"missing"');failed=false;begin perform public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',eid,'title','Invalid position','revision',0,'config',bad)));exception when raise_exception then failed=true;end;assert failed,'Invalid block position accepted';
 r=public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',eid,'title','Question blocks','revision',0,'config',cfg)));assert r->'config'->'eventAnswerKeys'->>'bonus'='yes','Owner key missing';
 run=public.quiz_api('tasting_setup_host',jsonb_build_object('id',eid))->>'id';perform public.quiz_api('tasting_action',jsonb_build_object('id',run,'command','start'));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p)::text,true);perform public.quiz_api('tasting_join',jsonb_build_object('id',run,'name','Participant','email','blocks@example.invalid'));
 r=public.quiz_api('tasting_state',jsonb_build_object('id',run));assert not(r ? 'eventAnswerKeys') and not(r->'config' ? 'eventAnswerKeys') and not(r ? 'hostConfig'),'Event key leaked';assert r->'config'->'questions'->1->>'afterSample'=sid,'Placement missing';
 answers=jsonb_build_array(jsonb_build_object('sampleId',sid,'responses','{"process":"washed"}'::jsonb),jsonb_build_object('sampleId',sid2,'responses','{"process":"honey"}'::jsonb),'{"sampleId":"event","responses":{"bonus":"yes"}}'::jsonb);
 bad=jsonb_set(answers,'{0,responses,bonus}','"yes"');failed=false;begin perform public.quiz_api('tasting_submit',jsonb_build_object('id',run,'answers',bad));exception when raise_exception then failed=true;end;assert failed,'Bonus multiplied through coffee responses';
 bad=jsonb_build_array(answers->2,answers->2);failed=false;begin perform public.quiz_api('tasting_submit',jsonb_build_object('id',run,'answers',bad));exception when raise_exception then failed=true;end;assert failed,'Duplicate event group accepted';
 bad=jsonb_set(answers,'{2,responses,bonus}','"invented"');failed=false;begin perform public.quiz_api('tasting_submit',jsonb_build_object('id',run,'answers',bad));exception when raise_exception then failed=true;end;assert failed,'Unknown bonus choice accepted';
 assert public.quiz_api('tasting_state',jsonb_build_object('id',run))->'entry'->>'submittedAt' is null,'Invalid form locked entry';
 perform public.quiz_api('tasting_submit',jsonb_build_object('id',run,'answers',answers));r=public.quiz_api('tasting_state',jsonb_build_object('id',run));assert not(r ? 'eventAnswerKeys'),'Submission exposed key before reveal';
 r=public.quiz_api('tasting_submit',jsonb_build_object('id',run,'answers','[]'::jsonb));assert r->>'duplicate'='true','Retry not idempotent';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',h)::text,true);r=public.quiz_api('tasting_state',jsonb_build_object('id',run));assert r->'standings'->0->>'score'='9','Bonus was not scored once';assert r->'summary'->'samples'->0->>'correct'='1' and jsonb_array_length(r->'summary'->'samples'->0->'attributes')=1,'Bonus polluted coffee accuracy';
 token=r->>'displayToken';perform public.quiz_api('tasting_action',jsonb_build_object('id',run,'command','close'));perform public.quiz_api('tasting_action',jsonb_build_object('id',run,'command','reveal'));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p)::text,true);r=public.quiz_api('tasting_state',jsonb_build_object('id',run));assert r->'eventAnswerKeys'->>'bonus'='yes' and r->'entry'->>'score'='9','Published event key or score missing';assert r->'entry'->'answers'->2->'responses'->>'bonus'='yes','Retry overwrote event answer';assert not(r ? 'summary') and r->'reveal'->0->'answers'->>'process'='washed','Phone received aggregate presentation or lost answer review';r=public.quiz_api('tasting_state',jsonb_build_object('id',run,'token',token));assert r ? 'summary','Venue lost aggregate results';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',h)::text,true);token=public.quiz_api('share_results',jsonb_build_object('id',run,'type','tasting'))->>'token';r=public.event_results(token::uuid);assert r->'standings'->0->>'score'='9' and r->'standings'->0->>'name'='Participant 1','Shared total or privacy changed';
 -- New block/text settings: exercise the public RPC from setup through reveal in matching mode.
 cfg=cfg||jsonb_build_object('mode','match','questionBlocks','[{"id":"bonus-block","title":"Written bonus","afterSample":"end"}]'::jsonb,'personalNotes',true,'presentation','{"intro":"","cardLayout":"paged","cardsPerPage":4,"footer":"Thanks for tasting"}'::jsonb,
 'questions',jsonb_build_array('{"id":"text","kind":"custom","label":"Variety","enabled":true,"points":5,"input":"text","marking":"automatic","scope":"event","blockId":"bonus-block","options":[]}'::jsonb,'{"id":"feedback","kind":"custom","label":"Feedback","enabled":true,"points":0,"input":"text","marking":"unscored","scope":"event","blockId":"bonus-block","options":[]}'::jsonb),
 'eventAnswerKeys',jsonb_build_object('text',E'Gesha\nGeisha\nHeirloom variety'));
 eid='00000000-0000-4000-8000-000000010101';
 bad=jsonb_set(cfg,'{questions,0,blockId}','"missing"');failed=false;begin perform public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',eid,'title','Bad block','revision',0,'config',bad)));exception when raise_exception then failed=true;end;assert failed,'Unknown block accepted';
 bad=jsonb_set(cfg,'{questions,1,points}','5');failed=false;begin perform public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',eid,'title','Bad text','revision',0,'config',bad)));exception when raise_exception then failed=true;end;assert failed,'Unscored points accepted';
 r=public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',eid,'title','Written bonus','revision',0,'config',cfg)));
 run=public.quiz_api('tasting_setup_host',jsonb_build_object('id',eid))->>'id';perform public.quiz_api('tasting_action',jsonb_build_object('id',run,'command','start'));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p)::text,true);perform public.quiz_api('tasting_join',jsonb_build_object('id',run,'name','Participant','email','text@example.invalid'));
 r=public.quiz_api('tasting_state',jsonb_build_object('id',run));assert not(r ? 'eventAnswerKeys') and not(r->'config' ? 'eventAnswerKeys'),'Text keys leaked';assert r->'config'->'questionBlocks'->0->>'id'='bonus-block' and r->'config'->>'personalNotes'='true','Block metadata missing';
 answers=jsonb_build_array(jsonb_build_object('sampleId',sid,'coffeeId',cid),jsonb_build_object('sampleId',sid2,'coffeeId',cid2),'{"sampleId":"event","responses":{"text":"  HEIRLOOM   variety  ","feedback":"Optional feedback"}}'::jsonb);
 bad=answers||jsonb_build_array(answers->2);failed=false;begin perform public.quiz_api('tasting_submit',jsonb_build_object('id',run,'answers',bad));exception when raise_exception then failed=true;end;assert failed,'Duplicate written group accepted';
 bad=jsonb_set(answers,'{2,responses,text}',to_jsonb(repeat('x',1001)));failed=false;begin perform public.quiz_api('tasting_submit',jsonb_build_object('id',run,'answers',bad));exception when raise_exception then failed=true;end;assert failed,'Oversized text accepted';
 perform public.quiz_api('tasting_submit',jsonb_build_object('id',run,'answers',answers));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',h)::text,true);r=public.quiz_api('tasting_state',jsonb_build_object('id',run));assert r->'standings'->0->>'score'='7','Matching text was not scored once';
 perform public.quiz_api('tasting_action',jsonb_build_object('id',run,'command','close'));perform public.quiz_api('tasting_action',jsonb_build_object('id',run,'command','reveal'));
 perform public.quiz_api('tasting_present',jsonb_build_object('id',run,'section','coffees','page',1));r=public.quiz_api('tasting_state',jsonb_build_object('id',run));assert r->>'presentationPage'='1','Host page not persisted';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p)::text,true);r=public.quiz_api('tasting_state',jsonb_build_object('id',run));assert r->'entry'->>'score'='7' and r->'eventAnswerKeys'->>'text'=E'Gesha\nGeisha\nHeirloom variety','Published text results missing';
 failed=false;begin perform public.quiz_api('tasting_present',jsonb_build_object('id',run,'section','coffees','page',2));exception when insufficient_privilege then failed=true;end;assert failed,'Participant controlled presentation';
 raise notice 'Question block checks passed: key privacy, placement, single award, invalid/duplicate forms, retries, coffee accuracy and published scores.';
end;$$;
reset role;
do $$
declare cfg jsonb;legacy jsonb;upgraded jsonb;answer jsonb;
begin
 select config into cfg from quiz_private.tasting_setups where id='00000000-0000-4000-8000-000000010101';
 cfg=jsonb_set(cfg,'{mode}','"identify"');
 answer='[{"sampleId":"event","responses":{"text":" Ｇｅｓｈａ "}}]'::jsonb;
 assert quiz_private.score_tasting(cfg,answer)=5,'Unicode accepted answer differs from client';
 assert quiz_private.score_tasting(cfg,'[{"sampleId":"event","responses":{"text":"wrong","feedback":"Gesha"}}]')=0,'Unscored response awarded points';
 select config into legacy from quiz_private.tasting_setups where id='00000000-0000-4000-8000-000000010100';
 upgraded=quiz_private.upgrade_tasting_blocks(legacy);
 assert upgraded->'samples'=legacy->'samples' and upgraded->'eventAnswerKeys'=legacy->'eventAnswerKeys','Upgrade changed answer identity';
 assert upgraded->'questions'->1->>'id'='bonus' and upgraded->'questionBlocks'->0->>'id'='legacy:bonus','Legacy membership lost';
 assert quiz_private.upgrade_tasting_blocks(upgraded)=upgraded,'Upgrade is not idempotent';
 raise notice 'Stable blocks, text modes, both scoring modes, Unicode normalisation and host paging passed.';
end;$$;
rollback;
