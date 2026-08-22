begin;

alter table app.welcome_offers
  add column timezone text not null default 'America/New_York'
    check (btrim(timezone) <> '' and char_length(timezone) <= 64);

create table app.welcome_offer_term_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  welcome_offer_id uuid not null,
  starts_on date not null,
  deadline date not null,
  spend_target numeric not null check (spend_target > 0),
  reward_amount numeric not null check (reward_amount > 0),
  reward_unit text not null check (btrim(reward_unit) <> '' and char_length(reward_unit) <= 40),
  timezone text not null check (btrim(timezone) <> '' and char_length(timezone) <= 64),
  recorded_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, welcome_offer_id, id),
  foreign key (owner_user_id, welcome_offer_id)
    references app.welcome_offers (owner_user_id, id) on delete cascade,
  check (deadline >= starts_on)
);

create index welcome_offer_term_events_owner_replay_idx
  on app.welcome_offer_term_events (owner_user_id, welcome_offer_id, recorded_at, id);

create trigger welcome_offer_term_events_append_only
before update or delete on app.welcome_offer_term_events
for each row execute function app_private.prevent_lifecycle_event_change();

alter table app.welcome_offer_term_events enable row level security;

create policy welcome_offer_term_events_select_own on app.welcome_offer_term_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));

grant select on app.welcome_offer_term_events to authenticated;

drop policy welcome_offers_insert_own on app.welcome_offers;
drop policy welcome_offer_progress_events_insert_own on app.welcome_offer_progress_events;
revoke insert on app.welcome_offers from authenticated;
revoke insert on app.welcome_offer_progress_events from authenticated;

create or replace function app_private.validate_welcome_offer_progress_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent app.welcome_offers%rowtype;
  target app.welcome_offer_progress_events%rowtype;
  effective_starts_on date;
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

  select coalesce(
    (
      select term_event.starts_on
      from app.welcome_offer_term_events as term_event
      where term_event.owner_user_id = new.owner_user_id
        and term_event.welcome_offer_id = new.welcome_offer_id
      order by term_event.recorded_at desc, term_event.id desc
      limit 1
    ),
    parent.starts_on
  )
  into effective_starts_on;

  if new.occurred_on < effective_starts_on then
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
    select coalesce(sum(progress_event.progress_delta), 0)
    into running_total
    from app.welcome_offer_progress_events as progress_event
    where progress_event.owner_user_id = new.owner_user_id
      and progress_event.welcome_offer_id = new.welcome_offer_id;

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

create function app.create_current_user_welcome_offer(
  input_card_id uuid,
  input_starts_on date,
  input_deadline date,
  input_spend_target numeric,
  input_reward_amount numeric,
  input_reward_unit text,
  input_timezone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_card app.user_cards%rowtype;
  existing_offer_id uuid;
  existing_terminal_event text;
  offer_id uuid;
  normalized_reward_unit text := lower(btrim(input_reward_unit));
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  if input_starts_on is null
     or input_deadline is null
     or input_deadline < input_starts_on
     or input_spend_target is null
     or input_spend_target <= 0
     or input_reward_amount is null
     or input_reward_amount <= 0
     or normalized_reward_unit is null
     or normalized_reward_unit !~ '^[a-z0-9][a-z0-9 .-]{0,39}$'
     or input_timezone is null
     or char_length(input_timezone) > 64
     or not exists (
       select 1 from pg_catalog.pg_timezone_names where name = input_timezone
     ) then
    raise check_violation using message = 'Welcome-offer terms are invalid';
  end if;

  select card.*
  into target_card
  from app.user_cards as card
  where card.owner_user_id = owner_id
    and card.id = input_card_id
    and card.lifecycle_status = 'active'
  for update;

  if not found then
    raise insufficient_privilege using message = 'Card is unavailable';
  end if;

  select offer.id,
    (
      select progress_event.event_type
      from app.welcome_offer_progress_events as progress_event
      where progress_event.owner_user_id = owner_id
        and progress_event.welcome_offer_id = offer.id
        and progress_event.event_type in ('mark_completed', 'reopen', 'cancel')
      order by progress_event.recorded_at desc, progress_event.id desc
      limit 1
    )
  into existing_offer_id, existing_terminal_event
  from app.welcome_offers as offer
  where offer.owner_user_id = owner_id
    and offer.user_card_id = input_card_id
  order by offer.created_at desc, offer.id desc
  limit 1;

  if existing_offer_id is not null and existing_terminal_event is distinct from 'cancel' then
    raise unique_violation using message = 'This card already has a current welcome offer';
  end if;

  insert into app.welcome_offers (
    owner_user_id,
    user_card_id,
    starts_on,
    deadline,
    spend_target,
    reward_amount,
    reward_unit,
    timezone
  )
  values (
    owner_id,
    input_card_id,
    input_starts_on,
    input_deadline,
    input_spend_target,
    input_reward_amount,
    normalized_reward_unit,
    input_timezone
  )
  returning id into offer_id;

  insert into app.welcome_offer_term_events (
    owner_user_id,
    welcome_offer_id,
    starts_on,
    deadline,
    spend_target,
    reward_amount,
    reward_unit,
    timezone
  )
  values (
    owner_id,
    offer_id,
    input_starts_on,
    input_deadline,
    input_spend_target,
    input_reward_amount,
    normalized_reward_unit,
    input_timezone
  );

  return offer_id;
end
$$;

create function app.correct_current_user_welcome_offer_terms(
  input_welcome_offer_id uuid,
  input_starts_on date,
  input_deadline date,
  input_spend_target numeric,
  input_reward_amount numeric,
  input_reward_unit text,
  input_timezone text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_offer app.welcome_offers%rowtype;
  latest_terms app.welcome_offer_term_events%rowtype;
  earliest_progress_on date;
  normalized_reward_unit text := lower(btrim(input_reward_unit));
  event_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  if input_starts_on is null
     or input_deadline is null
     or input_deadline < input_starts_on
     or input_spend_target is null
     or input_spend_target <= 0
     or input_reward_amount is null
     or input_reward_amount <= 0
     or normalized_reward_unit is null
     or normalized_reward_unit !~ '^[a-z0-9][a-z0-9 .-]{0,39}$'
     or input_timezone is null
     or char_length(input_timezone) > 64
     or not exists (
       select 1 from pg_catalog.pg_timezone_names where name = input_timezone
     ) then
    raise check_violation using message = 'Welcome-offer terms are invalid';
  end if;

  select offer.*
  into target_offer
  from app.welcome_offers as offer
  where offer.owner_user_id = owner_id
    and offer.id = input_welcome_offer_id
  for update;

  if not found then
    raise insufficient_privilege using message = 'Welcome offer is unavailable';
  end if;

  select term_event.*
  into latest_terms
  from app.welcome_offer_term_events as term_event
  where term_event.owner_user_id = owner_id
    and term_event.welcome_offer_id = input_welcome_offer_id
  order by term_event.recorded_at desc, term_event.id desc
  limit 1;

  if not found then
    latest_terms.starts_on := target_offer.starts_on;
    latest_terms.deadline := target_offer.deadline;
    latest_terms.spend_target := target_offer.spend_target;
    latest_terms.reward_amount := target_offer.reward_amount;
    latest_terms.reward_unit := target_offer.reward_unit;
    latest_terms.timezone := target_offer.timezone;
  end if;

  select min(progress_event.occurred_on)
  into earliest_progress_on
  from app.welcome_offer_progress_events as progress_event
  where progress_event.owner_user_id = owner_id
    and progress_event.welcome_offer_id = input_welcome_offer_id;

  if earliest_progress_on is not null and input_starts_on > earliest_progress_on then
    raise check_violation using message = 'Offer start cannot move after existing progress history';
  end if;

  if latest_terms.starts_on = input_starts_on
     and latest_terms.deadline = input_deadline
     and latest_terms.spend_target = input_spend_target
     and latest_terms.reward_amount = input_reward_amount
     and latest_terms.reward_unit = normalized_reward_unit
     and latest_terms.timezone = input_timezone then
    return 0;
  end if;

  select greatest(
    clock_timestamp(),
    coalesce(max(term_event.recorded_at) + interval '1 microsecond', clock_timestamp())
  )
  into event_recorded_at
  from app.welcome_offer_term_events as term_event
  where term_event.owner_user_id = owner_id
    and term_event.welcome_offer_id = input_welcome_offer_id;

  insert into app.welcome_offer_term_events (
    owner_user_id,
    welcome_offer_id,
    starts_on,
    deadline,
    spend_target,
    reward_amount,
    reward_unit,
    timezone,
    recorded_at
  )
  values (
    owner_id,
    input_welcome_offer_id,
    input_starts_on,
    input_deadline,
    input_spend_target,
    input_reward_amount,
    normalized_reward_unit,
    input_timezone,
    event_recorded_at
  );

  return 1;
end
$$;

create function app.set_current_user_welcome_offer_total(
  input_welcome_offer_id uuid,
  input_reported_total numeric
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_offer app.welcome_offers%rowtype;
  effective_starts_on date;
  effective_timezone text;
  event_on date;
  current_total numeric;
  latest_knowledge_event text;
  event_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  if input_reported_total is null or input_reported_total < 0 then
    raise check_violation using message = 'Welcome-offer total is invalid';
  end if;

  select offer.*
  into target_offer
  from app.welcome_offers as offer
  where offer.owner_user_id = owner_id
    and offer.id = input_welcome_offer_id
  for update;

  if not found then
    raise insufficient_privilege using message = 'Welcome offer is unavailable';
  end if;

  select coalesce(term_event.starts_on, target_offer.starts_on),
         coalesce(term_event.timezone, target_offer.timezone)
  into effective_starts_on, effective_timezone
  from (values (true)) as seed(present)
  left join lateral (
    select candidate.starts_on, candidate.timezone
    from app.welcome_offer_term_events as candidate
    where candidate.owner_user_id = owner_id
      and candidate.welcome_offer_id = input_welcome_offer_id
    order by candidate.recorded_at desc, candidate.id desc
    limit 1
  ) as term_event on true;

  event_on := (statement_timestamp() at time zone effective_timezone)::date;
  if event_on < effective_starts_on then
    raise check_violation using message = 'Welcome offer has not started';
  end if;

  select
    coalesce(sum(progress_event.progress_delta) filter (
      where progress_event.event_type in ('set_total', 'reverse')
    ), 0),
    (array_agg(progress_event.event_type order by progress_event.recorded_at desc, progress_event.id desc) filter (
      where progress_event.event_type in ('set_total', 'reverse', 'mark_unknown')
    ))[1]
  into current_total, latest_knowledge_event
  from app.welcome_offer_progress_events as progress_event
  where progress_event.owner_user_id = owner_id
    and progress_event.welcome_offer_id = input_welcome_offer_id;

  if current_total = input_reported_total
     and latest_knowledge_event in ('set_total', 'reverse') then
    return 0;
  end if;

  select greatest(
    clock_timestamp(),
    coalesce(max(progress_event.recorded_at) + interval '1 microsecond', clock_timestamp())
  )
  into event_recorded_at
  from app.welcome_offer_progress_events as progress_event
  where progress_event.owner_user_id = owner_id
    and progress_event.welcome_offer_id = input_welcome_offer_id;

  insert into app.welcome_offer_progress_events (
    owner_user_id,
    welcome_offer_id,
    event_type,
    progress_delta,
    reported_total,
    occurred_on,
    recorded_at
  )
  values (
    owner_id,
    input_welcome_offer_id,
    'set_total',
    input_reported_total - current_total,
    input_reported_total,
    event_on,
    event_recorded_at
  );

  return 1;
end
$$;

create function app.set_current_user_welcome_offer_state(
  input_welcome_offer_id uuid,
  input_state text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_offer app.welcome_offers%rowtype;
  effective_starts_on date;
  effective_timezone text;
  event_on date;
  requested_event text;
  latest_event text;
  event_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  if input_state is null or input_state not in ('unknown', 'completed', 'reopened', 'cancelled') then
    raise check_violation using message = 'Welcome-offer state is invalid';
  end if;

  select offer.*
  into target_offer
  from app.welcome_offers as offer
  where offer.owner_user_id = owner_id
    and offer.id = input_welcome_offer_id
  for update;

  if not found then
    raise insufficient_privilege using message = 'Welcome offer is unavailable';
  end if;

  select coalesce(term_event.starts_on, target_offer.starts_on),
         coalesce(term_event.timezone, target_offer.timezone)
  into effective_starts_on, effective_timezone
  from (values (true)) as seed(present)
  left join lateral (
    select candidate.starts_on, candidate.timezone
    from app.welcome_offer_term_events as candidate
    where candidate.owner_user_id = owner_id
      and candidate.welcome_offer_id = input_welcome_offer_id
    order by candidate.recorded_at desc, candidate.id desc
    limit 1
  ) as term_event on true;

  event_on := (statement_timestamp() at time zone effective_timezone)::date;
  if event_on < effective_starts_on then
    raise check_violation using message = 'Welcome offer has not started';
  end if;

  requested_event := case input_state
    when 'unknown' then 'mark_unknown'
    when 'completed' then 'mark_completed'
    when 'reopened' then 'reopen'
    else 'cancel'
  end;

  if input_state = 'unknown' then
    select progress_event.event_type
    into latest_event
    from app.welcome_offer_progress_events as progress_event
    where progress_event.owner_user_id = owner_id
      and progress_event.welcome_offer_id = input_welcome_offer_id
      and progress_event.event_type in ('set_total', 'reverse', 'mark_unknown')
    order by progress_event.recorded_at desc, progress_event.id desc
    limit 1;

    if latest_event is null or latest_event = requested_event then return 0; end if;
  else
    select progress_event.event_type
    into latest_event
    from app.welcome_offer_progress_events as progress_event
    where progress_event.owner_user_id = owner_id
      and progress_event.welcome_offer_id = input_welcome_offer_id
      and progress_event.event_type in ('mark_completed', 'reopen', 'cancel')
    order by progress_event.recorded_at desc, progress_event.id desc
    limit 1;

    if latest_event = requested_event
       or (input_state = 'reopened' and latest_event is null) then
      return 0;
    end if;
  end if;

  select greatest(
    clock_timestamp(),
    coalesce(max(progress_event.recorded_at) + interval '1 microsecond', clock_timestamp())
  )
  into event_recorded_at
  from app.welcome_offer_progress_events as progress_event
  where progress_event.owner_user_id = owner_id
    and progress_event.welcome_offer_id = input_welcome_offer_id;

  insert into app.welcome_offer_progress_events (
    owner_user_id,
    welcome_offer_id,
    event_type,
    occurred_on,
    recorded_at
  )
  values (
    owner_id,
    input_welcome_offer_id,
    requested_event,
    event_on,
    event_recorded_at
  );

  return 1;
end
$$;

create function app.get_current_user_card_welcome_offer(input_card_id uuid)
returns table (
  offer_id uuid,
  starts_on date,
  deadline date,
  spend_target numeric,
  reward_amount numeric,
  reward_unit text,
  timezone text,
  local_today date,
  progress_state text,
  reported_total numeric,
  remaining_amount numeric,
  days_remaining integer,
  progress_event_count bigint,
  term_event_count bigint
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
  with latest_offer as (
    select offer.*
    from app.welcome_offers as offer
    join app.user_cards as card
      on card.owner_user_id = owner_id
     and card.id = offer.user_card_id
    where offer.owner_user_id = owner_id
      and offer.user_card_id = input_card_id
    order by offer.created_at desc, offer.id desc
    limit 1
  ), effective as (
    select
      offer.id,
      coalesce(term_event.starts_on, offer.starts_on) as starts_on,
      coalesce(term_event.deadline, offer.deadline) as deadline,
      coalesce(term_event.spend_target, offer.spend_target) as spend_target,
      coalesce(term_event.reward_amount, offer.reward_amount) as reward_amount,
      coalesce(term_event.reward_unit, offer.reward_unit) as reward_unit,
      coalesce(term_event.timezone, offer.timezone) as timezone,
      coalesce(term_event_count.value, 0) as term_event_count
    from latest_offer as offer
    left join lateral (
      select candidate.*
      from app.welcome_offer_term_events as candidate
      where candidate.owner_user_id = owner_id
        and candidate.welcome_offer_id = offer.id
      order by candidate.recorded_at desc, candidate.id desc
      limit 1
    ) as term_event on true
    left join lateral (
      select count(*) as value
      from app.welcome_offer_term_events as candidate
      where candidate.owner_user_id = owner_id
        and candidate.welcome_offer_id = offer.id
    ) as term_event_count on true
  )
  select
    effective.id,
    effective.starts_on,
    effective.deadline,
    effective.spend_target,
    effective.reward_amount,
    effective.reward_unit,
    effective.timezone,
    today.value,
    case
      when today.value < effective.starts_on then 'not_started'
      when replay.latest_terminal_event = 'cancel' then 'cancelled'
      when replay.latest_terminal_event = 'mark_completed' then 'completed'
      when today.value > effective.deadline then 'expired'
      when replay.latest_knowledge_event is null or replay.latest_knowledge_event = 'mark_unknown' then 'unknown'
      when replay.total >= effective.spend_target then 'target_reached'
      else 'tracking'
    end,
    case
      when replay.latest_knowledge_event is null or replay.latest_knowledge_event = 'mark_unknown' then null
      else replay.total
    end,
    case
      when replay.latest_knowledge_event is null or replay.latest_knowledge_event = 'mark_unknown' then null
      else greatest(effective.spend_target - replay.total, 0)
    end,
    effective.deadline - today.value,
    replay.event_count,
    effective.term_event_count
  from effective
  cross join lateral (
    select (statement_timestamp() at time zone effective.timezone)::date as value
  ) as today
  left join lateral (
    select
      coalesce(sum(progress_event.progress_delta) filter (
        where progress_event.event_type in ('set_total', 'reverse')
      ), 0) as total,
      count(*) as event_count,
      (array_agg(progress_event.event_type order by progress_event.recorded_at desc, progress_event.id desc) filter (
        where progress_event.event_type in ('set_total', 'reverse', 'mark_unknown')
      ))[1] as latest_knowledge_event,
      (array_agg(progress_event.event_type order by progress_event.recorded_at desc, progress_event.id desc) filter (
        where progress_event.event_type in ('mark_completed', 'reopen', 'cancel')
      ))[1] as latest_terminal_event
    from app.welcome_offer_progress_events as progress_event
    where progress_event.owner_user_id = owner_id
      and progress_event.welcome_offer_id = effective.id
  ) as replay on true;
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
    'schema_version', 2,
    'exported_at', now(),
    'account', jsonb_build_object(
      'created_at', app_user.created_at,
      'deletion_requested_at', app_user.deletion_requested_at
    ),
    'user_cards', coalesce((
      select jsonb_agg(to_jsonb(card) - 'owner_user_id' order by card.created_at, card.id)
      from app.user_cards as card
      where card.owner_user_id = owner_id
    ), '[]'::jsonb),
    'card_term_assignments', coalesce((
      select jsonb_agg(to_jsonb(assignment) - 'owner_user_id' order by assignment.created_at, assignment.id)
      from app.card_term_assignments as assignment
      where assignment.owner_user_id = owner_id
    ), '[]'::jsonb),
    'benefit_periods', coalesce((
      select jsonb_agg(to_jsonb(period) - 'owner_user_id' order by period.starts_on, period.id)
      from app.benefit_periods as period
      where period.owner_user_id = owner_id
    ), '[]'::jsonb),
    'benefit_usage_events', coalesce((
      select jsonb_agg(to_jsonb(usage_event) - 'owner_user_id' order by usage_event.recorded_at, usage_event.id)
      from app.benefit_usage_events as usage_event
      where usage_event.owner_user_id = owner_id
    ), '[]'::jsonb),
    'welcome_offers', coalesce((
      select jsonb_agg(to_jsonb(offer) - 'owner_user_id' order by offer.created_at, offer.id)
      from app.welcome_offers as offer
      where offer.owner_user_id = owner_id
    ), '[]'::jsonb),
    'welcome_offer_term_events', coalesce((
      select jsonb_agg(to_jsonb(term_event) - 'owner_user_id' order by term_event.recorded_at, term_event.id)
      from app.welcome_offer_term_events as term_event
      where term_event.owner_user_id = owner_id
    ), '[]'::jsonb),
    'welcome_offer_progress_events', coalesce((
      select jsonb_agg(to_jsonb(progress_event) - 'owner_user_id' order by progress_event.recorded_at, progress_event.id)
      from app.welcome_offer_progress_events as progress_event
      where progress_event.owner_user_id = owner_id
    ), '[]'::jsonb),
    'card_lifecycle_events', coalesce((
      select jsonb_agg(to_jsonb(lifecycle_event) - 'owner_user_id' order by lifecycle_event.recorded_at, lifecycle_event.id)
      from app.card_lifecycle_events as lifecycle_event
      where lifecycle_event.owner_user_id = owner_id
    ), '[]'::jsonb)
  )
  into export_payload
  from app_private.users as app_user
  where app_user.id = owner_id
    and app_user.deleted_at is null;

  if export_payload is null then
    raise insufficient_privilege using message = 'Account is not active';
  end if;

  return export_payload;
end
$$;

revoke all on function app.create_current_user_welcome_offer(uuid, date, date, numeric, numeric, text, text) from public;
revoke all on function app.correct_current_user_welcome_offer_terms(uuid, date, date, numeric, numeric, text, text) from public;
revoke all on function app.set_current_user_welcome_offer_total(uuid, numeric) from public;
revoke all on function app.set_current_user_welcome_offer_state(uuid, text) from public;
revoke all on function app.get_current_user_card_welcome_offer(uuid) from public;
revoke all on function app.export_current_user_data() from public;

grant execute on function app.create_current_user_welcome_offer(uuid, date, date, numeric, numeric, text, text) to authenticated;
grant execute on function app.correct_current_user_welcome_offer_terms(uuid, date, date, numeric, numeric, text, text) to authenticated;
grant execute on function app.set_current_user_welcome_offer_total(uuid, numeric) to authenticated;
grant execute on function app.set_current_user_welcome_offer_state(uuid, text) to authenticated;
grant execute on function app.get_current_user_card_welcome_offer(uuid) to authenticated;
grant execute on function app.export_current_user_data() to authenticated;

commit;
