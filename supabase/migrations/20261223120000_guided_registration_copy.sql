-- Makes the guided registration wording editable under Website pages → Academy.
-- Safe to run again: existing rows, including owner edits, are left alone.
insert into public.bp_content (id, kind, title, status, sort_order, data)
select id, 'page', left(value, 100), 'published', sort_order,
  jsonb_build_object('page', 'enroll', 'type', 'text', 'section', 'register', 'value', value)
  || case when id = 'enroll-text-reg-bring-3' then '{"binding": "registration_fee"}'::jsonb else '{}'::jsonb end
from (values
  ('enroll-text-reg-ready-title', 'To fill in this form, have:', 900),
  ('enroll-text-reg-ready-1', 'Your TRN', 901),
  ('enroll-text-reg-ready-2', 'Your phone number and email', 902),
  ('enroll-text-reg-ready-3', 'Your home address', 903),
  ('enroll-text-reg-bring-title', 'To register, you also need:', 904),
  ('enroll-text-reg-bring-1', 'A valid government-issued ID', 905),
  ('enroll-text-reg-bring-2', 'Two passport-size photos', 906),
  ('enroll-text-reg-bring-3', 'JMD $5,000 for the registration fee', 907),
  ('enroll-text-reg-step1-title', 'Which course do you want to do?', 908),
  ('enroll-text-reg-step1-help', 'Tap the box and pick one course. The details will show below it.', 909),
  ('enroll-text-reg-step2-title', 'Who is registering?', 910),
  ('enroll-text-reg-step2-help', 'Use the student’s real name, and a phone and email you check often. We use them to reach you.', 911),
  ('enroll-text-reg-step3-title', 'Where do you live, and what is your TRN?', 912),
  ('enroll-text-reg-step3-help', 'Your TRN is the 9-digit number on your TRN card. We need it to register you.', 913),
  ('enroll-text-reg-step4-title', 'How will you pay the registration fee?', 914),
  ('enroll-text-reg-step4-help', 'Do not pay yet. Pick a way to pay now. After you send this form, we show you exactly what to do.', 915),
  ('enroll-text-reg-step5-title', 'Is everything correct?', 916),
  ('enroll-text-reg-step5-help', 'Read your answers. Tap “Change” to fix anything. Then tap the big button to send.', 917),
  ('enroll-text-reg-summary-note', 'Pay the registration fee first. The course fee is a separate payment.', 918),
  ('enroll-text-reg-summary-help', 'Stuck? Message us and we will help you register.', 919)
) as copy(id, value, sort_order)
on conflict (id) do nothing;

-- The form has not opened WhatsApp for some time. Correct that promise unless the owner already changed it.
update public.bp_content
set title = 'Fill in the form below, check your details, and send it. You will get a reference number and payment',
  data = jsonb_set(data, '{value}', to_jsonb('Fill in the form below, check your details, and send it. You will get a reference number and payment instructions right away.'::text))
where id = 'enroll-text-82'
  and data->>'value' = 'Complete the form below. When you submit, WhatsApp will open with your registration details pre-filled and ready to send directly to Beauty Plus.';
