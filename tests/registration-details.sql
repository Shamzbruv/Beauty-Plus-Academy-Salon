-- Transaction-only fixtures: everything here is rolled back.
begin;
insert into public.bp_content(id,kind,title,status,data) values('detail-course','course','Detail fixture','published','{"price":100,"kit_price":150,"start":"January 2030"}');
update public.bp_content set data=data||'{"registration_fee":5000}' where id='site-settings';
insert into public.bp_submissions(id,kind,content_id,name,email,phone,payment_method,data) values('70000000-0000-4000-8000-000000000001','enrollment','detail-course','Detail Fixture','detail@example.com','8765550000','bank','{"schedule":"Mondays • 5pm–8pm","kit":true,"trn":"000000000","address":"Private"}');
do $$
declare d jsonb;
begin
 select bp_private.invoice_document(access_token) into d from public.bp_invoices where submission_id='70000000-0000-4000-8000-000000000001';
 if jsonb_array_length(d->'invoice'->'items')<>2 or (d->'invoice'->>'total')::numeric<>5150 or (d->'invoice'->>'due_now')::numeric<>5000 then raise exception 'FAIL invoice lines';end if;
 if d->'request'->>'schedule'<>'Mondays • 5pm–8pm' or d->'request'->>'start'<>'January 2030' or jsonb_array_length(d->'request'->'bring')<1 or d->'request'->>'payment_method'<>'bank' then raise exception 'FAIL class details';end if;
 if d::text like '%000000000"%' or d::text like '%Private%' then raise exception 'FAIL private answers exposed';end if;
end$$;
rollback;
