-- Transaction-only fixtures: everything here is rolled back.
begin;
update public.bp_content set data=data||'{"booking_days":[1,2,3,4,5,6,7],"booking_capacity":100,"blackout_dates":[]}' where id='shop-settings';
update public.bp_content set data=data||'{"email":"salon-fixture@example.com"}' where id='site-settings';
insert into public.bp_content(id,kind,title,status,data) values('alert-svc','service','Alert fixture','published','{"price":4000,"deposit_percent":30}');
do $$
declare d text=((now() at time zone 'America/Jamaica')::date+21)::text;r jsonb;e uuid;doc jsonb;n int;
begin
 insert into public.bp_submissions(id,kind,content_id,name,email,phone,payment_method,data) values('70000000-0000-4000-8000-000000000011','booking','alert-svc','Alert Fixture','client-a@example.com','8765550000','bank',jsonb_build_object('date',d,'time','10:00','notes','Private note'));
 select x.id into e from public.bp_email_outbox x where event_key='booking-alert-70000000-0000-4000-8000-000000000011' and recipient='salon-fixture@example.com';
 if e is null then raise exception 'FAIL salon alert missing';end if;
 if not exists(select 1 from public.bp_email_outbox where event_key='request-70000000-0000-4000-8000-000000000011' and recipient='client-a@example.com' and template_id='booking') then raise exception 'FAIL client email missing';end if;
 r=bp_private.server_command('email_data',jsonb_build_object('id',e))->'document'->'booking';
 if r->>'service'<>'Alert fixture' or (r->>'deposit')::numeric<>1200 or r->>'notes'<>'Private note' or r->>'start' is null then raise exception 'FAIL alert details';end if;
 select bp_private.invoice_document(access_token) into doc from public.bp_invoices where submission_id='70000000-0000-4000-8000-000000000011';
 if doc::text like '%Private note%' or doc ? 'booking' then raise exception 'FAIL note in customer document';end if;
 select x.id into e from public.bp_email_outbox x where event_key='request-70000000-0000-4000-8000-000000000011';
 if bp_private.server_command('email_data',jsonb_build_object('id',e))->'document' ? 'booking' then raise exception 'FAIL alert details in client email';end if;
 update public.bp_email_templates set recipient='other-fixture@example.com' where id='booking_alert';
 insert into public.bp_submissions(id,kind,content_id,name,email,phone,payment_method,data) values('70000000-0000-4000-8000-000000000012','booking','alert-svc','Alert Fixture','client-b@example.com','8765550000','bank',jsonb_build_object('date',d,'time','12:00'));
 if not exists(select 1 from public.bp_email_outbox where event_key='booking-alert-70000000-0000-4000-8000-000000000012' and recipient='other-fixture@example.com') then raise exception 'FAIL chosen address ignored';end if;
 update public.bp_email_templates set enabled=false where id='booking_alert';
 insert into public.bp_submissions(id,kind,content_id,name,email,phone,payment_method,data) values('70000000-0000-4000-8000-000000000013','booking','alert-svc','Alert Fixture','client-c@example.com','8765550000','bank',jsonb_build_object('date',d,'time','14:00'));
 select count(*) into n from public.bp_email_outbox where event_key='booking-alert-70000000-0000-4000-8000-000000000013';
 if n<>0 then raise exception 'FAIL disabled alert queued';end if;
end$$;
rollback;
