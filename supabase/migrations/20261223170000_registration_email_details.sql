-- Registration emails, PDFs and invoice pages show the class, payment steps and what to bring.
create or replace function bp_private.invoice_document(p_token uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('invoice',to_jsonb(i)-'access_token','business',(select data from public.bp_content where id='site-settings'),'branding',(select data from public.bp_content where id='shop-settings'),
 'request',(select jsonb_build_object('kind',s.kind,'content_id',s.content_id,'date',s.data->>'date','time',s.data->>'time','status',s.status,'appointment_start',s.appointment_start)
  || case when s.kind='enrollment' then jsonb_build_object('reference',s.id,'course',coalesce(c.title,s.data->>'item'),'schedule',s.data->>'schedule','start',c.data->>'start','approach',s.data->>'approach','kit',coalesce(s.data->>'kit','')='true','payment_method',s.payment_method,
   'bring',(select coalesce(jsonb_agg(replace(b.data->>'value','JMD $5,000','JMD $'||to_char(coalesce((select (cfg.data->>'registration_fee')::numeric from public.bp_content cfg where cfg.id='site-settings'),5000),'FM999,999,990')) order by b.sort_order),'[]') from public.bp_content b where b.id like 'enroll-text-reg-bring-_' and b.status='published')) else '{}'::jsonb end
  from public.bp_submissions s left join public.bp_content c on c.id=s.content_id where s.id=i.submission_id),
 'order',(select jsonb_build_object('number',o.number,'status',o.status,'delivery',o.delivery_snapshot,'address',o.address) from public.bp_orders o where o.id=i.order_id)) from public.bp_invoices i where i.access_token=p_token;
$$;

-- New course invoices list the course fee and registration fee as separate lines. Totals are unchanged.
create or replace function bp_private.ensure_invoice(p_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare s public.bp_submissions;i public.bp_invoices;c public.bp_content;cfg jsonb;amount numeric;label text;fee numeric;lines jsonb;
begin
 select * into s from public.bp_submissions where id=p_id;
 select * into i from public.bp_invoices where submission_id=coalesce(s.enrollment_id,s.id);
 if found then
  if s.kind='tuition' then update public.bp_invoices set due_now=least(s.amount,greatest(total-paid,0)),updated_at=now() where id=i.id;end if;
  return i.id;end if;
 select * into c from public.bp_content where id=s.content_id;
 select data into cfg from public.bp_content where id='site-settings';
 amount=s.amount;label=coalesce(c.title,s.data->>'item',initcap(s.kind));
 if s.kind='booking' then amount=coalesce(nullif(c.data->>'price','')::numeric,s.amount);
 elsif s.kind='enrollment' then
  fee=coalesce((cfg->>'registration_fee')::numeric,5000);
  amount=coalesce(case when s.data->>'kit'='true' then nullif(c.data->>'kit_price','')::numeric else null end,(c.data->>'price')::numeric,0);
  if s.data->>'kit'='true' and nullif(c.data->>'kit_price','') is not null then label=label||' (with training kit)';end if;
 end if;
 lines=jsonb_build_array(jsonb_build_object('name',label,'quantity',1,'unit_price',amount,'line_total',amount));
 if fee>0 then
  lines=jsonb_build_array(jsonb_build_object('name','Registration fee','quantity',1,'unit_price',fee,'line_total',fee))||lines;
  amount=amount+fee;
 end if;
 insert into public.bp_invoices(source_kind,submission_id,customer_name,customer_email,customer_phone,items,subtotal,total,due_now)
 values(case when s.kind in('enrollment','tuition') then 'course' else s.kind end,s.id,s.name,s.email,s.phone,lines,amount,amount,least(amount,s.amount)) returning id into i.id;
 return i.id;
end;$$;

-- Navy and the academy logo replace the original defaults. Colours or logos the owner chose are kept.
update public.bp_content set data=data
 || case when data->>'email_accent'='#183d3c' then '{"email_accent":"#071a52"}'::jsonb else '{}'::jsonb end
 || case when data->>'invoice_accent'='#183d3c' then '{"invoice_accent":"#071a52"}'::jsonb else '{}'::jsonb end
 || case when coalesce(data->>'email_logo','')='' then '{"email_logo":"https://beautyplusacademyandsalon.com/assets/email-logo.png"}'::jsonb else '{}'::jsonb end
 || case when coalesce(data->>'invoice_logo','')='' then '{"invoice_logo":"https://beautyplusacademyandsalon.com/assets/email-logo.png"}'::jsonb else '{}'::jsonb end
where id='shop-settings' and (data->>'email_accent'='#183d3c' or data->>'invoice_accent'='#183d3c' or coalesce(data->>'email_logo','')='' or coalesce(data->>'invoice_logo','')='');
