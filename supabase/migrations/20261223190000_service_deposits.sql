-- Each service can set its own deposit: a percentage of its price, or an amount when it has no price.
-- Blank keeps the standard deposit from Business settings; 0 means no deposit.
create or replace function bp_private.validate_submission() returns trigger language plpgsql security definer set search_path='' as $$
declare item public.bp_content; cfg jsonb; field jsonb; answer text; capacity int; attendees int; max_price numeric;
begin
 new.updated_at=now();new.email=lower(trim(new.email));
 if tg_op='UPDATE' then
  if new.payment_status is distinct from old.payment_status and coalesce(current_setting('bp.payment_update',true),'')<>'yes' then raise exception 'Record payments through the linked invoice.';end if;
  if not bp_private.is_admin() and (old.kind<>'booking' or not bp_private.operator('booking')) then raise exception 'Booking or owner access required';end if;return new;
 end if;
 if not bp_private.is_admin() then
  new.created_at=now();new.payment_status='pending';new.status='new';new.admin_notes='';
  if (select count(*) from public.bp_submissions where lower(email)=new.email and created_at>now()-interval '10 minutes')>=5 then raise exception 'Too many requests. Please wait ten minutes.';end if;
 end if;
 if new.content_id is null and new.kind<>'inquiry' then raise exception 'Please choose an item.';end if;
 if new.content_id is not null then
  select * into item from public.bp_content where id=new.content_id and status='published' for update;
  if not found then raise exception 'This item is no longer available.';end if;
  if (new.kind='event' and item.kind<>'event') or (new.kind='booking' and item.kind<>'service') or (new.kind in ('enrollment','tuition') and item.kind<>'course') then raise exception 'Item type mismatch';end if;
 end if;
 select data into cfg from public.bp_content where id='site-settings';
 if new.payment_method<>'' and not exists(select 1 from jsonb_array_elements(coalesce(cfg->'payments','[]')) p where p->>'id'=new.payment_method and (p->>'enabled')::boolean) then raise exception 'Please choose an available payment method.';end if;
 if new.kind='event' then
  if coalesce((item.data->>'registration_open')::boolean,true)=false or (nullif(item.data->>'registration_deadline','') is not null and (item.data->>'registration_deadline')::timestamptz<now()) or (nullif(item.data->>'starts_at','') is not null and (item.data->>'starts_at')::timestamptz<now()) then raise exception 'Registration has closed.';end if;
  new.amount=coalesce((item.data->>'price')::numeric,0);
  new.form_snapshot=coalesce(item.data->'fields','[]');
  for field in select * from jsonb_array_elements(new.form_snapshot) loop
   answer=trim(coalesce(new.data->'answers'->>(field->>'id'),''));
   if coalesce((field->>'required')::boolean,false) and answer='' then raise exception 'Please complete: %',field->>'label';end if;
   if length(answer)>3000 then raise exception 'An answer is too long.';end if;
   if answer<>'' and field->>'type'='select' and not exists(select 1 from jsonb_array_elements_text(field->'options') v where v=answer) then raise exception 'Please choose a listed option for %',field->>'label';end if;
   if answer<>'' and field->>'type'='email' and answer !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Please enter a valid email.';end if;
   if answer<>'' and field->>'type'='checkbox' and answer<>'true' then raise exception 'Please tick: %',field->>'label';end if;
  end loop;
  capacity=coalesce((item.data->>'capacity')::int,0);
  select count(*) into attendees from public.bp_submissions where content_id=item.id and status not in ('cancelled','waitlisted');
  if capacity>0 and attendees>=capacity then
   if coalesce((item.data->>'waitlist')::boolean,false) then new.status='waitlisted';else raise exception 'This event is full.';end if;
  end if;
 elsif new.kind='booking' then
  if nullif(new.data->>'date','') is null or (new.data->>'date')::date<(now() at time zone 'America/Jamaica')::date then raise exception 'Choose a future appointment date.';end if;
  new.amount=case when nullif(item.data->>'price','') is null
   then coalesce(nullif(item.data->>'deposit_amount','')::numeric,(cfg->>'variable_deposit')::numeric,1500)
   else round((item.data->>'price')::numeric*coalesce(nullif(item.data->>'deposit_percent','')::numeric,(cfg->>'deposit_percent')::numeric,50)/100,2) end;
 elsif new.kind='enrollment' then new.amount=coalesce((cfg->>'registration_fee')::numeric,5000);
 elsif new.kind='tuition' then
  max_price=coalesce(nullif(item.data->>'kit_price','')::numeric,(item.data->>'price')::numeric);
  if nullif(new.data->>'enrollment_token','') is not null then select greatest(total-paid,0) into max_price from public.bp_invoices where access_token=(new.data->>'enrollment_token')::uuid;end if;
  if new.amount<=0 or new.amount>max_price then raise exception 'Enter a tuition amount within the course fee.';end if;
 else new.amount=0;
 end if;
 if new.amount>0 and new.payment_method='' then raise exception 'Choose how you would like to pay.';end if;
 return new;
end;$$;

create or replace function bp_private.validate_content() returns trigger language plpgsql security invoker set search_path='' as $$
declare amount numeric; p jsonb;
begin
 if new.kind in ('service','course','event') then
  amount=nullif(new.data->>'price','')::numeric;
  if amount<0 or (new.kind in ('course','event') and amount is null) then raise exception 'Enter a valid price, or 0 for free.';end if;
 end if;
 if new.kind='service' and (coalesce(nullif(new.data->>'deposit_percent','')::numeric,0) not between 0 and 100 or coalesce(nullif(new.data->>'deposit_amount','')::numeric,0)<0) then raise exception 'Enter a deposit from 0 to 100 percent, or an amount of 0 or more.';end if;
 if new.kind='event' and (coalesce((new.data->>'capacity')::numeric,0)<0 or coalesce((new.data->>'capacity')::numeric,0)<>trunc(coalesce((new.data->>'capacity')::numeric,0))) then raise exception 'Capacity must be a whole number, 0 or greater.';end if;
 if new.kind='promotion' and nullif(new.data->>'starts_at','') is not null and nullif(new.data->>'ends_at','') is not null and (new.data->>'ends_at')::timestamptz<=(new.data->>'starts_at')::timestamptz then raise exception 'Promotion end must follow its start.';end if;
 if new.kind='settings' then
  if (new.data->>'deposit_percent')::numeric not between 0 and 100 or (new.data->>'registration_fee')::numeric<0 or (new.data->>'variable_deposit')::numeric<0 then raise exception 'Invalid fee or deposit settings';end if;
  for p in select * from jsonb_array_elements(coalesce(new.data->'payments','[]')) loop
   if coalesce(p->>'url','')<>'' and p->>'url' !~ '^https://' then raise exception 'Payment links must use HTTPS.';end if;
  end loop;
 end if;
 return new;
end;$$;

-- Booking page wording, editable under Website pages → Salon. Owner edits are left alone.
insert into public.bp_content (id, kind, title, status, sort_order, data)
select id, 'page', left(value, 100), 'published', sort_order,
  jsonb_build_object('page', 'salon', 'type', 'text', 'section', 'book', 'value', value)
from (values
  ('salon-text-book-step1-title', 'Which service do you want?', 900),
  ('salon-text-book-step1-help', 'Tap the box and pick one service. The price will show below it.', 901),
  ('salon-text-book-step2-title', 'When do you want to come?', 902),
  ('salon-text-book-step2-help', 'Pick a day first. Then we show you the times that are free.', 903),
  ('salon-text-book-step3-title', 'Who is the booking for?', 904),
  ('salon-text-book-step3-help', 'Use a phone and email you check often. We use them to confirm your appointment.', 905),
  ('salon-text-book-step4-title', 'How will you pay the deposit?', 906),
  ('salon-text-book-step4-help', 'Do not pay yet. Pick a way to pay now. After you send this form, we show you exactly what to do.', 907),
  ('salon-text-book-step5-title', 'Is everything correct?', 908),
  ('salon-text-book-step5-help', 'Read your answers. Tap “Change” to fix anything. Then tap the big button to send.', 909),
  ('salon-text-book-summary-title', 'Your booking', 910),
  ('salon-text-book-summary-help', 'Updates as you fill in the form', 911),
  ('salon-text-book-summary-note', 'The salon confirms your appointment after you send your booking.', 912)
) as copy(id, value, sort_order)
on conflict (id) do nothing;
update public.bp_content set title='Pick your service and time, check your details, and send. You will get a reference number and paymen', data=jsonb_set(data,'{value}',to_jsonb('Pick your service and time, check your details, and send. You will get a reference number and payment instructions right away.'::text))
where id='salon-text-43' and data->>'value' like '%will open WhatsApp pre-filled%';
