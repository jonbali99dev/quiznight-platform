begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-000000020001','points-host@example.invalid',now(),false),
 ('00000000-0000-4000-8000-000000020002',null,null,true);
insert into quiz_private.host_emails values('points-host@example.invalid');
do $$
declare cfg jsonb;coffee jsonb;bad jsonb;value jsonb;failed boolean;answers jsonb;
begin
 coffee='{"id":"00000000-0000-4000-8000-000000020200","name":"First coffee","roaster":"Roaster","origin":"Sidama","country":"231","continent":"Africa","process":"washed","fermentation":"traditional","altitude":1800,"varietal":"","notes":"","matchPoints":8}';
 cfg=jsonb_build_object('mode','identify','durationMinutes',30,'labelStyle','letters','instructions','','fields','{"process":true,"fermentation":false,"origin":"none","altitude":false,"altitudeThreshold":1700}'::jsonb,'points','{"process":3,"fermentation":1,"origin":1,"altitude":1,"match":4}'::jsonb,
 'questions','[{"id":"process","kind":"process","label":"Processing","enabled":true,"points":3,"input":"buttons","options":[{"id":"washed","label":"Washed","points":7},{"id":"honey","label":"Honey","points":0},{"id":"natural","label":"Natural"}]},{"id":"bonus","kind":"custom","scope":"event","label":"Bonus","enabled":true,"points":2,"input":"buttons","options":[{"id":"yes","label":"Yes","points":9},{"id":"no","label":"No"}]}]'::jsonb,
 'eventAnswerKeys','{"bonus":"yes"}'::jsonb,'coffees',jsonb_build_array(coffee,coffee||'{"id":"00000000-0000-4000-8000-000000020201","name":"Second coffee","process":"honey","matchPoints":0}'::jsonb),
 'samples','[{"id":"00000000-0000-4000-8000-000000020300","label":"A","coffeeId":"00000000-0000-4000-8000-000000020200"},{"id":"00000000-0000-4000-8000-000000020301","label":"B","coffeeId":"00000000-0000-4000-8000-000000020201"}]'::jsonb);
 perform quiz_private.validate_tasting(cfg);
 answers='[{"sampleId":"00000000-0000-4000-8000-000000020300","responses":{"process":"washed"}},{"sampleId":"00000000-0000-4000-8000-000000020301","responses":{"process":"honey"}},{"sampleId":"event","responses":{"bonus":"yes"}}]';
 assert quiz_private.score_tasting(cfg,answers)=16,'Option overrides or explicit zero ignored';
 bad=cfg#-'{questions,0,options,0,points}'#-'{questions,0,options,1,points}'#-'{questions,1,options,0,points}';
 assert quiz_private.score_tasting(bad,answers)=8,'Legacy question defaults changed';
 bad=jsonb_set(answers,'{0,responses,process}','"natural"');
 assert quiz_private.score_tasting(cfg,bad)=9,'Incorrect option awarded points';
 bad=jsonb_set(cfg,'{questions,0,enabled}','false');
 assert quiz_private.score_tasting(bad,answers)=9,'Disabled question awarded points';
 for value in select v from jsonb_array_elements('[-1,1.5,1001,null,"5",true,100000000000000000000]'::jsonb) v loop
  bad=jsonb_set(cfg,'{questions,0,options,0,points}',value);failed=false;
  begin perform quiz_private.validate_tasting(bad);exception when raise_exception then failed=true;end;
  assert failed,'Invalid option points accepted';
  bad=jsonb_set(cfg,'{coffees,0,matchPoints}',value);failed=false;
  begin perform quiz_private.validate_tasting(bad);exception when raise_exception then failed=true;end;
  assert failed,'Invalid coffee match points accepted';
 end loop;
 cfg=jsonb_set(cfg,'{mode}','"match"');
 answers='[{"sampleId":"00000000-0000-4000-8000-000000020300","coffeeId":"00000000-0000-4000-8000-000000020200"},{"sampleId":"00000000-0000-4000-8000-000000020301","coffeeId":"00000000-0000-4000-8000-000000020201"},{"sampleId":"event","responses":{"bonus":"yes"}}]';
 assert quiz_private.score_tasting(cfg,answers)=17,'Coffee overrides or bonus points incorrect';
 assert quiz_private.score_tasting(cfg#-'{coffees,0,matchPoints}',answers)=13,'First coffee did not fall back to matching default';
 assert quiz_private.score_tasting(cfg#-'{coffees,1,matchPoints}',answers)=21,'Second coffee did not fall back to matching default';
 bad=cfg#-'{coffees,0,matchPoints}'#-'{coffees,1,matchPoints}';
 assert quiz_private.score_tasting(bad,answers)=17,'Matching default fallback incorrect';
 assert quiz_private.score_tasting(cfg,jsonb_set(answers,'{0,coffeeId}','"00000000-0000-4000-8000-000000020201"'))=9,'Incorrect match awarded points';
 assert quiz_private.tasting_public_config(cfg)->'coffees'->0->>'matchPoints'='8','Coffee bank lost point override';
 assert not (quiz_private.tasting_public_config(cfg)->'samples'->0 ? 'coffeeId'),'Sample key leaked';
 insert into quiz_private.tasting_setups(id,owner_id,title,config) values('00000000-0000-4000-8000-000000020100','00000000-0000-4000-8000-000000020001','Granular points',jsonb_set(cfg,'{mode}','"identify"'));
 assert not has_function_privilege('authenticated','quiz_private.tasting_question_points(jsonb,text)','EXECUTE'),'New private helper is public';
end;$$;
set local role authenticated;
do $$
declare host_id text='00000000-0000-4000-8000-000000020001';player_id text='00000000-0000-4000-8000-000000020002';setup_id text='00000000-0000-4000-8000-000000020100';run_id text;r jsonb;cfg jsonb;answers jsonb;failed boolean;receipt jsonb;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',host_id)::text,true);
 r=public.quiz_api('tasting_setup_get',jsonb_build_object('id',setup_id));cfg=r->'config';
 r=public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',setup_id,'title','Granular points','config',cfg,'revision',r->'revision')));
 assert r->'config'->'questions'->0->'options'->0->>'points'='7','Saved option override lost';
 run_id=public.quiz_api('tasting_setup_host',jsonb_build_object('id',setup_id))->>'id';
 perform public.quiz_api('tasting_action',jsonb_build_object('id',run_id,'command','start'));
 -- Changing a reusable setup cannot change a running event's point values.
 cfg=jsonb_set(cfg,'{questions,0,options,0,points}','777');
 perform public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',setup_id,'title','Granular points','config',cfg,'revision',r->'revision')));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',player_id)::text,true);
 perform public.quiz_api('tasting_join',jsonb_build_object('id',run_id,'name','Participant','email','points@example.invalid'));
 r=public.quiz_api('tasting_state',jsonb_build_object('id',run_id));
 assert r->'config'->'questions'->0->'options'->0->>'points'='7','Hosted snapshot changed';
 assert not (r ? 'eventAnswerKeys') and not(r->'config' ? 'eventAnswerKeys') and jsonb_array_length(r->'config'->'coffees')=0,'Private answer keys leaked';
 answers='[{"sampleId":"00000000-0000-4000-8000-000000020300","responses":{"process":"washed"}},{"sampleId":"00000000-0000-4000-8000-000000020301","responses":{"process":"honey"}},{"sampleId":"event","responses":{"bonus":"yes"}}]';
 failed=false;begin perform public.quiz_api('tasting_submit',jsonb_build_object('id',run_id,'answers',jsonb_set(answers,'{0,points}','999')));exception when raise_exception then failed=true;end;
 assert failed,'Participant injected points';
 perform public.quiz_api('tasting_submit',jsonb_build_object('id',run_id,'answers',answers));
 receipt=public.quiz_api('tasting_submit',jsonb_build_object('id',run_id,'answers','[]'::jsonb));assert receipt->>'duplicate'='true','Duplicate submission not idempotent';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',host_id)::text,true);
 r=public.quiz_api('tasting_state',jsonb_build_object('id',run_id));assert r->'standings'->0->>'score'='16','Stored authoritative score incorrect';
 perform public.quiz_api('tasting_action',jsonb_build_object('id',run_id,'command','close'));
 perform public.quiz_api('tasting_action',jsonb_build_object('id',run_id,'command','reveal'));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',player_id)::text,true);
 r=public.quiz_api('tasting_state',jsonb_build_object('id',run_id));assert r->'entry'->>'score'='16','Published score differs';
 raise notice 'Granular point contracts passed: defaults, overrides, zero, validation, permissions, snapshots, private keys, authoritative scoring and duplicate submissions.';
end;$$;
reset role;
rollback;
