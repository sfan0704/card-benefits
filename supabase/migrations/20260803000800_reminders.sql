begin;

create table app.reminders (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references app_private.users (id) on delete cascade,
  target_type text not null check (
    target_type in ('benefit_period', 'enrollment', 'welcome_offer', 'user_card', 'connection', 'catalog_item')
  ),
  target_ref text not null check (btrim(target_ref) <> '' and char_length(target_ref) <= 256),
  reason text not null check (
    reason in (
      'benefit_expiration',
      'enrollment',
      'welcome_offer_deadline',
      'annual_review',
      'connection_attention',
      'catalog_verification',
      'user_created'
    )
  ),
  title text not null check (btrim(title) <> '' and char_length(title) <= 200),
  source_type text not null check (source_type in ('stored_state', 'user_created')),
  created_at timestamptz not null default now(),
  unique (owner_user_id, id),
  unique (owner_user_id, target_type, target_ref, reason)
);

create index reminders_owner_reason_idx on app.reminders (owner_user_id, reason);

create table app.reminder_state_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  reminder_id uuid not null,
  event_type text not null check (
    event_type in ('configure', 'snooze', 'dismiss_occurrence', 'enable', 'disable')
  ),
  due_on date,
  lead_days integer,
  configured_enabled boolean,
  snoozed_until date,
  dismissed_occurrence_due_on date,
  occurred_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, reminder_id, id),
  foreign key (owner_user_id, reminder_id)
    references app.reminders (owner_user_id, id) on delete cascade,
  check (
    (
      event_type = 'configure'
      and lead_days is not null
      and lead_days between 0 and 3660
      and configured_enabled is not null
      and snoozed_until is null
      and dismissed_occurrence_due_on is null
    )
    or (
      event_type = 'snooze'
      and due_on is null
      and lead_days is null
      and configured_enabled is null
      and snoozed_until is not null
      and dismissed_occurrence_due_on is null
    )
    or (
      event_type = 'dismiss_occurrence'
      and due_on is null
      and lead_days is null
      and configured_enabled is null
      and snoozed_until is null
      and dismissed_occurrence_due_on is not null
    )
    or (
      event_type in ('enable', 'disable')
      and due_on is null
      and lead_days is null
      and configured_enabled is null
      and snoozed_until is null
      and dismissed_occurrence_due_on is null
    )
  )
);

create index reminder_state_events_owner_replay_idx
  on app.reminder_state_events (owner_user_id, reminder_id, occurred_at, id);

create function app_private.prevent_reminder_event_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Reminder state history is append-only';
end
$$;

revoke all on function app_private.prevent_reminder_event_change() from public;

create trigger reminder_state_events_append_only
before update or delete on app.reminder_state_events
for each row execute function app_private.prevent_reminder_event_change();

alter table app.reminders enable row level security;
alter table app.reminder_state_events enable row level security;

create policy reminders_select_own on app.reminders
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy reminders_insert_own on app.reminders
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));
create policy reminders_update_own on app.reminders
  for update to authenticated
  using (owner_user_id = (select app_private.current_owner_id()))
  with check (owner_user_id = (select app_private.current_owner_id()));

create policy reminder_state_events_select_own on app.reminder_state_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy reminder_state_events_insert_own on app.reminder_state_events
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));

grant select, insert, update on app.reminders to authenticated;
grant select, insert on app.reminder_state_events to authenticated;

commit;
