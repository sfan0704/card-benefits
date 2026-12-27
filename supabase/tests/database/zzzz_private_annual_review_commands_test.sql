\set ON_ERROR_STOP on

insert into app_private.users (id)
values
  ('a3900000-0000-0000-0000-000000000001'),
  ('b3900000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a3900000-0000-0000-0000-000000000001', 'https://annual-review.example/', 'car39-user-a'),
  ('b3900000-0000-0000-0000-000000000002', 'https://annual-review.example/', 'car39-user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://annual-review.example/","sub":"car39-user-a","role":"authenticated"}';

select set_config(
  'test.car39_card_id',
  app.add_manual_card('American Express', 'The Platinum Card', 'CAR-39 owner card', '2026-01-01')::text,
  false
);

do $$
declare
  state record;
begin
  select * into state
  from app.get_current_user_card_annual_review(current_setting('test.car39_card_id')::uuid);
  if state.ready or state.review_count <> 0 or state.latest_review_id is not null then
    raise exception 'Unconfirmed card did not return an explicit not-ready annual-review state';
  end if;
end
$$;

select *
from app.confirm_current_user_card_product(
  current_setting('test.car39_card_id')::uuid,
  'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid
);

do $$
declare
  state record;
begin
  select * into state
  from app.get_current_user_card_annual_review(current_setting('test.car39_card_id')::uuid);
  if not state.ready
     or state.current_annual_fee <> 895
     or state.current_currency <> 'USD'
     or state.current_catalog_recurring_face_value <> 1920
     or state.current_catalog_known_recurring_item_count <> 6
     or state.current_catalog_unknown_recurring_item_count <> 0
     or state.current_catalog_one_time_item_count <> 0
     or state.current_catalog_status is distinct from (
       case when state.local_today <= date '2026-09-15' then 'verified' else 'stale' end
     ) then
    raise exception 'Annual-review catalog evidence was not derived from the confirmed reviewed version';
  end if;

  if app.record_current_user_annual_review(
    current_setting('test.car39_card_id')::uuid,
    '2026-08-22',
    1000,
    800,
    1200,
    100,
    true,
    false,
    false,
    false,
    'Review certificates and move subscriptions first.'
  ) <> 1 then
    raise exception 'First annual review was not recorded';
  end if;

  if app.record_current_user_annual_review(
    current_setting('test.car39_card_id')::uuid,
    '2026-08-22',
    1000,
    800,
    1200,
    100,
    true,
    false,
    false,
    false,
    'Review certificates and move subscriptions first.'
  ) <> 0 then
    raise exception 'Identical annual review was not idempotent';
  end if;

  select * into state
  from app.get_current_user_card_annual_review(current_setting('test.car39_card_id')::uuid);
  if state.review_count <> 1
     or state.latest_annual_fee <> 895
     or state.latest_catalog_status is distinct from 'verified'
     or state.expected_recurring_value <> 1000
     or state.realized_recurring_value <> 800
     or state.first_year_only_value <> 1200
     or state.one_time_current_year_value <> 100
     or not state.points_reviewed
     or state.certificates_reviewed
     or state.benefits_reviewed
     or state.subscriptions_reviewed then
    raise exception 'Latest annual review did not preserve separate owner evidence';
  end if;

  if (
    select count(*)
    from app.card_lifecycle_events as lifecycle_event
    where lifecycle_event.owner_user_id = 'a3900000-0000-0000-0000-000000000001'
      and lifecycle_event.user_card_id = current_setting('test.car39_card_id')::uuid
      and lifecycle_event.event_type = 'annual_fee_reviewed'
      and lifecycle_event.note = 'Annual-fee review evidence recorded by the owner.'
  ) <> 1 then
    raise exception 'Annual review did not append exactly one fixed lifecycle event';
  end if;

  if app.record_current_user_annual_review(
    current_setting('test.car39_card_id')::uuid,
    '2026-08-22',
    1000,
    900,
    1200,
    100,
    true,
    false,
    true,
    false,
    'Review certificates and move subscriptions first.'
  ) <> 1 then
    raise exception 'Material annual review update was not appended';
  end if;

  if (select count(*) from app.card_annual_review_events as review
      where review.owner_user_id = 'a3900000-0000-0000-0000-000000000001'
        and review.user_card_id = current_setting('test.car39_card_id')::uuid) <> 2
     or (select count(*) from app.card_lifecycle_events as lifecycle_event
         where lifecycle_event.owner_user_id = 'a3900000-0000-0000-0000-000000000001'
           and lifecycle_event.user_card_id = current_setting('test.car39_card_id')::uuid
           and lifecycle_event.event_type = 'annual_fee_reviewed') <> 2 then
    raise exception 'Annual review history was overwritten or lifecycle evidence count drifted';
  end if;

  if app.export_current_user_data() ->> 'schema_version' <> '6'
     or jsonb_array_length(app.export_current_user_data() -> 'card_annual_review_events') <> 2
     or app.export_current_user_data()::text like '%owner_user_id%' then
    raise exception 'Account export omitted or leaked private annual-review history';
  end if;

  begin
    perform app.record_current_user_annual_review(
      current_setting('test.car39_card_id')::uuid,
      state.local_today + 1,
      0, 0, 0, 0,
      false, false, false, false,
      null
    );
    raise exception 'Future annual review date was accepted';
  exception when check_violation then null;
  end;

  begin
    perform app.record_current_user_annual_review(
      current_setting('test.car39_card_id')::uuid,
      '2026-08-22',
      -1, 0, 0, 0,
      false, false, false, false,
      null
    );
    raise exception 'Negative annual review value was accepted';
  exception when check_violation then null;
  end;

  begin
    perform app.record_current_user_annual_review(
      current_setting('test.car39_card_id')::uuid,
      '2026-08-22',
      0, 0, 0, 0,
      false, false, false, false,
      repeat('x', 2001)
    );
    raise exception 'Oversized annual review note was accepted';
  exception when check_violation then null;
  end;

  begin
    insert into app.card_annual_review_events (
      owner_user_id,
      user_card_id,
      review_on,
      card_product_version_id,
      annual_fee,
      currency,
      catalog_recurring_face_value,
      catalog_known_recurring_item_count,
      catalog_unknown_recurring_item_count,
      catalog_one_time_item_count,
      catalog_status,
      expected_recurring_value,
      realized_recurring_value,
      first_year_only_value,
      one_time_current_year_value,
      points_reviewed,
      certificates_reviewed,
      benefits_reviewed,
      subscriptions_reviewed
    ) values (
      'a3900000-0000-0000-0000-000000000001',
      current_setting('test.car39_card_id')::uuid,
      '2026-08-22',
      '1bab4910-8867-58c1-83e1-8c91df8877f1',
      895,
      'USD',
      1920,
      6, 0, 0,
      'verified',
      0, 0, 0, 0,
      false, false, false, false
    );
    raise exception 'Authenticated role directly inserted annual-review evidence';
  exception when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://annual-review.example/","sub":"car39-user-b","role":"authenticated"}';

do $$
begin
  if exists (
    select 1 from app.get_current_user_card_annual_review(current_setting('test.car39_card_id')::uuid)
  ) then
    raise exception 'User B can read user A annual-review evidence';
  end if;

  begin
    perform app.record_current_user_annual_review(
      current_setting('test.car39_card_id')::uuid,
      '2026-08-22',
      0, 0, 0, 0,
      false, false, false, false,
      null
    );
    raise exception 'User B recorded annual-review evidence for user A';
  exception when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.get_current_user_card_annual_review(uuid)', 'execute')
     or has_function_privilege(
       'anon',
       'app.record_current_user_annual_review(uuid,date,numeric,numeric,numeric,numeric,boolean,boolean,boolean,boolean,text)',
       'execute'
     ) then
    raise exception 'Anonymous role can access private annual-review commands';
  end if;
end
$$;

select 'private annual review command database tests passed' as result;
