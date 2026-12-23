-- Every new booking also emails the salon, with a button that opens the booking in the admin.
-- The address is owner-only; blank uses the business email.
alter table public.bp_email_templates add column if not exists recipient text not null default '';
insert into public.bp_email_templates(id,name,subject,heading,body,footer) values
('booking_alert','New booking alert (to you)','New booking: {{customer_name}} · {{service}}','You have a new booking.','{{customer_name}} just asked for an appointment. Open the booking to confirm it.','Reply to this email to write to the client directly.')
on conflict(id) do nothing;
create or replace function bp_private.request_created() returns trigger language plpgsql security definer set search_path='' as $$
declare iid uuid;alert_to text;begin
 iid=bp_private.ensure_invoice(new.id);
 insert into public.bp_notifications(kind,title,body,entity_id) values(case when new.kind in('enrollment','tuition') then 'course' else new.kind end,
 case new.kind when 'booking' then 'New appointment request' when 'enrollment' then 'New course enrollment' when 'tuition' then 'New tuition request' else 'New event registration' end,'Open the request to review its details and invoice.',new.id);
 if new.status<>'waitlisted' then perform bp_private.enqueue(iid,case when new.kind in('enrollment','tuition') then 'course' when new.kind='booking' then 'booking' else 'update' end,'request-'||new.id);end if;
 if new.kind='booking' then
  select coalesce(nullif(trim(t.recipient),''),(select data->>'email' from public.bp_content where id='site-settings')) into alert_to from public.bp_email_templates t where t.id='booking_alert' and t.enabled;
  if coalesce(alert_to,'') ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
   insert into public.bp_email_outbox(invoice_id,template_id,recipient,event_key) values(iid,'booking_alert',alert_to,'booking-alert-'||new.id) on conflict(event_key) do nothing;end if;
 end if;
 return new;end;$$;

create or replace function bp_private.server_command(p_action text,p jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;sid uuid;
begin
 if p_action='bootstrap' then insert into bp_private.runtime_config(key,value) values('worker_gateway_jwt',p->>'gateway') on conflict(key) do update set value=excluded.value;return '{"ok":true}';end if;
 if p_action='config' then select coalesce(jsonb_object_agg(key,value),'{}') into result from bp_private.runtime_config;return result;end if;
 if p_action='config_set' then
  for result in select jsonb_build_object('key',key,'value',value) from jsonb_each_text(p) loop
   insert into bp_private.runtime_config(key,value) values(result->>'key',result->>'value') on conflict(key) do update set value=excluded.value;
  end loop;
  update public.bp_email_outbox set status='pending',next_attempt_at=now(),attempts=0 where status='blocked';return '{"ok":true}';
 end if;
 if p_action='claim_emails' then
  with jobs as(select id from public.bp_email_outbox where ((status in('pending','failed') and attempts<5 and next_attempt_at<=now()) or status='processing' and locked_at<now()-interval '5 minutes') order by created_at for update skip locked limit 10),claimed as(update public.bp_email_outbox e set status='processing',attempts=e.attempts+1,locked_at=now() from jobs where e.id=jobs.id returning e.*)
  select coalesce(jsonb_agg(to_jsonb(claimed)),'[]') into result from claimed;return result;
 end if;
 if p_action='email_data' then
  select jsonb_build_object('document',bp_private.invoice_document(i.access_token),'template',to_jsonb(t),'recipient',e.recipient,'snapshot',e.snapshot,'access_token',i.access_token) into result from public.bp_email_outbox e join public.bp_invoices i on i.id=e.invoice_id join public.bp_email_templates t on t.id=e.template_id where e.id=(p->>'id')::uuid;
  -- Contact details and notes go only into the salon's own alert, never the customer's document.
  if result->'template'->>'id'='booking_alert' then
   select jsonb_set(result,'{document,booking}',jsonb_build_object('id',s.id,'service',coalesce(c.title,s.data->>'item'),'start',s.appointment_start,'name',s.name,'phone',s.phone,'email',s.email,'contact',s.data->>'preferred_contact','notes',s.data->>'notes','price',nullif(c.data->>'price','')::numeric,'deposit',s.amount,'payment_reference',s.data->>'payment_reference',
    'payment',(select m->>'label' from public.bp_content cfg,jsonb_array_elements(coalesce(cfg.data->'payments','[]')) m where cfg.id='site-settings' and m->>'id'=s.payment_method limit 1))) into result
   from public.bp_email_outbox e join public.bp_invoices i on i.id=e.invoice_id join public.bp_submissions s on s.id=i.submission_id left join public.bp_content c on c.id=s.content_id where e.id=(p->>'id')::uuid;
  end if;return result;
 end if;
 if p_action='email_result' then
  update public.bp_email_outbox set status=p->>'status',last_error=left(coalesce(p->>'error',''),1000),provider_id=coalesce(p->>'provider_id',provider_id),sent_at=case when p->>'status'='sent' then now() else sent_at end,snapshot=coalesce(p->'snapshot',snapshot),next_attempt_at=now()+case when p->>'status'='blocked' then interval '1 hour' else make_interval(mins=>least(60,attempts*attempts)) end where id=(p->>'id')::uuid;return '{"ok":true}';
 end if;
 if p_action='claim_push' then
  with jobs as(select id from bp_private.push_jobs where (status='pending' or status='failed' and attempts<3) and next_attempt_at<=now() or status='processing' and locked_at<now()-interval '5 minutes' order by next_attempt_at for update skip locked limit 30),claimed as(update bp_private.push_jobs e set status='processing',attempts=e.attempts+1,locked_at=now() from jobs where e.id=jobs.id returning e.*)
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'subscription_id',s.id,'subscription',s.subscription,'title',n.title,'body',n.body,'kind',n.kind,'entity_id',n.entity_id,'user_id',s.user_id)),'[]') into result from claimed c join public.bp_push_subscriptions s on s.id=c.subscription_id join public.bp_notifications n on n.id=c.notification_id join auth.users u on u.id=s.user_id left join public.bp_staff e on e.user_id=u.id where exists(select 1 from public.bp_admins a where a.email=lower(u.email)) or e.active and not e.force_password_change and (n.kind='booking' and e.can_book or n.kind in('sale','stock') and e.can_pos);return result;
 end if;
 if p_action='push_result' then
  if p->>'status'='expired' then delete from public.bp_push_subscriptions where id=(p->>'subscription_id')::uuid;
  else update bp_private.push_jobs set status=p->>'status',last_error=left(coalesce(p->>'error',''),500),next_attempt_at=now()+interval '5 minutes' where id=(p->>'id')::uuid;end if;return '{"ok":true}';
 end if;
 if p_action='document' then return bp_private.invoice_document((p->>'token')::uuid);end if;
 if p_action='staff_get' then select to_jsonb(s) into result from public.bp_staff s where user_id=(p->>'user_id')::uuid;return result;end if;
 if p_action='template_data' then select jsonb_build_object('template',to_jsonb(t),'business',(select data from public.bp_content where id='site-settings'),'branding',(select data from public.bp_content where id='shop-settings')) into result from public.bp_email_templates t where id=p->>'template';return result;end if;
 if p_action='staff_save' then
  if exists(select 1 from auth.users u join public.bp_admins a on a.email=lower(u.email) where u.id=(p->>'user_id')::uuid) then raise exception 'The owner account cannot be changed as an employee.';end if;
  insert into public.bp_staff(user_id,name,email,active,can_pos,can_book,can_discount,force_password_change)
  values((p->>'user_id')::uuid,p->>'name',lower(p->>'email'),coalesce((p->>'active')::boolean,true),coalesce((p->>'can_pos')::boolean,true),coalesce((p->>'can_book')::boolean,true),coalesce((p->>'can_discount')::boolean,false),coalesce((p->>'force_password_change')::boolean,true))
  on conflict(user_id) do update set name=excluded.name,active=excluded.active,can_pos=excluded.can_pos,can_book=excluded.can_book,can_discount=excluded.can_discount,force_password_change=excluded.force_password_change,updated_at=now() returning id into sid;
  if p->>'active'='false' or p->>'revoke_sessions'='true' then delete from auth.sessions where user_id=(p->>'user_id')::uuid;end if;
  insert into public.bp_audit(actor,action,entity_id,detail) values(nullif(p->>'actor','')::uuid,'employee_updated',sid,jsonb_build_object('name',p->>'name','active',p->>'active'));return jsonb_build_object('id',sid);
 end if;
 if p_action='staff_password_changed' then update public.bp_staff set force_password_change=false,updated_at=now() where user_id=(p->>'user_id')::uuid;return '{"ok":true}';end if;
 raise exception 'Unknown server action';
end;$$;
