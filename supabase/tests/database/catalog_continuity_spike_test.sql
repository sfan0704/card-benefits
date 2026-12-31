\set ON_ERROR_STOP on

begin;

create temporary table continuity_fixture_periods (
  owner_key text not null,
  cap_key text not null,
  benefit_key text not null,
  window_start date not null,
  evidence_version text not null,
  reported_minor integer,
  primary key (owner_key, cap_key, benefit_key, window_start)
) on commit drop;

do $$
declare
  before_midnight timestamp := timestamptz '2027-01-01 07:59:59.999+00' at time zone 'America/Los_Angeles';
  at_midnight timestamp := timestamptz '2027-01-01 08:00:00+00' at time zone 'America/Los_Angeles';
  affected integer;
begin
  if date_trunc('quarter', before_midnight)::date <> date '2026-10-01'
     or date_trunc('year', before_midnight)::date <> date '2026-01-01'
     or date_trunc('quarter', at_midnight)::date <> date '2027-01-01'
     or date_trunc('year', at_midnight)::date <> date '2027-01-01' then
    raise exception 'Local midnight did not advance both natural windows';
  end if;

  insert into pg_temp.continuity_fixture_periods values
    ('synthetic-owner', 'shared-cap', 'fictional-credit', date '2026-10-01', 'version-a', 1700),
    ('synthetic-owner', 'shared-cap', 'fictional-credit', date '2027-01-01', 'version-b', null);
  insert into pg_temp.continuity_fixture_periods values
    ('synthetic-owner', 'shared-cap', 'fictional-credit', date '2027-01-01', 'version-b', null)
  on conflict (owner_key, cap_key, benefit_key, window_start) do nothing;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'An exact period retry duplicated the allowance';
  end if;

  begin
    insert into pg_temp.continuity_fixture_periods values
      ('synthetic-owner', 'shared-cap', 'fictional-credit', date '2027-04-01', 'version-c', null);
    insert into pg_temp.continuity_fixture_periods values
      ('synthetic-owner', 'shared-cap', 'fictional-credit', date '2027-01-01', 'rival-version', null);
    raise exception 'A conflicting version duplicated an existing cap-period';
  exception when unique_violation then
    null;
  end;

  if (select count(*) from pg_temp.continuity_fixture_periods) <> 2
     or not exists (select from pg_temp.continuity_fixture_periods where evidence_version = 'version-a' and reported_minor = 1700)
     or not exists (select from pg_temp.continuity_fixture_periods where evidence_version = 'version-b' and reported_minor is null) then
    raise exception 'Failed activation changed the prior report, opened a later period, or lost unknown usage';
  end if;
end
$$;

rollback;
