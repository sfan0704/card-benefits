begin;

create schema if not exists audit;

revoke all on schema audit from public;

create table audit.account_deletion_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  event_type text not null check (event_type in ('requested', 'completed')),
  occurred_at timestamptz not null default now()
);

create index account_deletion_events_owner_time_idx
  on audit.account_deletion_events (owner_user_id, occurred_at);

create table app_private.deleted_identity_tombstones (
  identity_digest bytea primary key check (octet_length(identity_digest) = 32),
  deleted_at timestamptz not null default now()
);

create function app_private.identity_digest(identity_issuer text, identity_subject text)
returns bytea
language sql
immutable
strict
set search_path = ''
as $$
  select sha256(convert_to(identity_issuer || chr(31) || identity_subject, 'UTF8'))
$$;

revoke all on function app_private.identity_digest(text, text) from public;

create or replace function app.ensure_current_user()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  claims jsonb := auth.jwt();
  claim_issuer text := claims ->> 'iss';
  claim_subject text := claims ->> 'sub';
  existing_owner_id uuid;
  existing_deleted_at timestamptz;
  new_owner_id uuid;
begin
  if claims ->> 'role' <> 'authenticated' then
    raise insufficient_privilege using message = 'Authenticated session required';
  end if;
  if claim_issuer is null or claim_issuer !~ '^https://[^[:space:]]+$' then
    raise insufficient_privilege using message = 'Verified HTTPS issuer required';
  end if;
  if claim_subject is null
     or claim_subject !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise insufficient_privilege using message = 'Verified UUID subject required';
  end if;

  if exists (
    select 1
    from app_private.deleted_identity_tombstones as tombstone
    where tombstone.identity_digest = app_private.identity_digest(claim_issuer, claim_subject)
  ) then
    raise insufficient_privilege using message = 'Account is not active';
  end if;

  select identity.owner_user_id, app_user.deleted_at
  into existing_owner_id, existing_deleted_at
  from app_private.user_identities as identity
  join app_private.users as app_user on app_user.id = identity.owner_user_id
  where identity.issuer = claim_issuer
    and identity.subject = claim_subject;

  if found then
    if existing_deleted_at is not null then
      raise insufficient_privilege using message = 'Account is not active';
    end if;
    return existing_owner_id;
  end if;

  insert into app_private.users default values returning id into new_owner_id;

  begin
    insert into app_private.user_identities (owner_user_id, issuer, subject)
    values (new_owner_id, claim_issuer, claim_subject);
  exception
    when unique_violation then
      delete from app_private.users where id = new_owner_id;
      select identity.owner_user_id, app_user.deleted_at
      into existing_owner_id, existing_deleted_at
      from app_private.user_identities as identity
      join app_private.users as app_user on app_user.id = identity.owner_user_id
      where identity.issuer = claim_issuer
        and identity.subject = claim_subject;

      if existing_owner_id is null or existing_deleted_at is not null then
        raise insufficient_privilege using message = 'Account provisioning failed closed';
      end if;
      return existing_owner_id;
  end;

  return new_owner_id;
end
$$;

revoke all on function app.ensure_current_user() from public;
grant execute on function app.ensure_current_user() to authenticated;

create function app.export_current_user_data()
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
    'schema_version', 1,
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

revoke all on function app.export_current_user_data() from public;
grant execute on function app.export_current_user_data() to authenticated;

create function app.request_account_deletion()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  requested_at timestamptz;
  first_request boolean;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  select app_user.deletion_requested_at is null
  into first_request
  from app_private.users as app_user
  where app_user.id = owner_id
    and app_user.deleted_at is null
  for update;

  if not found then
    raise insufficient_privilege using message = 'Account is not active';
  end if;

  update app_private.users
  set deletion_requested_at = coalesce(deletion_requested_at, now())
  where id = owner_id
  returning deletion_requested_at into requested_at;

  if first_request then
    insert into audit.account_deletion_events (owner_user_id, event_type, occurred_at)
    values (owner_id, 'requested', requested_at);
  end if;

  return requested_at;
end
$$;

revoke all on function app.request_account_deletion() from public;
grant execute on function app.request_account_deletion() to authenticated;

create function app_private.complete_account_deletion(target_owner_id uuid)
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
    'user_cards', (select count(*) from app.user_cards where owner_user_id = target_owner_id),
    'card_term_assignments', (select count(*) from app.card_term_assignments where owner_user_id = target_owner_id),
    'benefit_periods', (select count(*) from app.benefit_periods where owner_user_id = target_owner_id),
    'benefit_usage_events', (select count(*) from app.benefit_usage_events where owner_user_id = target_owner_id)
  ) into deleted_counts;

  insert into app_private.deleted_identity_tombstones (identity_digest, deleted_at)
  select app_private.identity_digest(identity.issuer, identity.subject), completed_at
  from app_private.user_identities as identity
  where identity.owner_user_id = target_owner_id
  on conflict (identity_digest) do nothing;

  delete from app_private.users where id = target_owner_id;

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

notify pgrst, 'reload schema';

commit;
