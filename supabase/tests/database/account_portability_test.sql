\set ON_ERROR_STOP on

insert into app_private.users (id)
values
  ('c0000000-0000-0000-0000-000000000003'),
  ('d0000000-0000-0000-0000-000000000004');

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('c0000000-0000-0000-0000-000000000003', 'https://identity.example/auth/v1', '60000000-0000-4000-8000-000000000006'),
  ('d0000000-0000-0000-0000-000000000004', 'https://identity.example/auth/v1', '70000000-0000-4000-8000-000000000007');

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"60000000-0000-4000-8000-000000000006","role":"authenticated"}';

insert into app.user_cards (id, owner_user_id, card_product_id, nickname, identification_source)
values (
  'c1000000-0000-0000-0000-000000000003',
  app_private.current_owner_id(),
  '20000000-0000-0000-0000-000000000001',
  'User C private card',
  'manual'
);

do $$
declare
  payload jsonb;
  first_request timestamptz;
  repeated_request timestamptz;
begin
  payload := app.export_current_user_data();
  if jsonb_array_length(payload -> 'user_cards') <> 1 then
    raise exception 'User C export omitted its card';
  end if;
  if payload #>> '{user_cards,0,nickname}' <> 'User C private card' then
    raise exception 'User C export returned the wrong card';
  end if;
  if payload::text like '%owner_user_id%' then
    raise exception 'Internal owner identifier leaked into export';
  end if;

  first_request := app.request_account_deletion();
  repeated_request := app.request_account_deletion();
  if first_request <> repeated_request then
    raise exception 'Deletion request was not idempotent';
  end if;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"70000000-0000-4000-8000-000000000007","role":"authenticated"}';

insert into app.user_cards (id, owner_user_id, card_product_id, nickname, identification_source)
values (
  'd1000000-0000-0000-0000-000000000004',
  app_private.current_owner_id(),
  '20000000-0000-0000-0000-000000000001',
  'User D private card',
  'manual'
);

do $$
declare
  payload jsonb := app.export_current_user_data();
begin
  if jsonb_array_length(payload -> 'user_cards') <> 1 then
    raise exception 'User D export did not contain exactly its own card';
  end if;
  if payload #>> '{user_cards,0,nickname}' <> 'User D private card' then
    raise exception 'User D export crossed tenant boundaries';
  end if;
end
$$;

do $$
begin
  begin
    perform app_private.complete_account_deletion('c0000000-0000-0000-0000-000000000003');
    raise exception 'Authenticated user completed account deletion';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
declare
  completion jsonb;
begin
  completion := app_private.complete_account_deletion('c0000000-0000-0000-0000-000000000003');
  if completion #>> '{deleted_counts,user_cards}' <> '1' then
    raise exception 'Deletion receipt did not count the deleted card';
  end if;
  if exists (select 1 from app_private.users where id = 'c0000000-0000-0000-0000-000000000003') then
    raise exception 'Deleted application user remains';
  end if;
  if exists (select 1 from app.user_cards where owner_user_id = 'c0000000-0000-0000-0000-000000000003') then
    raise exception 'Deleted user-maintained data remains';
  end if;
  if (select count(*) from app_private.deleted_identity_tombstones) <> 1 then
    raise exception 'Deleted identity tombstone was not retained';
  end if;
  if (
    select count(*) from audit.account_deletion_events
    where owner_user_id = 'c0000000-0000-0000-0000-000000000003'
  ) <> 2 then
    raise exception 'Deletion audit trail is incomplete';
  end if;
end
$$;

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"60000000-0000-4000-8000-000000000006","role":"authenticated"}';

do $$
begin
  begin
    perform app.ensure_current_user();
    raise exception 'Deleted identity reprovisioned with a still-valid token';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;
set role anon;

do $$
begin
  begin
    perform app.export_current_user_data();
    raise exception 'Anonymous role exported account data';
  exception
    when insufficient_privilege then null;
  end;
  begin
    perform app.request_account_deletion();
    raise exception 'Anonymous role requested account deletion';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

select 'account portability database tests passed' as result;
