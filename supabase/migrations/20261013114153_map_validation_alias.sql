create or replace function quiz_private.validate_slides(slides jsonb) returns void language plpgsql set search_path='' as $$
declare s jsonb; ids text[]='{}'; n integer; c integer;
begin
 if jsonb_typeof(slides) is distinct from 'array' or jsonb_array_length(slides) not between 1 and 200 then raise exception 'Use between 1 and 200 slides'; end if;
 for s in select value from jsonb_array_elements(slides) loop
  if s->>'id' is null then raise exception 'Every slide needs an ID';end if; perform (s->>'id')::uuid;
  if s->>'id'=any(ids) then raise exception 'Slide IDs must be unique'; end if; ids=array_append(ids,s->>'id');
  if s->>'kind' is null or s->>'kind' not in ('title','content','round','question','preference','leaderboard','join','map') then raise exception 'Unsupported slide type'; end if;
  if length(coalesce(s->>'title','')) not between 1 and 300 or length(coalesce(s->>'body',''))>6000 or length(coalesce(s->>'notes',''))>6000 or length(coalesce(s->>'segment',''))>120 then raise exception 'Slide text is too long or missing'; end if;
  if coalesce(s->>'image','')<>'' and s->>'image' not like 'https://%' and s->>'image' not like 'media:%' then raise exception 'Use an uploaded image or HTTPS image URL'; end if;
  if s->>'image' like 'media:%' and split_part(substring(s->>'image' from 7),'/',1)<>auth.uid()::text then raise exception 'This image belongs to another host'; end if;
  if coalesce((s->>'duration')::integer,0) not between 5 and 300 or coalesce(s->>'scoring','') not in ('speed','fixed') or coalesce(s->>'delivery','') not in ('single','round') or coalesce(s->>'theme','') not in ('cream','violet','dark') or coalesce(s->>'preferenceMode','') not in ('single','allocation') then raise exception 'Invalid slide settings'; end if;
  if s->>'kind' in ('question','map','preference') then
   if jsonb_typeof(s->'options') is distinct from 'array' then raise exception 'Answer options are required'; end if;
   n=jsonb_array_length(s->'options');if n not between 2 and 12 then raise exception 'Use 2 to 12 options'; end if;
   if exists(select 1 from jsonb_array_elements_text(s->'options') o where length(trim(o)) not between 1 and 300) then raise exception 'Answer options cannot be empty'; end if;
  end if;
  perform quiz_private.validate_appearance(s);
  if s->>'kind'='map' and (jsonb_typeof(s->'mapCountries') is distinct from 'array' or jsonb_array_length(s->'mapCountries')<>n or exists(select 1 from jsonb_array_elements_text(s->'mapCountries') country_code where country_code !~ '^[0-9]{3}$') or (select count(distinct country_code) from jsonb_array_elements_text(s->'mapCountries') country_code)<>n) then raise exception 'Choose unique countries for each map option';end if;
  if s->>'kind' in ('question','map') then
   if jsonb_typeof(s->'correct') is distinct from 'array' or jsonb_array_length(s->'correct') not between 1 and n then raise exception 'Choose at least one correct answer'; end if;
   if exists(select 1 from jsonb_array_elements_text(s->'correct') ci where ci::integer<0 or ci::integer>=n) then raise exception 'Correct answer is outside the options';end if;
  end if;
 end loop;
end;$$;