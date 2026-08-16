\set ON_ERROR_STOP on

do $$
begin
  perform catalog.assert_package_complete('60000000-0000-0000-0000-000000000001');
end
$$;

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-a","role":"authenticated"}';

do $$
begin
  if not exists (
    select 1
    from catalog.catalog_packages
    where id = '60000000-0000-0000-0000-000000000001'
      and package_key = 'example-bank.example-rewards-card.synthetic-2026-01'
  ) then
    raise exception 'Authenticated users cannot read the synthetic published package';
  end if;
  if not exists (
    select 1
    from catalog.card_product_version_sources
    where card_product_version_id = '30000000-0000-0000-0000-000000000001'
      and catalog_package_id = '60000000-0000-0000-0000-000000000001'
  ) then
    raise exception 'Authenticated users cannot read the synthetic product citation';
  end if;
  if not exists (
    select 1
    from catalog.benefit_version_sources
    where benefit_version_id = '50000000-0000-0000-0000-000000000001'
      and catalog_package_id = '60000000-0000-0000-0000-000000000001'
  ) then
    raise exception 'Authenticated users cannot read the synthetic benefit citation';
  end if;

  begin
    insert into catalog.publication_events (catalog_package_id, event_type, actor)
    values ('60000000-0000-0000-0000-000000000001', 'published', 'authenticated-user');
    raise exception 'Authenticated user inserted a publication event';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  begin
    insert into catalog.catalog_packages (
      package_key,
      schema_version,
      package_kind,
      content_sha256,
      review_status,
      approved_on,
      imported_by,
      change_summary
    )
    values (
      'duplicate-content-package',
      1,
      'synthetic_fixture',
      '1111111111111111111111111111111111111111111111111111111111111111',
      'approved',
      '2026-08-03',
      'database-test',
      'This duplicate content must not import twice.'
    );
    raise exception 'Duplicate catalog content was imported';
  exception
    when unique_violation then null;
  end;

  begin
    update catalog.card_product_versions
    set annual_fee = 96
    where id = '30000000-0000-0000-0000-000000000001';
    raise exception 'Published card-product terms were edited';
  exception
    when raise_exception then
      if sqlerrm = 'Published card-product terms were edited' then raise; end if;
  end;

  begin
    update catalog.benefit_versions
    set allowance = 30
    where id = '50000000-0000-0000-0000-000000000001';
    raise exception 'Published benefit terms were edited';
  exception
    when raise_exception then
      if sqlerrm = 'Published benefit terms were edited' then raise; end if;
  end;

  begin
    insert into catalog.card_product_versions (
      id,
      card_product_id,
      version_label,
      effective_from,
      annual_fee,
      currency,
      verification_status,
      verified_at,
      catalog_package_id,
      next_verification_on
    )
    values (
      '30000000-0000-0000-0000-000000000002',
      '20000000-0000-0000-0000-000000000001',
      'overlapping-version',
      '2026-06-01',
      95,
      'USD',
      'verified',
      '2026-08-03T00:00:00Z',
      '60000000-0000-0000-0000-000000000001',
      '2027-08-03'
    );
    raise exception 'Overlapping current product terms were accepted';
  exception
    when exclusion_violation then null;
  end;

  begin
    delete from catalog.publication_events
    where id = '80000000-0000-0000-0000-000000000001';
    raise exception 'Publication history was deleted';
  exception
    when raise_exception then
      if sqlerrm = 'Publication history was deleted' then raise; end if;
  end;
end
$$;

update catalog.card_product_versions
set superseded_at = clock_timestamp()
where id = '30000000-0000-0000-0000-000000000001';

insert into catalog.card_product_versions (
  id,
  card_product_id,
  version_label,
  effective_from,
  annual_fee,
  currency,
  verification_status,
  verified_at,
  catalog_package_id,
  cohort_key,
  corrects_version_id,
  next_verification_on
)
values (
  '30000000-0000-0000-0000-000000000003',
  '20000000-0000-0000-0000-000000000001',
  'synthetic-2026-01-corrected',
  '2026-01-01',
  95,
  'USD',
  'verified',
  '2026-08-03T12:00:00Z',
  '60000000-0000-0000-0000-000000000001',
  'public',
  '30000000-0000-0000-0000-000000000001',
  '2027-08-03'
);

do $$
begin
  if not exists (
    select 1
    from catalog.card_product_versions
    where id = '30000000-0000-0000-0000-000000000001'
      and superseded_at is not null
  ) then
    raise exception 'The superseded catalog version was not preserved';
  end if;
  if not exists (
    select 1
    from catalog.card_product_versions
    where id = '30000000-0000-0000-0000-000000000003'
      and corrects_version_id = '30000000-0000-0000-0000-000000000001'
  ) then
    raise exception 'The correction did not retain its historical link';
  end if;
end
$$;

select 'versioned catalog database tests passed' as result;
