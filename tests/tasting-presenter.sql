begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-000000019001','presenter-host@example.invalid',now(),false),
 ('00000000-0000-4000-8000-000000019002',null,null,true);
insert into quiz_private.host_emails values('presenter-host@example.invalid');
set local role authenticated;
do $$
declare h text='00000000-0000-4000-8000-000000019001';p text='00000000-0000-4000-8000-000000019002';
 setup_id text='00000000-0000-4000-8000-000000019100';cid text='00000000-0000-4000-8000-000000019200';sid text='00000000-0000-4000-8000-000000019300';
 cfg jsonb;c jsonb;r jsonb;run_id text;code text;display_token text;failed boolean;rev integer;answers jsonb;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',h)::text,true);
 c=jsonb_build_object('id',cid,'name','Donated coffee','roaster','Roaster','origin','Sidama','country','231','continent','Africa','process','washed','fermentation','traditional','altitude',1800,'varietal','Heirloom','notes','Berries');
 cfg=jsonb_build_object('mode','identify','ratings',true,'durationMinutes',30,'labelStyle','letters','instructions','','fields',jsonb_build_object('process',true,'fermentation',false,'origin','none','altitude',false,'altitudeThreshold',1700),'points',jsonb_build_object('process',1,'fermentation',1,'origin',1,'altitude',1,'match',10),'coffees',jsonb_build_array(c),'samples',jsonb_build_array(jsonb_build_object('id',sid,'label','A','coffeeId',cid)));
 cfg=cfg||'{"negativeRatings":false,"sampleIconSet":"halloween","participantIcons":true,"presentation":{"intro":"","showJoin":true,"showProgress":true,"showCoffees":true,"showFavourites":true,"showStandings":true,"manualReveal":true,"individualReveals":3,"favouriteLimit":3,"standingsLimit":15,"showDislikes":false}}';
 failed=false;begin perform public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',setup_id,'title','Bad limits','config',jsonb_set(cfg,'{presentation,standingsLimit}','0'),'revision',0)));exception when raise_exception then failed=true;end;assert failed,'Invalid display limit accepted';
 perform public.quiz_api('tasting_setup_save',jsonb_build_object('event',jsonb_build_object('id',setup_id,'title','Halloween','config',cfg,'revision',0)));
 run_id=public.quiz_api('tasting_setup_host',jsonb_build_object('id',setup_id))->>'id';
 r=public.quiz_api('tasting_state',jsonb_build_object('id',run_id));code=r->>'code';display_token=r->>'displayToken';
 assert r->'config'->>'negativeRatings'='false' and r->'config'->>'sampleIconSet'='halloween','Public settings missing';
 perform public.quiz_api('tasting_action',jsonb_build_object('id',run_id,'command','start'));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p)::text,true);
 r=public.quiz_api('tasting_info',jsonb_build_object('code',code));assert r->>'participantIcons'='true','Registration icon setting missing';
 failed=false;begin perform public.quiz_api('tasting_join',jsonb_build_object('code',code,'name','Sam','email','sam@example.invalid','avatar','../../bad.svg'));exception when raise_exception then failed=true;end;assert failed,'Arbitrary avatar accepted';
 perform public.quiz_api('tasting_join',jsonb_build_object('code',code,'name','Sam','email','sam@example.invalid','avatar','halloween-03'));
 failed=false;begin perform public.quiz_api('tasting_rate',jsonb_build_object('id',run_id,'ratings',jsonb_build_object(sid,-1)));exception when raise_exception then failed=true;end;assert failed,'Standalone negative votes bypassed setting';
 answers=jsonb_build_array(jsonb_build_object('sampleId',sid,'process','washed'));
 failed=false;begin perform public.quiz_api('tasting_submit',jsonb_build_object('id',run_id,'answers',answers,'ratings',jsonb_build_object(sid,-1)));exception when raise_exception then failed=true;end;assert failed,'Combined negative votes bypassed setting';
 perform public.quiz_api('tasting_submit',jsonb_build_object('id',run_id,'answers',answers,'ratings',jsonb_build_object(sid,3)));
 failed=false;begin perform public.quiz_api('tasting_present',jsonb_build_object('id',run_id,'section','join'));exception when insufficient_privilege then failed=true;end;assert failed,'Participant controlled presenter';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',h)::text,true);
 perform public.quiz_api('tasting_action',jsonb_build_object('id',run_id,'command','close'));
 perform public.quiz_api('tasting_action',jsonb_build_object('id',run_id,'command','reveal'));
 r=public.quiz_api('tasting_state',jsonb_build_object('id',run_id));rev=(r->>'revision')::integer;
 assert r->'standings'->0->>'avatar'='halloween-03' and r->'standings'->0->>'score'='1','Avatar/scoring missing';
 assert r->'summary'->'display'->>'favouriteLimit'='3' and r->'summary'->'display'->>'showDislikes'='false','Shareable display settings missing';
 failed=false;begin perform public.quiz_api('tasting_present',jsonb_build_object('id',run_id,'section','coffees','step',51));exception when raise_exception then failed=true;end;assert failed,'Unbounded reveal accepted';
 perform public.quiz_api('tasting_present',jsonb_build_object('id',run_id,'section','coffees','step',1));
 r=public.quiz_api('tasting_pulse',jsonb_build_object('id',run_id));assert r->>'presentationStep'='1' and (r->>'revision')::integer=rev and not(r ? 'summary'),'Presenter invalidated full snapshots';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p)::text,true);
 r=public.quiz_api('tasting_pulse',jsonb_build_object('id',run_id,'token',display_token));assert r->>'presentationStep'='1','Display pulse lost reveal';
 r=public.quiz_api('tasting_state',jsonb_build_object('id',run_id));assert not(r ? 'summary') and not(r ? 'hostConfig') and not(r ? 'displayToken'),'Phone received private aggregate data';
 r=public.quiz_api('tasting_submit',jsonb_build_object('id',run_id,'answers',answers,'ratings',jsonb_build_object(sid,-1)));assert r->>'duplicate'='true','Changed-settings retry lost original receipt';
 raise notice 'Presenter controls passed: settings validation, icon allowlist, negative-vote enforcement, fixed scores, idempotency, host-only steps, compact pulses and published privacy.';
end $$;
reset role;
rollback;
