-- Transaction-only fixtures: everything here is rolled back.
begin;
update public.bp_content set data=data||'{"deposit_percent":50,"variable_deposit":1500}' where id='site-settings';
update public.bp_content set data=data||'{"booking_days":[1,2,3,4,5,6,7],"booking_capacity":100,"blackout_dates":[]}' where id='shop-settings';
insert into public.bp_content(id,kind,title,status,data) values
('dep-own','service','Own','published','{"price":4000,"deposit_percent":30}'),
('dep-std','service','Standard','published','{"price":4000,"deposit_percent":null}'),
('dep-none','service','None','published','{"price":4000,"deposit_percent":0}'),
('dep-flat','service','Flat','published','{"deposit_amount":2000}'),
('dep-flatstd','service','Flat standard','published','{"price":null}');
do $$
declare x record;s public.bp_submissions;i public.bp_invoices;d text=((now() at time zone 'America/Jamaica')::date+20)::text;
begin
 for x in select * from (values('dep-own',1200,4000,'bank'),('dep-std',2000,4000,'bank'),('dep-none',0,4000,''),('dep-flat',2000,2000,'bank'),('dep-flatstd',1500,1500,'bank')) v(id,due,total,method) loop
  insert into public.bp_submissions(kind,content_id,name,email,phone,payment_method,amount,data) values('booking',x.id,'Deposit Fixture',x.id||'@example.com','8765550000',x.method,1,jsonb_build_object('date',d,'time','10:00')) returning * into s;
  select * into i from public.bp_invoices where submission_id=s.id;
  if s.amount<>x.due or i.due_now<>x.due or i.total<>x.total then raise exception 'FAIL % deposit % due % total %',x.id,s.amount,i.due_now,i.total;end if;
 end loop;
 begin insert into public.bp_content(id,kind,title,status,data) values('dep-bad','service','Bad','draft','{"price":1,"deposit_percent":101}');raise exception 'FAIL over 100 accepted';
 exception when raise_exception then if sqlerrm like 'FAIL%' then raise;end if;end;
end$$;
rollback;
