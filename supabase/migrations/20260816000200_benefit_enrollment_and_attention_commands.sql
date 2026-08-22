begin;

drop function app.list_current_user_use_soon_benefits();
drop function app.list_current_user_card_benefits(uuid);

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
  event_count bigint,
  enrollment_required boolean,
  enrollment_state text,
  enrollment_event_count bigint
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
      when usage_replay.last_unavailable_event = 'mark_unavailable' then 'unavailable'
      when usage_replay.last_skip_event = 'skip' then 'skipped'
      when usage_replay.last_knowledge_event is null or usage_replay.last_knowledge_event = 'mark_unknown' then 'unknown'
      when usage_replay.used_amount = 0 then 'unused'
      when usage_replay.used_amount < period.allowance then 'partial'
      else 'used'
    end,
    case
      when usage_replay.last_knowledge_event is null or usage_replay.last_knowledge_event = 'mark_unknown' then null
      else usage_replay.used_amount
    end,
    case
      when usage_replay.last_knowledge_event is null or usage_replay.last_knowledge_event = 'mark_unknown' then null
      else period.allowance - usage_replay.used_amount
    end,
    usage_replay.event_count,
    benefit.enrollment_required,
    case
      when not benefit.enrollment_required then 'not_required'
      when enrollment_replay.last_event is null or enrollment_replay.last_event = 'mark_unknown' then 'unknown'
      when enrollment_replay.last_event in ('set_enrolled', 'select_option') then 'enrolled'
      else 'not_enrolled'
    end,
    enrollment_replay.event_count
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
  ) as usage_replay on true
  left join lateral (
    select
      count(*) filter (
        where enrollment_event.occurred_on <= (statement_timestamp() at time zone period.timezone)::date
      ) as event_count,
      (array_agg(enrollment_event.event_type order by enrollment_event.recorded_at desc, enrollment_event.id desc) filter (
        where enrollment_event.occurred_on <= (statement_timestamp() at time zone period.timezone)::date
      ))[1] as last_event
    from app.benefit_enrollment_events as enrollment_event
    where enrollment_event.owner_user_id = owner_id
      and enrollment_event.user_card_id = period.user_card_id
      and enrollment_event.benefit_definition_id = benefit.benefit_definition_id
  ) as enrollment_replay on true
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

create function app.set_current_user_benefit_enrollment(
  input_benefit_period_id uuid,
  input_state text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_period app.benefit_periods%rowtype;
  target_definition_id uuid;
  requires_enrollment boolean;
  event_on date;
  requested_event text;
  latest_event text;
  event_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  if input_state is null or input_state not in ('enrolled', 'not_enrolled', 'unknown') then
    raise check_violation using message = 'Enrollment state is invalid';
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

  select benefit.benefit_definition_id, benefit.enrollment_required
  into target_definition_id, requires_enrollment
  from catalog.benefit_versions as benefit
  where benefit.id = target_period.benefit_version_id;

  event_on := (statement_timestamp() at time zone target_period.timezone)::date;
  if event_on < target_period.starts_on
     or (target_period.ends_on is not null and event_on >= target_period.ends_on) then
    raise check_violation using message = 'Benefit period is not active';
  end if;

  if not requires_enrollment then
    raise check_violation using message = 'This benefit does not require enrollment';
  end if;

  requested_event := case input_state
    when 'enrolled' then 'set_enrolled'
    when 'not_enrolled' then 'set_not_enrolled'
    else 'mark_unknown'
  end;

  select enrollment_event.event_type
  into latest_event
  from app.benefit_enrollment_events as enrollment_event
  where enrollment_event.owner_user_id = owner_id
    and enrollment_event.user_card_id = target_period.user_card_id
    and enrollment_event.benefit_definition_id = target_definition_id
    and enrollment_event.occurred_on <= event_on
  order by enrollment_event.recorded_at desc, enrollment_event.id desc
  limit 1;

  if latest_event = requested_event
     or (input_state = 'enrolled' and latest_event = 'select_option')
     or (input_state = 'not_enrolled' and latest_event = 'option_not_listed')
     or (input_state = 'unknown' and latest_event is null) then
    return 0;
  end if;

  select greatest(
    clock_timestamp(),
    coalesce(max(enrollment_event.recorded_at) + interval '1 microsecond', clock_timestamp())
  )
  into event_recorded_at
  from app.benefit_enrollment_events as enrollment_event
  where enrollment_event.owner_user_id = owner_id
    and enrollment_event.user_card_id = target_period.user_card_id
    and enrollment_event.benefit_definition_id = target_definition_id;

  insert into app.benefit_enrollment_events (
    owner_user_id,
    user_card_id,
    benefit_definition_id,
    event_type,
    occurred_on,
    recorded_at,
    source_type,
    confidence
  )
  values (
    owner_id,
    target_period.user_card_id,
    target_definition_id,
    requested_event,
    event_on,
    event_recorded_at,
    'user_reported',
    'confirmed'
  );

  return 1;
end
$$;

create function app.set_current_user_benefit_attention_state(
  input_benefit_period_id uuid,
  input_state text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_period app.benefit_periods%rowtype;
  event_on date;
  last_knowledge_event text;
  last_skip_event text;
  last_unavailable_event text;
  inserted_count bigint := 0;
  next_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  if input_state is null or input_state not in ('available', 'skipped', 'unavailable', 'unknown') then
    raise check_violation using message = 'Benefit attention state is invalid';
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

  select
    (array_agg(usage_event.event_type order by usage_event.recorded_at desc, usage_event.id desc) filter (
      where usage_event.event_type in ('consume', 'set_total', 'reverse', 'correct', 'mark_unknown')
        and usage_event.occurred_on <= event_on
    ))[1],
    (array_agg(usage_event.event_type order by usage_event.recorded_at desc, usage_event.id desc) filter (
      where usage_event.event_type in ('skip', 'unskip')
        and usage_event.occurred_on <= event_on
    ))[1],
    (array_agg(usage_event.event_type order by usage_event.recorded_at desc, usage_event.id desc) filter (
      where usage_event.event_type in ('mark_unavailable', 'restore')
        and usage_event.occurred_on <= event_on
    ))[1]
  into last_knowledge_event, last_skip_event, last_unavailable_event
  from app.benefit_usage_events as usage_event
  where usage_event.owner_user_id = owner_id
    and usage_event.benefit_period_id = target_period.id;

  select greatest(
    clock_timestamp(),
    coalesce(max(usage_event.recorded_at) + interval '1 microsecond', clock_timestamp())
  )
  into next_recorded_at
  from app.benefit_usage_events as usage_event
  where usage_event.owner_user_id = owner_id
    and usage_event.benefit_period_id = target_period.id;

  if input_state in ('available', 'unknown', 'skipped')
     and last_unavailable_event = 'mark_unavailable' then
    insert into app.benefit_usage_events (
      owner_user_id, benefit_period_id, event_type, occurred_on, recorded_at, source_type, confidence
    ) values (
      owner_id, target_period.id, 'restore', event_on, next_recorded_at, 'user_reported', 'confirmed'
    );
    inserted_count := inserted_count + 1;
    next_recorded_at := next_recorded_at + interval '1 microsecond';
    last_unavailable_event := 'restore';
  end if;

  if input_state in ('available', 'unknown', 'unavailable')
     and last_skip_event = 'skip' then
    insert into app.benefit_usage_events (
      owner_user_id, benefit_period_id, event_type, occurred_on, recorded_at, source_type, confidence
    ) values (
      owner_id, target_period.id, 'unskip', event_on, next_recorded_at, 'user_reported', 'confirmed'
    );
    inserted_count := inserted_count + 1;
    next_recorded_at := next_recorded_at + interval '1 microsecond';
    last_skip_event := 'unskip';
  end if;

  if input_state = 'skipped' and last_skip_event is distinct from 'skip' then
    insert into app.benefit_usage_events (
      owner_user_id, benefit_period_id, event_type, occurred_on, recorded_at, source_type, confidence
    ) values (
      owner_id, target_period.id, 'skip', event_on, next_recorded_at, 'user_reported', 'confirmed'
    );
    inserted_count := inserted_count + 1;
  elsif input_state = 'unavailable' and last_unavailable_event is distinct from 'mark_unavailable' then
    insert into app.benefit_usage_events (
      owner_user_id, benefit_period_id, event_type, occurred_on, recorded_at, source_type, confidence
    ) values (
      owner_id, target_period.id, 'mark_unavailable', event_on, next_recorded_at, 'user_reported', 'confirmed'
    );
    inserted_count := inserted_count + 1;
  elsif input_state = 'unknown'
        and last_knowledge_event is not null
        and last_knowledge_event <> 'mark_unknown' then
    insert into app.benefit_usage_events (
      owner_user_id, benefit_period_id, event_type, occurred_on, recorded_at, source_type, confidence
    ) values (
      owner_id, target_period.id, 'mark_unknown', event_on, next_recorded_at, 'user_reported', 'confirmed'
    );
    inserted_count := inserted_count + 1;
  end if;

  return inserted_count;
end
$$;

create function app.list_current_user_use_soon_benefits()
returns table (
  period_id uuid,
  user_card_id uuid,
  issuer_name text,
  product_name text,
  nickname text,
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
  event_count bigint,
  enrollment_required boolean,
  enrollment_state text,
  enrollment_event_count bigint,
  catalog_status text,
  catalog_verified_on date,
  catalog_next_verification_on date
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
    benefit.period_id,
    card.id,
    coalesce(issuer.display_name, card.private_issuer_name, 'Issuer not set'),
    coalesce(product.display_name, card.private_product_name),
    card.nickname,
    benefit.benefit_definition_id,
    benefit.benefit_name,
    benefit.starts_on,
    benefit.ends_on,
    benefit.allowance,
    benefit.unit,
    benefit.currency,
    benefit.timezone,
    benefit.instructions,
    benefit.usage_state,
    benefit.used_amount,
    benefit.remaining_amount,
    benefit.event_count,
    benefit.enrollment_required,
    benefit.enrollment_state,
    benefit.enrollment_event_count,
    case
      when benefit_version.verification_status = 'verified'
        and (
          benefit_version.next_verification_on is null
          or benefit_version.next_verification_on >= (statement_timestamp() at time zone benefit.timezone)::date
        ) then 'verified'
      else 'stale'
    end,
    (benefit_version.verified_at at time zone 'UTC')::date,
    benefit_version.next_verification_on
  from app.user_cards as card
  left join catalog.card_products as product on product.id = card.card_product_id
  left join catalog.issuers as issuer on issuer.id = product.issuer_id
  cross join lateral app.list_current_user_card_benefits(card.id) as benefit
  join app.benefit_periods as period
    on period.owner_user_id = owner_id
   and period.id = benefit.period_id
  join catalog.benefit_versions as benefit_version on benefit_version.id = period.benefit_version_id
  where card.owner_user_id = owner_id
    and card.lifecycle_status = 'active'
    and benefit.usage_state in ('unknown', 'unused', 'partial')
  order by
    case when benefit.enrollment_required and benefit.enrollment_state <> 'enrolled' then 0 else 1 end,
    benefit.ends_on nulls last,
    benefit.remaining_amount desc nulls last,
    coalesce(issuer.display_name, card.private_issuer_name, 'Issuer not set'),
    coalesce(product.display_name, card.private_product_name),
    benefit.benefit_name,
    benefit.period_id;
end
$$;

revoke all on function app.list_current_user_card_benefits(uuid) from public;
revoke all on function app.set_current_user_benefit_enrollment(uuid, text) from public;
revoke all on function app.set_current_user_benefit_attention_state(uuid, text) from public;
revoke all on function app.list_current_user_use_soon_benefits() from public;

grant execute on function app.list_current_user_card_benefits(uuid) to authenticated;
grant execute on function app.set_current_user_benefit_enrollment(uuid, text) to authenticated;
grant execute on function app.set_current_user_benefit_attention_state(uuid, text) to authenticated;
grant execute on function app.list_current_user_use_soon_benefits() to authenticated;

notify pgrst, 'reload schema';

commit;
