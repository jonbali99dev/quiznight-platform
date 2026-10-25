begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
('00000000-0000-4000-8000-000000009901','brand-host@example.invalid',now(),false),
('00000000-0000-4000-8000-000000009902',null,null,true),
('00000000-0000-4000-8000-000000009903','unverified-brand@example.invalid',null,false);
insert into quiz_private.host_emails values('brand-host@example.invalid'),('unverified-brand@example.invalid');
-- Supabase Storage's service grants are infrastructure; these fixture grants
-- allow the actual object policies to be exercised against the local stub.
grant insert,select,delete on storage.objects to authenticated;
grant usage on schema storage to authenticated;
set local role authenticated;
do $$
declare failed boolean; hostid text='00000000-0000-4000-8000-000000009901';
begin
 perform set_config('request.jwt.claims',json_build_object('sub',hostid)::text,true);
 insert into storage.objects(bucket_id,name) values('quiz-event-logos',hostid||'/00000000-0000-4000-8000-000000009910.webp');
 assert (select count(*) from storage.objects where bucket_id='quiz-event-logos')=1,'Host cannot access own logo';
 failed=false; begin insert into storage.objects(bucket_id,name) values('quiz-event-logos','00000000-0000-4000-8000-000000009902/00000000-0000-4000-8000-000000009910.webp'); exception when insufficient_privilege then failed=true; end;
 assert failed,'Host wrote into another owner folder';
 failed=false; begin insert into storage.objects(bucket_id,name) values('quiz-event-logos',hostid||'/00000000-0000-4000-8000-000000009910.svg'); exception when insufficient_privilege then failed=true; end;
 assert failed,'Raw SVG path accepted';
 perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000009902"}',true);
 failed=false; begin insert into storage.objects(bucket_id,name) values('quiz-event-logos','00000000-0000-4000-8000-000000009902/00000000-0000-4000-8000-000000009910.webp'); exception when insufficient_privilege then failed=true; end;
 assert failed,'Anonymous participant uploaded an event logo';
 assert (select count(*) from storage.objects where bucket_id='quiz-event-logos')=0,'Participant listed private Storage metadata';
 perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000009903"}',true);
 assert not quiz_private.is_host(),'Unconfirmed email granted host access';
 perform set_config('request.jwt.claims',json_build_object('sub',hostid)::text,true);
 delete from storage.objects where bucket_id='quiz-event-logos';
 assert (select count(*) from storage.objects where bucket_id='quiz-event-logos')=0,'Owner cannot remove own logo';
end $$;
reset role;
do $$ begin
 assert (select public and file_size_limit=60000 and allowed_mime_types=array['image/webp'] from storage.buckets where id='quiz-event-logos'),'Logo upload limits missing';
end $$;
rollback;
