\set ON_ERROR_STOP on

insert into app_private.users (id)
values
  ('a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a0000000-0000-0000-0000-000000000001', 'https://identity.example/', 'auth0|user-a'),
  ('b0000000-0000-0000-0000-000000000002', 'https://identity.example/', 'auth0|user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-a","role":"authenticated"}';

insert into app.provider_connections (
  id,
  owner_user_id,
  provider,
  external_connection_ref,
  institution_id,
  institution_name,
  connection_status,
  consent_expires_at,
  last_observed_at
)
values (
  'a5000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'akoya',
  'opaque-connection-a',
  'example-institution',
  'Example Institution',
  'active',
  '2026-12-31T00:00:00Z',
  '2026-08-03T12:00:00Z'
);

insert into app.external_card_accounts (
  id,
  owner_user_id,
  provider_connection_id,
  external_account_ref,
  institution_id,
  institution_name,
  product_name,
  display_name,
  account_status,
  observed_at,
  mapping_status,
  matched_card_product_id,
  mapping_confidence,
  user_confirmed_at
)
values (
  'a6000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'a5000000-0000-0000-0000-000000000001',
  'opaque-account-a',
  'example-institution',
  'Example Institution',
  'Example Rewards Card',
  'Example Rewards Card',
  'open',
  '2026-08-03T12:00:00Z',
  'confirmed',
  '20000000-0000-0000-0000-000000000001',
  1,
  '2026-08-03T12:01:00Z'
);

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  external_card_account_id,
  identification_source,
  opened_on
)
values (
  'a7000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  '20000000-0000-0000-0000-000000000001',
  'a6000000-0000-0000-0000-000000000001',
  'provider_assisted',
  '2026-06-01'
);

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  private_product_name,
  nickname,
  identification_source
)
values (
  'a7000000-0000-0000-0000-000000000002',
  app_private.current_owner_id(),
  null,
  'A card that is not in the catalog yet',
  'Manual fallback',
  'manual'
);

do $$
begin
  if (select count(*) from app.provider_connections) <> 1 then
    raise exception 'User A cannot read its own provider connection';
  end if;
  if (select count(*) from app.external_card_accounts) <> 1 then
    raise exception 'User A cannot read its own discovered card';
  end if;
  if (select count(*) from app.user_cards where id in (
    'a7000000-0000-0000-0000-000000000001',
    'a7000000-0000-0000-0000-000000000002'
  )) <> 2 then
    raise exception 'User A cannot read both portfolio paths';
  end if;

  begin
    insert into app_private.provider_connection_secrets (
      owner_user_id,
      provider_connection_id,
      vault_secret_id,
      rotated_at
    )
    values (
      app_private.current_owner_id(),
      'a5000000-0000-0000-0000-000000000001',
      'a8000000-0000-4000-8000-000000000001',
      '2026-08-03T12:00:00Z'
    );
    raise exception 'Authenticated user wrote connector secret metadata';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

insert into app_private.provider_connection_secrets (
  owner_user_id,
  provider_connection_id,
  vault_secret_id,
  rotated_at
)
values (
  'a0000000-0000-0000-0000-000000000001',
  'a5000000-0000-0000-0000-000000000001',
  'a8000000-0000-4000-8000-000000000001',
  '2026-08-03T12:00:00Z'
);

do $$
begin
  if (
    select data_type
    from information_schema.columns
    where table_schema = 'app_private'
      and table_name = 'provider_connection_secrets'
      and column_name = 'vault_secret_id'
  ) <> 'uuid' then
    raise exception 'Connector credential reference is not UUID-only';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema in ('app', 'app_private')
      and table_name in ('provider_connections', 'external_card_accounts', 'provider_connection_secrets')
      and column_name ~ '(transaction|balance|payment|credit_limit|last_four|last4|mask|pan|cvv|cvc)'
  ) then
    raise exception 'Private portfolio schema contains a prohibited financial or card-number field';
  end if;
end
$$;

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-b","role":"authenticated"}';

do $$
begin
  if exists (select 1 from app.provider_connections) then
    raise exception 'User B can read user A provider connection';
  end if;
  if exists (select 1 from app.external_card_accounts) then
    raise exception 'User B can read user A discovered card';
  end if;
  if exists (
    select 1 from app.user_cards
    where id in (
      'a7000000-0000-0000-0000-000000000001',
      'a7000000-0000-0000-0000-000000000002'
    )
  ) then
    raise exception 'User B can read user A portfolio cards';
  end if;

  begin
    insert into app.user_cards (
      owner_user_id,
      card_product_id,
      external_card_account_id,
      identification_source
    )
    values (
      app_private.current_owner_id(),
      '20000000-0000-0000-0000-000000000001',
      'a6000000-0000-0000-0000-000000000001',
      'provider_assisted'
    );
    raise exception 'User B linked user A discovered card';
  exception
    when foreign_key_violation then null;
  end;
end
$$;

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  private_product_name,
  identification_source
)
values (
  'b7000000-0000-0000-0000-000000000002',
  app_private.current_owner_id(),
  null,
  'User B manual card',
  'manual'
);

reset role;

do $$
begin
  if (select count(*) from app_private.provider_connection_secrets) <> 1 then
    raise exception 'Server-only Vault reference was not preserved';
  end if;
end
$$;

select 'private portfolio database tests passed' as result;
