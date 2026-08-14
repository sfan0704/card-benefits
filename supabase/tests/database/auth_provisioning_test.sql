\set ON_ERROR_STOP on

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"30000000-0000-4000-8000-000000000003","role":"authenticated"}';

create temporary table expected_first_owner (id uuid not null);

do $$
declare
  first_owner uuid;
  second_owner uuid;
begin
  first_owner := app.ensure_current_user();
  second_owner := app.ensure_current_user();
  if first_owner is null or first_owner <> second_owner then
    raise exception 'Owner provisioning is not idempotent';
  end if;
  if app_private.current_owner_id() <> first_owner then
    raise exception 'Provisioned identity does not resolve through RLS';
  end if;
  insert into expected_first_owner (id) values (first_owner);
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"40000000-0000-4000-8000-000000000004","role":"authenticated"}';

do $$
declare
  other_owner uuid;
begin
  other_owner := app.ensure_current_user();
  if other_owner is null then raise exception 'Second owner was not provisioned'; end if;
  if other_owner = (select id from expected_first_owner) then
    raise exception 'Two identities were mapped to the same owner';
  end if;
end
$$;

set request.jwt.claims = '{"iss":"http://identity.example/auth/v1","sub":"50000000-0000-4000-8000-000000000005","role":"authenticated"}';

do $$
begin
  begin
    perform app.ensure_current_user();
    raise exception 'Insecure issuer was accepted';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"not-a-uuid","role":"authenticated"}';

do $$
begin
  begin
    perform app.ensure_current_user();
    raise exception 'Malformed subject was accepted';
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
    perform app.ensure_current_user();
    raise exception 'Anonymous role executed owner provisioning';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

select 'Supabase Auth owner provisioning tests passed' as result;
