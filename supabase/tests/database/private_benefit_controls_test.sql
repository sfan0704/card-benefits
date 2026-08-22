\set ON_ERROR_STOP on

insert into app_private.users (id)
values
  ('ca360000-0000-4000-8000-000000000001'),
  ('cb360000-0000-4000-8000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('ca360000-0000-4000-8000-000000000001', 'https://benefit-controls.example/', 'benefit-controls-a'),
  ('cb360000-0000-4000-8000-000000000002', 'https://benefit-controls.example/', 'benefit-controls-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://benefit-controls.example/","sub":"benefit-controls-a","role":"authenticated"}';

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  nickname,
  identification_source
)
values (
  'ca361000-0000-4000-8000-000000000001',
  app_private.current_owner_id(),
  'bbac3b88-3d98-5748-8de9-be255c7b86ab',
  'Benefit controls card',
  'manual'
);

insert into app.benefit_periods (
  id,
  owner_user_id,
  user_card_id,
  benefit_version_id,
  starts_on,
  ends_on,
  allowance,
  unit,
  currency,
  timezone
)
values
  (
    'ca362000-0000-4000-8000-000000000001',
    app_private.current_owner_id(),
    'ca361000-0000-4000-8000-000000000001',
    '3ca42afa-5b74-565d-b335-17f5798116ac',
    current_date - 1,
    current_date + 20,
    25,
    'currency',
    'USD',
    'UTC'
  ),
  (
    'ca362000-0000-4000-8000-000000000002',
    app_private.current_owner_id(),
    'ca361000-0000-4000-8000-000000000001',
    '6661e282-dac0-55ba-ab38-19473dcb36eb',
    current_date - 1,
    current_date + 2,
    300,
    'currency',
    'USD',
    'UTC'
  );

do $$
declare
  enrollment_benefit record;
  ordinary_benefit record;
begin
  select * into enrollment_benefit
  from app.list_current_user_card_benefits('ca361000-0000-4000-8000-000000000001')
  where period_id = 'ca362000-0000-4000-8000-000000000001';

  select * into ordinary_benefit
  from app.list_current_user_card_benefits('ca361000-0000-4000-8000-000000000001')
  where period_id = 'ca362000-0000-4000-8000-000000000002';

  if enrollment_benefit.enrollment_required is not true
     or enrollment_benefit.enrollment_state <> 'unknown'
     or enrollment_benefit.enrollment_event_count <> 0
     or ordinary_benefit.enrollment_required is not false
     or ordinary_benefit.enrollment_state <> 'not_required'
     or ordinary_benefit.enrollment_event_count <> 0 then
    raise exception 'Initial enrollment projection is incorrect';
  end if;
end
$$;

do $$
begin
  if app.set_current_user_benefit_enrollment(
    'ca362000-0000-4000-8000-000000000001',
    'enrolled'
  ) <> 1 then
    raise exception 'First enrollment report was not appended';
  end if;

  if app.set_current_user_benefit_enrollment(
    'ca362000-0000-4000-8000-000000000001',
    'enrolled'
  ) <> 0 then
    raise exception 'Idempotent enrollment report appended a duplicate';
  end if;

  if not exists (
    select 1
    from app.list_current_user_card_benefits('ca361000-0000-4000-8000-000000000001')
    where period_id = 'ca362000-0000-4000-8000-000000000001'
      and enrollment_state = 'enrolled'
      and enrollment_event_count = 1
  ) then
    raise exception 'Enrollment report was not projected';
  end if;

  begin
    perform app.set_current_user_benefit_enrollment(
      'ca362000-0000-4000-8000-000000000002',
      'enrolled'
    );
    raise exception 'Enrollment was accepted for a benefit that does not require it';
  exception
    when check_violation then null;
  end;

  begin
    perform app.set_current_user_benefit_enrollment(
      'ca362000-0000-4000-8000-000000000001',
      null
    );
    raise exception 'Null enrollment state was accepted';
  exception
    when check_violation then null;
  end;
end
$$;

do $$
declare
  unknown_event_count bigint;
begin
  if app.set_current_user_benefit_attention_state(
    'ca362000-0000-4000-8000-000000000001',
    'skipped'
  ) <> 1 then
    raise exception 'Skip state was not appended';
  end if;

  if app.set_current_user_benefit_attention_state(
    'ca362000-0000-4000-8000-000000000001',
    'skipped'
  ) <> 0 then
    raise exception 'Idempotent skip appended a duplicate';
  end if;

  begin
    perform app.set_current_user_benefit_attention_state(
      'ca362000-0000-4000-8000-000000000001',
      null
    );
    raise exception 'Null attention state was accepted';
  exception
    when check_violation then null;
  end;

  if not exists (
    select 1
    from app.list_current_user_card_benefits('ca361000-0000-4000-8000-000000000001')
    where period_id = 'ca362000-0000-4000-8000-000000000001'
      and usage_state = 'skipped'
  ) then
    raise exception 'Skip state was not projected';
  end if;

  if app.set_current_user_benefit_attention_state(
    'ca362000-0000-4000-8000-000000000001',
    'unavailable'
  ) <> 2 then
    raise exception 'Unavailable state did not clear skip and append unavailable';
  end if;

  if not exists (
    select 1
    from app.list_current_user_card_benefits('ca361000-0000-4000-8000-000000000001')
    where period_id = 'ca362000-0000-4000-8000-000000000001'
      and usage_state = 'unavailable'
  ) then
    raise exception 'Unavailable state was not projected';
  end if;

  if app.set_current_user_benefit_attention_state(
    'ca362000-0000-4000-8000-000000000001',
    'available'
  ) <> 1 then
    raise exception 'Restore state was not appended';
  end if;

  perform app.set_current_user_benefit_total(
    'ca362000-0000-4000-8000-000000000001',
    5
  );

  unknown_event_count := app.set_current_user_benefit_attention_state(
    'ca362000-0000-4000-8000-000000000001',
    'unknown'
  );
  if unknown_event_count <> 1 then
    raise exception 'Unknown state appended % events instead of 1', unknown_event_count;
  end if;

  if app.set_current_user_benefit_attention_state(
    'ca362000-0000-4000-8000-000000000001',
    'unknown'
  ) <> 0 then
    raise exception 'Idempotent unknown state appended a duplicate';
  end if;

  if not exists (
    select 1
    from app.list_current_user_card_benefits('ca361000-0000-4000-8000-000000000001')
    where period_id = 'ca362000-0000-4000-8000-000000000001'
      and usage_state = 'unknown'
      and used_amount is null
      and remaining_amount is null
  ) then
    raise exception 'Unknown state did not hide the prior cumulative total';
  end if;
end
$$;

do $$
begin
  if app.set_current_user_benefit_enrollment(
    'ca362000-0000-4000-8000-000000000001',
    'not_enrolled'
  ) <> 1 then
    raise exception 'Not-enrolled correction was not appended';
  end if;

  if (select period_id from app.list_current_user_use_soon_benefits() limit 1)
     <> 'ca362000-0000-4000-8000-000000000001' then
    raise exception 'Use Soon did not prioritize missing enrollment';
  end if;

  if not exists (
    select 1
    from app.list_current_user_use_soon_benefits()
    where period_id = 'ca362000-0000-4000-8000-000000000001'
      and enrollment_required
      and enrollment_state = 'not_enrolled'
      and enrollment_event_count = 2
  ) then
    raise exception 'Use Soon did not expose enrollment attention';
  end if;
end
$$;

do $$
begin
  begin
    update app.benefit_enrollment_events
    set event_type = 'mark_unknown'
    where owner_user_id = app_private.current_owner_id()
      and user_card_id = 'ca361000-0000-4000-8000-000000000001';
    raise exception 'Enrollment history was updated in place';
  exception
    when others then
      if sqlerrm = 'Enrollment history was updated in place' then raise; end if;
  end;

  begin
    delete from app.benefit_usage_events
    where owner_user_id = app_private.current_owner_id()
      and benefit_period_id = 'ca362000-0000-4000-8000-000000000001';
    raise exception 'Usage history was deleted';
  exception
    when others then
      if sqlerrm = 'Usage history was deleted' then raise; end if;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://benefit-controls.example/","sub":"benefit-controls-b","role":"authenticated"}';

do $$
begin
  if exists (
    select 1
    from app.list_current_user_card_benefits('ca361000-0000-4000-8000-000000000001')
  ) or exists (
    select 1
    from app.list_current_user_use_soon_benefits()
    where user_card_id = 'ca361000-0000-4000-8000-000000000001'
  ) then
    raise exception 'User B can read User A benefit controls';
  end if;

  begin
    perform app.set_current_user_benefit_enrollment(
      'ca362000-0000-4000-8000-000000000001',
      'enrolled'
    );
    raise exception 'User B changed User A enrollment';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform app.set_current_user_benefit_attention_state(
      'ca362000-0000-4000-8000-000000000001',
      'skipped'
    );
    raise exception 'User B changed User A benefit state';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.set_current_user_benefit_enrollment(uuid,text)', 'EXECUTE')
     or has_function_privilege('anon', 'app.set_current_user_benefit_attention_state(uuid,text)', 'EXECUTE') then
    raise exception 'Anonymous role can mutate benefit controls';
  end if;

  if exists (
    select 1
    from information_schema.parameters as parameter
    join information_schema.routines as routine
      using (specific_catalog, specific_schema, specific_name)
    where parameter.specific_schema = 'app'
      and routine.routine_name in (
        'set_current_user_benefit_enrollment',
        'set_current_user_benefit_attention_state'
      )
      and parameter.parameter_mode = 'IN'
      and parameter.parameter_name ilike '%owner%'
  ) then
    raise exception 'Benefit control command accepts a caller-selected owner';
  end if;
end
$$;

select 'private benefit control database tests passed' as result;
