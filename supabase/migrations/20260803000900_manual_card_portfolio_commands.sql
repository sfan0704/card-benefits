begin;

alter table app.user_cards
  add column private_issuer_name text,
  add constraint user_cards_private_issuer_name_safe
    check (
      private_issuer_name is null
      or (
        char_length(btrim(private_issuer_name)) between 1 and 100
        and private_issuer_name !~ '[[:cntrl:]]'
      )
    );

create function app.add_manual_card(
  input_issuer_name text,
  input_product_name text,
  input_nickname text default null,
  input_opened_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  normalized_issuer_name text := btrim(input_issuer_name);
  normalized_product_name text := btrim(input_product_name);
  normalized_nickname text := nullif(btrim(input_nickname), '');
  new_card_id uuid;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  if normalized_issuer_name is null
     or char_length(normalized_issuer_name) not between 1 and 100
     or normalized_issuer_name ~ '[[:cntrl:]]' then
    raise check_violation using message = 'Issuer name is invalid';
  end if;

  if normalized_product_name is null
     or char_length(normalized_product_name) not between 1 and 160
     or normalized_product_name ~ '[[:cntrl:]]' then
    raise check_violation using message = 'Product name is invalid';
  end if;

  if normalized_nickname is not null
     and (
       char_length(normalized_nickname) > 80
       or normalized_nickname ~ '[[:cntrl:]]'
     ) then
    raise check_violation using message = 'Nickname is invalid';
  end if;

  if input_opened_on is not null and input_opened_on > current_date then
    raise check_violation using message = 'Opening date cannot be in the future';
  end if;

  insert into app.user_cards (
    owner_user_id,
    card_product_id,
    private_issuer_name,
    private_product_name,
    nickname,
    opened_on,
    identification_source
  )
  values (
    owner_id,
    null,
    normalized_issuer_name,
    normalized_product_name,
    normalized_nickname,
    input_opened_on,
    'manual'
  )
  returning id into new_card_id;

  return new_card_id;
end
$$;

create function app.list_current_user_cards()
returns table (
  id uuid,
  issuer_name text,
  product_name text,
  nickname text,
  opened_on date,
  lifecycle_status text,
  identification_source text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  return query
  select
    card.id,
    coalesce(issuer.display_name, card.private_issuer_name, 'Issuer not set'),
    coalesce(product.display_name, card.private_product_name),
    card.nickname,
    card.opened_on,
    card.lifecycle_status,
    card.identification_source,
    card.created_at
  from app.user_cards as card
  left join catalog.card_products as product on product.id = card.card_product_id
  left join catalog.issuers as issuer on issuer.id = product.issuer_id
  where card.owner_user_id = owner_id
  order by
    case card.lifecycle_status when 'active' then 0 when 'downgraded' then 1 else 2 end,
    card.created_at,
    card.id;
end
$$;

create function app.get_current_user_card(input_card_id uuid)
returns table (
  id uuid,
  issuer_name text,
  product_name text,
  nickname text,
  opened_on date,
  lifecycle_status text,
  identification_source text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  return query
  select
    card.id,
    coalesce(issuer.display_name, card.private_issuer_name, 'Issuer not set'),
    coalesce(product.display_name, card.private_product_name),
    card.nickname,
    card.opened_on,
    card.lifecycle_status,
    card.identification_source,
    card.created_at
  from app.user_cards as card
  left join catalog.card_products as product on product.id = card.card_product_id
  left join catalog.issuers as issuer on issuer.id = product.issuer_id
  where card.owner_user_id = owner_id
    and card.id = input_card_id;
end
$$;

revoke all on function app.add_manual_card(text, text, text, date) from public;
revoke all on function app.list_current_user_cards() from public;
revoke all on function app.get_current_user_card(uuid) from public;

grant execute on function app.add_manual_card(text, text, text, date) to authenticated;
grant execute on function app.list_current_user_cards() to authenticated;
grant execute on function app.get_current_user_card(uuid) to authenticated;

commit;
