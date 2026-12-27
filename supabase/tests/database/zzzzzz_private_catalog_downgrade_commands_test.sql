\set ON_ERROR_STOP on

-- current_date inputs in this file model the card's default lifecycle timezone.
set timezone = 'America/New_York';

insert into catalog.catalog_packages (
  id, package_key, schema_version, package_kind, content_sha256,
  review_status, approved_on, imported_by, change_summary
) values (
  'c4100000-0000-4000-8000-000000000001',
  'car-41.synthetic-downgrade-target.2026-08',
  1,
  'synthetic_fixture',
  'c410000000000000000000000000000000000000000000000000000000000001',
  'approved',
  current_date,
  'database-test',
  'Synthetic reviewed target used only for isolated downgrade command tests.'
) on conflict do nothing;

insert into catalog.card_products (id, issuer_id, slug, display_name, network)
values (
  'c4100000-0000-4000-8000-000000000002',
  'b788bb02-d0dc-5a14-b753-03ed0fcadff5',
  'car-41-synthetic-amex-green',
  'CAR-41 Synthetic Green Card',
  'American Express'
) on conflict do nothing;

insert into catalog.card_product_versions (
  id, card_product_id, version_label, effective_from, annual_fee, currency,
  verification_status, verified_at, catalog_package_id, cohort_key, next_verification_on
) values (
  'c4100000-0000-4000-8000-000000000003',
  'c4100000-0000-4000-8000-000000000002',
  'car-41-current',
  current_date - 1,
  150,
  'USD',
  'verified',
  statement_timestamp(),
  'c4100000-0000-4000-8000-000000000001',
  'public',
  current_date + 30
) on conflict do nothing;

-- Keep the synthetic target independent of the published source card's freshness.
insert into catalog.benefit_definitions (id, slug, display_name)
values (
  'c4100000-0000-4000-8000-000000000004',
  'car-41-synthetic-monthly-credit',
  'CAR-41 Synthetic Monthly Credit'
) on conflict do nothing;

insert into catalog.benefit_versions (
  id, benefit_definition_id, version_label, effective_from, allowance, unit, currency,
  schedule_kind, timezone, instructions, verification_status, verified_at,
  catalog_package_id, cohort_key, next_verification_on, enrollment_required
)
values (
  'c4100000-0000-4000-8000-000000000005',
  'c4100000-0000-4000-8000-000000000004',
  'car-41-current', current_date - 1, 25, 'currency', 'USD',
  'calendar_month', 'America/New_York', 'Synthetic credit for the tracker downgrade test.',
  'verified', statement_timestamp(), 'c4100000-0000-4000-8000-000000000001',
  'public', current_date + 30, true
) on conflict do nothing;

insert into catalog.product_version_benefits (
  card_product_version_id, benefit_definition_id, benefit_version_id
) values (
  'c4100000-0000-4000-8000-000000000003',
  'c4100000-0000-4000-8000-000000000004',
  'c4100000-0000-4000-8000-000000000005'
) on conflict do nothing;

insert into app_private.users (id)
values
  ('a4100000-0000-4000-8000-000000000001'),
  ('b4100000-0000-4000-8000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a4100000-0000-4000-8000-000000000001', 'https://downgrade.example/', 'car41-user-a'),
  ('b4100000-0000-4000-8000-000000000002', 'https://downgrade.example/', 'car41-user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://downgrade.example/","sub":"car41-user-a","role":"authenticated"}';

select set_config(
  'test.car41_source_card_id',
  app.add_manual_card(
    'American Express',
    'The Platinum Card',
    'CAR-41 source card',
    current_date - 365
  )::text,
  false
);

select *
from app.confirm_current_user_card_product(
  current_setting('test.car41_source_card_id')::uuid,
  'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid
);

select set_config(
  'test.car41_source_period_id',
  (
    select period_id::text
    from app.list_current_user_card_benefits(current_setting('test.car41_source_card_id')::uuid)
    order by period_id
    limit 1
  ),
  false
);

do $$
declare
  state record;
  target record;
  successor_id uuid;
  replay_id uuid;
begin
  select * into state
  from app.get_current_user_card_product_change(current_setting('test.car41_source_card_id')::uuid);
  if state.lifecycle_status <> 'active'
     or state.safety_ready
     or state.product_change_event_id is not null then
    raise exception 'Initial product-change state is invalid';
  end if;

  if exists (
    select 1
    from app.list_current_user_downgrade_targets(current_setting('test.car41_source_card_id')::uuid)
  ) then
    raise exception 'Downgrade targets were exposed before the safety review';
  end if;

  begin
    perform app.downgrade_current_user_card_in_tracker(
      current_setting('test.car41_source_card_id')::uuid,
      'c4100000-0000-4000-8000-000000000002',
      current_date,
      'DOWNGRADE IN TRACKER'
    );
    raise exception 'Downgrade was accepted without an annual review';
  exception when check_violation then null;
  end;

  perform app.record_current_user_annual_review(
    current_setting('test.car41_source_card_id')::uuid,
    current_date,
    1000, 800, 0, 0,
    true, false, true, true,
    'Certificate check remains unresolved.'
  );

  begin
    perform app.downgrade_current_user_card_in_tracker(
      current_setting('test.car41_source_card_id')::uuid,
      'c4100000-0000-4000-8000-000000000002',
      current_date,
      'DOWNGRADE IN TRACKER'
    );
    raise exception 'Downgrade was accepted with an unresolved review';
  exception when check_violation then null;
  end;

  perform app.record_current_user_annual_review(
    current_setting('test.car41_source_card_id')::uuid,
    current_date,
    1000, 800, 0, 0,
    true, true, true, true,
    'All four tracker safety checks are resolved.'
  );

  select * into target
  from app.list_current_user_downgrade_targets(current_setting('test.car41_source_card_id')::uuid)
  where card_product_id = 'c4100000-0000-4000-8000-000000000002';

  if target.card_product_version_id is distinct from 'c4100000-0000-4000-8000-000000000003'::uuid
     or target.issuer_name <> 'American Express'
     or target.product_name <> 'CAR-41 Synthetic Green Card'
     or target.annual_fee <> 150
     or target.currency <> 'USD'
     or target.catalog_status is distinct from 'verified' then
    raise exception 'Eligible target was not derived from the reviewed catalog';
  end if;

  begin
    perform app.downgrade_current_user_card_in_tracker(
      current_setting('test.car41_source_card_id')::uuid,
      'c4100000-0000-4000-8000-000000000002',
      current_date,
      'DOWNGRADE'
    );
    raise exception 'Downgrade accepted approximate confirmation';
  exception when check_violation then null;
  end;

  begin
    perform app.downgrade_current_user_card_in_tracker(
      current_setting('test.car41_source_card_id')::uuid,
      'c4100000-0000-4000-8000-000000000002',
      current_date + 1,
      'DOWNGRADE IN TRACKER'
    );
    raise exception 'Downgrade accepted a future date';
  exception when check_violation then null;
  end;

  successor_id := app.downgrade_current_user_card_in_tracker(
    current_setting('test.car41_source_card_id')::uuid,
    'c4100000-0000-4000-8000-000000000002',
    current_date,
    'DOWNGRADE IN TRACKER'
  );
  perform set_config('test.car41_successor_card_id', successor_id::text, false);

  replay_id := app.downgrade_current_user_card_in_tracker(
    current_setting('test.car41_source_card_id')::uuid,
    'c4100000-0000-4000-8000-000000000002',
    current_date,
    'DOWNGRADE IN TRACKER'
  );
  if replay_id <> successor_id then
    raise exception 'Identical downgrade replay did not return its successor';
  end if;

  begin
    perform app.downgrade_current_user_card_in_tracker(
      current_setting('test.car41_source_card_id')::uuid,
      'c4100000-0000-4000-8000-000000000002',
      current_date - 1,
      'DOWNGRADE IN TRACKER'
    );
    raise exception 'Conflicting downgrade replay was accepted';
  exception when check_violation then null;
  end;

  if (
    select count(*)
    from app.user_cards as card
    where card.owner_user_id = app_private.current_owner_id()
      and card.id = current_setting('test.car41_source_card_id')::uuid
      and card.lifecycle_status = 'downgraded'
  ) <> 1 then
    raise exception 'Source card was not preserved as one historical card';
  end if;

  if (
    select count(*)
    from app.user_cards as card
    where card.owner_user_id = app_private.current_owner_id()
      and card.id = successor_id
      and card.card_product_id = 'c4100000-0000-4000-8000-000000000002'
      and card.lifecycle_status = 'active'
      and card.opened_on = current_date
  ) <> 1 then
    raise exception 'Exactly one active catalog-backed successor was not created';
  end if;

  if not exists (
    select 1
    from app.benefit_periods as period
    where period.owner_user_id = app_private.current_owner_id()
      and period.user_card_id = successor_id
  ) then
    raise exception 'Successor reviewed benefit periods were not generated';
  end if;

  if exists (
    select 1
    from app.list_current_user_use_soon_benefits() as use_soon
    where use_soon.user_card_id = current_setting('test.car41_source_card_id')::uuid
  ) then
    raise exception 'Historical source card remained in Use Soon';
  end if;

  select * into state
  from app.get_current_user_card_product_change(current_setting('test.car41_source_card_id')::uuid);
  if state.lifecycle_status <> 'downgraded'
     or state.product_change_event_id is null
     or state.changed_on <> current_date
     or state.successor_user_card_id <> successor_id
     or state.successor_product_name <> 'CAR-41 Synthetic Green Card' then
    raise exception 'Historical-to-successor projection is invalid';
  end if;

  if (
    select count(*)
    from app.card_lifecycle_events as lifecycle_event
    where lifecycle_event.owner_user_id = app_private.current_owner_id()
      and lifecycle_event.user_card_id = current_setting('test.car41_source_card_id')::uuid
      and lifecycle_event.event_type = 'product_changed'
      and lifecycle_event.related_card_product_id = 'c4100000-0000-4000-8000-000000000002'
      and lifecycle_event.note = 'Catalog-backed downgrade recorded in this tracker by the owner; no issuer action was initiated.'
  ) <> 1 then
    raise exception 'Fixed product-change lifecycle evidence is invalid';
  end if;

  if app.export_current_user_data() ->> 'schema_version' <> '6'
     or jsonb_array_length(app.export_current_user_data() -> 'card_product_change_events') <> 1
     or app.export_current_user_data()::text like '%owner_user_id%' then
    raise exception 'Account export omitted or leaked product-change lineage';
  end if;

  begin
    perform app.record_current_user_retention_offer(
      current_setting('test.car41_source_card_id')::uuid,
      current_date,
      null,
      0,
      'Post-downgrade offer.'
    );
    raise exception 'Retention evidence changed after downgrade';
  exception when insufficient_privilege then null;
  end;

  begin
    perform app.record_current_user_annual_review(
      current_setting('test.car41_source_card_id')::uuid,
      current_date,
      0, 0, 0, 0,
      true, true, true, true,
      null
    );
    raise exception 'Annual review changed after downgrade';
  exception when insufficient_privilege then null;
  end;

  begin
    perform app.set_current_user_benefit_total(current_setting('test.car41_source_period_id')::uuid, 0);
    raise exception 'Benefit usage changed after downgrade';
  exception when raise_exception then
    if sqlerrm = 'Benefit usage changed after downgrade' then raise; end if;
  end;

  begin
    update app.user_cards
    set lifecycle_status = 'active'
    where id = current_setting('test.car41_source_card_id')::uuid;
    raise exception 'Authenticated role directly reopened a downgraded card';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into app.card_product_change_events (
      owner_user_id,
      from_user_card_id,
      to_user_card_id,
      changed_on,
      from_card_product_version_id,
      to_card_product_version_id
    ) values (
      app_private.current_owner_id(),
      successor_id,
      current_setting('test.car41_source_card_id')::uuid,
      current_date,
      'c4100000-0000-4000-8000-000000000003',
      '97a2aed1-01bc-5545-acca-c94852b0d714'
    );
    raise exception 'Authenticated role directly inserted product-change history';
  exception when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://downgrade.example/","sub":"car41-user-b","role":"authenticated"}';

do $$
begin
  if exists (
    select 1
    from app.get_current_user_card_product_change(current_setting('test.car41_source_card_id')::uuid)
  ) or exists (
    select 1
    from app.list_current_user_downgrade_targets(current_setting('test.car41_source_card_id')::uuid)
  ) then
    raise exception 'User B can read user A downgrade state';
  end if;

  begin
    perform app.downgrade_current_user_card_in_tracker(
      current_setting('test.car41_source_card_id')::uuid,
      'c4100000-0000-4000-8000-000000000002',
      current_date,
      'DOWNGRADE IN TRACKER'
    );
    raise exception 'User B changed user A tracker card';
  exception when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.get_current_user_card_product_change(uuid)', 'execute')
     or has_function_privilege('anon', 'app.list_current_user_downgrade_targets(uuid)', 'execute')
     or has_function_privilege('anon', 'app.downgrade_current_user_card_in_tracker(uuid,uuid,date,text)', 'execute') then
    raise exception 'Anonymous role can access private product-change commands';
  end if;
end
$$;

select 'private catalog downgrade command database tests passed' as result;
