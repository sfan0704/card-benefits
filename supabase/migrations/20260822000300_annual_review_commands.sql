begin;

create table app.card_annual_review_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  user_card_id uuid not null,
  review_on date not null,
  card_product_version_id uuid not null references catalog.card_product_versions (id),
  annual_fee numeric(14, 2) not null check (annual_fee >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  catalog_recurring_face_value numeric(14, 2) not null check (catalog_recurring_face_value >= 0),
  catalog_known_recurring_item_count integer not null check (catalog_known_recurring_item_count >= 0),
  catalog_unknown_recurring_item_count integer not null check (catalog_unknown_recurring_item_count >= 0),
  catalog_one_time_item_count integer not null check (catalog_one_time_item_count >= 0),
  catalog_status text not null check (catalog_status in ('verified', 'stale')),
  expected_recurring_value numeric(14, 2) not null check (expected_recurring_value >= 0),
  realized_recurring_value numeric(14, 2) not null check (realized_recurring_value >= 0),
  first_year_only_value numeric(14, 2) not null check (first_year_only_value >= 0),
  one_time_current_year_value numeric(14, 2) not null check (one_time_current_year_value >= 0),
  points_reviewed boolean not null,
  certificates_reviewed boolean not null,
  benefits_reviewed boolean not null,
  subscriptions_reviewed boolean not null,
  note text check (note is null or (btrim(note) <> '' and char_length(note) <= 2000)),
  recorded_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, user_card_id, id),
  foreign key (owner_user_id, user_card_id)
    references app.user_cards (owner_user_id, id) on delete cascade
);

create index card_annual_review_events_owner_replay_idx
  on app.card_annual_review_events (owner_user_id, user_card_id, recorded_at, id);

create trigger card_annual_review_events_append_only
before update or delete on app.card_annual_review_events
for each row execute function app_private.prevent_lifecycle_event_change();

alter table app.card_annual_review_events enable row level security;

create policy card_annual_review_events_select_own on app.card_annual_review_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));

grant select on app.card_annual_review_events to authenticated;
revoke insert on app.card_lifecycle_events from authenticated;

create function app_private.card_annual_review_catalog_evidence(
  input_owner_id uuid,
  input_card_id uuid,
  input_as_of date
)
returns table (
  card_product_version_id uuid,
  annual_fee numeric,
  currency text,
  catalog_recurring_face_value numeric,
  catalog_known_recurring_item_count bigint,
  catalog_unknown_recurring_item_count bigint,
  catalog_one_time_item_count bigint,
  catalog_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  with assigned_version as (
    select product_version.*
    from app.card_term_assignments as assignment
    join catalog.card_product_versions as product_version
      on product_version.id = assignment.card_product_version_id
    join catalog.catalog_packages as product_package
      on product_package.id = product_version.catalog_package_id
     and product_package.review_status = 'approved'
    where assignment.owner_user_id = input_owner_id
      and assignment.user_card_id = input_card_id
      and assignment.effective_from <= input_as_of
      and (assignment.effective_to is null or assignment.effective_to > input_as_of)
      and product_version.verification_status in ('verified', 'stale')
      and product_version.effective_from <= input_as_of
      and (product_version.effective_to is null or product_version.effective_to > input_as_of)
    order by assignment.effective_from desc, assignment.created_at desc, assignment.id
    limit 1
  ), linked_benefits as (
    select benefit_version.*
    from assigned_version
    join catalog.product_version_benefits as linked_benefit
      on linked_benefit.card_product_version_id = assigned_version.id
    join catalog.benefit_versions as benefit_version
      on benefit_version.id = linked_benefit.benefit_version_id
    join catalog.catalog_packages as benefit_package
      on benefit_package.id = benefit_version.catalog_package_id
     and benefit_package.review_status = 'approved'
    where benefit_version.verification_status in ('verified', 'stale')
      and benefit_version.effective_from <= input_as_of
      and (benefit_version.effective_to is null or benefit_version.effective_to > input_as_of)
  ), benefit_evidence as (
    select
      coalesce(sum(
        case
          when unit = 'currency' and schedule_kind = 'calendar_month' then allowance * 12
          when unit = 'currency' and schedule_kind = 'calendar_quarter' then allowance * 4
          when unit = 'currency' and schedule_kind = 'calendar_half_year' then allowance * 2
          when unit = 'currency' and schedule_kind in ('calendar_year', 'cardmember_year') then allowance
          else 0
        end
      ), 0) as recurring_face_value,
      count(*) filter (
        where unit = 'currency'
          and schedule_kind in (
            'calendar_month',
            'calendar_quarter',
            'calendar_half_year',
            'calendar_year',
            'cardmember_year'
          )
      ) as known_recurring_count,
      count(*) filter (
        where schedule_kind <> 'one_time'
          and not (
            unit = 'currency'
            and schedule_kind in (
              'calendar_month',
              'calendar_quarter',
              'calendar_half_year',
              'calendar_year',
              'cardmember_year'
            )
          )
      ) as unknown_recurring_count,
      count(*) filter (where schedule_kind = 'one_time') as one_time_count,
      bool_or(
        verification_status <> 'verified'
        or next_verification_on is null
        or next_verification_on < input_as_of
      ) as has_stale_benefit
    from linked_benefits
  )
  select
    assigned_version.id,
    assigned_version.annual_fee,
    assigned_version.currency,
    benefit_evidence.recurring_face_value,
    benefit_evidence.known_recurring_count,
    benefit_evidence.unknown_recurring_count,
    benefit_evidence.one_time_count,
    case
      when assigned_version.verification_status = 'verified'
       and assigned_version.next_verification_on is not null
       and assigned_version.next_verification_on >= input_as_of
       and not coalesce(benefit_evidence.has_stale_benefit, false)
      then 'verified'
      else 'stale'
    end
  from assigned_version
  cross join benefit_evidence
$$;

revoke all on function app_private.card_annual_review_catalog_evidence(uuid, uuid, date) from public;

create function app.get_current_user_card_annual_review(input_card_id uuid)
returns table (
  ready boolean,
  local_today date,
  current_card_product_version_id uuid,
  current_annual_fee numeric,
  current_currency text,
  current_catalog_recurring_face_value numeric,
  current_catalog_known_recurring_item_count bigint,
  current_catalog_unknown_recurring_item_count bigint,
  current_catalog_one_time_item_count bigint,
  current_catalog_status text,
  latest_review_id uuid,
  latest_review_on date,
  latest_card_product_version_id uuid,
  latest_annual_fee numeric,
  latest_currency text,
  latest_catalog_recurring_face_value numeric,
  latest_catalog_known_recurring_item_count integer,
  latest_catalog_unknown_recurring_item_count integer,
  latest_catalog_one_time_item_count integer,
  latest_catalog_status text,
  expected_recurring_value numeric,
  realized_recurring_value numeric,
  first_year_only_value numeric,
  one_time_current_year_value numeric,
  points_reviewed boolean,
  certificates_reviewed boolean,
  benefits_reviewed boolean,
  subscriptions_reviewed boolean,
  note text,
  review_count bigint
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

  return query
  with owned_card as (
    select card.*,
      (statement_timestamp() at time zone card.lifecycle_timezone)::date as card_today
    from app.user_cards as card
    where card.owner_user_id = owner_id
      and card.id = input_card_id
  )
  select
    evidence.card_product_version_id is not null,
    card.card_today,
    evidence.card_product_version_id,
    evidence.annual_fee,
    evidence.currency,
    evidence.catalog_recurring_face_value,
    coalesce(evidence.catalog_known_recurring_item_count, 0),
    coalesce(evidence.catalog_unknown_recurring_item_count, 0),
    coalesce(evidence.catalog_one_time_item_count, 0),
    evidence.catalog_status,
    latest.id,
    latest.review_on,
    latest.card_product_version_id,
    latest.annual_fee,
    latest.currency,
    latest.catalog_recurring_face_value,
    latest.catalog_known_recurring_item_count,
    latest.catalog_unknown_recurring_item_count,
    latest.catalog_one_time_item_count,
    latest.catalog_status,
    latest.expected_recurring_value,
    latest.realized_recurring_value,
    latest.first_year_only_value,
    latest.one_time_current_year_value,
    latest.points_reviewed,
    latest.certificates_reviewed,
    latest.benefits_reviewed,
    latest.subscriptions_reviewed,
    latest.note,
    coalesce(history.review_count, 0)
  from owned_card as card
  left join lateral app_private.card_annual_review_catalog_evidence(
    owner_id,
    card.id,
    card.card_today
  ) as evidence on true
  left join lateral (
    select review.*
    from app.card_annual_review_events as review
    where review.owner_user_id = owner_id
      and review.user_card_id = card.id
    order by review.recorded_at desc, review.id desc
    limit 1
  ) as latest on true
  left join lateral (
    select count(*) as review_count
    from app.card_annual_review_events as review
    where review.owner_user_id = owner_id
      and review.user_card_id = card.id
  ) as history on true;
end
$$;

create function app.record_current_user_annual_review(
  input_card_id uuid,
  input_review_on date,
  input_expected_recurring_value numeric,
  input_realized_recurring_value numeric,
  input_first_year_only_value numeric,
  input_one_time_current_year_value numeric,
  input_points_reviewed boolean,
  input_certificates_reviewed boolean,
  input_benefits_reviewed boolean,
  input_subscriptions_reviewed boolean,
  input_note text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_card app.user_cards%rowtype;
  local_today date;
  evidence record;
  latest app.card_annual_review_events%rowtype;
  normalized_note text := nullif(btrim(input_note), '');
  review_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  if input_review_on is null
     or input_expected_recurring_value is null
     or input_realized_recurring_value is null
     or input_first_year_only_value is null
     or input_one_time_current_year_value is null
     or input_points_reviewed is null
     or input_certificates_reviewed is null
     or input_benefits_reviewed is null
     or input_subscriptions_reviewed is null
     or input_expected_recurring_value < 0
     or input_realized_recurring_value < 0
     or input_first_year_only_value < 0
     or input_one_time_current_year_value < 0
     or input_expected_recurring_value > 999999999.99
     or input_realized_recurring_value > 999999999.99
     or input_first_year_only_value > 999999999.99
     or input_one_time_current_year_value > 999999999.99
     or (normalized_note is not null and char_length(normalized_note) > 2000) then
    raise check_violation using message = 'Annual review input is invalid';
  end if;

  select card.* into target_card
  from app.user_cards as card
  where card.owner_user_id = owner_id
    and card.id = input_card_id
    and card.lifecycle_status = 'active'
  for update;

  if not found then
    raise insufficient_privilege using message = 'Card is unavailable';
  end if;

  local_today := (statement_timestamp() at time zone target_card.lifecycle_timezone)::date;
  if input_review_on > local_today
     or (target_card.opened_on is not null and input_review_on < target_card.opened_on) then
    raise check_violation using message = 'Annual review date is invalid';
  end if;

  select * into evidence
  from app_private.card_annual_review_catalog_evidence(owner_id, target_card.id, input_review_on);

  if not found then
    raise check_violation using message = 'A confirmed reviewed catalog version is required';
  end if;

  select review.* into latest
  from app.card_annual_review_events as review
  where review.owner_user_id = owner_id
    and review.user_card_id = target_card.id
  order by review.recorded_at desc, review.id desc
  limit 1;

  if found
     and row(
       latest.review_on,
       latest.card_product_version_id,
       latest.annual_fee,
       latest.currency,
       latest.catalog_recurring_face_value,
       latest.catalog_known_recurring_item_count,
       latest.catalog_unknown_recurring_item_count,
       latest.catalog_one_time_item_count,
       latest.catalog_status,
       latest.expected_recurring_value,
       latest.realized_recurring_value,
       latest.first_year_only_value,
       latest.one_time_current_year_value,
       latest.points_reviewed,
       latest.certificates_reviewed,
       latest.benefits_reviewed,
       latest.subscriptions_reviewed,
       latest.note
     ) is not distinct from row(
       input_review_on,
       evidence.card_product_version_id,
       evidence.annual_fee,
       evidence.currency,
       evidence.catalog_recurring_face_value,
       evidence.catalog_known_recurring_item_count::integer,
       evidence.catalog_unknown_recurring_item_count::integer,
       evidence.catalog_one_time_item_count::integer,
       evidence.catalog_status,
       input_expected_recurring_value,
       input_realized_recurring_value,
       input_first_year_only_value,
       input_one_time_current_year_value,
       input_points_reviewed,
       input_certificates_reviewed,
       input_benefits_reviewed,
       input_subscriptions_reviewed,
       normalized_note
     ) then
    return 0;
  end if;

  select greatest(
    clock_timestamp(),
    coalesce(max(review.recorded_at) + interval '1 microsecond', clock_timestamp())
  )
  into review_recorded_at
  from app.card_annual_review_events as review
  where review.owner_user_id = owner_id
    and review.user_card_id = target_card.id;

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
    subscriptions_reviewed,
    note,
    recorded_at,
    source_type,
    confidence
  ) values (
    owner_id,
    target_card.id,
    input_review_on,
    evidence.card_product_version_id,
    evidence.annual_fee,
    evidence.currency,
    evidence.catalog_recurring_face_value,
    evidence.catalog_known_recurring_item_count,
    evidence.catalog_unknown_recurring_item_count,
    evidence.catalog_one_time_item_count,
    evidence.catalog_status,
    input_expected_recurring_value,
    input_realized_recurring_value,
    input_first_year_only_value,
    input_one_time_current_year_value,
    input_points_reviewed,
    input_certificates_reviewed,
    input_benefits_reviewed,
    input_subscriptions_reviewed,
    normalized_note,
    review_recorded_at,
    'user_reported',
    'confirmed'
  );

  insert into app.card_lifecycle_events (
    owner_user_id,
    user_card_id,
    event_type,
    occurred_on,
    note,
    recorded_at,
    source_type,
    confidence
  ) values (
    owner_id,
    target_card.id,
    'annual_fee_reviewed',
    input_review_on,
    'Annual-fee review evidence recorded by the owner.',
    review_recorded_at,
    'user_reported',
    'confirmed'
  );

  return 1;
end
$$;

create or replace function app.export_current_user_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  export_payload jsonb;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  select jsonb_build_object(
    'schema_version', 3,
    'exported_at', now(),
    'account', jsonb_build_object(
      'created_at', app_user.created_at,
      'deletion_requested_at', app_user.deletion_requested_at
    ),
    'user_cards', coalesce((
      select jsonb_agg(to_jsonb(card) - 'owner_user_id' order by card.created_at, card.id)
      from app.user_cards as card where card.owner_user_id = owner_id
    ), '[]'::jsonb),
    'card_term_assignments', coalesce((
      select jsonb_agg(to_jsonb(assignment) - 'owner_user_id' order by assignment.created_at, assignment.id)
      from app.card_term_assignments as assignment where assignment.owner_user_id = owner_id
    ), '[]'::jsonb),
    'benefit_periods', coalesce((
      select jsonb_agg(to_jsonb(period) - 'owner_user_id' order by period.starts_on, period.id)
      from app.benefit_periods as period where period.owner_user_id = owner_id
    ), '[]'::jsonb),
    'benefit_usage_events', coalesce((
      select jsonb_agg(to_jsonb(usage_event) - 'owner_user_id' order by usage_event.recorded_at, usage_event.id)
      from app.benefit_usage_events as usage_event where usage_event.owner_user_id = owner_id
    ), '[]'::jsonb),
    'welcome_offers', coalesce((
      select jsonb_agg(to_jsonb(offer) - 'owner_user_id' order by offer.created_at, offer.id)
      from app.welcome_offers as offer where offer.owner_user_id = owner_id
    ), '[]'::jsonb),
    'welcome_offer_term_events', coalesce((
      select jsonb_agg(to_jsonb(term_event) - 'owner_user_id' order by term_event.recorded_at, term_event.id)
      from app.welcome_offer_term_events as term_event where term_event.owner_user_id = owner_id
    ), '[]'::jsonb),
    'welcome_offer_progress_events', coalesce((
      select jsonb_agg(to_jsonb(progress_event) - 'owner_user_id' order by progress_event.recorded_at, progress_event.id)
      from app.welcome_offer_progress_events as progress_event where progress_event.owner_user_id = owner_id
    ), '[]'::jsonb),
    'card_annual_review_events', coalesce((
      select jsonb_agg(to_jsonb(review) - 'owner_user_id' order by review.recorded_at, review.id)
      from app.card_annual_review_events as review where review.owner_user_id = owner_id
    ), '[]'::jsonb),
    'card_lifecycle_events', coalesce((
      select jsonb_agg(to_jsonb(lifecycle_event) - 'owner_user_id' order by lifecycle_event.recorded_at, lifecycle_event.id)
      from app.card_lifecycle_events as lifecycle_event where lifecycle_event.owner_user_id = owner_id
    ), '[]'::jsonb)
  ) into export_payload
  from app_private.users as app_user
  where app_user.id = owner_id
    and app_user.deleted_at is null;

  if export_payload is null then
    raise insufficient_privilege using message = 'Account is not active';
  end if;

  return export_payload;
end
$$;

revoke all on function app.get_current_user_card_annual_review(uuid) from public;
revoke all on function app.record_current_user_annual_review(uuid, date, numeric, numeric, numeric, numeric, boolean, boolean, boolean, boolean, text) from public;
revoke all on function app.export_current_user_data() from public;

grant execute on function app.get_current_user_card_annual_review(uuid) to authenticated;
grant execute on function app.record_current_user_annual_review(uuid, date, numeric, numeric, numeric, numeric, boolean, boolean, boolean, boolean, text) to authenticated;
grant execute on function app.export_current_user_data() to authenticated;

commit;
