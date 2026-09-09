\set ON_ERROR_STOP on

set timezone = 'UTC';

insert into app_private.users (id)
values
  ('e9000000-0000-0000-0000-000000000001'),
  ('f9000000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('e9000000-0000-0000-0000-000000000001', 'https://use-soon.example/', 'use-soon-user-a'),
  ('f9000000-0000-0000-0000-000000000002', 'https://use-soon.example/', 'use-soon-user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://use-soon.example/","sub":"use-soon-user-a","role":"authenticated"}';

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  nickname,
  identification_source
)
values (
  'e9100000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  '20000000-0000-0000-0000-000000000001',
  'Use Soon card A',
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
    'e9200000-0000-0000-0000-000000000001',
    app_private.current_owner_id(),
    'e9100000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    current_date - 2,
    current_date + 3,
    25,
    'currency',
    'USD',
    'UTC'
  ),
  (
    'e9200000-0000-0000-0000-000000000002',
    app_private.current_owner_id(),
    'e9100000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    current_date - 3,
    current_date + 10,
    25,
    'currency',
    'USD',
    'UTC'
  ),
  (
    'e9200000-0000-0000-0000-000000000003',
    app_private.current_owner_id(),
    'e9100000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    current_date - 4,
    current_date + 15,
    25,
    'currency',
    'USD',
    'UTC'
  ),
  (
    'e9200000-0000-0000-0000-000000000004',
    app_private.current_owner_id(),
    'e9100000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    current_date - 5,
    current_date + 20,
    25,
    'currency',
    'USD',
    'UTC'
  ),
  (
    'e9200000-0000-0000-0000-000000000005',
    app_private.current_owner_id(),
    'e9100000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    current_date - 6,
    current_date + 25,
    25,
    'currency',
    'USD',
    'UTC'
  ),
  (
    'e9200000-0000-0000-0000-000000000006',
    app_private.current_owner_id(),
    'e9100000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    current_date + 1,
    current_date + 2,
    25,
    'currency',
    'USD',
    'UTC'
  ),
  (
    'e9200000-0000-0000-0000-000000000007',
    app_private.current_owner_id(),
    'e9100000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    current_date - 8,
    current_date,
    25,
    'currency',
    'USD',
    'UTC'
  );

insert into app.benefit_usage_events (
  owner_user_id,
  benefit_period_id,
  event_type,
  consumed_delta,
  reported_total,
  occurred_on
)
values
  (
    app_private.current_owner_id(),
    'e9200000-0000-0000-0000-000000000002',
    'set_total',
    5,
    5,
    current_date
  ),
  (
    app_private.current_owner_id(),
    'e9200000-0000-0000-0000-000000000003',
    'set_total',
    25,
    25,
    current_date
  );

insert into app.benefit_usage_events (
  owner_user_id,
  benefit_period_id,
  event_type,
  occurred_on
)
values
  (
    app_private.current_owner_id(),
    'e9200000-0000-0000-0000-000000000004',
    'skip',
    current_date
  ),
  (
    app_private.current_owner_id(),
    'e9200000-0000-0000-0000-000000000005',
    'mark_unavailable',
    current_date
  );

do $$
declare
  queue_count integer;
  unknown_item record;
  partial_item record;
begin
  select count(*) into queue_count
  from app.list_current_user_use_soon_benefits();

  if queue_count <> 2 then
    raise exception 'Use Soon included completed, hidden, future, expired, or foreign periods';
  end if;

  select * into unknown_item
  from app.list_current_user_use_soon_benefits()
  where period_id = 'e9200000-0000-0000-0000-000000000001';

  if unknown_item.usage_state <> 'unknown'
     or unknown_item.used_amount is not null
     or unknown_item.remaining_amount is not null
     or unknown_item.issuer_name <> 'Example Bank'
     or unknown_item.product_name <> 'Example Rewards Card' then
    raise exception 'Unknown Use Soon item was not returned safely';
  end if;

  select * into partial_item
  from app.list_current_user_use_soon_benefits()
  where period_id = 'e9200000-0000-0000-0000-000000000002';

  if partial_item.usage_state <> 'partial'
     or partial_item.used_amount <> 5
     or partial_item.remaining_amount <> 20
     or partial_item.event_count <> 1 then
    raise exception 'Partial Use Soon item was not replayed correctly';
  end if;
end
$$;

set request.jwt.claims = '{"iss":"https://use-soon.example/","sub":"use-soon-user-b","role":"authenticated"}';

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  nickname,
  identification_source
)
values (
  'f9100000-0000-0000-0000-000000000002',
  app_private.current_owner_id(),
  '20000000-0000-0000-0000-000000000001',
  'Use Soon card B',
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
  'f9200000-0000-0000-0000-000000000002',
  app_private.current_owner_id(),
  'f9100000-0000-0000-0000-000000000002',
  '50000000-0000-0000-0000-000000000001',
  current_date - 2,
  current_date + 4,
  25,
  'currency',
  'USD',
  'UTC'
);

do $$
begin
  if (select count(*) from app.list_current_user_use_soon_benefits()) <> 1
     or not exists (
       select 1
       from app.list_current_user_use_soon_benefits()
       where period_id = 'f9200000-0000-0000-0000-000000000002'
     )
     or exists (
       select 1
       from app.list_current_user_use_soon_benefits()
       where user_card_id = 'e9100000-0000-0000-0000-000000000001'
     ) then
    raise exception 'User B can see User A Use Soon items';
  end if;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.list_current_user_use_soon_benefits()', 'EXECUTE') then
    raise exception 'Anonymous role can list Use Soon items';
  end if;

  if exists (
    select 1
    from information_schema.parameters as parameter
    join information_schema.routines as routine
      using (specific_catalog, specific_schema, specific_name)
    where parameter.specific_schema = 'app'
      and routine.routine_name = 'list_current_user_use_soon_benefits'
      and parameter.parameter_mode = 'IN'
  ) then
    raise exception 'Use Soon command accepts caller-selected input';
  end if;
end
$$;

select 'private Use Soon command database tests passed' as result;
