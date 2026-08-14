begin;

create extension if not exists pgcrypto;

create schema if not exists catalog;
create schema if not exists app;
create schema if not exists app_private;

revoke all on schema catalog from public;
revoke all on schema app from public;
revoke all on schema app_private from public;

create table catalog.issuers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  display_name text not null check (btrim(display_name) <> ''),
  created_at timestamptz not null default now()
);

create table catalog.card_products (
  id uuid primary key default gen_random_uuid(),
  issuer_id uuid not null references catalog.issuers (id),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  display_name text not null check (btrim(display_name) <> ''),
  network text,
  created_at timestamptz not null default now()
);

create table catalog.card_product_versions (
  id uuid primary key default gen_random_uuid(),
  card_product_id uuid not null references catalog.card_products (id),
  version_label text not null check (btrim(version_label) <> ''),
  effective_from date not null,
  effective_to date,
  annual_fee numeric not null check (annual_fee >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  verification_status text not null check (verification_status in ('draft', 'verified', 'stale', 'disputed', 'retired')),
  verified_at timestamptz,
  recorded_at timestamptz not null default now(),
  superseded_at timestamptz,
  unique (card_product_id, version_label),
  check (effective_to is null or effective_to > effective_from),
  check (verification_status <> 'verified' or verified_at is not null)
);

create table catalog.benefit_definitions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  display_name text not null check (btrim(display_name) <> ''),
  created_at timestamptz not null default now()
);

create table catalog.benefit_versions (
  id uuid primary key default gen_random_uuid(),
  benefit_definition_id uuid not null references catalog.benefit_definitions (id),
  version_label text not null check (btrim(version_label) <> ''),
  effective_from date not null,
  effective_to date,
  allowance numeric not null check (allowance > 0),
  unit text not null check (unit in ('currency', 'points', 'uses')),
  currency text,
  schedule_kind text not null check (
    schedule_kind in (
      'calendar_month',
      'calendar_quarter',
      'calendar_half_year',
      'calendar_year',
      'cardmember_year',
      'statement_cycle',
      'rolling_window',
      'one_time'
    )
  ),
  timezone text not null check (btrim(timezone) <> ''),
  instructions text not null check (btrim(instructions) <> ''),
  verification_status text not null check (verification_status in ('draft', 'verified', 'stale', 'disputed', 'retired')),
  verified_at timestamptz,
  recorded_at timestamptz not null default now(),
  superseded_at timestamptz,
  unique (benefit_definition_id, version_label),
  check (effective_to is null or effective_to > effective_from),
  check (
    (unit = 'currency' and currency is not null and currency ~ '^[A-Z]{3}$')
    or (unit <> 'currency' and currency is null)
  ),
  check (verification_status <> 'verified' or verified_at is not null)
);

create table catalog.product_version_benefits (
  card_product_version_id uuid not null references catalog.card_product_versions (id),
  benefit_definition_id uuid not null references catalog.benefit_definitions (id),
  benefit_version_id uuid not null references catalog.benefit_versions (id),
  primary key (card_product_version_id, benefit_definition_id),
  unique (card_product_version_id, benefit_version_id)
);

create table app_private.users (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deletion_requested_at timestamptz,
  deleted_at timestamptz
);

create table app_private.user_identities (
  owner_user_id uuid not null references app_private.users (id) on delete cascade,
  issuer text not null check (btrim(issuer) <> ''),
  subject text not null check (btrim(subject) <> ''),
  created_at timestamptz not null default now(),
  primary key (issuer, subject),
  unique (owner_user_id, issuer)
);

create function app_private.current_owner_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select identity.owner_user_id
  from app_private.user_identities as identity
  where identity.issuer = auth.jwt() ->> 'iss'
    and identity.subject = auth.jwt() ->> 'sub'
    and exists (
      select 1
      from app_private.users as app_user
      where app_user.id = identity.owner_user_id
        and app_user.deleted_at is null
    )
$$;

revoke all on function app_private.current_owner_id() from public;

create table app.user_cards (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references app_private.users (id) on delete cascade,
  card_product_id uuid not null references catalog.card_products (id),
  nickname text,
  opened_on date,
  anniversary_month smallint check (anniversary_month between 1 and 12),
  anniversary_day smallint check (anniversary_day between 1 and 31),
  lifecycle_status text not null default 'active' check (lifecycle_status in ('active', 'downgraded', 'closed')),
  identification_source text not null check (identification_source in ('manual', 'provider_assisted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, id),
  check ((anniversary_month is null) = (anniversary_day is null)),
  check (
    anniversary_month is null
    or anniversary_day <= case
      when anniversary_month = 2 then 29
      when anniversary_month in (4, 6, 9, 11) then 30
      else 31
    end
  ),
  check (nickname is null or btrim(nickname) <> '')
);

create index user_cards_owner_status_idx on app.user_cards (owner_user_id, lifecycle_status);

create table app.card_term_assignments (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  user_card_id uuid not null,
  card_product_version_id uuid not null references catalog.card_product_versions (id),
  effective_from date not null,
  effective_to date,
  assignment_source text not null check (assignment_source in ('user_confirmed', 'catalog_default', 'provider_observation')),
  created_at timestamptz not null default now(),
  unique (owner_user_id, id),
  foreign key (owner_user_id, user_card_id) references app.user_cards (owner_user_id, id) on delete cascade,
  check (effective_to is null or effective_to > effective_from)
);

create index card_term_assignments_owner_card_idx on app.card_term_assignments (owner_user_id, user_card_id);

create table app.benefit_periods (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  user_card_id uuid not null,
  benefit_version_id uuid not null references catalog.benefit_versions (id),
  starts_on date not null,
  ends_on date,
  allowance numeric not null check (allowance > 0),
  unit text not null check (unit in ('currency', 'points', 'uses')),
  currency text,
  timezone text not null check (btrim(timezone) <> ''),
  created_at timestamptz not null default now(),
  unique (owner_user_id, id),
  unique (owner_user_id, user_card_id, benefit_version_id, starts_on),
  foreign key (owner_user_id, user_card_id) references app.user_cards (owner_user_id, id) on delete cascade,
  check (ends_on is null or ends_on > starts_on),
  check (
    (unit = 'currency' and currency is not null and currency ~ '^[A-Z]{3}$')
    or (unit <> 'currency' and currency is null)
  )
);

create index benefit_periods_owner_card_date_idx
  on app.benefit_periods (owner_user_id, user_card_id, starts_on, ends_on);

create table app.benefit_usage_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  benefit_period_id uuid not null,
  event_type text not null check (
    event_type in (
      'consume',
      'set_total',
      'reverse',
      'correct',
      'mark_unknown',
      'skip',
      'unskip',
      'mark_unavailable',
      'restore'
    )
  ),
  consumed_delta numeric,
  reported_total numeric,
  reverses_event_id uuid,
  occurred_on date not null,
  recorded_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, benefit_period_id, id),
  foreign key (owner_user_id, benefit_period_id)
    references app.benefit_periods (owner_user_id, id) on delete cascade,
  foreign key (owner_user_id, benefit_period_id, reverses_event_id)
    references app.benefit_usage_events (owner_user_id, benefit_period_id, id),
  check (
    (
      event_type in ('consume', 'set_total', 'reverse', 'correct')
      and consumed_delta is not null
    )
    or (
      event_type not in ('consume', 'set_total', 'reverse', 'correct')
      and consumed_delta is null
      and reported_total is null
      and reverses_event_id is null
    )
  ),
  check (event_type <> 'consume' or consumed_delta > 0),
  check (event_type <> 'set_total' or (reported_total is not null and reported_total >= 0)),
  check (event_type = 'set_total' or reported_total is null),
  check ((event_type = 'reverse') = (reverses_event_id is not null))
);

create unique index benefit_usage_events_one_reversal_idx
  on app.benefit_usage_events (reverses_event_id)
  where event_type = 'reverse';

create index benefit_usage_events_owner_period_replay_idx
  on app.benefit_usage_events (owner_user_id, benefit_period_id, recorded_at, id);

create function app_private.validate_benefit_usage_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent app.benefit_periods%rowtype;
  target app.benefit_usage_events%rowtype;
  running_total numeric;
  next_total numeric;
begin
  select *
  into parent
  from app.benefit_periods
  where owner_user_id = new.owner_user_id
    and id = new.benefit_period_id
  for update;

  if not found then
    raise exception 'Benefit period does not belong to event owner';
  end if;

  if new.occurred_on < parent.starts_on
     or (parent.ends_on is not null and new.occurred_on >= parent.ends_on) then
    raise exception 'Benefit event date is outside its period';
  end if;

  if new.event_type = 'reverse' then
    select *
    into target
    from app.benefit_usage_events
    where owner_user_id = new.owner_user_id
      and benefit_period_id = new.benefit_period_id
      and id = new.reverses_event_id;

    if not found or target.event_type not in ('consume', 'set_total', 'correct') then
      raise exception 'Benefit reversal target is invalid';
    end if;
    if new.consumed_delta <> -target.consumed_delta then
      raise exception 'Benefit reversal must exactly offset its target';
    end if;
  end if;

  if new.event_type in ('consume', 'set_total', 'reverse', 'correct') then
    select coalesce(sum(consumed_delta), 0)
    into running_total
    from app.benefit_usage_events
    where owner_user_id = new.owner_user_id
      and benefit_period_id = new.benefit_period_id;

    next_total := running_total + new.consumed_delta;
    if next_total < 0 or next_total > parent.allowance then
      raise exception 'Benefit event moves usage outside the period allowance';
    end if;
    if new.event_type = 'set_total' and next_total <> new.reported_total then
      raise exception 'Set-total event does not match its reported total';
    end if;
  end if;

  return new;
end
$$;

revoke all on function app_private.validate_benefit_usage_event() from public;

create trigger benefit_usage_events_validate_before_insert
before insert on app.benefit_usage_events
for each row execute function app_private.validate_benefit_usage_event();

create function app_private.prevent_benefit_usage_event_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Benefit usage events are append-only';
end
$$;

revoke all on function app_private.prevent_benefit_usage_event_update() from public;

create trigger benefit_usage_events_prevent_update
before update on app.benefit_usage_events
for each row execute function app_private.prevent_benefit_usage_event_update();

alter table app.user_cards enable row level security;
alter table app.card_term_assignments enable row level security;
alter table app.benefit_periods enable row level security;
alter table app.benefit_usage_events enable row level security;

create policy user_cards_select_own on app.user_cards
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy user_cards_insert_own on app.user_cards
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));
create policy user_cards_update_own on app.user_cards
  for update to authenticated
  using (owner_user_id = (select app_private.current_owner_id()))
  with check (owner_user_id = (select app_private.current_owner_id()));

create policy card_term_assignments_select_own on app.card_term_assignments
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy card_term_assignments_insert_own on app.card_term_assignments
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));

create policy benefit_periods_select_own on app.benefit_periods
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy benefit_periods_insert_own on app.benefit_periods
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));

create policy benefit_usage_events_select_own on app.benefit_usage_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy benefit_usage_events_insert_own on app.benefit_usage_events
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));

grant usage on schema catalog to authenticated;
grant select on all tables in schema catalog to authenticated;

grant usage on schema app to authenticated;
grant select, insert, update on app.user_cards to authenticated;
grant select, insert on app.card_term_assignments to authenticated;
grant select, insert on app.benefit_periods to authenticated;
grant select, insert on app.benefit_usage_events to authenticated;

grant usage on schema app_private to authenticated;
grant execute on function app_private.current_owner_id() to authenticated;

commit;
