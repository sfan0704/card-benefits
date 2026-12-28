begin read only;

do $check$
begin
  if current_user <> 'card_benefits_maintenance'
    or exists (
      select 1 from pg_catalog.pg_roles r
      where r.rolname = current_user
        and (r.rolsuper or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolbypassrls)
    )
    or exists (
      select 1 from pg_catalog.pg_auth_members m
      join pg_catalog.pg_roles r on r.oid = m.member
      where r.rolname = current_user
    )
    or has_database_privilege(current_user, current_database(), 'CREATE')
    or exists (
      select 1 from pg_catalog.pg_namespace n
      where n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
        and has_schema_privilege(current_user, n.oid, 'CREATE')
    )
    or exists (
      select 1 from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
        and has_schema_privilege(current_user, n.oid, 'USAGE')
        and (
          (c.relkind in ('r', 'p', 'm', 'v', 'f')
            and (has_table_privilege(current_user, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
              or has_any_column_privilege(current_user, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')))
          or (c.relkind = 'S' and has_sequence_privilege(current_user, c.oid, 'SELECT,UPDATE,USAGE'))
        )
    )
    or exists (
      select 1 from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('app', 'app_private', 'audit', 'catalog', 'public')
        and has_schema_privilege(current_user, n.oid, 'USAGE')
        and p.prosecdef
        and has_function_privilege(current_user, p.oid, 'EXECUTE')
    )
  then
    raise exception 'Unexpected maintenance role or effective privilege';
  end if;
end;
$check$;

-- A structural inventory from system catalogs. No table ACLs are needed
-- (pg_dump takes table locks), and no defaults, function bodies, comments,
-- policies, row estimates, or other potentially value-bearing text is copied.
select jsonb_pretty(jsonb_agg(to_jsonb(objects) order by schema_name, relation_name))
from (
  select n.nspname as schema_name, c.relname as relation_name, c.relkind as relation_type,
    c.relrowsecurity as row_security, c.relforcerowsecurity as force_row_security,
    coalesce(
      jsonb_agg(jsonb_build_object(
        'name', a.attname, 'type', pg_catalog.format_type(a.atttypid, a.atttypmod),
        'not_null', a.attnotnull
      ) order by a.attnum) filter (where a.attnum is not null),
      '[]'::jsonb
    ) as columns
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  left join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where n.nspname in ('app', 'app_private', 'audit', 'catalog')
    and c.relkind in ('r', 'p', 'm', 'v', 'S')
  group by n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity
) as objects;

commit;
