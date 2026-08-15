begin;

create function app.list_current_user_card_benefits(input_card_id uuid)
returns table (
  period_id uuid,
  benefit_definition_id uuid,
  benefit_name text,
  starts_on date,
  ends_on date,
  allowance numeric,
  unit text,
  currency text,
  timezone text,
  instructions text,
  usage_state text,
  used_amount numeric,
  remaining_amount numeric,
  event_count bigint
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
    period.id,
    definition.id,
    definition.display_name,
    period.starts_on,
    period.ends_on,
    period.allowance,
    period.unit,
    period.currency,
    period.timezone,
    benefit.instructions,
    case
      when replay.last_unavailable_event = 'mark_unavailable' then 'unavailable'
      when replay.last_skip_event = 'skip' then 'skipped'
      when replay.last_knowledge_event is null or replay.last_knowledge_event = 'mark_unknown' then 'unknown'
      when replay.used_amount = 0 then 'unused'
      when replay.used_amount < period.allowance then 'partial'
      else 'used'
    end,
    case
      when replay.last_knowledge_event is null or replay.last_knowledge_event = 'mark_unknown' then null
      else replay.used_amount
    end,
    case
      when replay.last_knowledge_event is null or replay.last_knowledge_event = 'mark_unknown' then null
      else period.allowance - replay.used_amount
    end,
    replay.event_count
  from app.benefit_periods as period
  join catalog.benefit_versions as benefit on benefit.id = period.benefit_version_id
  join catalog.benefit_definitions as definition on definition.id = benefit.benefit_definition_id
  left join lateral (
    select
      coalesce(sum(usage_event.consumed_delta) filter (
        where usage_event.event_type in ('consume', 'set_total', 'reverse', 'correct')
          and usage_event.occurred_on <= (statement_timestamp() at time zone period.timezone)::date
      ), 0) as used_amount,
      count(*) filter (
        where usage_event.occurred_on <= (statement_timestamp() at time zone period.timezone)::date
      ) as event_count,
      (array_agg(usage_event.event_type order by usage_event.recorded_at desc, usage_event.id desc) filter (
        where usage_event.event_type in ('consume', 'set_total', 'reverse', 'correct', 'mark_unknown')
          and usage_event.occurred_on <= (statement_timestamp() at time zone period.timezone)::date
      ))[1] as last_knowledge_event,
      (array_agg(usage_event.event_type order by usage_event.recorded_at desc, usage_event.id desc) filter (
        where usage_event.event_type in ('skip', 'unskip')
          and usage_event.occurred_on <= (statement_timestamp() at time zone period.timezone)::date
      ))[1] as last_skip_event,
      (array_agg(usage_event.event_type order by usage_event.recorded_at desc, usage_event.id desc) filter (
        where usage_event.event_type in ('mark_unavailable', 'restore')
          and usage_event.occurred_on <= (statement_timestamp() at time zone period.timezone)::date
      ))[1] as last_unavailable_event
    from app.benefit_usage_events as usage_event
    where usage_event.owner_user_id = owner_id
      and usage_event.benefit_period_id = period.id
  ) as replay on true
  where period.owner_user_id = owner_id
    and period.user_card_id = input_card_id
    and period.starts_on <= (statement_timestamp() at time zone period.timezone)::date
    and (
      period.ends_on is null
      or period.ends_on > (statement_timestamp() at time zone period.timezone)::date
    )
  order by period.ends_on nulls last, definition.display_name, period.id;
end
$$;

create function app.set_current_user_benefit_total(
  input_benefit_period_id uuid,
  input_reported_total numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_period app.benefit_periods%rowtype;
  event_on date;
  current_total numeric;
  new_event_id uuid;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  if input_reported_total is null
     or input_reported_total = 'NaN'::numeric
     or input_reported_total < 0 then
    raise check_violation using message = 'Reported total is invalid';
  end if;

  select period.*
  into target_period
  from app.benefit_periods as period
  where period.owner_user_id = owner_id
    and period.id = input_benefit_period_id
  for update;

  if not found then
    raise insufficient_privilege using message = 'Benefit period is unavailable';
  end if;

  event_on := (statement_timestamp() at time zone target_period.timezone)::date;

  if event_on < target_period.starts_on
     or (target_period.ends_on is not null and event_on >= target_period.ends_on) then
    raise check_violation using message = 'Benefit period is not active';
  end if;

  if input_reported_total > target_period.allowance then
    raise check_violation using message = 'Reported total exceeds the benefit allowance';
  end if;

  select coalesce(sum(usage_event.consumed_delta), 0)
  into current_total
  from app.benefit_usage_events as usage_event
  where usage_event.owner_user_id = owner_id
    and usage_event.benefit_period_id = target_period.id
    and usage_event.event_type in ('consume', 'set_total', 'reverse', 'correct');

  insert into app.benefit_usage_events (
    owner_user_id,
    benefit_period_id,
    event_type,
    consumed_delta,
    reported_total,
    occurred_on,
    source_type,
    confidence
  )
  values (
    owner_id,
    target_period.id,
    'set_total',
    input_reported_total - current_total,
    input_reported_total,
    event_on,
    'user_reported',
    'confirmed'
  )
  returning id into new_event_id;

  return new_event_id;
end
$$;

revoke all on function app.list_current_user_card_benefits(uuid) from public;
revoke all on function app.set_current_user_benefit_total(uuid, numeric) from public;

grant execute on function app.list_current_user_card_benefits(uuid) to authenticated;
grant execute on function app.set_current_user_benefit_total(uuid, numeric) to authenticated;

notify pgrst, 'reload schema';

commit;
