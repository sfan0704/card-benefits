\set ON_ERROR_STOP on

insert into app.reminders (
  id,
  owner_user_id,
  target_type,
  target_ref,
  reason,
  title,
  source_type
)
values (
  'ab000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000001',
  'benefit_period',
  'a3000000-0000-0000-0000-000000000001',
  'benefit_expiration',
  'Use the monthly credit',
  'stored_state'
);

insert into app.reminder_state_events (
  id,
  owner_user_id,
  reminder_id,
  event_type,
  due_on,
  lead_days,
  configured_enabled
)
values (
  'ab100000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000001',
  'ab000000-0000-0000-0000-000000000001',
  'configure',
  '2026-08-31',
  14,
  true
);

insert into app.reminder_state_events (
  id,
  owner_user_id,
  reminder_id,
  event_type,
  snoozed_until
)
values (
  'ab100000-0000-0000-0000-000000000002',
  'a0000000-0000-0000-0000-000000000001',
  'ab000000-0000-0000-0000-000000000001',
  'snooze',
  '2026-08-25'
);

insert into app.reminder_state_events (
  id,
  owner_user_id,
  reminder_id,
  event_type,
  dismissed_occurrence_due_on
)
values (
  'ab100000-0000-0000-0000-000000000003',
  'a0000000-0000-0000-0000-000000000001',
  'ab000000-0000-0000-0000-000000000001',
  'dismiss_occurrence',
  '2026-08-31'
);

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-a","role":"authenticated"}';

do $$
begin
  if (select count(*) from app.reminders) <> 1 then
    raise exception 'User A cannot read its reminder';
  end if;
  if (select count(*) from app.reminder_state_events) <> 3 then
    raise exception 'User A cannot read its reminder state history';
  end if;

  begin
    insert into app.reminder_state_events (
      owner_user_id,
      reminder_id,
      event_type,
      due_on,
      lead_days,
      configured_enabled,
      snoozed_until
    )
    values (
      app_private.current_owner_id(),
      'ab000000-0000-0000-0000-000000000001',
      'configure',
      '2026-08-31',
      14,
      true,
      '2026-08-25'
    );
    raise exception 'Authenticated role directly inserted reminder state';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-b","role":"authenticated"}';

do $$
begin
  if exists (select 1 from app.reminders) then
    raise exception 'User B can read user A reminder';
  end if;
  if exists (select 1 from app.reminder_state_events) then
    raise exception 'User B can read user A reminder history';
  end if;

  begin
    insert into app.reminder_state_events (
      owner_user_id,
      reminder_id,
      event_type
    )
    values (
      app_private.current_owner_id(),
      'ab000000-0000-0000-0000-000000000001',
      'disable'
    );
    raise exception 'User B changed user A reminder';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  begin
    update app.reminder_state_events
    set occurred_at = clock_timestamp()
    where id = 'ab100000-0000-0000-0000-000000000001';
    raise exception 'Reminder history was edited in place';
  exception
    when raise_exception then
      if sqlerrm = 'Reminder history was edited in place' then raise; end if;
  end;

  begin
    delete from app.reminder_state_events
    where id = 'ab100000-0000-0000-0000-000000000003';
    raise exception 'Reminder history was deleted';
  exception
    when raise_exception then
      if sqlerrm = 'Reminder history was deleted' then raise; end if;
  end;
end
$$;

select 'private reminder database tests passed' as result;
