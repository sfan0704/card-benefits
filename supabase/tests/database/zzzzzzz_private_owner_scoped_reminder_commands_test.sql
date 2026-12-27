\set ON_ERROR_STOP on

-- current_date inputs in this file model the card's default lifecycle timezone.
set timezone = 'America/New_York';

insert into app_private.users (id)
values
  ('a4200000-0000-4000-8000-000000000001'),
  ('b4200000-0000-4000-8000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a4200000-0000-4000-8000-000000000001', 'https://reminders.example/', 'car42-user-a'),
  ('b4200000-0000-4000-8000-000000000002', 'https://reminders.example/', 'car42-user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://reminders.example/","sub":"car42-user-a","role":"authenticated"}';

select set_config(
  'test.car42_card_id',
  app.add_manual_card(
    'American Express',
    'The Platinum Card',
    'CAR-42 owner reminder card',
    current_date - 360
  )::text,
  false
);

select app.correct_current_user_card_dates(
  current_setting('test.car42_card_id')::uuid,
  current_date - 360,
  extract(month from current_date + 5)::integer,
  extract(day from current_date + 5)::integer,
  'America/New_York'
);

select *
from app.confirm_current_user_card_product(
  current_setting('test.car42_card_id')::uuid,
  'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid
);

-- Give retry testing an upcoming period even on the final day of a calendar cycle.
reset role;

insert into app.benefit_periods (
  id, owner_user_id, user_card_id, benefit_version_id, starts_on, ends_on,
  allowance, unit, currency, timezone
)
values (
  'a4200000-0000-4000-8000-000000000003',
  'a4200000-0000-4000-8000-000000000001',
  current_setting('test.car42_card_id')::uuid,
  '50000000-0000-0000-0000-000000000001',
  current_date - 1, current_date + 20, 25, 'currency', 'USD', 'America/New_York'
);

set role authenticated;

select set_config(
  'test.car42_offer_id',
  app.create_current_user_welcome_offer(
    current_setting('test.car42_card_id')::uuid,
    current_date - 5,
    current_date + 10,
    5000,
    80000,
    'points',
    'America/New_York'
  )::text,
  false
);

do $$
declare
  first_count bigint;
  second_count bigint;
  annual_id uuid;
  benefit_id uuid;
begin
  first_count := app.sync_current_user_reminders();
  second_count := app.sync_current_user_reminders();
  if first_count < 3 or second_count <> first_count then
    raise exception 'Reminder sync was incomplete or unstable';
  end if;

  if (select count(*) from app.reminders where owner_user_id = app_private.current_owner_id() and active) <> first_count
     or (select count(*) from app.reminder_state_events where owner_user_id = app_private.current_owner_id() and event_type = 'configure') <> first_count then
    raise exception 'Repeated reminder sync duplicated definitions or default configurations';
  end if;

  if not exists (
    select 1 from app.list_current_user_reminders()
    where reason = 'benefit_expiration'
      and target_type = 'benefit_period'
      and lead_days = 7
      and action_path = '/cards/' || current_setting('test.car42_card_id')
  ) or not exists (
    select 1 from app.list_current_user_reminders()
    where reason = 'welcome_offer_deadline'
      and target_type = 'welcome_offer'
      and lead_days = 14
      and occurrence_state = 'due'
  ) or not exists (
    select 1 from app.list_current_user_reminders()
    where reason = 'annual_review'
      and target_type = 'user_card'
      and lead_days = 30
      and occurrence_state = 'due'
  ) then
    raise exception 'Benefit, welcome-offer, or annual-review reminder projection is invalid';
  end if;

  if app.deliver_current_user_in_app_reminders() < 2
     or app.deliver_current_user_in_app_reminders() <> 0 then
    raise exception 'Automatic in-app delivery was incomplete or duplicated';
  end if;
  if exists (
    select 1 from app.list_current_user_reminders()
    where occurrence_state in ('due', 'overdue') and delivery_status <> 'delivered'
  ) then
    raise exception 'Due owner reminders did not retain delivery evidence';
  end if;

  select reminder_id into annual_id
  from app.list_current_user_reminders()
  where reason = 'annual_review';
  perform set_config('test.car42_annual_id', annual_id::text, false);

  if app.configure_current_user_reminder(annual_id, 45, true) <> 1
     or app.configure_current_user_reminder(annual_id, 45, true) <> 0 then
    raise exception 'Reminder configuration was not idempotent';
  end if;
  if app.set_current_user_reminder_state(annual_id, 'disable', null) <> 1
     or app.set_current_user_reminder_state(annual_id, 'disable', null) <> 0 then
    raise exception 'Reminder mute was not idempotent';
  end if;
  if not exists (select 1 from app.list_current_user_reminders() where reminder_id = annual_id and occurrence_state = 'muted') then
    raise exception 'Muted reminder state was not projected';
  end if;
  if app.set_current_user_reminder_state(annual_id, 'enable', null) <> 1
     or app.set_current_user_reminder_state(annual_id, 'snooze', current_date + 2) <> 1
     or app.set_current_user_reminder_state(annual_id, 'snooze', current_date + 2) <> 0 then
    raise exception 'Reminder enable or snooze was not idempotent';
  end if;
  if not exists (select 1 from app.list_current_user_reminders() where reminder_id = annual_id and occurrence_state = 'snoozed') then
    raise exception 'Snoozed reminder state was not projected';
  end if;

  select occurrence.reminder_id into benefit_id
  from app.list_current_user_reminders() as occurrence
  join app.reminders as reminder on reminder.id = occurrence.reminder_id
  where reminder.target_ref = 'a4200000-0000-4000-8000-000000000003'
    and occurrence.reason = 'benefit_expiration'
    and occurrence.occurrence_state = 'upcoming'
    and occurrence.delivery_attempt_count = 0;
  if benefit_id is null or app.configure_current_user_reminder(benefit_id, 365, true) <> 1
     or not exists (
       select 1 from app.list_current_user_reminders()
       where reminder_id = benefit_id and occurrence_state = 'due'
     ) then
    raise exception 'A future benefit reminder could not be made due for retry testing';
  end if;
  perform set_config('test.car42_failed_id', benefit_id::text, false);

  begin
    perform app.set_current_user_reminder_state(annual_id, 'snooze', current_date);
    raise exception 'Invalid snooze date was accepted';
  exception when check_violation then null;
  end;
end
$$;

set role service_role;

do $$
begin
  if app_private.record_in_app_reminder_delivery_attempt(
    current_setting('test.car42_failed_id')::uuid,
    'failed',
    'render_unavailable'
  ) <> 1 then
    raise exception 'Service delivery failure was not recorded';
  end if;
  begin
    perform app_private.record_in_app_reminder_delivery_attempt(
      current_setting('test.car42_failed_id')::uuid,
      'failed',
      'unsafe_detail'
    );
    raise exception 'Unbounded delivery failure detail was accepted';
  exception when check_violation then null;
  end;
end
$$;

set role authenticated;
set request.jwt.claims = '{"iss":"https://reminders.example/","sub":"car42-user-a","role":"authenticated"}';

do $$
declare
  annual_due date;
begin
  if not exists (
    select 1 from app.list_current_user_reminders()
    where reminder_id = current_setting('test.car42_failed_id')::uuid
      and delivery_status = 'failed'
      and delivery_attempt_count = 1
      and latest_failure_code = 'render_unavailable'
  ) then
    raise exception 'Bounded in-app failure evidence was not visible to its owner';
  end if;
  if app.retry_current_user_in_app_reminder(current_setting('test.car42_failed_id')::uuid) <> 1
     or app.retry_current_user_in_app_reminder(current_setting('test.car42_failed_id')::uuid) <> 0 then
    raise exception 'Owner in-app retry was not safe and idempotent';
  end if;
  if not exists (
    select 1 from app.list_current_user_reminders()
    where reminder_id = current_setting('test.car42_failed_id')::uuid
      and delivery_status = 'delivered'
      and delivery_attempt_count = 2
      and latest_failure_code is null
  ) then
    raise exception 'Successful retry did not preserve append-only attempt evidence';
  end if;

  select due_on into annual_due
  from app.list_current_user_reminders()
  where reminder_id = current_setting('test.car42_annual_id')::uuid;
  if app.set_current_user_reminder_state(current_setting('test.car42_annual_id')::uuid, 'dismiss', null) <> 1
     or app.set_current_user_reminder_state(current_setting('test.car42_annual_id')::uuid, 'dismiss', null) <> 0 then
    raise exception 'Occurrence dismissal was not idempotent';
  end if;
  if not exists (
    select 1 from app.list_current_user_reminders()
    where reminder_id = current_setting('test.car42_annual_id')::uuid
      and occurrence_state = 'dismissed'
      and dismissed_occurrence_due_on = annual_due
  ) then
    raise exception 'Occurrence dismissal was not date-specific';
  end if;

  perform app.correct_current_user_card_dates(
    current_setting('test.car42_card_id')::uuid,
    current_date - 350,
    extract(month from current_date + 15)::integer,
    extract(day from current_date + 15)::integer,
    'America/New_York'
  );
  perform app.sync_current_user_reminders();
  if exists (
    select 1 from app.list_current_user_reminders()
    where reminder_id = current_setting('test.car42_annual_id')::uuid
      and occurrence_state = 'dismissed'
  ) then
    raise exception 'Dismissal incorrectly suppressed a corrected future occurrence';
  end if;

  perform app.set_current_user_welcome_offer_state(current_setting('test.car42_offer_id')::uuid, 'completed');
  perform app.sync_current_user_reminders();
  if exists (select 1 from app.list_current_user_reminders() where reason = 'welcome_offer_deadline') then
    raise exception 'Completed welcome offer remained in active reminders';
  end if;

  if app.export_current_user_data() ->> 'schema_version' <> '6'
     or jsonb_array_length(app.export_current_user_data() -> 'reminders') < 3
     or jsonb_array_length(app.export_current_user_data() -> 'reminder_state_events') < 3
     or jsonb_array_length(app.export_current_user_data() -> 'reminder_delivery_events') < 3
     or app.export_current_user_data()::text like '%owner_user_id%' then
    raise exception 'Account export omitted or leaked private reminder history';
  end if;

  begin
    insert into app.reminders (owner_user_id, target_type, target_ref, reason, title)
    values (app_private.current_owner_id(), 'user_card', gen_random_uuid()::text, 'annual_review', 'Direct reminder');
    raise exception 'Authenticated role directly inserted a reminder definition';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into app.reminder_state_events (owner_user_id, reminder_id, event_type)
    values (app_private.current_owner_id(), current_setting('test.car42_annual_id')::uuid, 'disable');
    raise exception 'Authenticated role directly inserted reminder state';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into app.reminder_delivery_events (
      owner_user_id, reminder_id, occurrence_due_on, attempt_number, delivery_status
    ) values (
      app_private.current_owner_id(), current_setting('test.car42_annual_id')::uuid, current_date, 99, 'delivered'
    );
    raise exception 'Authenticated role directly inserted delivery evidence';
  exception when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://reminders.example/","sub":"car42-user-b","role":"authenticated"}';

do $$
begin
  if exists (select 1 from app.list_current_user_reminders())
     or exists (select 1 from app.reminders)
     or exists (select 1 from app.reminder_delivery_events) then
    raise exception 'User B can read user A reminders or delivery evidence';
  end if;
  begin
    perform app.configure_current_user_reminder(current_setting('test.car42_annual_id')::uuid, 10, true);
    raise exception 'User B configured user A reminder';
  exception when insufficient_privilege then null;
  end;
  begin
    perform app.retry_current_user_in_app_reminder(current_setting('test.car42_failed_id')::uuid);
    raise exception 'User B retried user A delivery';
  exception when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.sync_current_user_reminders()', 'execute')
     or has_function_privilege('anon', 'app.deliver_current_user_in_app_reminders()', 'execute')
     or has_function_privilege('anon', 'app.list_current_user_reminders()', 'execute')
     or has_function_privilege('anon', 'app.configure_current_user_reminder(uuid,integer,boolean)', 'execute')
     or has_function_privilege('anon', 'app.set_current_user_reminder_state(uuid,text,date)', 'execute')
     or has_function_privilege('anon', 'app.retry_current_user_in_app_reminder(uuid)', 'execute')
     or has_function_privilege('authenticated', 'app_private.record_in_app_reminder_delivery_attempt(uuid,text,text)', 'execute') then
    raise exception 'Reminder command privilege boundary is too broad';
  end if;
  if not has_function_privilege('service_role', 'app_private.record_in_app_reminder_delivery_attempt(uuid,text,text)', 'execute') then
    raise exception 'Bounded service delivery helper is unavailable';
  end if;
end
$$;
