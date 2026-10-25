begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous,raw_user_meta_data) values
('00000000-0000-4000-8000-000000009981','direct-host@example.invalid',now(),false,'{"host_registration_verified":true}');
update quiz_private.host_registration set enabled=true;
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000009981"}',true);
 assert not quiz_private.is_host(),'Editable profile data granted organiser access';
end $$;
reset role;
update auth.users set raw_app_meta_data='{"host_registration_verified":true}' where id='00000000-0000-4000-8000-000000009981';
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000009981"}',true);
 assert quiz_private.is_host(),'Verified host registration rejected';
end $$;
reset role;
update auth.users set is_anonymous=true where id='00000000-0000-4000-8000-000000009981';
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000009981"}',true);
 assert not quiz_private.is_host(),'Anonymous identity granted organiser access';
end $$;
rollback;
