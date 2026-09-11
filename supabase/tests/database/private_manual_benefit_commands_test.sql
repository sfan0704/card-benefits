\set ON_ERROR_STOP on

insert into app_private.users (id)
values
  ('c9000000-0000-0000-0000-000000000001'),
  ('d9000000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('c9000000-0000-0000-0000-000000000001', 'https://benefit-command.example/', 'benefit-user-a'),
  ('d9000000-0000-0000-0000-000000000002', 'https://benefit-command.example/', 'benefit-user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://benefit-command.example/","sub":"benefit-user-a","role":"authenticated"}';

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  nickname,
  identification_source
)
values (
  'c9100000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  '20000000-0000-0000-0000-000000000001',
  'Benefit command card',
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
values (
  'c9200000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'c9100000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-000000000001',
  current_date - 1,
  current_date + 2,
  25,
  'currency',
  'USD',
  'UTC'
);

do $$
declare
  listed_benefit record;
  first_event_id uuid;
  second_event_id uuid;
begin
  select * into listed_benefit
  from app.list_current_user_card_benefits('c9100000-0000-0000-0000-000000000001');

  if listed_benefit.period_id <> 'c9200000-0000-0000-0000-000000000001'::uuid
     or listed_benefit.benefit_name <> 'Example Monthly Credit'
     or listed_benefit.usage_state <> 'unknown'
     or listed_benefit.used_amount is not null
     or listed_benefit.remaining_amount is not null
     or listed_benefit.event_count <> 0 then
    raise exception 'Unknown benefit period was not returned safely';
  end if;

  first_event_id := app.set_current_user_benefit_total(
    'c9200000-0000-0000-0000-000000000001',
    9
  );

  select * into listed_benefit
  from app.list_current_user_card_benefits('c9100000-0000-0000-0000-000000000001');

  if listed_benefit.usage_state <> 'partial'
     or listed_benefit.used_amount <> 9
     or listed_benefit.remaining_amount <> 16
     or listed_benefit.event_count <> 1 then
    raise exception 'Partial benefit usage was not replayed correctly';
  end if;

  second_event_id := app.set_current_user_benefit_total(
    'c9200000-0000-0000-0000-000000000001',
    5
  );

  if first_event_id = second_event_id
     or (select count(*) from app.benefit_usage_events where benefit_period_id = listed_benefit.period_id) <> 2
     or (select sum(consumed_delta) from app.benefit_usage_events where benefit_period_id = listed_benefit.period_id) <> 5 then
    raise exception 'Corrected total did not preserve append-only history';
  end if;

  if not exists (
    select 1 from app.list_current_user_benefit_usage_reports() as report
    where report.period_id = listed_benefit.period_id
      and report.last_reported_on = current_date
      and report.last_reported_at is not null
      and report.provenance = 'user_reported'
      and report.confidence = 'confirmed'
  ) then
    raise exception 'Latest owner usage report metadata was not returned';
  end if;

  perform app.set_current_user_benefit_total(listed_benefit.period_id, 5);
  if (select count(*) from app.benefit_usage_events where benefit_period_id = listed_benefit.period_id) <> 3 then
    raise exception 'Same-value reconfirmation did not append a fresh report';
  end if;

  select * into listed_benefit
  from app.list_current_user_card_benefits('c9100000-0000-0000-0000-000000000001');

  if listed_benefit.used_amount <> 5
     or listed_benefit.remaining_amount <> 20
     or listed_benefit.event_count <> 3 then
    raise exception 'Corrected total did not produce the expected derived usage';
  end if;

  begin
    perform app.set_current_user_benefit_total(
      'c9200000-0000-0000-0000-000000000001',
      26
    );
    raise exception 'Usage above the allowance was accepted';
  exception
    when check_violation then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://benefit-command.example/","sub":"benefit-user-b","role":"authenticated"}';

do $$
begin
  if exists (
    select 1
    from app.list_current_user_card_benefits('c9100000-0000-0000-0000-000000000001')
  ) then
    raise exception 'User B can list user A benefit periods';
  end if;

  begin
    perform app.set_current_user_benefit_total(
      'c9200000-0000-0000-0000-000000000001',
      10
    );
    raise exception 'User B appended usage to user A benefit period';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.list_current_user_card_benefits(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'app.set_current_user_benefit_total(uuid,numeric)', 'EXECUTE') then
    raise exception 'Anonymous role can execute benefit usage commands';
  end if;

  if exists (
    select 1
    from information_schema.parameters as parameter
    join information_schema.routines as routine
      using (specific_catalog, specific_schema, specific_name)
    where parameter.specific_schema = 'app'
      and routine.routine_name in ('list_current_user_card_benefits', 'set_current_user_benefit_total')
      and parameter.parameter_name ~ '(owner|transaction|merchant|balance|account|card_number|pan|cvv)'
  ) then
    raise exception 'Benefit usage commands expose a prohibited or caller-selected parameter';
  end if;
end
$$;

select 'private manual benefit command database tests passed' as result;
