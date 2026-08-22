begin;

create or replace function app_private.prevent_lifecycle_event_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  deletion_function_owner text;
begin
  select pg_catalog.pg_get_userbyid(procedure.proowner)
  into deletion_function_owner
  from pg_catalog.pg_proc as procedure
  where procedure.oid = 'app_private.complete_account_deletion(uuid)'::pg_catalog.regprocedure;

  if tg_op = 'DELETE'
     and current_user = deletion_function_owner
     and current_setting('app_private.account_deletion_owner_id', true) = old.owner_user_id::text then
    return old;
  end if;
  raise exception 'Lifecycle history is append-only';
end
$$;

create or replace function app_private.prevent_reminder_event_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  deletion_function_owner text;
begin
  select pg_catalog.pg_get_userbyid(procedure.proowner)
  into deletion_function_owner
  from pg_catalog.pg_proc as procedure
  where procedure.oid = 'app_private.complete_account_deletion(uuid)'::pg_catalog.regprocedure;

  if tg_op = 'DELETE'
     and current_user = deletion_function_owner
     and current_setting('app_private.account_deletion_owner_id', true) = old.owner_user_id::text then
    return old;
  end if;
  raise exception 'Reminder history is append-only';
end
$$;

create or replace function app_private.prevent_benefit_enrollment_event_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  deletion_function_owner text;
begin
  select pg_catalog.pg_get_userbyid(procedure.proowner)
  into deletion_function_owner
  from pg_catalog.pg_proc as procedure
  where procedure.oid = 'app_private.complete_account_deletion(uuid)'::pg_catalog.regprocedure;

  if tg_op = 'DELETE'
     and current_user = deletion_function_owner
     and current_setting('app_private.account_deletion_owner_id', true) = old.owner_user_id::text then
    return old;
  end if;
  raise exception 'Benefit enrollment history is append-only';
end
$$;

create or replace function app_private.complete_account_deletion(target_owner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  completed_at timestamptz := now();
  deletion_requested_at timestamptz;
  deleted_counts jsonb;
begin
  select app_user.deletion_requested_at
  into deletion_requested_at
  from app_private.users as app_user
  where app_user.id = target_owner_id
    and app_user.deleted_at is null
  for update;

  if not found then
    raise exception 'Active account not found';
  end if;
  if deletion_requested_at is null then
    raise exception 'Deletion was not requested';
  end if;

  select jsonb_build_object(
    'provider_connections', (select count(*) from app.provider_connections where owner_user_id = target_owner_id),
    'external_card_accounts', (select count(*) from app.external_card_accounts where owner_user_id = target_owner_id),
    'user_cards', (select count(*) from app.user_cards where owner_user_id = target_owner_id),
    'card_term_assignments', (select count(*) from app.card_term_assignments where owner_user_id = target_owner_id),
    'benefit_periods', (select count(*) from app.benefit_periods where owner_user_id = target_owner_id),
    'benefit_usage_events', (select count(*) from app.benefit_usage_events where owner_user_id = target_owner_id),
    'benefit_enrollment_events', (select count(*) from app.benefit_enrollment_events where owner_user_id = target_owner_id),
    'welcome_offers', (select count(*) from app.welcome_offers where owner_user_id = target_owner_id),
    'welcome_offer_term_events', (select count(*) from app.welcome_offer_term_events where owner_user_id = target_owner_id),
    'welcome_offer_progress_events', (select count(*) from app.welcome_offer_progress_events where owner_user_id = target_owner_id),
    'card_annual_review_events', (select count(*) from app.card_annual_review_events where owner_user_id = target_owner_id),
    'card_retention_offer_events', (select count(*) from app.card_retention_offer_events where owner_user_id = target_owner_id),
    'card_product_change_events', (select count(*) from app.card_product_change_events where owner_user_id = target_owner_id),
    'card_lifecycle_events', (select count(*) from app.card_lifecycle_events where owner_user_id = target_owner_id),
    'reminders', (select count(*) from app.reminders where owner_user_id = target_owner_id),
    'reminder_state_events', (select count(*) from app.reminder_state_events where owner_user_id = target_owner_id),
    'reminder_delivery_events', (select count(*) from app.reminder_delivery_events where owner_user_id = target_owner_id)
  ) into deleted_counts;

  insert into app_private.deleted_identity_tombstones (identity_digest, deleted_at)
  select app_private.identity_digest(identity.issuer, identity.subject), completed_at
  from app_private.user_identities as identity
  where identity.owner_user_id = target_owner_id
  on conflict (identity_digest) do nothing;

  perform pg_catalog.set_config(
    'app_private.account_deletion_owner_id',
    target_owner_id::text,
    true
  );
  delete from app_private.users where id = target_owner_id;
  perform pg_catalog.set_config('app_private.account_deletion_owner_id', '', true);

  insert into audit.account_deletion_events (owner_user_id, event_type, occurred_at)
  values (target_owner_id, 'completed', completed_at);

  return jsonb_build_object(
    'owner_user_id', target_owner_id,
    'requested_at', deletion_requested_at,
    'completed_at', completed_at,
    'deleted_counts', deleted_counts
  );
end
$$;

revoke all on function app_private.complete_account_deletion(uuid) from public;
revoke all on function app_private.complete_account_deletion(uuid) from anon;
revoke all on function app_private.complete_account_deletion(uuid) from authenticated;
revoke all on function app_private.complete_account_deletion(uuid) from service_role;

notify pgrst, 'reload schema';

commit;
