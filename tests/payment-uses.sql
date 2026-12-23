-- Transaction-only fixtures: everything here is rolled back.
begin;
update public.bp_content set data=jsonb_set(data,'{payments}',(
 select jsonb_agg(case m->>'id' when 'bank' then m||'{"enabled":true,"uses":["registration"]}' when 'cash' then (m||'{"enabled":true}')-'uses' else m end)
 from jsonb_array_elements(data->'payments') m)) where id='site-settings';
insert into public.bp_content(id,kind,title,status,data) values('uses-course','course','Uses fixture','published','{"price":100}'),('uses-service','service','Uses fixture','published','{"price":100}');
do $$
declare day text=(current_date+3)::text;
begin
 insert into public.bp_submissions(kind,content_id,name,email,phone,payment_method) values('enrollment','uses-course','Uses Fixture','uses-a@example.com','8765550000','bank');
 insert into public.bp_submissions(kind,content_id,name,email,phone,payment_method) values('enrollment','uses-course','Uses Fixture','uses-b@example.com','8765550000','cash');
 begin
  insert into public.bp_submissions(kind,content_id,name,email,phone,payment_method,data) values('booking','uses-service','Uses Fixture','uses-c@example.com','8765550000','bank',jsonb_build_object('date',day,'time','10:00'));
  raise exception 'FAIL booking accepted a registration-only method';
 exception when raise_exception then
  if sqlerrm not like 'That payment method is not available here%' then raise; end if;
 end;
end$$;
rollback;
