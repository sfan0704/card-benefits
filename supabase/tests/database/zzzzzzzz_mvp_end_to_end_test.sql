\set ON_ERROR_STOP on

-- current_date inputs in this file model the card's default lifecycle timezone.
set timezone = 'America/New_York';

do $$
declare
  prohibited_name text;
begin
  select column_name into prohibited_name
  from information_schema.columns
  where table_schema in ('app', 'app_private', 'catalog')
    and lower(column_name) = any (array[
      'pan', 'card_number', 'last_four', 'cvv', 'cvc', 'cid', 'pin',
      'expiration_date', 'issuer_username', 'issuer_password', 'transaction_id',
      'merchant', 'balance', 'credit_limit', 'statement_balance', 'payment', 'budget'
    ])
  limit 1;
  if prohibited_name is not null then
    raise exception 'Prohibited MVP storage column exists: %', prohibited_name;
  end if;
end
$$;

insert into app_private.users (id)
values
  ('a1800000-0000-4000-8000-000000000001'),
  ('b1800000-0000-4000-8000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a1800000-0000-4000-8000-000000000001', 'https://mvp-validation.example/', 'car18-user-a'),
  ('b1800000-0000-4000-8000-000000000002', 'https://mvp-validation.example/', 'car18-user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://mvp-validation.example/","sub":"car18-user-a","role":"authenticated"}';

select set_config(
  'test.car18_card_a',
  app.add_manual_card(
    'American Express',
    'The Platinum Card',
    'CAR-18 private owner card',
    current_date - 360
  )::text,
  false
);

select app.correct_current_user_card_dates(
  current_setting('test.car18_card_a')::uuid,
  current_date - 360,
  extract(month from current_date + 5)::integer,
  extract(day from current_date + 5)::integer,
  'America/New_York'
);

select *
from app.confirm_current_user_card_product(
  current_setting('test.car18_card_a')::uuid,
  'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid
);

select set_config(
  'test.car18_period_a',
  (
    select period_id::text
    from app.list_current_user_card_benefits(current_setting('test.car18_card_a')::uuid)
    where allowance >= 1
    order by ends_on, period_id
    limit 1
  ),
  false
);

select app.set_current_user_benefit_total(
  current_setting('test.car18_period_a')::uuid,
  1
);

select set_config(
  'test.car18_offer_a',
  app.create_current_user_welcome_offer(
    current_setting('test.car18_card_a')::uuid,
    current_date - 5,
    current_date + 10,
    5000,
    80000,
    'points',
    'America/New_York'
  )::text,
  false
);

select app.set_current_user_welcome_offer_total(
  current_setting('test.car18_offer_a')::uuid,
  1000
);

select app.record_current_user_annual_review(
  current_setting('test.car18_card_a')::uuid,
  current_date,
  1000,
  800,
  1200,
  100,
  true,
  true,
  true,
  true,
  'CAR-18 synthetic end-to-end review evidence.'
);

select app.sync_current_user_reminders();
select app.deliver_current_user_in_app_reminders();

do $$
declare
  payload jsonb := app.export_current_user_data();
begin
  if (select count(*) from app.list_current_user_cards()) <> 1
     or (select count(*) from app.list_current_user_card_benefits(current_setting('test.car18_card_a')::uuid)) <> 6
     or not exists (select 1 from app.list_current_user_use_soon_benefits())
     or not exists (select 1 from app.get_current_user_card_welcome_offer(current_setting('test.car18_card_a')::uuid))
     or not exists (select 1 from app.get_current_user_card_annual_review(current_setting('test.car18_card_a')::uuid) where review_count = 1)
     or (select count(*) from app.list_current_user_reminders()) < 3 then
    raise exception 'User A could not complete the private manual MVP journey';
  end if;

  if payload ->> 'schema_version' <> '6'
     or jsonb_array_length(payload -> 'user_cards') <> 1
     or jsonb_array_length(payload -> 'benefit_periods') <> 6
     or jsonb_array_length(payload -> 'benefit_usage_events') <> 1
     or jsonb_array_length(payload -> 'welcome_offers') <> 1
     or jsonb_array_length(payload -> 'card_annual_review_events') <> 1
     or jsonb_array_length(payload -> 'reminders') < 3
     or payload::text like '%owner_user_id%'
     or payload::text like '%CAR-18 isolated user B%' then
    raise exception 'User A portable export is incomplete or crossed a tenant boundary';
  end if;

  if exists (select 1 from app.provider_connections)
     or exists (select 1 from app.external_card_accounts) then
    raise exception 'Manual MVP journey created a provider connection or external account';
  end if;
end
$$;

select set_config(
  'test.car18_reminder_a',
  (select reminder_id::text from app.list_current_user_reminders() order by reminder_id limit 1),
  false
);

set request.jwt.claims = '{"iss":"https://mvp-validation.example/","sub":"car18-user-b","role":"authenticated"}';

select set_config(
  'test.car18_card_b',
  app.add_manual_card(
    'CAR-18 Test Issuer',
    'CAR-18 Isolated Card',
    'CAR-18 isolated user B',
    null
  )::text,
  false
);

do $$
declare
  payload jsonb := app.export_current_user_data();
begin
  if (select count(*) from app.list_current_user_cards()) <> 1
     or not exists (
       select 1 from app.list_current_user_cards()
       where id = current_setting('test.car18_card_b')::uuid
     )
     or exists (
       select 1 from app.get_current_user_card(current_setting('test.car18_card_a')::uuid)
     )
     or exists (
       select 1 from app.list_current_user_card_benefits(current_setting('test.car18_card_a')::uuid)
     )
     or exists (
       select 1 from app.get_current_user_card_welcome_offer(current_setting('test.car18_card_a')::uuid)
     )
     or exists (
       select 1 from app.list_current_user_reminders()
     ) then
    raise exception 'User B observed user A private MVP state';
  end if;

  if jsonb_array_length(payload -> 'user_cards') <> 1
     or payload #>> '{user_cards,0,nickname}' <> 'CAR-18 isolated user B'
     or payload::text like '%CAR-18 private owner card%'
     or payload::text like '%owner_user_id%' then
    raise exception 'User B export omitted its card or crossed tenant boundaries';
  end if;

  begin
    perform app.set_current_user_benefit_total(current_setting('test.car18_period_a')::uuid, 2);
    raise exception 'User B changed user A benefit state';
  exception when insufficient_privilege then null;
  end;
  begin
    perform app.set_current_user_welcome_offer_total(current_setting('test.car18_offer_a')::uuid, 2);
    raise exception 'User B changed user A welcome-offer state';
  exception when insufficient_privilege then null;
  end;
  begin
    perform app.configure_current_user_reminder(current_setting('test.car18_reminder_a')::uuid, 1, true);
    raise exception 'User B changed user A reminder state';
  exception when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://mvp-validation.example/","sub":"car18-user-a","role":"authenticated"}';

do $$
declare
  first_request timestamptz;
begin
  first_request := app.request_account_deletion();
  if app.request_account_deletion() <> first_request then
    raise exception 'End-to-end account deletion request was not idempotent';
  end if;
end
$$;

reset role;

do $$
declare
  completion jsonb;
  owned_table record;
  remaining bigint;
begin
  begin
    delete from app.card_lifecycle_events
    where owner_user_id = 'a1800000-0000-4000-8000-000000000001';
    raise exception 'Root deletion bypassed append-only lifecycle history outside account deletion';
  exception
    when others then
      if sqlerrm <> 'Lifecycle history is append-only' then raise; end if;
  end;

  completion := app_private.complete_account_deletion('a1800000-0000-4000-8000-000000000001');
  if completion #>> '{deleted_counts,user_cards}' <> '1' then
    raise exception 'End-to-end deletion receipt omitted the owner card';
  end if;
  if (completion #>> '{deleted_counts,card_lifecycle_events}')::integer < 1
     or (completion #>> '{deleted_counts,reminders}')::integer < 3
     or (completion #>> '{deleted_counts,reminder_state_events}')::integer < 3 then
    raise exception 'End-to-end deletion receipt omitted append-only lifecycle or reminder history';
  end if;

  for owned_table in
    select table_schema, table_name
    from information_schema.columns
    where table_schema in ('app', 'app_private')
      and column_name = 'owner_user_id'
    order by table_schema, table_name
  loop
    execute format(
      'select count(*) from %I.%I where owner_user_id = $1',
      owned_table.table_schema,
      owned_table.table_name
    ) into remaining using 'a1800000-0000-4000-8000-000000000001'::uuid;
    if remaining <> 0 then
      raise exception 'Deleted owner remains in %.%', owned_table.table_schema, owned_table.table_name;
    end if;
  end loop;

  if not exists (
    select 1 from app_private.users
    where id = 'b1800000-0000-4000-8000-000000000002'
  ) or not exists (
    select 1 from app.user_cards
    where owner_user_id = 'b1800000-0000-4000-8000-000000000002'
      and id = current_setting('test.car18_card_b')::uuid
  ) then
    raise exception 'Deleting user A damaged isolated user B';
  end if;
end
$$;

set role authenticated;
set request.jwt.claims = '{"iss":"https://mvp-validation.example/","sub":"car18-user-a","role":"authenticated"}';

do $$
begin
  begin
    perform app.ensure_current_user();
    raise exception 'Deleted user A was reprovisioned by a stale authenticated identity';
  exception when insufficient_privilege then null;
  end;
end
$$;

reset role;

select 'CAR-18 two-user manual MVP end-to-end validation passed' as result;
