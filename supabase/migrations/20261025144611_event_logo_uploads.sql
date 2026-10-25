-- Event partner logos are intentionally public display assets, never raw SVG.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('quiz-event-logos','quiz-event-logos',true,60000,array['image/webp']);
create policy quiz_event_logo_insert on storage.objects for insert to authenticated
with check(bucket_id='quiz-event-logos' and quiz_private.is_host() and (storage.foldername(name))[1]=auth.uid()::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$');
create policy quiz_event_logo_delete on storage.objects for delete to authenticated
using(bucket_id='quiz-event-logos' and quiz_private.is_host() and (storage.foldername(name))[1]=auth.uid()::text);
create policy quiz_event_logo_owner_read on storage.objects for select to authenticated
using(bucket_id='quiz-event-logos' and quiz_private.is_host() and (storage.foldername(name))[1]=auth.uid()::text);
