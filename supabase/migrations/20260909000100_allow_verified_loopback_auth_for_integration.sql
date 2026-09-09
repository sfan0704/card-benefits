begin;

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
  if claim_issuer is null or claim_issuer !~ '^https://[^[:space:]]+$'
     and claim_issuer !~ '^http://(127\.0\.0\.1|localhost)(:[0-9]+)?/[^[:space:]]+$' then
    raise insufficient_privilege using message = 'Verified issuer required';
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

notify pgrst, 'reload schema';

commit;
