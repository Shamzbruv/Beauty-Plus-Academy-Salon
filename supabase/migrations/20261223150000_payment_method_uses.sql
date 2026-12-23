-- Each payment method can be offered for registration (courses, tuition, events), appointments, or both.
-- Methods without a "uses" list keep working everywhere. Applies to public requests only, so
-- signed-in owners and staff can still record an arrangement made in person.
create or replace function bp_private.check_payment_use() returns trigger
language plpgsql security definer set search_path = '' as $$
declare place text;
begin
 if auth.uid() is not null or coalesce(new.payment_method, '') = '' then return new; end if;
 place = case when new.kind = 'booking' then 'appointments' else 'registration' end;
 if exists (
  select 1 from public.bp_content c, jsonb_array_elements(coalesce(c.data->'payments', '[]')) m
  where c.id = 'site-settings' and m->>'id' = new.payment_method
   and jsonb_typeof(m->'uses') = 'array' and not (m->'uses' ? place)
 ) then
  raise exception 'That payment method is not available here. Please refresh the page and choose another.';
 end if;
 return new;
end;$$;
revoke all on function bp_private.check_payment_use() from public, anon, authenticated;
drop trigger if exists bp_submission_payment_use on public.bp_submissions;
create trigger bp_submission_payment_use before insert on public.bp_submissions
 for each row execute function bp_private.check_payment_use();
