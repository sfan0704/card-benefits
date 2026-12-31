\set ON_ERROR_STOP on

begin;

create schema car165_fictional_attestation;
set local search_path = car165_fictional_attestation, pg_catalog;

create function normalize_assertions(assertions text[])
returns text[]
language sql
immutable strict
set search_path = pg_catalog
as $$
  select array(select distinct assertion collate "C" from unnest(assertions) as x(assertion)
    order by 1);
$$;

create table version_scopes (
  scope_kind text not null check (scope_kind in ('product', 'benefit', 'earning')),
  version_id text not null,
  term_digest text not null check (term_digest ~ '^[a-f0-9]{64}$'),
  expected_assertions text[] not null check (
    cardinality(expected_assertions) > 0
    and array_position(expected_assertions, null) is null
    and expected_assertions = normalize_assertions(expected_assertions)
  ),
  verification_zone text not null,
  primary key (scope_kind, version_id),
  unique (scope_kind, version_id, term_digest)
);

create table source_documents (
  source_id text primary key,
  url text not null,
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  original_retrieved_at timestamptz not null,
  unique (url, fingerprint)
);

create table original_citations (
  scope_kind text not null,
  version_id text not null,
  source_id text not null references source_documents,
  locator text not null,
  primary key (scope_kind, version_id, source_id, locator),
  foreign key (scope_kind, version_id) references version_scopes
);

create table reviews (
  command_id text primary key,
  scope_kind text not null,
  version_id text not null,
  term_digest text not null,
  canonical_command jsonb not null,
  reviewed_at timestamptz not null,
  recorded_at timestamptz not null check (recorded_at >= reviewed_at),
  assertions text[] not null,
  verdict text not null check (verdict in ('verified', 'disputed', 'unsupported')),
  deadline date,
  foreign key (scope_kind, version_id, term_digest) references version_scopes (scope_kind, version_id, term_digest)
);

create table observations (
  command_id text primary key references reviews,
  source_id text not null references source_documents,
  retrieved_at timestamptz not null,
  locator text not null check (btrim(locator) <> '')
);

create function refuse_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Fictional attestation records are append-only' using errcode = '55000';
end;
$$;

create trigger immutable_rows before update or delete or truncate on version_scopes
for each statement execute function refuse_mutation();
create trigger immutable_rows before update or delete or truncate on source_documents
for each statement execute function refuse_mutation();
create trigger immutable_rows before update or delete or truncate on original_citations
for each statement execute function refuse_mutation();
create trigger immutable_rows before update or delete or truncate on reviews
for each statement execute function refuse_mutation();
create trigger immutable_rows before update or delete or truncate on observations
for each statement execute function refuse_mutation();

create function record_review(
  review_key text, kind text, version_key text, digest text, coverage text[], outcome text,
  document_key text, citation_locator text, retrieved timestamptz, reviewed timestamptz,
  reviewer text, verify_through date, fixture_recorded_at timestamptz
)
returns timestamptz
language plpgsql
set search_path = car165_fictional_attestation, pg_catalog
set timezone = 'UTC'
set datestyle = 'ISO, YMD'
as $$
declare
  expected text[];
  canonical_assertions text[];
  payload jsonb;
  prior reviews%rowtype;
begin
  select expected_assertions into strict expected from version_scopes
  where (scope_kind, version_id, term_digest) = (kind, version_key, digest);

  canonical_assertions := normalize_assertions(coverage);
  if coverage is null
     or cardinality(coverage) <> cardinality(canonical_assertions)
     or array_position(canonical_assertions, null) is not null
     or not canonical_assertions <@ expected then
    raise exception 'Invalid assertion coverage' using errcode = '22023';
  end if;
  if retrieved is null or retrieved > reviewed or nullif(btrim(reviewer), '') is null then
    raise exception 'Invalid review provenance' using errcode = '22023';
  end if;

  payload := jsonb_build_object(
    'schema', 1, 'kind', kind, 'version', version_key, 'digest', digest,
    'assertions', canonical_assertions, 'verdict', outcome, 'source', document_key,
    'locator', citation_locator, 'retrieved', retrieved, 'reviewed', reviewed,
    'reviewer', reviewer, 'deadline', verify_through
  );
  select * into prior from reviews where command_id = review_key;
  if found then
    if prior.canonical_command is distinct from payload then
      raise exception 'Conflicting review command identity' using errcode = '23505';
    end if;
    return prior.recorded_at;
  end if;

  -- The explicit fixture clock stands in for a trusted database recording instant.
  insert into reviews values (
    review_key, kind, version_key, digest, payload, reviewed, fixture_recorded_at,
    canonical_assertions, outcome, verify_through
  );
  insert into observations values (review_key, document_key, retrieved, citation_locator);
  if retrieved < (select original_retrieved_at from source_documents where source_id = document_key) then
    raise exception 'Observation predates the original capture' using errcode = '22023';
  end if;
  return fixture_recorded_at;
end;
$$;

create function review_state(kind text, version_key text, digest text, as_of timestamptz)
returns text
language sql
stable
set search_path = car165_fictional_attestation, pg_catalog
as $$
  with ranked as (
    select review.*, scope.expected_assertions, scope.verification_zone,
      rank() over (order by review.reviewed_at desc) as approval_rank,
      rank() over (order by review.recorded_at desc) as recording_rank
    from version_scopes scope
    join reviews review using (scope_kind, version_id, term_digest)
    where (scope.scope_kind, scope.version_id, scope.term_digest) = (kind, version_key, digest)
      and review.recorded_at <= as_of and review.reviewed_at <= as_of
  )
  select case
    when count(*) = 0 then 'unreviewed'
    when count(*) > 1 then 'ambiguous'
    else max(case
      when verdict <> 'verified' then verdict
      when not expected_assertions <@ assertions then 'partial'
      when deadline is null then 'unsupported'
      when deadline < (as_of at time zone verification_zone)::date then 'expired'
      else 'current'
    end)
  end
  from ranked
  where approval_rank = 1 or recording_rank = 1;
$$;

insert into version_scopes values
  ('benefit', 'v1', repeat('a', 64), array['amount', 'schedule'], 'America/Los_Angeles'),
  ('benefit', 'v2', repeat('d', 64), array['amount', 'schedule'], 'America/Los_Angeles'),
  ('product', 'v1', repeat('a', 64), array['fee'], 'UTC'),
  ('earning', 'v1', repeat('a', 64), array['rate'], 'UTC');

insert into source_documents values
  ('fictional-doc', 'https://example.invalid/fictional-terms', repeat('b', 64), '2026-11-01 12:00+00');
insert into original_citations values ('benefit', 'v1', 'fictional-doc', 'original page 1');

do $$
declare
  digest text := repeat('a', 64);
  first_recorded timestamptz := '2026-12-02 12:00+00';
  initial_result timestamptz;
  replay_result timestamptz;
  mutation text;
  invalid_manifest text[];
  expected_failure record;
begin
  for invalid_manifest in
    select assertions from (values (array['amount', 'amount']), (array['amount', null]),
      (array[]::text[])) as manifests(assertions)
  loop
    begin
      insert into version_scopes values ('benefit', 'invalid', digest, invalid_manifest, 'UTC');
      raise exception 'Invalid expected assertion manifest was accepted: %', invalid_manifest;
    exception when check_violation then
      null;
    end;
  end loop;

  initial_result := record_review('first', 'benefit', 'v1', digest, array['schedule', 'amount'],
    'verified', 'fictional-doc', 'page 2', '2026-12-01 09:00+00', '2026-12-01 12:00+00',
    'fictional-reviewer', '2026-12-31', first_recorded);
  replay_result := record_review('first', 'benefit', 'v1', digest, array['amount', 'schedule'],
    'verified', 'fictional-doc', 'page 2', '2026-12-01 01:00-08', '2026-12-01 04:00-08',
    'fictional-reviewer', '2026-12-31', '2026-12-03 12:00+00');

  if initial_result is distinct from first_recorded or replay_result is distinct from initial_result
     or (select count(*) from reviews) <> 1 or (select count(*) from observations) <> 1 then
    raise exception 'Canonical replay did not return the original recording once';
  end if;

  for expected_failure in
    select * from (values
      ('first', digest, array['amount', 'schedule'], 'fictional-doc', 'changed locator', '2026-12-01 09:00+00'::timestamptz, '23505'),
      ('invalid', repeat('c', 64), array['amount', 'schedule'], 'fictional-doc', 'page 2', '2026-12-01 09:00+00', 'P0002'),
      ('invalid', digest, array['amount', 'amount'], 'fictional-doc', 'page 2', '2026-12-01 09:00+00', '22023'),
      ('invalid', digest, array['amount', 'fee'], 'fictional-doc', 'page 2', '2026-12-01 09:00+00', '22023'),
      ('invalid', digest, array['amount', 'schedule'], 'fictional-doc', 'page 2', '2026-11-01 11:59+00', '22023'),
      ('retry', digest, array['amount', 'schedule'], 'missing-doc', 'page 2', '2026-12-01 09:00+00', '23503')
    ) as failures(command_id, term_digest, assertions, source_id, locator, retrieved_at, error_code)
  loop
    begin
      perform record_review(expected_failure.command_id, 'benefit', 'v1',
        expected_failure.term_digest, expected_failure.assertions, 'verified',
        expected_failure.source_id, expected_failure.locator, expected_failure.retrieved_at,
        '2026-12-01 12:00+00', 'fictional-reviewer', '2026-12-31', first_recorded);
      raise exception 'Expected rejection % for %', expected_failure.error_code, expected_failure;
    exception when others then
      if sqlstate <> expected_failure.error_code then
        raise;
      end if;
    end;
  end loop;

  if (select count(*) from reviews) <> 1 or (select count(*) from observations) <> 1
     or review_state('benefit', 'v1', digest, first_recorded) is distinct from 'current' then
    raise exception 'The failed observation did not roll back its command and preserve the earlier review';
  end if;

  begin
    perform record_review('future-approval', 'benefit', 'v1', digest, array['amount', 'schedule'],
      'verified', 'fictional-doc', 'page 3', '2026-12-04 09:00+00', '2026-12-04 12:00+00',
      'fictional-reviewer', '2026-12-31', '2026-12-04 11:59+00');
    raise exception 'A review was recorded before its approval';
  exception when check_violation then
    null;
  end;

  perform record_review('retry', 'benefit', 'v1', digest, array['amount', 'schedule'],
    'verified', 'fictional-doc', 'page 3', '2026-12-04 09:00+00', '2026-12-04 12:00+00',
    'fictional-reviewer', '2026-12-31', '2026-12-05 12:00+00');

  foreach mutation in array array[
    'update source_documents set original_retrieved_at = now()', 'delete from source_documents',
    'update original_citations set locator = ''changed''', 'delete from original_citations',
    'update version_scopes set term_digest = repeat(''f'', 64)', 'delete from version_scopes',
    'update observations set locator = ''changed''', 'delete from observations',
    'update reviews set deadline = null', 'delete from reviews', 'truncate reviews cascade'
  ] loop
    begin
      execute mutation;
      raise exception 'Append-only guard accepted %', mutation;
    exception when object_not_in_prerequisite_state then
      null;
    end;
  end loop;

  if (select count(*) from source_documents) <> 1
     or (select count(distinct retrieved_at) from observations where source_id = 'fictional-doc') <> 2
     or not exists (select from source_documents where source_id = 'fictional-doc'
       and fingerprint = repeat('b', 64) and original_retrieved_at = '2026-11-01 12:00+00')
     or not exists (select from original_citations where source_id = 'fictional-doc'
       and version_id = 'v1' and locator = 'original page 1') then
    raise exception 'Independent retrieval failed to preserve the fingerprint and original citation';
  end if;
end;
$$;

do $$
declare
  digest text := repeat('a', 64);
  scenario record;
begin
  perform record_review('dispute', 'benefit', 'v1', digest, array['amount', 'schedule'],
    'disputed', 'fictional-doc', 'page 4', '2026-12-06 09:00+00', '2026-12-06 12:00+00',
    'fictional-reviewer', '2026-12-31', '2026-12-07 12:00+00');
  perform record_review('late-older-positive', 'benefit', 'v1', digest, array['amount', 'schedule'],
    'verified', 'fictional-doc', 'page 5', '2026-12-05 09:00+00', '2026-12-05 12:00+00',
    'fictional-reviewer', '2026-12-31', '2026-12-07 13:00+00');
  perform record_review('partial', 'benefit', 'v1', digest, array['amount'],
    'verified', 'fictional-doc', 'page 5', '2026-12-08 09:00+00', '2026-12-08 12:00+00',
    'fictional-reviewer', '2026-12-31', '2026-12-09 12:00+00');
  perform record_review('unsupported', 'benefit', 'v1', digest, array[]::text[],
    'unsupported', 'fictional-doc', 'page 6', '2026-12-10 09:00+00', '2026-12-10 12:00+00',
    'fictional-reviewer', null, '2026-12-11 12:00+00');
  perform record_review('restore', 'benefit', 'v1', digest, array['amount', 'schedule'],
    'verified', 'fictional-doc', 'page 7', '2026-12-12 09:00+00', '2026-12-12 12:00+00',
    'fictional-reviewer', '2026-12-31', '2026-12-13 12:00+00');
  perform record_review('tie', 'benefit', 'v1', digest, array['amount', 'schedule'],
    'disputed', 'fictional-doc', 'page 8', '2026-12-12 09:00+00', '2026-12-12 12:00+00',
    'fictional-reviewer', '2026-12-31', '2027-01-02 12:00+00');
  perform record_review('missing-deadline', 'earning', 'v1', digest, array['rate'],
    'verified', 'fictional-doc', 'page 9', '2026-12-04 09:00+00', '2026-12-04 12:00+00',
    'fictional-reviewer', null, '2026-12-05 12:00+00');
  perform record_review('product-positive', 'product', 'v1', digest, array['fee'],
    'verified', 'fictional-doc', 'page 10', '2026-12-05 09:00+00', '2026-12-05 12:00+00',
    'fictional-reviewer', '2026-12-31', '2026-12-06 12:00+00');
  perform record_review('late-older-negative', 'product', 'v1', digest, array['fee'],
    'disputed', 'fictional-doc', 'page 11', '2026-12-04 09:00+00', '2026-12-04 12:00+00',
    'fictional-reviewer', '2026-12-31', '2026-12-07 12:00+00');

  for scenario in
    select * from (values
      ('benefit', 'v1', digest, '2026-12-02 11:59:59.999999+00'::timestamptz, 'unreviewed'),
      ('benefit', 'v1', digest, '2026-12-02 12:00+00', 'current'),
      ('benefit', 'v1', digest, '2026-12-06 12:00+00', 'current'),
      ('benefit', 'v1', digest, '2026-12-07 12:00+00', 'disputed'),
      ('benefit', 'v1', digest, '2026-12-07 13:00+00', 'ambiguous'),
      ('benefit', 'v1', digest, '2026-12-09 12:00+00', 'partial'),
      ('benefit', 'v1', digest, '2026-12-11 12:00+00', 'unsupported'),
      ('benefit', 'v1', digest, '2027-01-01 07:59:59.999999+00', 'current'),
      ('benefit', 'v1', digest, '2027-01-01 08:00+00', 'expired'),
      ('benefit', 'v1', digest, '2027-01-02 12:00+00', 'ambiguous'),
      ('benefit', 'v1', repeat('c', 64), '2026-12-05 12:00+00', 'unreviewed'),
      ('benefit', 'v2', repeat('d', 64), '2026-12-05 12:00+00', 'unreviewed'),
      ('product', 'v1', digest, '2026-12-05 12:00+00', 'unreviewed'),
      ('product', 'v1', digest, '2026-12-06 12:00+00', 'current'),
      ('product', 'v1', digest, '2026-12-07 12:00+00', 'ambiguous'),
      ('earning', 'v1', digest, '2026-12-05 11:59:59.999999+00', 'unreviewed'),
      ('earning', 'v1', digest, '2026-12-05 12:00+00', 'unsupported')
    ) as cases(kind, version_id, term_digest, as_of, expected)
  loop
    if review_state(scenario.kind, scenario.version_id, scenario.term_digest, scenario.as_of)
       is distinct from scenario.expected then
      raise exception 'Incorrect review state for %', scenario;
    end if;
  end loop;

  if record_review('first', 'benefit', 'v1', digest, array['amount', 'schedule'],
       'verified', 'fictional-doc', 'page 2', '2026-12-01 09:00+00', '2026-12-01 12:00+00',
       'fictional-reviewer', '2026-12-31', '2027-01-04 12:00+00')
       is distinct from timestamptz '2026-12-02 12:00+00'
     or (select count(*) from reviews) <> 11 or (select count(*) from observations) <> 11 then
    raise exception 'Replay after later reviews changed the original command or observations';
  end if;
end;
$$;

create role car165_fictional_review_reader nologin;
grant car165_fictional_review_reader to current_user with set true, inherit false;
grant usage on schema car165_fictional_attestation to car165_fictional_review_reader;
grant select on all tables in schema car165_fictional_attestation to car165_fictional_review_reader;
revoke execute on all functions in schema car165_fictional_attestation from public;
grant execute on function review_state(text, text, text, timestamptz) to car165_fictional_review_reader;

set local role car165_fictional_review_reader;

do $$
declare
  denied_command text;
begin
  if current_user <> 'car165_fictional_review_reader'
     or review_state('benefit', 'v1', repeat('a', 64), '2026-12-02 12:00+00') is distinct from 'current'
     or (select count(*) from observations) <> 11
     or (select count(*) from original_citations) <> 1 then
    raise exception 'The fictional reader could not resolve evidence without writes';
  end if;

  foreach denied_command in array array[
    'insert into observations values (''new'', ''fictional-doc'', now(), ''test'')',
    'update reviews set deadline = null', 'delete from observations', 'truncate reviews cascade',
    'select record_review(''new'', ''benefit'', ''v1'', repeat(''a'', 64), array[''amount'', ''schedule''],
      ''verified'', ''fictional-doc'', ''page 2'', now(), now(), ''fictional-reviewer'', current_date, now())'
  ] loop
    begin
      execute denied_command;
      raise exception 'Read-only fixture role accepted %', denied_command;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
end;
$$;

reset role;
rollback;

do $$
begin
  if current_user <> session_user
     or to_regnamespace('car165_fictional_attestation') is not null
     or to_regrole('car165_fictional_review_reader') is not null then
    raise exception 'The fictional schema or reader survived rollback';
  end if;
end;
$$;
