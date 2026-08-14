\set ON_ERROR_STOP on

insert into app_private.users (id)
values
  ('a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002');

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a0000000-0000-0000-0000-000000000001', 'https://identity.example/auth/v1', '10000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'https://identity.example/auth/v1', '20000000-0000-4000-8000-000000000002');

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';

do $$
begin
  if app_private.current_owner_id() <> 'a0000000-0000-0000-0000-000000000001'::uuid then
    raise exception 'JWT identity did not resolve to user A';
  end if;
end
$$;

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  nickname,
  opened_on,
  anniversary_month,
  anniversary_day,
  identification_source
)
values (
  'a1000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  '20000000-0000-0000-0000-000000000001',
  'My synthetic card',
  '2026-06-01',
  6,
  1,
  'manual'
);

insert into app.card_term_assignments (
  id,
  owner_user_id,
  user_card_id,
  card_product_version_id,
  effective_from,
  assignment_source
)
values (
  'a2000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'a1000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000001',
  '2026-06-01',
  'user_confirmed'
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
  'a3000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'a1000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-000000000001',
  '2026-08-01',
  '2026-09-01',
  25,
  'currency',
  'USD',
  'America/New_York'
);

insert into app.benefit_usage_events (
  id,
  owner_user_id,
  benefit_period_id,
  event_type,
  consumed_delta,
  reported_total,
  occurred_on
)
values (
  'a4000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'a3000000-0000-0000-0000-000000000001',
  'set_total',
  9,
  9,
  '2026-08-02'
);

do $$
begin
  if (select count(*) from app.user_cards) <> 1 then
    raise exception 'User A cannot read its own card';
  end if;
  if (select count(*) from app.benefit_usage_events) <> 1 then
    raise exception 'User A cannot read its own event';
  end if;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"20000000-0000-4000-8000-000000000002","role":"authenticated"}';

do $$
begin
  if exists (select 1 from app.user_cards) then
    raise exception 'User B can read user A card';
  end if;
  if exists (select 1 from app.benefit_periods) then
    raise exception 'User B can read user A period';
  end if;
  if exists (select 1 from app.benefit_usage_events) then
    raise exception 'User B can read user A event';
  end if;
end
$$;

do $$
begin
  begin
    insert into app.user_cards (
      owner_user_id,
      card_product_id,
      identification_source
    )
    values (
      'a0000000-0000-0000-0000-000000000001',
      '20000000-0000-0000-0000-000000000001',
      'manual'
    );
    raise exception 'User B inserted a card for user A';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  identification_source
)
values (
  'b1000000-0000-0000-0000-000000000002',
  app_private.current_owner_id(),
  '20000000-0000-0000-0000-000000000001',
  'manual'
);

do $$
begin
  begin
    insert into app.benefit_periods (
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
      app_private.current_owner_id(),
      'a1000000-0000-0000-0000-000000000001',
      '50000000-0000-0000-0000-000000000001',
      '2026-08-01',
      '2026-09-01',
      25,
      'currency',
      'USD',
      'America/New_York'
    );
    raise exception 'User B referenced user A card';
  exception
    when foreign_key_violation then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';

do $$
begin
  begin
    insert into app.benefit_usage_events (
      owner_user_id,
      benefit_period_id,
      event_type,
      consumed_delta,
      reported_total,
      occurred_on
    )
    values (
      app_private.current_owner_id(),
      'a3000000-0000-0000-0000-000000000001',
      'set_total',
      20,
      29,
      '2026-08-03'
    );
    raise exception 'Inconsistent set-total event was accepted';
  exception
    when raise_exception then
      if sqlerrm = 'Inconsistent set-total event was accepted' then raise; end if;
  end;
end
$$;

insert into app.benefit_usage_events (
  id,
  owner_user_id,
  benefit_period_id,
  event_type,
  consumed_delta,
  reverses_event_id,
  occurred_on
)
values (
  'a4000000-0000-0000-0000-000000000002',
  app_private.current_owner_id(),
  'a3000000-0000-0000-0000-000000000001',
  'reverse',
  -9,
  'a4000000-0000-0000-0000-000000000001',
  '2026-08-03'
);

do $$
begin
  begin
    update app.benefit_usage_events
    set occurred_on = '2026-08-04'
    where id = 'a4000000-0000-0000-0000-000000000001';
    raise exception 'Append-only event update was accepted';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if (
    select coalesce(sum(consumed_delta), 0)
    from app.benefit_usage_events
    where benefit_period_id = 'a3000000-0000-0000-0000-000000000001'
  ) <> 0 then
    raise exception 'Reversal did not restore the ledger total';
  end if;
end
$$;

select 'private manual ledger database tests passed' as result;
