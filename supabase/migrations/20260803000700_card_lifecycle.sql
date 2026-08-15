begin;

create table app.welcome_offers (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  user_card_id uuid not null,
  starts_on date not null,
  deadline date,
  spend_target numeric not null check (spend_target > 0),
  reward_amount numeric not null check (reward_amount > 0),
  reward_unit text not null check (btrim(reward_unit) <> ''),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  created_at timestamptz not null default now(),
  unique (owner_user_id, id),
  foreign key (owner_user_id, user_card_id)
    references app.user_cards (owner_user_id, id) on delete cascade,
  check (deadline is null or deadline >= starts_on)
);

create index welcome_offers_owner_deadline_idx
  on app.welcome_offers (owner_user_id, deadline);

create table app.welcome_offer_progress_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  welcome_offer_id uuid not null,
  event_type text not null check (
    event_type in ('set_total', 'reverse', 'mark_unknown', 'mark_completed', 'reopen', 'cancel')
  ),
  progress_delta numeric,
  reported_total numeric,
  reverses_event_id uuid,
  occurred_on date not null,
  recorded_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, welcome_offer_id, id),
  foreign key (owner_user_id, welcome_offer_id)
    references app.welcome_offers (owner_user_id, id) on delete cascade,
  foreign key (owner_user_id, welcome_offer_id, reverses_event_id)
    references app.welcome_offer_progress_events (owner_user_id, welcome_offer_id, id),
  check (
    (
      event_type in ('set_total', 'reverse')
      and progress_delta is not null
    )
    or (
      event_type not in ('set_total', 'reverse')
      and progress_delta is null
      and reported_total is null
      and reverses_event_id is null
    )
  ),
  check (event_type <> 'set_total' or (reported_total is not null and reported_total >= 0)),
  check (event_type = 'set_total' or reported_total is null),
  check ((event_type = 'reverse') = (reverses_event_id is not null))
);

create unique index welcome_offer_progress_events_one_reversal_idx
  on app.welcome_offer_progress_events (reverses_event_id)
  where event_type = 'reverse';

create index welcome_offer_progress_events_owner_replay_idx
  on app.welcome_offer_progress_events (owner_user_id, welcome_offer_id, recorded_at, id);

create table app.card_lifecycle_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  user_card_id uuid not null,
  event_type text not null check (
    event_type in (
      'approval_recorded',
      'opened',
      'annual_fee_reviewed',
      'retention_offer_recorded',
      'product_changed',
      'closed',
      'note'
    )
  ),
  occurred_on date not null,
  related_card_product_id uuid references catalog.card_products (id),
  note text check (note is null or (btrim(note) <> '' and char_length(note) <= 2000)),
  recorded_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, user_card_id, id),
  foreign key (owner_user_id, user_card_id)
    references app.user_cards (owner_user_id, id) on delete cascade,
  check ((event_type = 'product_changed') = (related_card_product_id is not null))
);

create index card_lifecycle_events_owner_replay_idx
  on app.card_lifecycle_events (owner_user_id, user_card_id, occurred_on, recorded_at, id);

create function app_private.validate_welcome_offer_progress_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent app.welcome_offers%rowtype;
  target app.welcome_offer_progress_events%rowtype;
  running_total numeric;
  next_total numeric;
begin
  select * into parent
  from app.welcome_offers
  where owner_user_id = new.owner_user_id
    and id = new.welcome_offer_id
  for update;

  if not found then
    raise exception 'Welcome offer does not belong to event owner';
  end if;
  if new.occurred_on < parent.starts_on then
    raise exception 'Welcome-offer event occurs before the offer starts';
  end if;

  if new.event_type = 'reverse' then
    select * into target
    from app.welcome_offer_progress_events
    where owner_user_id = new.owner_user_id
      and welcome_offer_id = new.welcome_offer_id
      and id = new.reverses_event_id;

    if not found or target.event_type <> 'set_total' then
      raise exception 'Welcome-offer reversal target is invalid';
    end if;
    if new.progress_delta <> -target.progress_delta then
      raise exception 'Welcome-offer reversal must exactly offset its target';
    end if;
  end if;

  if new.event_type in ('set_total', 'reverse') then
    select coalesce(sum(progress_delta), 0)
    into running_total
    from app.welcome_offer_progress_events
    where owner_user_id = new.owner_user_id
      and welcome_offer_id = new.welcome_offer_id;

    next_total := running_total + new.progress_delta;
    if next_total < 0 then
      raise exception 'Welcome-offer progress cannot move below zero';
    end if;
    if new.event_type = 'set_total' and next_total <> new.reported_total then
      raise exception 'Welcome-offer set-total does not match its reported total';
    end if;
  end if;

  return new;
end
$$;

revoke all on function app_private.validate_welcome_offer_progress_event() from public;

create trigger welcome_offer_progress_events_validate_before_insert
before insert on app.welcome_offer_progress_events
for each row execute function app_private.validate_welcome_offer_progress_event();

create function app_private.prevent_lifecycle_event_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Lifecycle history is append-only';
end
$$;

revoke all on function app_private.prevent_lifecycle_event_change() from public;

create trigger welcome_offer_progress_events_append_only
before update or delete on app.welcome_offer_progress_events
for each row execute function app_private.prevent_lifecycle_event_change();

create trigger card_lifecycle_events_append_only
before update or delete on app.card_lifecycle_events
for each row execute function app_private.prevent_lifecycle_event_change();

alter table app.welcome_offers enable row level security;
alter table app.welcome_offer_progress_events enable row level security;
alter table app.card_lifecycle_events enable row level security;

create policy welcome_offers_select_own on app.welcome_offers
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy welcome_offers_insert_own on app.welcome_offers
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));

create policy welcome_offer_progress_events_select_own on app.welcome_offer_progress_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy welcome_offer_progress_events_insert_own on app.welcome_offer_progress_events
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));

create policy card_lifecycle_events_select_own on app.card_lifecycle_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy card_lifecycle_events_insert_own on app.card_lifecycle_events
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));

grant select, insert on app.welcome_offers to authenticated;
grant select, insert on app.welcome_offer_progress_events to authenticated;
grant select, insert on app.card_lifecycle_events to authenticated;

commit;
