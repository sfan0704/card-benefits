begin;

alter table app.reminders
  add column source_due_on date,
  add column timezone text not null default 'UTC'
    check (btrim(timezone) <> '' and char_length(timezone) <= 64),
  add column action_path text not null default '/reminders'
    check (action_path ~ '^/[a-z0-9/_-]+$' and char_length(action_path) <= 256),
  add column active boolean not null default true;

-- Reminder controls may append more than one event inside a single request. A
-- transaction timestamp would make those events indistinguishable; actual event
-- time preserves deterministic replay without introducing a mutable sequence.
alter table app.reminder_state_events
  alter column occurred_at set default clock_timestamp();

create table app.reminder_delivery_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  reminder_id uuid not null,
  occurrence_due_on date not null,
  channel text not null default 'in_app' check (channel = 'in_app'),
  attempt_number integer not null check (attempt_number > 0),
  delivery_status text not null check (delivery_status in ('delivered', 'failed')),
  failure_code text check (failure_code is null or failure_code in ('render_unavailable')),
  occurred_at timestamptz not null default clock_timestamp(),
  source_type text not null default 'stored_state' check (source_type = 'stored_state'),
  unique (owner_user_id, reminder_id, occurrence_due_on, channel, attempt_number),
  foreign key (owner_user_id, reminder_id)
    references app.reminders (owner_user_id, id) on delete cascade,
  check (
    (delivery_status = 'delivered' and failure_code is null)
    or (delivery_status = 'failed' and failure_code is not null)
  )
);

create unique index reminder_delivery_events_one_delivery_idx
  on app.reminder_delivery_events (owner_user_id, reminder_id, occurrence_due_on, channel)
  where delivery_status = 'delivered';

create index reminder_delivery_events_owner_replay_idx
  on app.reminder_delivery_events (owner_user_id, reminder_id, occurrence_due_on, occurred_at, id);

create trigger reminder_delivery_events_append_only
before update or delete on app.reminder_delivery_events
for each row execute function app_private.prevent_reminder_event_change();

alter table app.reminder_delivery_events enable row level security;

create policy reminder_delivery_events_select_own on app.reminder_delivery_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));

grant select on app.reminder_delivery_events to authenticated;

create function app.sync_current_user_reminders()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  active_count bigint;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  update app.reminders
  set active = false
  where owner_user_id = owner_id
    and source_type = 'stored_state'
    and active;

  insert into app.reminders (
    owner_user_id,
    target_type,
    target_ref,
    reason,
    title,
    source_type,
    source_due_on,
    timezone,
    action_path,
    active
  )
  select
    owner_id,
    'benefit_period',
    benefit.period_id::text,
    'benefit_expiration',
    left('Use ' || benefit.benefit_name || ' before it resets', 200),
    'stored_state',
    benefit.ends_on - 1,
    benefit.timezone,
    '/cards/' || card.id::text,
    true
  from app.user_cards as card
  cross join lateral app.list_current_user_card_benefits(card.id) as benefit
  where card.owner_user_id = owner_id
    and card.lifecycle_status = 'active'
    and benefit.ends_on is not null
    and benefit.usage_state in ('unknown', 'unused', 'partial')
  on conflict (owner_user_id, target_type, target_ref, reason) do update
  set title = excluded.title,
      source_due_on = excluded.source_due_on,
      timezone = excluded.timezone,
      action_path = excluded.action_path,
      active = true;

  insert into app.reminders (
    owner_user_id,
    target_type,
    target_ref,
    reason,
    title,
    source_type,
    source_due_on,
    timezone,
    action_path,
    active
  )
  select
    owner_id,
    'welcome_offer',
    welcome.offer_id::text,
    'welcome_offer_deadline',
    left('Review the welcome offer for ' || coalesce(product.display_name, card.private_product_name), 200),
    'stored_state',
    welcome.deadline,
    welcome.timezone,
    '/cards/' || card.id::text,
    true
  from app.user_cards as card
  left join catalog.card_products as product on product.id = card.card_product_id
  cross join lateral app.get_current_user_card_welcome_offer(card.id) as welcome
  where card.owner_user_id = owner_id
    and card.lifecycle_status = 'active'
    and welcome.progress_state not in ('completed', 'cancelled', 'expired')
    and welcome.deadline >= welcome.local_today
  on conflict (owner_user_id, target_type, target_ref, reason) do update
  set title = excluded.title,
      source_due_on = excluded.source_due_on,
      timezone = excluded.timezone,
      action_path = excluded.action_path,
      active = true;

  insert into app.reminders (
    owner_user_id,
    target_type,
    target_ref,
    reason,
    title,
    source_type,
    source_due_on,
    timezone,
    action_path,
    active
  )
  select
    owner_id,
    'user_card',
    card.id::text,
    'annual_review',
    left('Review ' || coalesce(product.display_name, card.private_product_name) || ' before the annual fee', 200),
    'stored_state',
    app_private.next_card_anniversary(
      card.opened_on,
      card.anniversary_month,
      card.anniversary_day,
      (statement_timestamp() at time zone card.lifecycle_timezone)::date
    ),
    card.lifecycle_timezone,
    '/cards/' || card.id::text,
    true
  from app.user_cards as card
  left join catalog.card_products as product on product.id = card.card_product_id
  where card.owner_user_id = owner_id
    and card.lifecycle_status = 'active'
    and card.opened_on is not null
    and card.anniversary_month is not null
    and card.anniversary_day is not null
  on conflict (owner_user_id, target_type, target_ref, reason) do update
  set title = excluded.title,
      source_due_on = excluded.source_due_on,
      timezone = excluded.timezone,
      action_path = excluded.action_path,
      active = true;

  insert into app.reminder_state_events (
    owner_user_id,
    reminder_id,
    event_type,
    due_on,
    lead_days,
    configured_enabled
  )
  select
    owner_id,
    reminder.id,
    'configure',
    reminder.source_due_on,
    coalesce(latest_config.lead_days, case reminder.reason
      when 'welcome_offer_deadline' then 14
      when 'annual_review' then 30
      else 7
    end),
    coalesce(effective_enabled.value, true)
  from app.reminders as reminder
  left join lateral (
    select state_event.due_on, state_event.lead_days
    from app.reminder_state_events as state_event
    where state_event.owner_user_id = owner_id
      and state_event.reminder_id = reminder.id
      and state_event.event_type = 'configure'
    order by state_event.occurred_at desc, state_event.id desc
    limit 1
  ) as latest_config on true
  left join lateral (
    select case state_event.event_type
      when 'configure' then state_event.configured_enabled
      when 'enable' then true
      else false
    end as value
    from app.reminder_state_events as state_event
    where state_event.owner_user_id = owner_id
      and state_event.reminder_id = reminder.id
      and state_event.event_type in ('configure', 'enable', 'disable')
    order by state_event.occurred_at desc, state_event.id desc
    limit 1
  ) as effective_enabled on true
  where reminder.owner_user_id = owner_id
    and reminder.source_type = 'stored_state'
    and reminder.active
    and reminder.source_due_on is not null
    and latest_config.due_on is distinct from reminder.source_due_on;

  select count(*) into active_count
  from app.reminders as reminder
  where reminder.owner_user_id = owner_id
    and reminder.active;
  return active_count;
end
$$;

create function app_private.current_reminder_occurrences(input_owner_id uuid)
returns table (
  reminder_id uuid,
  target_type text,
  target_ref text,
  reason text,
  title text,
  action_path text,
  timezone text,
  local_today date,
  due_on date,
  lead_days integer,
  enabled boolean,
  snoozed_until date,
  dismissed_occurrence_due_on date,
  occurrence_state text
)
language sql
stable
security definer
set search_path = ''
as $$
  with configured as (
    select
      reminder.*,
      latest_config.due_on,
      latest_config.lead_days,
      coalesce(effective_enabled.value, true) as enabled,
      latest_snooze.snoozed_until,
      latest_dismissal.dismissed_occurrence_due_on,
      (statement_timestamp() at time zone reminder.timezone)::date as local_today
    from app.reminders as reminder
    join lateral (
      select state_event.due_on, state_event.lead_days
      from app.reminder_state_events as state_event
      where state_event.owner_user_id = input_owner_id
        and state_event.reminder_id = reminder.id
        and state_event.event_type = 'configure'
      order by state_event.occurred_at desc, state_event.id desc
      limit 1
    ) as latest_config on true
    left join lateral (
      select case state_event.event_type
        when 'configure' then state_event.configured_enabled
        when 'enable' then true
        else false
      end as value
      from app.reminder_state_events as state_event
      where state_event.owner_user_id = input_owner_id
        and state_event.reminder_id = reminder.id
        and state_event.event_type in ('configure', 'enable', 'disable')
      order by state_event.occurred_at desc, state_event.id desc
      limit 1
    ) as effective_enabled on true
    left join lateral (
      select state_event.snoozed_until
      from app.reminder_state_events as state_event
      where state_event.owner_user_id = input_owner_id
        and state_event.reminder_id = reminder.id
        and state_event.event_type = 'snooze'
      order by state_event.occurred_at desc, state_event.id desc
      limit 1
    ) as latest_snooze on true
    left join lateral (
      select state_event.dismissed_occurrence_due_on
      from app.reminder_state_events as state_event
      where state_event.owner_user_id = input_owner_id
        and state_event.reminder_id = reminder.id
        and state_event.event_type = 'dismiss_occurrence'
      order by state_event.occurred_at desc, state_event.id desc
      limit 1
    ) as latest_dismissal on true
    where reminder.owner_user_id = input_owner_id
      and reminder.active
  )
  select
    configured.id,
    configured.target_type,
    configured.target_ref,
    configured.reason,
    configured.title,
    configured.action_path,
    configured.timezone,
    configured.local_today,
    configured.due_on,
    configured.lead_days,
    configured.enabled,
    configured.snoozed_until,
    configured.dismissed_occurrence_due_on,
    case
      when not configured.enabled then 'muted'
      when configured.dismissed_occurrence_due_on = configured.due_on then 'dismissed'
      when configured.snoozed_until is not null
       and configured.snoozed_until > configured.local_today then 'snoozed'
      when configured.due_on < configured.local_today then 'overdue'
      when configured.local_today >= configured.due_on - configured.lead_days then 'due'
      else 'upcoming'
    end
  from configured
$$;

revoke all on function app_private.current_reminder_occurrences(uuid) from public;

create function app_private.record_in_app_reminder_delivery_attempt(
  input_reminder_id uuid,
  input_delivery_status text,
  input_failure_code text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  reminder_owner_id uuid;
  occurrence record;
  next_attempt integer;
begin
  if input_delivery_status not in ('delivered', 'failed')
     or (input_delivery_status = 'delivered' and input_failure_code is not null)
     or (input_delivery_status = 'failed' and input_failure_code is distinct from 'render_unavailable') then
    raise check_violation using message = 'In-app delivery result is invalid';
  end if;

  select reminder.owner_user_id into reminder_owner_id
  from app.reminders as reminder
  where reminder.id = input_reminder_id;
  if not found then
    raise insufficient_privilege using message = 'Reminder is unavailable';
  end if;

  select * into occurrence
  from app_private.current_reminder_occurrences(reminder_owner_id) as candidate
  where candidate.reminder_id = input_reminder_id;
  if not found or occurrence.occurrence_state not in ('due', 'overdue') then
    raise check_violation using message = 'Reminder occurrence is not deliverable';
  end if;

  if exists (
    select 1
    from app.reminder_delivery_events as delivery
    where delivery.owner_user_id = reminder_owner_id
      and delivery.reminder_id = input_reminder_id
      and delivery.occurrence_due_on = occurrence.due_on
      and delivery.channel = 'in_app'
      and delivery.delivery_status = 'delivered'
  ) then
    return 0;
  end if;

  select coalesce(max(delivery.attempt_number), 0) + 1 into next_attempt
  from app.reminder_delivery_events as delivery
  where delivery.owner_user_id = reminder_owner_id
    and delivery.reminder_id = input_reminder_id
    and delivery.occurrence_due_on = occurrence.due_on
    and delivery.channel = 'in_app';

  insert into app.reminder_delivery_events (
    owner_user_id,
    reminder_id,
    occurrence_due_on,
    channel,
    attempt_number,
    delivery_status,
    failure_code
  ) values (
    reminder_owner_id,
    input_reminder_id,
    occurrence.due_on,
    'in_app',
    next_attempt,
    input_delivery_status,
    input_failure_code
  );
  return 1;
end
$$;

revoke all on function app_private.record_in_app_reminder_delivery_attempt(uuid, text, text) from public;
grant usage on schema app_private to service_role;
grant execute on function app_private.record_in_app_reminder_delivery_attempt(uuid, text, text) to service_role;

create function app.deliver_current_user_in_app_reminders()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  occurrence record;
  delivered_count bigint := 0;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  perform app.sync_current_user_reminders();

  for occurrence in
    select candidate.*
    from app_private.current_reminder_occurrences(owner_id) as candidate
    where candidate.occurrence_state in ('due', 'overdue')
      and not exists (
        select 1
        from app.reminder_delivery_events as delivery
        where delivery.owner_user_id = owner_id
          and delivery.reminder_id = candidate.reminder_id
          and delivery.occurrence_due_on = candidate.due_on
          and delivery.channel = 'in_app'
      )
  loop
    delivered_count := delivered_count + app_private.record_in_app_reminder_delivery_attempt(
      occurrence.reminder_id,
      'delivered',
      null
    );
  end loop;
  return delivered_count;
end
$$;

create function app.list_current_user_reminders()
returns table (
  reminder_id uuid,
  target_type text,
  reason text,
  title text,
  action_path text,
  timezone text,
  local_today date,
  due_on date,
  lead_days integer,
  enabled boolean,
  snoozed_until date,
  dismissed_occurrence_due_on date,
  occurrence_state text,
  delivery_status text,
  delivery_attempt_count bigint,
  latest_failure_code text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  perform app.sync_current_user_reminders();

  return query
  select
    occurrence.reminder_id,
    occurrence.target_type,
    occurrence.reason,
    occurrence.title,
    occurrence.action_path,
    occurrence.timezone,
    occurrence.local_today,
    occurrence.due_on,
    occurrence.lead_days,
    occurrence.enabled,
    occurrence.snoozed_until,
    occurrence.dismissed_occurrence_due_on,
    occurrence.occurrence_state,
    case
      when occurrence.occurrence_state not in ('due', 'overdue') then 'not_due'
      when delivery.has_delivered then 'delivered'
      when delivery.latest_status = 'failed' then 'failed'
      else 'pending'
    end,
    delivery.attempt_count,
    case when delivery.has_delivered then null else delivery.latest_failure_code end
  from app_private.current_reminder_occurrences(owner_id) as occurrence
  left join lateral (
    select
      count(*) as attempt_count,
      coalesce(bool_or(candidate.delivery_status = 'delivered'), false) as has_delivered,
      (array_agg(candidate.delivery_status order by candidate.occurred_at desc, candidate.id desc))[1] as latest_status,
      (array_agg(candidate.failure_code order by candidate.occurred_at desc, candidate.id desc))[1] as latest_failure_code
    from app.reminder_delivery_events as candidate
    where candidate.owner_user_id = owner_id
      and candidate.reminder_id = occurrence.reminder_id
      and candidate.occurrence_due_on = occurrence.due_on
      and candidate.channel = 'in_app'
  ) as delivery on true
  order by
    case occurrence.occurrence_state
      when 'overdue' then 1
      when 'due' then 2
      when 'upcoming' then 3
      when 'snoozed' then 4
      when 'dismissed' then 5
      else 6
    end,
    occurrence.due_on,
    occurrence.title,
    occurrence.reminder_id;
end
$$;

create function app.configure_current_user_reminder(
  input_reminder_id uuid,
  input_lead_days integer,
  input_enabled boolean
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  occurrence record;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  if input_lead_days is null or input_lead_days not between 0 and 365 or input_enabled is null then
    raise check_violation using message = 'Reminder configuration is invalid';
  end if;
  perform app.sync_current_user_reminders();

  select * into occurrence
  from app_private.current_reminder_occurrences(owner_id) as candidate
  where candidate.reminder_id = input_reminder_id;
  if not found then
    raise insufficient_privilege using message = 'Reminder is unavailable';
  end if;
  if occurrence.lead_days = input_lead_days and occurrence.enabled = input_enabled then
    return 0;
  end if;

  insert into app.reminder_state_events (
    owner_user_id,
    reminder_id,
    event_type,
    due_on,
    lead_days,
    configured_enabled
  ) values (
    owner_id,
    input_reminder_id,
    'configure',
    occurrence.due_on,
    input_lead_days,
    input_enabled
  );
  return 1;
end
$$;

create function app.set_current_user_reminder_state(
  input_reminder_id uuid,
  input_state text,
  input_snoozed_until date default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  occurrence record;
  latest_value date;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  if input_state not in ('enable', 'disable', 'snooze', 'dismiss') then
    raise check_violation using message = 'Reminder state is invalid';
  end if;
  perform app.sync_current_user_reminders();

  select * into occurrence
  from app_private.current_reminder_occurrences(owner_id) as candidate
  where candidate.reminder_id = input_reminder_id;
  if not found then
    raise insufficient_privilege using message = 'Reminder is unavailable';
  end if;

  if input_state = 'snooze' then
    if input_snoozed_until is null
       or input_snoozed_until <= occurrence.local_today
       or input_snoozed_until > occurrence.local_today + 366 then
      raise check_violation using message = 'Reminder snooze date is invalid';
    end if;
    select state_event.snoozed_until into latest_value
    from app.reminder_state_events as state_event
    where state_event.owner_user_id = owner_id
      and state_event.reminder_id = input_reminder_id
      and state_event.event_type = 'snooze'
    order by state_event.occurred_at desc, state_event.id desc
    limit 1;
    if found and latest_value = input_snoozed_until then return 0; end if;

    insert into app.reminder_state_events (
      owner_user_id, reminder_id, event_type, snoozed_until
    ) values (
      owner_id, input_reminder_id, 'snooze', input_snoozed_until
    );
    return 1;
  end if;

  if input_snoozed_until is not null then
    raise check_violation using message = 'Reminder state input is ambiguous';
  end if;

  if input_state = 'dismiss' then
    if occurrence.dismissed_occurrence_due_on = occurrence.due_on then return 0; end if;
    insert into app.reminder_state_events (
      owner_user_id, reminder_id, event_type, dismissed_occurrence_due_on
    ) values (
      owner_id, input_reminder_id, 'dismiss_occurrence', occurrence.due_on
    );
    return 1;
  end if;

  if (input_state = 'enable' and occurrence.enabled)
     or (input_state = 'disable' and not occurrence.enabled) then
    return 0;
  end if;
  insert into app.reminder_state_events (
    owner_user_id, reminder_id, event_type
  ) values (
    owner_id, input_reminder_id, input_state
  );
  return 1;
end
$$;

create function app.retry_current_user_in_app_reminder(input_reminder_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  occurrence record;
  latest_status text;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  perform app.sync_current_user_reminders();
  select * into occurrence
  from app_private.current_reminder_occurrences(owner_id) as candidate
  where candidate.reminder_id = input_reminder_id;
  if not found or occurrence.occurrence_state not in ('due', 'overdue') then
    raise insufficient_privilege using message = 'Reminder is unavailable';
  end if;

  select delivery.delivery_status into latest_status
  from app.reminder_delivery_events as delivery
  where delivery.owner_user_id = owner_id
    and delivery.reminder_id = input_reminder_id
    and delivery.occurrence_due_on = occurrence.due_on
    and delivery.channel = 'in_app'
  order by delivery.occurred_at desc, delivery.id desc
  limit 1;
  if latest_status is distinct from 'failed' then
    return 0;
  end if;
  return app_private.record_in_app_reminder_delivery_attempt(input_reminder_id, 'delivered', null);
end
$$;

revoke insert, update on app.reminders from authenticated;
revoke insert on app.reminder_state_events from authenticated;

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
    'schema_version', 6,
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
    'card_lifecycle_events', coalesce((select jsonb_agg(to_jsonb(lifecycle_event) - 'owner_user_id' order by lifecycle_event.recorded_at, lifecycle_event.id) from app.card_lifecycle_events as lifecycle_event where lifecycle_event.owner_user_id = owner_id), '[]'::jsonb),
    'reminders', coalesce((select jsonb_agg(to_jsonb(reminder) - 'owner_user_id' order by reminder.created_at, reminder.id) from app.reminders as reminder where reminder.owner_user_id = owner_id), '[]'::jsonb),
    'reminder_state_events', coalesce((select jsonb_agg(to_jsonb(state_event) - 'owner_user_id' order by state_event.occurred_at, state_event.id) from app.reminder_state_events as state_event where state_event.owner_user_id = owner_id), '[]'::jsonb),
    'reminder_delivery_events', coalesce((select jsonb_agg(to_jsonb(delivery) - 'owner_user_id' order by delivery.occurred_at, delivery.id) from app.reminder_delivery_events as delivery where delivery.owner_user_id = owner_id), '[]'::jsonb)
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

revoke all on function app.sync_current_user_reminders() from public;
revoke all on function app.deliver_current_user_in_app_reminders() from public;
revoke all on function app.list_current_user_reminders() from public;
revoke all on function app.configure_current_user_reminder(uuid, integer, boolean) from public;
revoke all on function app.set_current_user_reminder_state(uuid, text, date) from public;
revoke all on function app.retry_current_user_in_app_reminder(uuid) from public;
revoke all on function app.export_current_user_data() from public;

grant execute on function app.sync_current_user_reminders() to authenticated;
grant execute on function app.deliver_current_user_in_app_reminders() to authenticated;
grant execute on function app.list_current_user_reminders() to authenticated;
grant execute on function app.configure_current_user_reminder(uuid, integer, boolean) to authenticated;
grant execute on function app.set_current_user_reminder_state(uuid, text, date) to authenticated;
grant execute on function app.retry_current_user_in_app_reminder(uuid) to authenticated;
grant execute on function app.export_current_user_data() to authenticated;

notify pgrst, 'reload schema';

commit;
