begin;

alter table app.benefit_usage_events drop constraint benefit_usage_events_source_type_check;
alter table app.benefit_usage_events add constraint benefit_usage_events_source_type_check
  check (source_type in ('user_reported', 'issuer_reported', 'transaction_inferred'));

alter table app.benefit_usage_events drop constraint benefit_usage_events_confidence_check;
alter table app.benefit_usage_events add constraint benefit_usage_events_confidence_check
  check (confidence in ('confirmed', 'high', 'medium', 'low', 'unknown'));

drop function app.list_current_user_benefit_usage_reports();

create function app.list_current_user_benefit_usage_reports()
returns table (
  period_id uuid,
  last_reported_on date,
  last_reported_at timestamptz,
  provenance text,
  confidence text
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
  select period.id, latest.occurred_on, latest.recorded_at, latest.source_type, latest.confidence
  from app.benefit_periods as period
  join lateral (
    select usage_event.occurred_on, usage_event.recorded_at, usage_event.source_type, usage_event.confidence
    from app.benefit_usage_events as usage_event
    where usage_event.owner_user_id = owner_id
      and usage_event.benefit_period_id = period.id
      and usage_event.event_type in ('consume', 'set_total', 'reverse', 'correct')
      and usage_event.occurred_on <= (statement_timestamp() at time zone period.timezone)::date
    order by usage_event.recorded_at desc, usage_event.id desc
    limit 1
  ) as latest on true
  where period.owner_user_id = owner_id
    and period.starts_on <= (statement_timestamp() at time zone period.timezone)::date
    and (period.ends_on is null or period.ends_on > (statement_timestamp() at time zone period.timezone)::date)
  order by period.id;
end
$$;

revoke all on function app.list_current_user_benefit_usage_reports() from public;
grant execute on function app.list_current_user_benefit_usage_reports() to authenticated;

notify pgrst, 'reload schema';

commit;
