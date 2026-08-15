begin;

create table app.benefit_enrollment_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  user_card_id uuid not null,
  benefit_definition_id uuid not null references catalog.benefit_definitions (id),
  event_type text not null check (
    event_type in ('set_not_enrolled', 'set_enrolled', 'select_option', 'option_not_listed', 'mark_unknown')
  ),
  selected_option_id text,
  occurred_on date not null,
  recorded_at timestamptz not null default now(),
  source_type text not null default 'user_reported' check (source_type = 'user_reported'),
  confidence text not null default 'confirmed' check (confidence = 'confirmed'),
  unique (owner_user_id, user_card_id, id),
  foreign key (owner_user_id, user_card_id)
    references app.user_cards (owner_user_id, id) on delete cascade,
  check (
    (event_type = 'select_option' and selected_option_id is not null and btrim(selected_option_id) <> '')
    or (event_type <> 'select_option' and selected_option_id is null)
  )
);

create index benefit_enrollment_events_owner_replay_idx
  on app.benefit_enrollment_events (
    owner_user_id,
    user_card_id,
    benefit_definition_id,
    recorded_at,
    id
  );

create function app_private.prevent_benefit_enrollment_event_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Benefit enrollment events are append-only';
end
$$;

revoke all on function app_private.prevent_benefit_enrollment_event_change() from public;

create trigger benefit_enrollment_events_append_only
before update or delete on app.benefit_enrollment_events
for each row execute function app_private.prevent_benefit_enrollment_event_change();

alter table app.benefit_enrollment_events enable row level security;

create policy benefit_enrollment_events_select_own on app.benefit_enrollment_events
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy benefit_enrollment_events_insert_own on app.benefit_enrollment_events
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));

grant select, insert on app.benefit_enrollment_events to authenticated;

commit;
