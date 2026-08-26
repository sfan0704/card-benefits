\set ON_ERROR_STOP on

-- Keep PostgreSQL current_date aligned with the card's default lifecycle timezone.
-- Without this, the test is one day ahead between 00:00 and 04:00 UTC.
set timezone = 'America/New_York';

insert into app_private.users (id)
values
  ('a4000000-0000-0000-0000-000000000001'),
  ('b4000000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a4000000-0000-0000-0000-000000000001', 'https://retention.example/', 'car40-user-a'),
  ('b4000000-0000-0000-0000-000000000002', 'https://retention.example/', 'car40-user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://retention.example/","sub":"car40-user-a","role":"authenticated"}';

select set_config(
  'test.car40_card_id',
  app.add_manual_card(
    'American Express',
    'The Platinum Card',
    'CAR-40 closure card',
    current_date - 365
  )::text,
  false
);

select *
from app.confirm_current_user_card_product(
  current_setting('test.car40_card_id')::uuid,
  'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid
);

select set_config(
  'test.car40_offer_id',
  app.create_current_user_welcome_offer(
    current_setting('test.car40_card_id')::uuid,
    current_date - 30,
    current_date + 30,
    4000,
    80000,
    'points',
    'America/New_York'
  )::text,
  false
);

select set_config(
  'test.car40_period_id',
  (
    select period_id::text
    from app.list_current_user_card_benefits(current_setting('test.car40_card_id')::uuid)
    order by period_id
    limit 1
  ),
  false
);

do $$
declare
  state record;
begin
  select * into state
  from app.get_current_user_card_lifecycle_outcomes(current_setting('test.car40_card_id')::uuid);
  if state.lifecycle_status <> 'active'
     or state.closure_ready
     or state.retention_offer_count <> 0
     or state.closed_on is not null then
    raise exception 'Initial lifecycle outcome state is invalid';
  end if;

  if app.record_current_user_retention_offer(
    current_setting('test.car40_card_id')::uuid,
    current_date,
    current_date + 30,
    200,
    'Statement credit after meeting the issuer terms.'
  ) <> 1 then
    raise exception 'First retention offer was not recorded';
  end if;

  if app.record_current_user_retention_offer(
    current_setting('test.car40_card_id')::uuid,
    current_date,
    current_date + 30,
    200,
    'Statement credit after meeting the issuer terms.'
  ) <> 0 then
    raise exception 'Identical retention offer was not idempotent';
  end if;

  if app.record_current_user_retention_offer(
    current_setting('test.car40_card_id')::uuid,
    current_date,
    current_date + 30,
    250,
    'Updated estimated value after reviewing the issuer terms.'
  ) <> 1 then
    raise exception 'Material retention correction was not appended';
  end if;

  select * into state
  from app.get_current_user_card_lifecycle_outcomes(current_setting('test.car40_card_id')::uuid);
  if state.retention_offer_count <> 2
     or state.latest_retention_estimated_value <> 250
     or state.latest_retention_currency <> 'USD'
     or state.latest_retention_card_product_version_id <> '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid then
    raise exception 'Retention evidence was not derived from the confirmed catalog assignment';
  end if;

  if (
    select count(*)
    from app.card_lifecycle_events as lifecycle_event
    where lifecycle_event.owner_user_id = 'a4000000-0000-0000-0000-000000000001'
      and lifecycle_event.user_card_id = current_setting('test.car40_card_id')::uuid
      and lifecycle_event.event_type = 'retention_offer_recorded'
      and lifecycle_event.note = 'Retention-offer evidence recorded by the owner.'
  ) <> 2 then
    raise exception 'Retention evidence did not append fixed lifecycle events';
  end if;

  begin
    perform app.close_current_user_card_in_tracker(
      current_setting('test.car40_card_id')::uuid,
      current_date,
      'CLOSE IN TRACKER'
    );
    raise exception 'Closure was accepted without an annual review';
  exception when check_violation then null;
  end;

  perform app.record_current_user_annual_review(
    current_setting('test.car40_card_id')::uuid,
    current_date,
    1000, 800, 1200, 100,
    true, false, true, false,
    'Certificates and subscriptions remain unresolved.'
  );

  begin
    perform app.close_current_user_card_in_tracker(
      current_setting('test.car40_card_id')::uuid,
      current_date,
      'CLOSE IN TRACKER'
    );
    raise exception 'Closure was accepted with unresolved annual-review checks';
  exception when check_violation then null;
  end;

  perform app.record_current_user_annual_review(
    current_setting('test.car40_card_id')::uuid,
    current_date,
    1000, 800, 1200, 100,
    true, true, true, true,
    'All tracker safety checks are resolved.'
  );

  select * into state
  from app.get_current_user_card_lifecycle_outcomes(current_setting('test.car40_card_id')::uuid);
  if not state.closure_ready then
    raise exception 'Resolved annual-review checklist did not unlock tracker closure';
  end if;

  begin
    perform app.close_current_user_card_in_tracker(
      current_setting('test.car40_card_id')::uuid,
      current_date,
      'CLOSE'
    );
    raise exception 'Closure accepted the wrong confirmation';
  exception when check_violation then null;
  end;

  begin
    perform app.close_current_user_card_in_tracker(
      current_setting('test.car40_card_id')::uuid,
      current_date + 1,
      'CLOSE IN TRACKER'
    );
    raise exception 'Closure accepted a future date';
  exception when check_violation then null;
  end;

  if app.close_current_user_card_in_tracker(
    current_setting('test.car40_card_id')::uuid,
    current_date,
    'CLOSE IN TRACKER'
  ) <> 1 then
    raise exception 'Resolved card was not closed in the tracker';
  end if;

  if app.close_current_user_card_in_tracker(
    current_setting('test.car40_card_id')::uuid,
    current_date,
    'CLOSE IN TRACKER'
  ) <> 0 then
    raise exception 'Repeated tracker closure was not idempotent';
  end if;

  select * into state
  from app.get_current_user_card_lifecycle_outcomes(current_setting('test.car40_card_id')::uuid);
  if state.lifecycle_status <> 'closed'
     or state.closure_ready
     or state.closed_on <> current_date then
    raise exception 'Closed tracker state was not projected correctly';
  end if;

  if exists (
    select 1
    from app.list_current_user_use_soon_benefits() as use_soon
    where use_soon.user_card_id = current_setting('test.car40_card_id')::uuid
  ) then
    raise exception 'Closed card remained in owner Use Soon results';
  end if;

  if app.export_current_user_data() ->> 'schema_version' <> '6'
     or jsonb_array_length(app.export_current_user_data() -> 'card_retention_offer_events') <> 2
     or app.export_current_user_data()::text like '%owner_user_id%' then
    raise exception 'Account export omitted or leaked retention/closure history';
  end if;

  begin
    perform app.record_current_user_retention_offer(
      current_setting('test.car40_card_id')::uuid,
      current_date,
      null,
      0,
      'Post-closure offer.'
    );
    raise exception 'Retention offer was recorded after closure';
  exception when insufficient_privilege then null;
  end;

  begin
    perform app.record_current_user_annual_review(
      current_setting('test.car40_card_id')::uuid,
      current_date,
      0, 0, 0, 0,
      true, true, true, true,
      null
    );
    raise exception 'Annual review was recorded after closure';
  exception when insufficient_privilege then null;
  end;

  begin
    perform app.set_current_user_benefit_total(
      current_setting('test.car40_period_id')::uuid,
      0
    );
    raise exception 'Benefit usage changed after closure';
  exception when raise_exception then
    if sqlerrm = 'Benefit usage changed after closure' then raise; end if;
  end;

  begin
    perform app.set_current_user_welcome_offer_total(
      current_setting('test.car40_offer_id')::uuid,
      0
    );
    raise exception 'Welcome progress changed after closure';
  exception when raise_exception then
    if sqlerrm = 'Welcome progress changed after closure' then raise; end if;
  end;

  begin
    update app.user_cards
    set lifecycle_status = 'active'
    where id = current_setting('test.car40_card_id')::uuid;
    raise exception 'Authenticated role directly reopened a closed card';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into app.card_lifecycle_events (
      owner_user_id, user_card_id, event_type, occurred_on
    ) values (
      'a4000000-0000-0000-0000-000000000001',
      current_setting('test.car40_card_id')::uuid,
      'note',
      current_date
    );
    raise exception 'Authenticated role directly appended lifecycle history';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into app.card_retention_offer_events (
      owner_user_id,
      user_card_id,
      offered_on,
      card_product_version_id,
      estimated_value,
      currency,
      offer_summary
    ) values (
      'a4000000-0000-0000-0000-000000000001',
      current_setting('test.car40_card_id')::uuid,
      current_date,
      '97a2aed1-01bc-5545-acca-c94852b0d714',
      0,
      'USD',
      'Direct retention insert.'
    );
    raise exception 'Authenticated role directly inserted retention evidence';
  exception when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://retention.example/","sub":"car40-user-b","role":"authenticated"}';

do $$
begin
  if exists (
    select 1 from app.get_current_user_card_lifecycle_outcomes(current_setting('test.car40_card_id')::uuid)
  ) then
    raise exception 'User B can read user A retention/closure evidence';
  end if;

  begin
    perform app.record_current_user_retention_offer(
      current_setting('test.car40_card_id')::uuid,
      current_date,
      null,
      0,
      'Cross-tenant offer.'
    );
    raise exception 'User B appended retention evidence to user A card';
  exception when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.get_current_user_card_lifecycle_outcomes(uuid)', 'execute')
     or has_function_privilege('anon', 'app.record_current_user_retention_offer(uuid,date,date,numeric,text)', 'execute')
     or has_function_privilege('anon', 'app.close_current_user_card_in_tracker(uuid,date,text)', 'execute') then
    raise exception 'Anonymous role can access private lifecycle outcome commands';
  end if;
end
$$;

select 'private retention and closure command database tests passed' as result;
