\set ON_ERROR_STOP on

begin;

insert into app_private.users (id)
values
  ('a2500000-0000-4000-8000-000000000001'),
  ('b2500000-0000-4000-8000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a2500000-0000-4000-8000-000000000001', 'https://best-card-test.example/', 'best-card-owner-a'),
  ('b2500000-0000-4000-8000-000000000002', 'https://best-card-test.example/', 'best-card-owner-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://best-card-test.example/","sub":"best-card-owner-a","role":"authenticated"}';

select set_config(
  'test.best_card_a',
  app.add_manual_card('American Express', 'The Platinum Card', 'Owner A Platinum', current_date - 30)::text,
  false
);

select *
from app.confirm_current_user_card_product(
  current_setting('test.best_card_a')::uuid,
  'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid
);

do $$
declare
  evidence record;
begin
  select * into evidence
  from app.list_current_user_best_card_rules('prepaid_amex_travel_hotels', 0.01, 'unknown');

  if evidence.user_card_id is distinct from current_setting('test.best_card_a')::uuid
     or evidence.card_name <> 'Owner A Platinum'
     or evidence.multiplier <> 5
     or evidence.reward_currency <> 'membership_rewards_points'
     or evidence.value_per_reward_unit <> 0.01
     or evidence.eligibility <> 'eligible'
     or evidence.cap_status <> 'not_applicable'
     or evidence.catalog_status is distinct from (
       case when current_date <= date '2026-09-15' then 'verified' else 'stale' end
     )
     or evidence.source_url not like 'https://www.americanexpress.com/%' then
    raise exception 'Owner A did not receive strict reviewed Best Card evidence';
  end if;

  if (select count(*) from app.list_current_user_best_card_rules('eligible_flights', 0.01, 'available')) <> 1
     or not exists (
       select 1
       from app.list_current_user_best_card_rules('eligible_flights', 0.01, 'available')
       where cap_status = 'available'
         and restriction_note like '%$500,000%'
     ) then
    raise exception 'Flight cap evidence was not preserved';
  end if;

  begin
    perform app.list_current_user_best_card_rules('dining', 0.01, 'unknown');
    raise exception 'Invalid category was accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform app.list_current_user_best_card_rules(null, 0.01, null);
    raise exception 'Null category and cap status were accepted';
  exception when invalid_parameter_value then null;
  end;
end
$$;

-- Independently exercise the fresh path with a disposable synthetic product.
reset role;

insert into catalog.card_products (id, issuer_id, slug, display_name, network)
values (
  'a2500000-0000-4000-8000-000000000004',
  '10000000-0000-0000-0000-000000000001',
  'test-best-card', 'Synthetic Best Card', 'Example Network'
);

insert into catalog.card_product_versions (
  id, card_product_id, version_label, effective_from, annual_fee, currency,
  verification_status, verified_at, catalog_package_id, cohort_key, next_verification_on
)
values (
  'a2500000-0000-4000-8000-000000000005',
  'a2500000-0000-4000-8000-000000000004',
  'test-best-card', current_date - 1, 0, 'USD', 'verified', statement_timestamp(),
  '60000000-0000-0000-0000-000000000001', 'public', current_date + 30
);

insert into catalog.earning_rule_versions (
  id, card_product_version_id, category_key, rule_label, multiplier,
  reward_currency, cap_kind, cap_amount, restriction_note, verification_status,
  verified_at, next_verification_on, source_document_id, source_locator, claim_summary
)
values (
  'a2500000-0000-4000-8000-000000000003',
  'a2500000-0000-4000-8000-000000000005',
  'eligible_flights', 'Synthetic flight rule', 3,
  'example_points', 'calendar_year', 10000, 'Synthetic cap for test coverage.', 'verified',
  statement_timestamp(), current_date + 30, '70000000-0000-0000-0000-000000000001',
  'Synthetic fixture', 'Synthetic earning rate for owner-scoped tests.'
);

set role authenticated;

select set_config(
  'test.best_card_synthetic',
  app.add_manual_card('Example Bank', 'Synthetic Best Card', 'Owner A synthetic card', current_date - 30)::text,
  false
);

select *
from app.confirm_current_user_card_product(
  current_setting('test.best_card_synthetic')::uuid,
  'a2500000-0000-4000-8000-000000000004'::uuid
);

do $$
begin
  if not exists (
    select 1
    from app.list_current_user_best_card_rules('eligible_flights', 0.01, 'available')
    where user_card_id = current_setting('test.best_card_synthetic')::uuid
      and multiplier = 3
      and reward_currency = 'example_points'
      and value_per_reward_unit = 0.01
      and eligibility = 'eligible'
      and cap_status = 'available'
      and catalog_status = 'verified'
      and source_url is not null
  ) then
    raise exception 'Owner A did not receive fresh synthetic Best Card evidence';
  end if;
end
$$;

set request.jwt.claims = '{"iss":"https://best-card-test.example/","sub":"best-card-owner-b","role":"authenticated"}';

select set_config(
  'test.best_card_b',
  app.add_manual_card('Example Bank', 'Unsupported Card', 'Owner B private card', null)::text,
  false
);

do $$
declare
  evidence record;
begin
  select * into evidence
  from app.list_current_user_best_card_rules('eligible_flights', 0.02, 'available');

  if evidence.user_card_id <> current_setting('test.best_card_b')::uuid
     or evidence.card_name <> 'Owner B private card'
     or evidence.catalog_status <> 'disputed'
     or evidence.eligibility <> 'unknown'
     or evidence.value_per_reward_unit is not null
     or evidence.source_url is not null
     or exists (
       select 1
       from app.list_current_user_best_card_rules('eligible_flights', 0.02, 'available')
       where user_card_id in (
         current_setting('test.best_card_a')::uuid,
         current_setting('test.best_card_synthetic')::uuid
       )
     ) then
    raise exception 'Best Card evidence crossed an owner boundary or invented unsupported terms';
  end if;
end
$$;

do $$
declare
  prohibited_name text;
begin
  select column_name into prohibited_name
  from information_schema.columns
  where table_schema = 'catalog'
    and table_name = 'earning_rule_versions'
    and lower(column_name) = any (array['merchant', 'purchase', 'transaction', 'balance', 'statement', 'receipt'])
  limit 1;
  if prohibited_name is not null then
    raise exception 'Best Card catalog stores prohibited purchase data: %', prohibited_name;
  end if;
end
$$;

reset role;

rollback;

select 'owner-scoped Best Card guidance database tests passed' as result;
