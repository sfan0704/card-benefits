\ir ../fixtures/catalog_publication_compiler.sql
\ir ../fixtures/catalog_publication_compiler.sql

do $$
declare
  expected_package_id uuid := '7a13c6fe-425e-58f9-b195-df0ae1391474';
  expected_product_version_id uuid := '4a56b981-f272-533a-8407-d7fd2a55507a';
  expected_benefit_version_id uuid := '23699213-4d07-5fbe-8471-a841d08e031d';
begin
  if (select count(*) from catalog.catalog_packages where id = expected_package_id) <> 1 then
    raise exception 'Compiled package was not idempotent';
  end if;
  if (select count(*) from catalog.card_product_versions where id = expected_product_version_id) <> 1 then
    raise exception 'Compiled product version was not idempotent';
  end if;
  if (select count(*) from catalog.benefit_versions where id = expected_benefit_version_id) <> 1 then
    raise exception 'Compiled benefit version was not idempotent';
  end if;
  if (
    select count(*)
    from catalog.card_product_version_sources
    where card_product_version_id = expected_product_version_id
  ) <> 1 then
    raise exception 'Compiled product evidence is incomplete or duplicated';
  end if;
  if (
    select count(*)
    from catalog.benefit_version_sources
    where benefit_version_id = expected_benefit_version_id
  ) <> 1 then
    raise exception 'Compiled benefit evidence is incomplete or duplicated';
  end if;
  if (
    select count(*)
    from catalog.publication_events
    where catalog_package_id = expected_package_id
      and event_type = 'published'
  ) <> 1 then
    raise exception 'Compiled publication event is incomplete or duplicated';
  end if;
end
$$;
