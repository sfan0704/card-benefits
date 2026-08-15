begin;

create extension if not exists btree_gist;

create table catalog.catalog_packages (
  id uuid primary key default gen_random_uuid(),
  package_key text not null unique check (package_key ~ '^[a-z0-9]+(?:[._-][a-z0-9]+)*$'),
  schema_version integer not null check (schema_version > 0),
  package_kind text not null check (package_kind in ('production', 'synthetic_fixture')),
  content_sha256 text not null unique check (content_sha256 ~ '^[a-f0-9]{64}$'),
  review_status text not null check (review_status in ('draft', 'approved')),
  approved_on date,
  imported_at timestamptz not null default now(),
  imported_by text not null check (btrim(imported_by) <> ''),
  change_summary text not null check (btrim(change_summary) <> ''),
  check ((review_status = 'approved') = (approved_on is not null))
);

create table catalog.source_documents (
  id uuid primary key default gen_random_uuid(),
  source_key text not null unique check (btrim(source_key) <> ''),
  source_kind text not null check (
    source_kind in ('issuer_primary', 'issuer_legal_terms', 'network_primary', 'synthetic_fixture')
  ),
  url text not null check (url ~ '^https://[^[:space:]]+$'),
  publisher text not null check (btrim(publisher) <> ''),
  title text not null check (btrim(title) <> ''),
  retrieved_on date not null,
  content_sha256 text not null check (content_sha256 ~ '^[a-f0-9]{64}$'),
  recorded_at timestamptz not null default now(),
  unique (url, content_sha256)
);

alter table catalog.card_product_versions
  add column catalog_package_id uuid references catalog.catalog_packages (id),
  add column cohort_key text not null default 'public' check (btrim(cohort_key) <> ''),
  add column corrects_version_id uuid references catalog.card_product_versions (id),
  add column next_verification_on date,
  add constraint card_product_versions_not_self_correcting
    check (corrects_version_id is null or corrects_version_id <> id),
  add constraint card_product_versions_verification_window
    check (next_verification_on is null or next_verification_on >= effective_from);

alter table catalog.benefit_versions
  add column catalog_package_id uuid references catalog.catalog_packages (id),
  add column cohort_key text not null default 'public' check (btrim(cohort_key) <> ''),
  add column corrects_version_id uuid references catalog.benefit_versions (id),
  add column next_verification_on date,
  add column enrollment_required boolean not null default false,
  add column schedule_interval_months integer,
  add constraint benefit_versions_not_self_correcting
    check (corrects_version_id is null or corrects_version_id <> id),
  add constraint benefit_versions_verification_window
    check (next_verification_on is null or next_verification_on >= effective_from),
  add constraint benefit_versions_schedule_interval
    check (
      (schedule_kind = 'rolling_window' and schedule_interval_months is not null and schedule_interval_months > 0)
      or (schedule_kind <> 'rolling_window' and schedule_interval_months is null)
    );

alter table catalog.card_product_versions
  add constraint card_product_versions_no_active_overlap
  exclude using gist (
    card_product_id with =,
    cohort_key with =,
    daterange(effective_from, effective_to, '[)') with &&
  )
  where (verification_status in ('verified', 'stale') and superseded_at is null);

alter table catalog.benefit_versions
  add constraint benefit_versions_no_active_overlap
  exclude using gist (
    benefit_definition_id with =,
    cohort_key with =,
    daterange(effective_from, effective_to, '[)') with &&
  )
  where (verification_status in ('verified', 'stale') and superseded_at is null);

create table catalog.card_product_version_sources (
  card_product_version_id uuid not null references catalog.card_product_versions (id),
  source_document_id uuid not null references catalog.source_documents (id),
  catalog_package_id uuid not null references catalog.catalog_packages (id),
  locator text not null check (btrim(locator) <> ''),
  claim_summary text not null check (btrim(claim_summary) <> ''),
  primary key (card_product_version_id, source_document_id, locator)
);

create table catalog.benefit_version_sources (
  benefit_version_id uuid not null references catalog.benefit_versions (id),
  source_document_id uuid not null references catalog.source_documents (id),
  catalog_package_id uuid not null references catalog.catalog_packages (id),
  locator text not null check (btrim(locator) <> ''),
  claim_summary text not null check (btrim(claim_summary) <> ''),
  primary key (benefit_version_id, source_document_id, locator)
);

create table catalog.publication_events (
  id uuid primary key default gen_random_uuid(),
  catalog_package_id uuid not null references catalog.catalog_packages (id),
  event_type text not null check (
    event_type in ('published', 'superseded', 'corrected', 'retired', 'activation_failed')
  ),
  occurred_at timestamptz not null default now(),
  actor text not null check (btrim(actor) <> ''),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object')
);

create function catalog.prevent_catalog_record_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Published catalog records are append-only';
end
$$;

revoke all on function catalog.prevent_catalog_record_change() from public;

create trigger catalog_packages_append_only
before update or delete on catalog.catalog_packages
for each row execute function catalog.prevent_catalog_record_change();

create trigger source_documents_append_only
before update or delete on catalog.source_documents
for each row execute function catalog.prevent_catalog_record_change();

create trigger card_product_version_sources_append_only
before update or delete on catalog.card_product_version_sources
for each row execute function catalog.prevent_catalog_record_change();

create trigger benefit_version_sources_append_only
before update or delete on catalog.benefit_version_sources
for each row execute function catalog.prevent_catalog_record_change();

create trigger publication_events_append_only
before update or delete on catalog.publication_events
for each row execute function catalog.prevent_catalog_record_change();

create function catalog.protect_version_history()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Catalog versions cannot be deleted';
  end if;

  if tg_table_name = 'card_product_versions' then
    if row(
      new.id,
      new.card_product_id,
      new.version_label,
      new.effective_from,
      new.effective_to,
      new.annual_fee,
      new.currency,
      new.verification_status,
      new.verified_at,
      new.recorded_at,
      new.catalog_package_id,
      new.cohort_key,
      new.corrects_version_id,
      new.next_verification_on
    ) is distinct from row(
      old.id,
      old.card_product_id,
      old.version_label,
      old.effective_from,
      old.effective_to,
      old.annual_fee,
      old.currency,
      old.verification_status,
      old.verified_at,
      old.recorded_at,
      old.catalog_package_id,
      old.cohort_key,
      old.corrects_version_id,
      old.next_verification_on
    ) then
      raise exception 'Published card-product version semantics are immutable';
    end if;
  elsif tg_table_name = 'benefit_versions' then
    if row(
      new.id,
      new.benefit_definition_id,
      new.version_label,
      new.effective_from,
      new.effective_to,
      new.allowance,
      new.unit,
      new.currency,
      new.schedule_kind,
      new.timezone,
      new.instructions,
      new.verification_status,
      new.verified_at,
      new.recorded_at,
      new.catalog_package_id,
      new.cohort_key,
      new.corrects_version_id,
      new.next_verification_on,
      new.enrollment_required,
      new.schedule_interval_months
    ) is distinct from row(
      old.id,
      old.benefit_definition_id,
      old.version_label,
      old.effective_from,
      old.effective_to,
      old.allowance,
      old.unit,
      old.currency,
      old.schedule_kind,
      old.timezone,
      old.instructions,
      old.verification_status,
      old.verified_at,
      old.recorded_at,
      old.catalog_package_id,
      old.cohort_key,
      old.corrects_version_id,
      old.next_verification_on,
      old.enrollment_required,
      old.schedule_interval_months
    ) then
      raise exception 'Published benefit version semantics are immutable';
    end if;
  end if;

  if old.superseded_at is not null or new.superseded_at is null or new.superseded_at < old.recorded_at then
    raise exception 'A catalog version can only be superseded once after it was recorded';
  end if;

  return new;
end
$$;

revoke all on function catalog.protect_version_history() from public;

create trigger card_product_versions_protect_history
before update or delete on catalog.card_product_versions
for each row execute function catalog.protect_version_history();

create trigger benefit_versions_protect_history
before update or delete on catalog.benefit_versions
for each row execute function catalog.protect_version_history();

create function catalog.assert_package_complete(package_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  package catalog.catalog_packages%rowtype;
begin
  select * into package
  from catalog.catalog_packages
  where id = package_id;

  if not found then
    raise exception 'Catalog package does not exist';
  end if;
  if package.review_status <> 'approved' then
    raise exception 'Catalog package is not approved';
  end if;
  if not exists (
    select 1 from catalog.card_product_versions where catalog_package_id = package.id
  ) then
    raise exception 'Catalog package has no card-product version';
  end if;
  if exists (
    select 1
    from catalog.card_product_versions as version
    where version.catalog_package_id = package.id
      and (
        version.verification_status <> 'verified'
        or version.verified_at is null
        or version.next_verification_on is null
        or not exists (
          select 1
          from catalog.card_product_version_sources as citation
          where citation.card_product_version_id = version.id
            and citation.catalog_package_id = package.id
        )
      )
  ) then
    raise exception 'Catalog package has an incomplete card-product version';
  end if;
  if exists (
    select 1
    from catalog.benefit_versions as version
    where version.catalog_package_id = package.id
      and (
        version.verification_status <> 'verified'
        or version.verified_at is null
        or version.next_verification_on is null
        or not exists (
          select 1
          from catalog.benefit_version_sources as citation
          where citation.benefit_version_id = version.id
            and citation.catalog_package_id = package.id
        )
      )
  ) then
    raise exception 'Catalog package has an incomplete benefit version';
  end if;
  if package.package_kind = 'production' and exists (
    select 1
    from (
      select source_document_id
      from catalog.card_product_version_sources
      where catalog_package_id = package.id
      union all
      select source_document_id
      from catalog.benefit_version_sources
      where catalog_package_id = package.id
    ) as citations
    join catalog.source_documents as source on source.id = citations.source_document_id
    where source.source_kind = 'synthetic_fixture'
  ) then
    raise exception 'Production catalog packages cannot cite synthetic evidence';
  end if;
end
$$;

revoke all on function catalog.assert_package_complete(uuid) from public;
grant execute on function catalog.assert_package_complete(uuid) to service_role;

grant select on catalog.catalog_packages to authenticated;
grant select on catalog.source_documents to authenticated;
grant select on catalog.card_product_version_sources to authenticated;
grant select on catalog.benefit_version_sources to authenticated;
grant select on catalog.publication_events to authenticated;

commit;
