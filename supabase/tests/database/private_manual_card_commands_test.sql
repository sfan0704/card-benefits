\set ON_ERROR_STOP on

insert into app_private.users (id)
values
  ('a9000000-0000-0000-0000-000000000001'),
  ('b9000000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('a9000000-0000-0000-0000-000000000001', 'https://manual-card.example/', 'manual-user-a'),
  ('b9000000-0000-0000-0000-000000000002', 'https://manual-card.example/', 'manual-user-b')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://manual-card.example/","sub":"manual-user-a","role":"authenticated"}';

create temporary table manual_card_test_ids (
  actor text primary key,
  card_id uuid not null
);

insert into manual_card_test_ids (actor, card_id)
values (
  'user_a',
  app.add_manual_card(
    '  Example Issuer  ',
    '  Private Rewards Card  ',
    '  Primary card  ',
    '2026-01-15'
  )
);

do $$
declare
  user_a_card_id uuid := (select card_id from manual_card_test_ids where actor = 'user_a');
  listed_card record;
  exported_card jsonb;
begin
  select * into listed_card from app.list_current_user_cards();

  if listed_card.id <> user_a_card_id
     or listed_card.issuer_name <> 'Example Issuer'
     or listed_card.product_name <> 'Private Rewards Card'
     or listed_card.nickname <> 'Primary card'
     or listed_card.opened_on <> date '2026-01-15'
     or listed_card.lifecycle_status <> 'active'
     or listed_card.identification_source <> 'manual' then
    raise exception 'Manual card command did not normalize and return the expected owner-scoped card';
  end if;

  if (select count(*) from app.get_current_user_card(user_a_card_id)) <> 1 then
    raise exception 'User A cannot retrieve its manual card';
  end if;

  select card
  into exported_card
  from jsonb_array_elements(app.export_current_user_data() -> 'user_cards') as card
  where card ->> 'id' = user_a_card_id::text;

  if exported_card ->> 'private_issuer_name' <> 'Example Issuer'
     or exported_card ->> 'private_product_name' <> 'Private Rewards Card' then
    raise exception 'Manual issuer and product names are missing from account export';
  end if;

  begin
    perform app.add_manual_card('Issuer', repeat('x', 161), null, null);
    raise exception 'Oversized product name was accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform app.add_manual_card('Issuer' || chr(10), 'Card', null, null);
    raise exception 'Control characters were accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform app.add_manual_card('Issuer', 'Card', null, current_date + 1);
    raise exception 'Future opening date was accepted';
  exception
    when check_violation then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://manual-card.example/","sub":"manual-user-b","role":"authenticated"}';

do $$
declare
  user_a_card_id uuid := (select card_id from manual_card_test_ids where actor = 'user_a');
begin
  if exists (select 1 from app.list_current_user_cards()) then
    raise exception 'User B can list user A manual card';
  end if;

  if exists (
    select 1
    from app.get_current_user_card(user_a_card_id)
  ) then
    raise exception 'User B can retrieve user A manual card by direct ID';
  end if;
end
$$;

insert into manual_card_test_ids (actor, card_id)
values ('user_b', app.add_manual_card('Second Issuer', 'Second Card', null, null));

do $$
declare
  user_a_card_id uuid := (select card_id from manual_card_test_ids where actor = 'user_a');
begin
  if (select count(*) from app.list_current_user_cards()) <> 1 then
    raise exception 'User B does not see exactly its own manual card';
  end if;

  if exists (
    select 1
    from app.get_current_user_card(user_a_card_id)
  ) then
    raise exception 'User B direct-ID isolation regressed after creating its own card';
  end if;
end
$$;

reset role;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'app'
      and table_name = 'user_cards'
      and column_name ~ '(transaction|balance|payment|credit_limit|last_four|last4|mask|pan|cvv|cvc|expiration)'
  ) then
    raise exception 'Manual portfolio schema contains prohibited financial or payment-card fields';
  end if;

  if has_function_privilege('anon', 'app.add_manual_card(text,text,text,date)', 'EXECUTE')
     or has_function_privilege('anon', 'app.list_current_user_cards()', 'EXECUTE')
     or has_function_privilege('anon', 'app.get_current_user_card(uuid)', 'EXECUTE') then
    raise exception 'Anonymous role can execute manual portfolio functions';
  end if;
end
$$;

select 'private manual card command database tests passed' as result;
