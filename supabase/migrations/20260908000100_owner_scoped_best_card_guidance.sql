begin;

create table catalog.earning_rule_versions (
  id uuid primary key,
  card_product_version_id uuid not null references catalog.card_product_versions (id),
  category_key text not null check (category_key in ('eligible_flights', 'prepaid_amex_travel_hotels')),
  rule_label text not null check (btrim(rule_label) <> ''),
  multiplier numeric not null check (multiplier > 0),
  reward_currency text not null check (reward_currency ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  cap_kind text not null check (cap_kind in ('none', 'calendar_year')),
  cap_amount numeric,
  restriction_note text not null check (btrim(restriction_note) <> ''),
  verification_status text not null check (verification_status in ('verified', 'stale', 'disputed')),
  verified_at timestamptz not null,
  next_verification_on date not null,
  source_document_id uuid not null references catalog.source_documents (id),
  source_locator text not null check (btrim(source_locator) <> ''),
  claim_summary text not null check (btrim(claim_summary) <> ''),
  recorded_at timestamptz not null default now(),
  unique (card_product_version_id, category_key),
  check (
    (cap_kind = 'none' and cap_amount is null)
    or (cap_kind = 'calendar_year' and cap_amount > 0)
  )
);

comment on table catalog.earning_rule_versions is
  'Reviewed, effective product-version earning evidence. Rules describe categories, never user purchases.';

create trigger earning_rule_versions_append_only
before update or delete on catalog.earning_rule_versions
for each row execute function catalog.prevent_catalog_record_change();

insert into catalog.earning_rule_versions (
  id,
  card_product_version_id,
  category_key,
  rule_label,
  multiplier,
  reward_currency,
  cap_kind,
  cap_amount,
  restriction_note,
  verification_status,
  verified_at,
  next_verification_on,
  source_document_id,
  source_locator,
  claim_summary
)
values
  (
    '7d4a502d-df36-4ff0-8837-c928c70598d8',
    '97a2aed1-01bc-5545-acca-c94852b0d714',
    'eligible_flights',
    'Eligible flights booked directly or through American Express Travel',
    5,
    'membership_rewards_points',
    'calendar_year',
    500000,
    'Only eligible scheduled passenger-airline tickets booked directly with airlines or through American Express Travel qualify. The 5X rate applies to up to $500,000 of these purchases per calendar year; terms and exclusions apply.',
    'verified',
    '2026-08-16T00:00:00Z',
    '2026-09-15',
    '8e3b4e4d-3aeb-5da7-89e5-774580810d09',
    '5X Membership Rewards points section',
    'Supports 5X Membership Rewards points on eligible flights, subject to a $500,000 calendar-year purchase cap.'
  ),
  (
    '7407ed40-c36e-4dd9-b123-b1d85dcf69f2',
    '97a2aed1-01bc-5545-acca-c94852b0d714',
    'prepaid_amex_travel_hotels',
    'Prepaid hotels booked through American Express Travel',
    5,
    'membership_rewards_points',
    'none',
    null,
    'Only eligible prepaid hotel reservations booked through American Express Travel qualify. Terms and exclusions apply, and merchant coding is never guaranteed by Card Benefits.',
    'verified',
    '2026-08-16T00:00:00Z',
    '2026-09-15',
    '8e3b4e4d-3aeb-5da7-89e5-774580810d09',
    '5X Membership Rewards points section',
    'Supports 5X Membership Rewards points on eligible prepaid hotels booked through American Express Travel.'
  );

create function app.list_current_user_best_card_rules(
  input_category text,
  input_value_per_reward_unit numeric default null,
  input_cap_status text default 'unknown'
)
returns table (
  rule_id text,
  user_card_id uuid,
  card_name text,
  rule_label text,
  multiplier numeric,
  reward_currency text,
  value_per_reward_unit numeric,
  eligibility text,
  cap_status text,
  catalog_status text,
  restriction_note text,
  source_verified_on date,
  source_title text,
  source_url text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  if input_category is null
     or input_category not in ('eligible_flights', 'prepaid_amex_travel_hotels') then
    raise invalid_parameter_value using message = 'Best Card category is invalid';
  end if;
  if input_value_per_reward_unit is not null
     and (input_value_per_reward_unit < 0 or input_value_per_reward_unit > 1) then
    raise invalid_parameter_value using message = 'Reward valuation is invalid';
  end if;
  if input_cap_status is null
     or input_cap_status not in ('available', 'reached', 'unknown') then
    raise invalid_parameter_value using message = 'Cap status is invalid';
  end if;

  return query
  select
    coalesce(rule.id::text, card.id::text || ':missing:' || input_category),
    card.id,
    coalesce(card.nickname, coalesce(issuer.display_name, card.private_issuer_name) || ' ' || coalesce(product.display_name, card.private_product_name)),
    coalesce(rule.rule_label, 'No reviewed earning rule for this card and category'),
    coalesce(rule.multiplier, 0),
    coalesce(rule.reward_currency, 'unknown'),
    case when rule.id is null then null else input_value_per_reward_unit end,
    case when rule.id is null then 'unknown' else 'eligible' end,
    case
      when rule.id is null then 'unknown'
      when rule.cap_kind = 'none' then 'not_applicable'
      else input_cap_status
    end,
    case
      when rule.id is null then 'disputed'
      when rule.verification_status = 'verified'
       and rule.next_verification_on >= current_date
       and product_version.verification_status = 'verified'
       and product_version.next_verification_on >= current_date then 'verified'
      else 'stale'
    end,
    coalesce(rule.restriction_note, 'This card has no reviewed earning rule for the selected category.'),
    (rule.verified_at at time zone 'UTC')::date,
    source.title,
    source.url
  from app.user_cards as card
  left join catalog.card_products as product on product.id = card.card_product_id
  left join catalog.issuers as issuer on issuer.id = product.issuer_id
  left join lateral (
    select assignment.card_product_version_id
    from app.card_term_assignments as assignment
    where assignment.owner_user_id = owner_id
      and assignment.user_card_id = card.id
      and assignment.effective_from <= current_date
      and (assignment.effective_to is null or assignment.effective_to > current_date)
    order by assignment.effective_from desc, assignment.created_at desc, assignment.id
    limit 1
  ) as assignment on true
  left join catalog.card_product_versions as product_version
    on product_version.id = assignment.card_product_version_id
  left join catalog.earning_rule_versions as rule
    on rule.card_product_version_id = product_version.id
   and rule.category_key = input_category
  left join catalog.source_documents as source on source.id = rule.source_document_id
  where card.owner_user_id = owner_id
    and card.lifecycle_status = 'active'
  order by card.created_at, card.id;
end
$$;

revoke all on function app.list_current_user_best_card_rules(text, numeric, text) from public;
grant execute on function app.list_current_user_best_card_rules(text, numeric, text) to authenticated;

commit;
