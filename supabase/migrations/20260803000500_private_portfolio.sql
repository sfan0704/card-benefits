begin;

create table app.provider_connections (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references app_private.users (id) on delete cascade,
  provider text not null check (provider in ('akoya', 'plaid', 'mx')),
  external_connection_ref text not null check (btrim(external_connection_ref) <> ''),
  institution_id text not null check (btrim(institution_id) <> ''),
  institution_name text not null check (btrim(institution_name) <> ''),
  connection_status text not null check (
    connection_status in ('authorization_pending', 'active', 'reauthentication_required', 'error', 'disconnected')
  ),
  consent_expires_at timestamptz,
  last_observed_at timestamptz,
  disconnected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, id),
  unique (owner_user_id, provider, external_connection_ref),
  check ((connection_status = 'disconnected') = (disconnected_at is not null))
);

create index provider_connections_owner_status_idx
  on app.provider_connections (owner_user_id, connection_status);

create table app.external_card_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  provider_connection_id uuid not null,
  external_account_ref text not null check (btrim(external_account_ref) <> ''),
  institution_id text not null check (btrim(institution_id) <> ''),
  institution_name text not null check (btrim(institution_name) <> ''),
  product_name text not null check (btrim(product_name) <> ''),
  display_name text not null check (btrim(display_name) <> ''),
  account_type text not null default 'credit_card' check (account_type = 'credit_card'),
  account_status text not null check (account_status in ('open', 'closed', 'unknown')),
  observed_at timestamptz not null,
  mapping_status text not null default 'unreviewed' check (
    mapping_status in ('unreviewed', 'matched', 'confirmed', 'rejected', 'unsupported')
  ),
  matched_card_product_id uuid references catalog.card_products (id),
  mapping_confidence numeric check (mapping_confidence between 0 and 1),
  user_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, id),
  unique (owner_user_id, provider_connection_id, external_account_ref),
  foreign key (owner_user_id, provider_connection_id)
    references app.provider_connections (owner_user_id, id) on delete cascade,
  check ((matched_card_product_id is null) = (mapping_confidence is null)),
  check (
    mapping_status <> 'confirmed'
    or (matched_card_product_id is not null and user_confirmed_at is not null)
  ),
  check (mapping_status = 'confirmed' or user_confirmed_at is null)
);

create index external_card_accounts_owner_connection_idx
  on app.external_card_accounts (owner_user_id, provider_connection_id, observed_at desc);

create table app_private.provider_connection_secrets (
  owner_user_id uuid not null,
  provider_connection_id uuid not null,
  vault_secret_id uuid not null,
  rotated_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (owner_user_id, provider_connection_id),
  foreign key (owner_user_id, provider_connection_id)
    references app.provider_connections (owner_user_id, id) on delete cascade
);

comment on table app_private.provider_connection_secrets is
  'Server-only references to secrets held by Supabase Vault. Raw provider credentials are prohibited.';
comment on column app_private.provider_connection_secrets.vault_secret_id is
  'UUID reference only; this database table must never contain provider access-token text.';

alter table app.user_cards
  alter column card_product_id drop not null,
  add column private_product_name text,
  add column external_card_account_id uuid,
  add constraint user_cards_external_account_fk
    foreign key (owner_user_id, external_card_account_id)
    references app.external_card_accounts (owner_user_id, id),
  add constraint user_cards_one_per_external_account
    unique (owner_user_id, external_card_account_id),
  add constraint user_cards_require_product_identity
    check (
      card_product_id is not null
      or (private_product_name is not null and btrim(private_product_name) <> '')
    ),
  add constraint user_cards_source_matches_external_account
    check (
      (identification_source = 'manual' and external_card_account_id is null)
      or (identification_source = 'provider_assisted' and external_card_account_id is not null)
    );

alter table app.provider_connections enable row level security;
alter table app.external_card_accounts enable row level security;
alter table app_private.provider_connection_secrets enable row level security;

create policy provider_connections_select_own on app.provider_connections
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy provider_connections_insert_own on app.provider_connections
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));
create policy provider_connections_update_own on app.provider_connections
  for update to authenticated
  using (owner_user_id = (select app_private.current_owner_id()))
  with check (owner_user_id = (select app_private.current_owner_id()));

create policy external_card_accounts_select_own on app.external_card_accounts
  for select to authenticated
  using (owner_user_id = (select app_private.current_owner_id()));
create policy external_card_accounts_insert_own on app.external_card_accounts
  for insert to authenticated
  with check (owner_user_id = (select app_private.current_owner_id()));
create policy external_card_accounts_update_own on app.external_card_accounts
  for update to authenticated
  using (owner_user_id = (select app_private.current_owner_id()))
  with check (owner_user_id = (select app_private.current_owner_id()));

grant select, insert, update on app.provider_connections to authenticated;
grant select, insert, update on app.external_card_accounts to authenticated;

commit;
