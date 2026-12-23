-- Transaction-only fixtures: everything here is rolled back.
begin;
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data) values('10000000-0000-4000-8000-000000000021','authenticated','authenticated','del-owner-fixture@example.com',now(),'{}','{}');
insert into public.bp_admins(email) values('del-owner-fixture@example.com');
update public.bp_content set data=data||'{"booking_days":[1,2,3,4,5,6,7],"booking_capacity":100,"blackout_dates":[]}' where id='shop-settings';
insert into public.bp_content(id,kind,title,status,data) values('del-svc','service','Delete fixture','published','{"price":4000}'),('del-course','course','Delete course','published','{"price":20000}');
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000021","role":"authenticated"}',true);
select public.bp_command('save_product','{"id":"30000000-0000-4000-8000-000000000021","name":"Delete shampoo","sku":"BP-QA-DELETE","price":1000,"unit_cost":400,"tax_rate":0,"stock_qty":5,"status":"published","track_stock":true}');
select public.bp_command('shift_open','{"opening_cash":0}');
select public.bp_command('sale','{"key":"40000000-0000-4000-8000-000000000021","items":[{"id":"30000000-0000-4000-8000-000000000021","qty":2}],"payments":[{"method":"cash","amount":2000}],"cash_received":2000}');
do $$
declare d text=((now() at time zone 'America/Jamaica')::date+22)::text;b1 uuid='70000000-0000-4000-8000-000000000021';b2 uuid='70000000-0000-4000-8000-000000000022';e1 uuid='70000000-0000-4000-8000-000000000023';t1 uuid='70000000-0000-4000-8000-000000000024';
 i1 public.bp_invoices;i2 public.bp_invoices;ie public.bp_invoices;io public.bp_invoices;others int;
begin
 select count(*) into others from public.bp_invoices where coalesce(customer_email,'') not like 'del-%@example.com' and order_id is distinct from (select id from public.bp_orders where idempotency_key='40000000-0000-4000-8000-000000000021');
 insert into public.bp_submissions(id,kind,content_id,name,email,phone,payment_method,data) values(b1,'booking','del-svc','Delete A','del-a@example.com','8765550000','bank',jsonb_build_object('date',d,'time','10:00')),(b2,'booking','del-svc','Delete B','del-b@example.com','8765550000','bank',jsonb_build_object('date',d,'time','12:00'));
 insert into public.bp_submissions(id,kind,content_id,name,email,phone,payment_method,data) values(e1,'enrollment','del-course','Delete C','del-c@example.com','8765550000','bank','{}');
 select * into i1 from public.bp_invoices where submission_id=b1;select * into i2 from public.bp_invoices where submission_id=b2;select * into ie from public.bp_invoices where submission_id=e1;
 insert into public.bp_submissions(id,kind,content_id,name,email,phone,payment_method,amount,data) values(t1,'tuition','del-course','Delete C','del-c@example.com','8765550000','bank',1000,jsonb_build_object('enrollment_token',ie.access_token));
 perform public.bp_delete_records(jsonb_build_object('request_id',t1));
 if exists(select 1 from public.bp_submissions where id=t1) or not exists(select 1 from public.bp_invoices where id=ie.id) then raise exception 'FAIL shared course invoice';end if;
 perform public.bp_command('payment',jsonb_build_object('invoice_id',i1.id,'amount',500,'method','bank','key','del-fixture-pay'));
 begin perform public.bp_delete_records(jsonb_build_object('invoice_ids',jsonb_build_array(i2.id,i1.id)));raise exception 'FAIL paid invoice deleted without confirmation';exception when raise_exception then if sqlerrm like 'FAIL%' then raise;end if;end;
 if not exists(select 1 from public.bp_invoices where id=i2.id) then raise exception 'FAIL partial delete';end if;
 select * into io from public.bp_invoices where order_id=(select id from public.bp_orders where idempotency_key='40000000-0000-4000-8000-000000000021');
 perform public.bp_delete_records(jsonb_build_object('confirm_paid',true,'invoice_ids',jsonb_build_array(i1.id,i2.id,io.id),'request_id',e1));
 if exists(select 1 from public.bp_submissions where id in(b1,b2,e1)) or exists(select 1 from public.bp_invoices where id in(i1.id,i2.id,io.id,ie.id)) or exists(select 1 from public.bp_email_outbox where invoice_id in(i1.id,i2.id,io.id,ie.id)) or exists(select 1 from public.bp_notifications where entity_id in(b1,b2,e1,io.order_id)) or exists(select 1 from public.bp_orders where id=io.order_id) then raise exception 'FAIL leftovers';end if;
 if (select stock_qty from public.bp_products where id='30000000-0000-4000-8000-000000000021')<>5 then raise exception 'FAIL stock not returned';end if;
 if (select count(*) from public.bp_audit where action='invoice_deleted' and entity_id in(i1.id,i2.id,io.id,ie.id))<>4 then raise exception 'FAIL activity log';end if;
 if (select count(*) from public.bp_invoices)<>others then raise exception 'FAIL other invoices touched';end if;
 perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000099","role":"authenticated"}',true);
 begin perform public.bp_delete_records(jsonb_build_object('invoice_ids',jsonb_build_array(gen_random_uuid())));raise exception 'FAIL non-owner allowed';exception when raise_exception then if sqlerrm like 'FAIL%' then raise;end if;end;
 if has_function_privilege('anon','public.bp_delete_records(jsonb)','execute') then raise exception 'FAIL visitor access';end if;
end$$;
rollback;
