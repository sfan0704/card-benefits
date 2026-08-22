begin;

create table app.card_retention_offer_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  user_card_id uuid not null,
  offered_on date not null,
  expires_on date,
  card_product_version_id uuid not null references catalog.card_product_versions (id),
  estimated_value numeric(14, 2) not null check (estimated_value >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  offer_summary text not null check (btrim(offer_summary) <> '' and char_length(offer_summary) <= 1000),
  recorded_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, user_card_id, id),
  foreign key (owner_user_id, user_card_id)
    references app.user_cards (owner_user_id, id) on delete cascade,
  check (expires_on is null or expires_on >= offered_on)
);

create index card_retention_offer_events_owner_replay_idx
  on app.card_retention_offer_events (owner_user_id, user_card_id, recorded_at, id);

create trigger card_retention_offer_events_append_only
before update or delete on app.card_retention_offer_events
for each row execute function app_private.prevent_lifecycle_event_change();

alter table app.card_retention_offer_events enable row level security;

create policy card_retention_offer_events_select_own on app.card_retention_offer_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));

grant select on app.card_retention_offer_events to authenticated;

create function app_private.require_active_card_for_benefit_usage_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_card_id uuid;
  target_status text;
begin
  select period.user_card_id into target_card_id
  from app.benefit_periods as period
  where period.owner_user_id = new.owner_user_id
    and period.id = new.benefit_period_id;

  if not found then
    return new;
  end if;

  select card.lifecycle_status into target_status
  from app.user_cards as card
  where card.owner_user_id = new.owner_user_id
    and card.id = target_card_id
  for share;

  if found and target_status <> 'active' then
    raise exception 'Benefit card is not active';
  end if;
  return new;
end
$$;

create function app_private.require_active_card_for_enrollment_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_status text;
begin
  select card.lifecycle_status into target_status
  from app.user_cards as card
  where card.owner_user_id = new.owner_user_id
    and card.id = new.user_card_id
  for share;

  if found and target_status <> 'active' then
    raise exception 'Enrollment card is not active';
  end if;
  return new;
end
$$;

create function app_private.require_active_card_for_welcome_offer_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_status text;
begin
  select card.lifecycle_status into target_status
  from app.welcome_offers as offer
  join app.user_cards as card
    on card.owner_user_id = new.owner_user_id
   and card.id = offer.user_card_id
  where offer.owner_user_id = new.owner_user_id
    and offer.id = new.welcome_offer_id
  for share of card;

  if found and target_status <> 'active' then
    raise exception 'Welcome-offer card is not active';
  end if;
  return new;
end
$$;

revoke all on function app_private.require_active_card_for_benefit_usage_event() from public;
revoke all on function app_private.require_active_card_for_enrollment_event() from public;
revoke all on function app_private.require_active_card_for_welcome_offer_event() from public;

create trigger benefit_usage_events_active_card_before_insert
before insert on app.benefit_usage_events
for each row execute function app_private.require_active_card_for_benefit_usage_event();

create trigger benefit_enrollment_events_active_card_before_insert
before insert on app.benefit_enrollment_events
for each row execute function app_private.require_active_card_for_enrollment_event();

create trigger welcome_offer_progress_events_active_card_before_insert
before insert on app.welcome_offer_progress_events
for each row execute function app_private.require_active_card_for_welcome_offer_event();

create trigger welcome_offer_term_events_active_card_before_insert
before insert on app.welcome_offer_term_events
for each row execute function app_private.require_active_card_for_welcome_offer_event();

create function app.get_current_user_card_lifecycle_outcomes(input_card_id uuid)
returns table (
  lifecycle_status text,
  local_today date,
  latest_retention_offer_id uuid,
  latest_retention_offered_on date,
  latest_retention_expires_on date,
  latest_retention_card_product_version_id uuid,
  latest_retention_estimated_value numeric,
  latest_retention_currency text,
  latest_retention_offer_summary text,
  retention_offer_count bigint,
  latest_annual_review_id uuid,
  latest_annual_review_on date,
  points_reviewed boolean,
  certificates_reviewed boolean,
  benefits_reviewed boolean,
  subscriptions_reviewed boolean,
  closure_ready boolean,
  closed_on date,
  lifecycle_event_count bigint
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
  select
    card.lifecycle_status,
    (statement_timestamp() at time zone card.lifecycle_timezone)::date,
    retention.id,
    retention.offered_on,
    retention.expires_on,
    retention.card_product_version_id,
    retention.estimated_value,
    retention.currency,
    retention.offer_summary,
    coalesce(retention_history.event_count, 0),
    annual_review.id,
    annual_review.review_on,
    annual_review.points_reviewed,
    annual_review.certificates_reviewed,
    annual_review.benefits_reviewed,
    annual_review.subscriptions_reviewed,
    card.lifecycle_status = 'active'
      and annual_review.id is not null
      and annual_review.points_reviewed
      and annual_review.certificates_reviewed
      and annual_review.benefits_reviewed
      and annual_review.subscriptions_reviewed,
    closure.occurred_on,
    coalesce(lifecycle_history.event_count, 0)
  from app.user_cards as card
  left join lateral (
    select offer.*
    from app.card_retention_offer_events as offer
    where offer.owner_user_id = owner_id
      and offer.user_card_id = card.id
    order by offer.recorded_at desc, offer.id desc
    limit 1
  ) as retention on true
  left join lateral (
    select count(*) as event_count
    from app.card_retention_offer_events as offer
    where offer.owner_user_id = owner_id
      and offer.user_card_id = card.id
  ) as retention_history on true
  left join lateral (
    select review.*
    from app.card_annual_review_events as review
    where review.owner_user_id = owner_id
      and review.user_card_id = card.id
    order by review.recorded_at desc, review.id desc
    limit 1
  ) as annual_review on true
  left join lateral (
    select lifecycle_event.occurred_on
    from app.card_lifecycle_events as lifecycle_event
    where lifecycle_event.owner_user_id = owner_id
      and lifecycle_event.user_card_id = card.id
      and lifecycle_event.event_type = 'closed'
    order by lifecycle_event.recorded_at desc, lifecycle_event.id desc
    limit 1
  ) as closure on true
  left join lateral (
    select count(*) as event_count
    from app.card_lifecycle_events as lifecycle_event
    where lifecycle_event.owner_user_id = owner_id
      and lifecycle_event.user_card_id = card.id
  ) as lifecycle_history on true
  where card.owner_user_id = owner_id
    and card.id = input_card_id;
end
$$;

create function app.record_current_user_retention_offer(
  input_card_id uuid,
  input_offered_on date,
  input_expires_on date,
  input_estimated_value numeric,
  input_offer_summary text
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
  latest app.card_retention_offer_events%rowtype;
  normalized_summary text := btrim(input_offer_summary);
  event_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  if input_offered_on is null
     or input_estimated_value is null
     or input_estimated_value < 0
     or input_estimated_value > 999999999.99
     or normalized_summary is null
     or char_length(normalized_summary) not between 1 and 1000
     or (input_expires_on is not null and input_expires_on < input_offered_on) then
    raise check_violation using message = 'Retention-offer input is invalid';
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
  if input_offered_on > local_today
     or (target_card.opened_on is not null and input_offered_on < target_card.opened_on) then
    raise check_violation using message = 'Retention-offer date is invalid';
  end if;

  select * into evidence
  from app_private.card_annual_review_catalog_evidence(owner_id, target_card.id, input_offered_on);
  if not found then
    raise check_violation using message = 'A confirmed reviewed catalog version is required';
  end if;

  select offer.* into latest
  from app.card_retention_offer_events as offer
  where offer.owner_user_id = owner_id
    and offer.user_card_id = target_card.id
  order by offer.recorded_at desc, offer.id desc
  limit 1;

  if found
     and row(
       latest.offered_on,
       latest.expires_on,
       latest.card_product_version_id,
       latest.estimated_value,
       latest.currency,
       latest.offer_summary
     ) is not distinct from row(
       input_offered_on,
       input_expires_on,
       evidence.card_product_version_id,
       input_estimated_value,
       evidence.currency,
       normalized_summary
     ) then
    return 0;
  end if;

  select greatest(
    clock_timestamp(),
    coalesce(max(offer.recorded_at) + interval '1 microsecond', clock_timestamp())
  ) into event_recorded_at
  from app.card_retention_offer_events as offer
  where offer.owner_user_id = owner_id
    and offer.user_card_id = target_card.id;

  insert into app.card_retention_offer_events (
    owner_user_id,
    user_card_id,
    offered_on,
    expires_on,
    card_product_version_id,
    estimated_value,
    currency,
    offer_summary,
    recorded_at,
    source_type,
    confidence
  ) values (
    owner_id,
    target_card.id,
    input_offered_on,
    input_expires_on,
    evidence.card_product_version_id,
    input_estimated_value,
    evidence.currency,
    normalized_summary,
    event_recorded_at,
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
    'retention_offer_recorded',
    input_offered_on,
    'Retention-offer evidence recorded by the owner.',
    event_recorded_at,
    'user_reported',
    'confirmed'
  );

  return 1;
end
$$;

create function app.close_current_user_card_in_tracker(
  input_card_id uuid,
  input_closed_on date,
  input_confirmation text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_card app.user_cards%rowtype;
  latest_review app.card_annual_review_events%rowtype;
  local_today date;
  event_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  if input_confirmation is distinct from 'CLOSE IN TRACKER' or input_closed_on is null then
    raise check_violation using message = 'Tracker closure confirmation is invalid';
  end if;

  select card.* into target_card
  from app.user_cards as card
  where card.owner_user_id = owner_id
    and card.id = input_card_id
  for update;

  if not found then
    raise insufficient_privilege using message = 'Card is unavailable';
  end if;
  if target_card.lifecycle_status = 'closed' then
    return 0;
  end if;
  if target_card.lifecycle_status <> 'active' then
    raise check_violation using message = 'Only an active card can be closed in the tracker';
  end if;

  local_today := (statement_timestamp() at time zone target_card.lifecycle_timezone)::date;
  if input_closed_on > local_today
     or (target_card.opened_on is not null and input_closed_on < target_card.opened_on) then
    raise check_violation using message = 'Tracker closure date is invalid';
  end if;

  select review.* into latest_review
  from app.card_annual_review_events as review
  where review.owner_user_id = owner_id
    and review.user_card_id = target_card.id
  order by review.recorded_at desc, review.id desc
  limit 1;

  if not found
     or not latest_review.points_reviewed
     or not latest_review.certificates_reviewed
     or not latest_review.benefits_reviewed
     or not latest_review.subscriptions_reviewed
     or input_closed_on < latest_review.review_on then
    raise check_violation using message = 'Resolve the latest annual-review checklist before tracker closure';
  end if;

  select greatest(
    clock_timestamp(),
    coalesce(max(lifecycle_event.recorded_at) + interval '1 microsecond', clock_timestamp())
  ) into event_recorded_at
  from app.card_lifecycle_events as lifecycle_event
  where lifecycle_event.owner_user_id = owner_id
    and lifecycle_event.user_card_id = target_card.id;

  update app.user_cards
  set lifecycle_status = 'closed',
      updated_at = event_recorded_at
  where owner_user_id = owner_id
    and id = target_card.id;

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
    'closed',
    input_closed_on,
    'Card marked closed in this tracker by the owner; no issuer action was initiated.',
    event_recorded_at,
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
    'schema_version', 4,
    'exported_at', now(),
    'account', jsonb_build_object('created_at', app_user.created_at, 'deletion_requested_at', app_user.deletion_requested_at),
    'user_cards', coalesce((select jsonb_agg(to_jsonb(card) - 'owner_user_id' order by card.created_at, card.id) from app.user_cards as card where card.owner_user_id = owner_id), '[]'::jsonb),
    'card_term_assignments', coalesce((select jsonb_agg(to_jsonb(assignment) - 'owner_user_id' order by assignment.created_at, assignment.id) from app.card_term_assignments as assignment where assignment.owner_user_id = owner_id), '[]'::jsonb),
    'benefit_periods', coalesce((select jsonb_agg(to_jsonb(period) - 'owner_user_id' order by period.starts_on, period.id) from app.benefit_periods as period where period.owner_user_id = owner_id), '[]'::jsonb),
    'benefit_usage_events', coalesce((select jsonb_agg(to_jsonb(usage_event) - 'owner_user_id' order by usage_event.recorded_at, usage_event.id) from app.benefit_usage_events as usage_event where usage_event.owner_user_id = owner_id), '[]'::jsonb),
    'welcome_offers', coalesce((select jsonb_agg(to_jsonb(offer) - 'owner_user_id' order by offer.created_at, offer.id) from app.welcome_offers as offer where offer.owner_user_id = owner_id), '[]'::jsonb),
    'welcome_offer_term_events', coalesce((select jsonb_agg(to_jsonb(term_event) - 'owner_user_id' order by term_event.recorded_at, term_event.id) from app.welcome_offer_term_events as term_event where term_event.owner_user_id = owner_id), '[]'::jsonb),
    'welcome_offer_progress_events', coalesce((select jsonb_agg(to_jsonb(progress_event) - 'owner_user_id' order by progress_event.recorded_at, progress_event.id) from app.welcome_offer_progress_events as progress_event where progress_event.owner_user_id = owner_id), '[]'::jsonb),
    'card_annual_review_events', coalesce((select jsonb_agg(to_jsonb(review) - 'owner_user_id' order by review.recorded_at, review.id) from app.card_annual_review_events as review where review.owner_user_id = owner_id), '[]'::jsonb),
    'card_retention_offer_events', coalesce((select jsonb_agg(to_jsonb(offer) - 'owner_user_id' order by offer.recorded_at, offer.id) from app.card_retention_offer_events as offer where offer.owner_user_id = owner_id), '[]'::jsonb),
    'card_lifecycle_events', coalesce((select jsonb_agg(to_jsonb(lifecycle_event) - 'owner_user_id' order by lifecycle_event.recorded_at, lifecycle_event.id) from app.card_lifecycle_events as lifecycle_event where lifecycle_event.owner_user_id = owner_id), '[]'::jsonb)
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

revoke all on function app.get_current_user_card_lifecycle_outcomes(uuid) from public;
revoke all on function app.record_current_user_retention_offer(uuid, date, date, numeric, text) from public;
revoke all on function app.close_current_user_card_in_tracker(uuid, date, text) from public;
revoke all on function app.export_current_user_data() from public;

grant execute on function app.get_current_user_card_lifecycle_outcomes(uuid) to authenticated;
grant execute on function app.record_current_user_retention_offer(uuid, date, date, numeric, text) to authenticated;
grant execute on function app.close_current_user_card_in_tracker(uuid, date, text) to authenticated;
grant execute on function app.export_current_user_data() to authenticated;

commit;
