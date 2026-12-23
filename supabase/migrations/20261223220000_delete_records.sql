-- Lets the owner permanently delete test or mistaken invoices with everything tied to them.
-- Unsold stock goes back, no email is sent, and the activity log keeps the invoice number and amount only.
create or replace function bp_private.delete_request(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 delete from bp_private.push_jobs where notification_id in(select id from public.bp_notifications where entity_id=p_id);
 delete from public.bp_notifications where entity_id=p_id;
 delete from public.bp_submissions where id=p_id;
end;$$;
revoke all on function bp_private.delete_request(uuid) from public,anon,authenticated;

create or replace function bp_private.delete_records(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.bp_submissions;i public.bp_invoices;o public.bp_orders;item public.bp_order_items;target uuid;ids uuid[];qty int;removed int=0;
begin
 if not bp_private.is_admin() then raise exception 'Only the owner can delete records.';end if;
 select coalesce(array_agg(distinct v::uuid order by v::uuid),'{}') into ids from jsonb_array_elements_text(coalesce(p->'invoice_ids','[]')) v;
 if nullif(p->>'request_id','') is not null then
  select * into s from public.bp_submissions where id=(p->>'request_id')::uuid for update;
  if not found then raise exception 'This record was already deleted.';end if;
  i=bp_private.invoice_for(s.id);
  if i.id is null or i.submission_id<>s.id then
   -- A tuition request shares its course invoice, which must stay.
   if s.payment_status='paid' then raise exception 'This tuition payment is part of a course invoice. Record a refund, or delete the whole course invoice.';end if;
   perform bp_private.delete_request(s.id);
   insert into public.bp_audit(actor,action,entity_id,detail) values(auth.uid(),'request_deleted',s.id,jsonb_build_object('kind',s.kind));
   return jsonb_build_object('deleted',1);
  end if;
  ids=ids||i.id;
 end if;
 if cardinality(ids)=0 then raise exception 'Choose at least one record to delete.';end if;
 if cardinality(ids)>200 then raise exception 'Delete up to 200 records at a time.';end if;
 foreach target in array ids loop
  select * into i from public.bp_invoices where id=target for update;
  if not found then continue;end if;
  if exists(select 1 from public.bp_payments where invoice_id=i.id) and coalesce((p->>'confirm_paid')::boolean,false)=false then
   raise exception 'Invoice BP-% has recorded payments. Confirm that you want to delete those too.',lpad(i.number::text,6,'0');end if;
  delete from public.bp_email_outbox where invoice_id=i.id;
  delete from public.bp_payments where invoice_id=i.id;
  delete from public.bp_invoices where id=i.id;
  if i.order_id is not null then
   select * into o from public.bp_orders where id=i.order_id for update;
   update public.bp_stock_movements set order_id=null where order_id=o.id;
   for item in select * from public.bp_order_items where order_id=o.id order by product_id loop
    qty=item.quantity-item.returned_qty;
    if o.status<>'cancelled' and qty>0 then
     update public.bp_products set stock_qty=stock_qty+qty,updated_at=now() where id=item.product_id and track_stock;
     if found then insert into public.bp_stock_movements(product_id,delta,reason,actor) values(item.product_id,qty,'deleted order BP-'||lpad(o.number::text,6,'0'),auth.uid());end if;
    end if;
   end loop;
   delete from bp_private.push_jobs where notification_id in(select id from public.bp_notifications where entity_id=o.id);
   delete from public.bp_notifications where entity_id=o.id;
   delete from public.bp_order_items where order_id=o.id;
   delete from public.bp_orders where id=o.id;
  end if;
  if i.submission_id is not null then
   for s in select * from public.bp_submissions where enrollment_id=i.submission_id and id<>i.submission_id loop perform bp_private.delete_request(s.id);end loop;
   perform bp_private.delete_request(i.submission_id);
  end if;
  insert into public.bp_audit(actor,action,entity_id,detail) values(auth.uid(),'invoice_deleted',i.id,jsonb_build_object('number',i.number,'kind',i.source_kind,'total',i.total,'paid',i.paid,'refunded',i.refunded));
  removed=removed+1;
 end loop;
 return jsonb_build_object('deleted',removed);
end;$$;
revoke all on function bp_private.delete_records(jsonb) from public,anon;
grant execute on function bp_private.delete_records(jsonb) to authenticated;
create or replace function public.bp_delete_records(p jsonb) returns jsonb language sql security invoker set search_path='' as $$select bp_private.delete_records(p)$$;
revoke all on function public.bp_delete_records(jsonb) from public,anon;
grant execute on function public.bp_delete_records(jsonb) to authenticated;
