begin;

create table app.card_product_change_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  from_user_card_id uuid not null,
  to_user_card_id uuid not null,
  changed_on date not null,
  from_card_product_version_id uuid not null references catalog.card_product_versions (id),
  to_card_product_version_id uuid not null references catalog.card_product_versions (id),
  change_kind text not null default 'downgrade' check (change_kind = 'downgrade'),
  recorded_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, from_user_card_id),
  unique (owner_user_id, to_user_card_id),
  foreign key (owner_user_id, from_user_card_id)
    references app.user_cards (owner_user_id, id) on delete cascade,
  foreign key (owner_user_id, to_user_card_id)
    references app.user_cards (owner_user_id, id) on delete cascade,
  check (from_user_card_id <> to_user_card_id),
  check (from_card_product_version_id <> to_card_product_version_id)
);

create index card_product_change_events_owner_recorded_idx
  on app.card_product_change_events (owner_user_id, recorded_at, id);

create trigger card_product_change_events_append_only
before update or delete on app.card_product_change_events
for each row execute function app_private.prevent_lifecycle_event_change();

alter table app.card_product_change_events enable row level security;

create policy card_product_change_events_select_own on app.card_product_change_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));

grant select on app.card_product_change_events to authenticated;

create function app.get_current_user_card_product_change(input_card_id uuid)
returns table (
  lifecycle_status text,
  local_today date,
  safety_ready boolean,
  latest_annual_review_id uuid,
  latest_annual_review_on date,
  product_change_event_id uuid,
  changed_on date,
  from_card_product_version_id uuid,
  to_card_product_version_id uuid,
  successor_user_card_id uuid,
  successor_issuer_name text,
  successor_product_name text,
  successor_network text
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
    card.lifecycle_status = 'active'
      and annual_review.id is not null
      and annual_review.points_reviewed
      and annual_review.certificates_reviewed
      and annual_review.benefits_reviewed
      and annual_review.subscriptions_reviewed,
    annual_review.id,
    annual_review.review_on,
    change_event.id,
    change_event.changed_on,
    change_event.from_card_product_version_id,
    change_event.to_card_product_version_id,
    successor.id,
    successor_issuer.display_name,
    successor_product.display_name,
    successor_product.network
  from app.user_cards as card
  left join lateral (
    select review.*
    from app.card_annual_review_events as review
    where review.owner_user_id = owner_id
      and review.user_card_id = card.id
    order by review.recorded_at desc, review.id desc
    limit 1
  ) as annual_review on true
  left join app.card_product_change_events as change_event
    on change_event.owner_user_id = owner_id
   and change_event.from_user_card_id = card.id
  left join app.user_cards as successor
    on successor.owner_user_id = owner_id
   and successor.id = change_event.to_user_card_id
  left join catalog.card_products as successor_product
    on successor_product.id = successor.card_product_id
  left join catalog.issuers as successor_issuer
    on successor_issuer.id = successor_product.issuer_id
  where card.owner_user_id = owner_id
    and card.id = input_card_id;
end
$$;

create function app.list_current_user_downgrade_targets(input_card_id uuid)
returns table (
  card_product_id uuid,
  card_product_version_id uuid,
  issuer_name text,
  product_name text,
  network text,
  annual_fee numeric,
  currency text,
  catalog_status text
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
    select
      card.*,
      (statement_timestamp() at time zone card.lifecycle_timezone)::date as local_today
    from app.user_cards as card
    where card.owner_user_id = owner_id
      and card.id = input_card_id
      and card.lifecycle_status = 'active'
  ), resolved_card as (
    select card.*, evidence.card_product_version_id, evidence.annual_fee, evidence.currency
    from owned_card as card
    join lateral (
      select review.*
      from app.card_annual_review_events as review
      where review.owner_user_id = owner_id
        and review.user_card_id = card.id
      order by review.recorded_at desc, review.id desc
      limit 1
    ) as annual_review on
      annual_review.points_reviewed
      and annual_review.certificates_reviewed
      and annual_review.benefits_reviewed
      and annual_review.subscriptions_reviewed
    join lateral app_private.card_annual_review_catalog_evidence(
      owner_id,
      card.id,
      card.local_today
    ) as evidence on true
  ), current_product as (
    select resolved.*, product.issuer_id
    from resolved_card as resolved
    join catalog.card_product_versions as version
      on version.id = resolved.card_product_version_id
    join catalog.card_products as product
      on product.id = version.card_product_id
  ), target_versions as (
    select distinct on (product.id)
      product.id as target_product_id,
      version.id as target_version_id,
      issuer.display_name as target_issuer_name,
      product.display_name as target_product_name,
      product.network as target_network,
      version.annual_fee as target_annual_fee,
      version.currency as target_currency,
      version.verification_status,
      version.next_verification_on
    from current_product as current_card
    join catalog.card_products as product
      on product.issuer_id = current_card.issuer_id
     and product.id <> current_card.card_product_id
    join catalog.issuers as issuer on issuer.id = product.issuer_id
    join catalog.card_product_versions as version
      on version.card_product_id = product.id
    join catalog.catalog_packages as package
      on package.id = version.catalog_package_id
     and package.review_status = 'approved'
    where version.verification_status in ('verified', 'stale')
      and version.superseded_at is null
      and version.effective_from <= current_date
      and (version.effective_to is null or version.effective_to > current_date)
      and version.currency = current_card.currency
      and version.annual_fee <= current_card.annual_fee
    order by product.id, version.effective_from desc, version.recorded_at desc, version.id
  )
  select
    target.target_product_id,
    target.target_version_id,
    target.target_issuer_name,
    target.target_product_name,
    target.target_network,
    target.target_annual_fee,
    target.target_currency,
    case
      when target.verification_status = 'verified'
       and target.next_verification_on is not null
       and target.next_verification_on >= current_date
       and not exists (
         select 1
         from catalog.product_version_benefits as linked_benefit
         join catalog.benefit_versions as benefit_version
           on benefit_version.id = linked_benefit.benefit_version_id
         where linked_benefit.card_product_version_id = target.target_version_id
           and (
             benefit_version.verification_status <> 'verified'
             or benefit_version.next_verification_on is null
             or benefit_version.next_verification_on < current_date
           )
       ) then 'verified'
      else 'stale'
    end
  from target_versions as target
  order by target.target_annual_fee desc, target.target_product_name, target.target_product_id;
end
$$;

create function app.downgrade_current_user_card_in_tracker(
  input_card_id uuid,
  input_target_card_product_id uuid,
  input_changed_on date,
  input_confirmation text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_card app.user_cards%rowtype;
  latest_review app.card_annual_review_events%rowtype;
  prior_change app.card_product_change_events%rowtype;
  prior_target_product_id uuid;
  from_evidence record;
  from_product catalog.card_products%rowtype;
  target_version catalog.card_product_versions%rowtype;
  target_product catalog.card_products%rowtype;
  local_today date;
  successor_id uuid := gen_random_uuid();
  event_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  if input_card_id is null
     or input_target_card_product_id is null
     or input_changed_on is null
     or input_confirmation is distinct from 'DOWNGRADE IN TRACKER' then
    raise check_violation using message = 'Tracker downgrade confirmation is invalid';
  end if;

  select card.* into target_card
  from app.user_cards as card
  where card.owner_user_id = owner_id
    and card.id = input_card_id
  for update;

  if not found then
    raise insufficient_privilege using message = 'Card is unavailable';
  end if;

  select change_event.* into prior_change
  from app.card_product_change_events as change_event
  where change_event.owner_user_id = owner_id
    and change_event.from_user_card_id = target_card.id;

  if found then
    select successor.card_product_id into prior_target_product_id
    from app.user_cards as successor
    where successor.owner_user_id = owner_id
      and successor.id = prior_change.to_user_card_id;

    if target_card.lifecycle_status = 'downgraded'
       and prior_change.changed_on = input_changed_on
       and prior_target_product_id = input_target_card_product_id then
      return prior_change.to_user_card_id;
    end if;
    raise check_violation using message = 'Conflicting tracker downgrade already exists';
  end if;

  if target_card.lifecycle_status <> 'active' then
    raise check_violation using message = 'Only an active card can be downgraded in the tracker';
  end if;

  local_today := (statement_timestamp() at time zone target_card.lifecycle_timezone)::date;
  if input_changed_on > local_today
     or (target_card.opened_on is not null and input_changed_on < target_card.opened_on) then
    raise check_violation using message = 'Tracker downgrade date is invalid';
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
     or input_changed_on < latest_review.review_on then
    raise check_violation using message = 'Resolve the latest annual-review checklist before tracker downgrade';
  end if;

  select * into from_evidence
  from app_private.card_annual_review_catalog_evidence(owner_id, target_card.id, input_changed_on);
  if not found then
    raise check_violation using message = 'A confirmed reviewed source catalog version is required';
  end if;

  select product.* into from_product
  from catalog.card_product_versions as version
  join catalog.card_products as product on product.id = version.card_product_id
  where version.id = from_evidence.card_product_version_id;

  select version.* into target_version
  from catalog.card_product_versions as version
  join catalog.card_products as product on product.id = version.card_product_id
  join catalog.catalog_packages as package
    on package.id = version.catalog_package_id
   and package.review_status = 'approved'
  where product.id = input_target_card_product_id
    and product.id <> from_product.id
    and product.issuer_id = from_product.issuer_id
    and version.verification_status in ('verified', 'stale')
    and version.superseded_at is null
    and version.effective_from <= current_date
    and (version.effective_to is null or version.effective_to > current_date)
  order by version.effective_from desc, version.recorded_at desc, version.id
  limit 1;

  if not found
     or target_version.currency <> from_evidence.currency
     or target_version.annual_fee > from_evidence.annual_fee
     or input_changed_on < target_version.effective_from then
    raise check_violation using message = 'Catalog-backed downgrade target is unavailable';
  end if;

  select product.* into target_product
  from catalog.card_products as product
  where product.id = input_target_card_product_id;

  insert into app.user_cards (
    id,
    owner_user_id,
    card_product_id,
    private_issuer_name,
    private_product_name,
    nickname,
    opened_on,
    anniversary_month,
    anniversary_day,
    lifecycle_timezone,
    lifecycle_status,
    identification_source
  ) values (
    successor_id,
    owner_id,
    target_product.id,
    null,
    null,
    target_card.nickname,
    input_changed_on,
    target_card.anniversary_month,
    target_card.anniversary_day,
    target_card.lifecycle_timezone,
    'active',
    'manual'
  );

  perform *
  from app.confirm_current_user_card_product(successor_id, target_product.id);

  select greatest(
    clock_timestamp(),
    coalesce(max(lifecycle_event.recorded_at) + interval '1 microsecond', clock_timestamp())
  ) into event_recorded_at
  from app.card_lifecycle_events as lifecycle_event
  where lifecycle_event.owner_user_id = owner_id
    and lifecycle_event.user_card_id = target_card.id;

  update app.user_cards
  set lifecycle_status = 'downgraded',
      updated_at = event_recorded_at
  where owner_user_id = owner_id
    and id = target_card.id;

  insert into app.card_product_change_events (
    owner_user_id,
    from_user_card_id,
    to_user_card_id,
    changed_on,
    from_card_product_version_id,
    to_card_product_version_id,
    recorded_at
  ) values (
    owner_id,
    target_card.id,
    successor_id,
    input_changed_on,
    from_evidence.card_product_version_id,
    target_version.id,
    event_recorded_at
  );

  insert into app.card_lifecycle_events (
    owner_user_id,
    user_card_id,
    event_type,
    occurred_on,
    related_card_product_id,
    note,
    recorded_at,
    source_type,
    confidence
  ) values (
    owner_id,
    target_card.id,
    'product_changed',
    input_changed_on,
    target_product.id,
    'Catalog-backed downgrade recorded in this tracker by the owner; no issuer action was initiated.',
    event_recorded_at,
    'user_reported',
    'confirmed'
  );

  return successor_id;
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
    'schema_version', 5,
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
    'card_product_change_events', coalesce((select jsonb_agg(to_jsonb(change_event) - 'owner_user_id' order by change_event.recorded_at, change_event.id) from app.card_product_change_events as change_event where change_event.owner_user_id = owner_id), '[]'::jsonb),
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

revoke all on function app.get_current_user_card_product_change(uuid) from public;
revoke all on function app.list_current_user_downgrade_targets(uuid) from public;
revoke all on function app.downgrade_current_user_card_in_tracker(uuid, uuid, date, text) from public;
revoke all on function app.export_current_user_data() from public;

grant execute on function app.get_current_user_card_product_change(uuid) to authenticated;
grant execute on function app.list_current_user_downgrade_targets(uuid) to authenticated;
grant execute on function app.downgrade_current_user_card_in_tracker(uuid, uuid, date, text) to authenticated;
grant execute on function app.export_current_user_data() to authenticated;

notify pgrst, 'reload schema';

commit;
