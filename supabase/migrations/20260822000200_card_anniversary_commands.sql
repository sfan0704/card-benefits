begin;

alter table app.user_cards
  add column lifecycle_timezone text not null default 'America/New_York'
    check (btrim(lifecycle_timezone) <> '' and char_length(lifecycle_timezone) <= 64);

create function app_private.next_card_anniversary(
  input_opened_on date,
  input_anniversary_month integer,
  input_anniversary_day integer,
  input_as_of date
)
returns date
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  candidate_year integer;
  candidate_month_start date;
  candidate_month_end date;
  candidate date;
begin
  if input_anniversary_month not between 1 and 12
     or input_anniversary_day not between 1 and 31 then
    raise check_violation using message = 'Anniversary month and day are invalid';
  end if;

  candidate_year := greatest(
    extract(year from input_as_of)::integer,
    extract(year from input_opened_on)::integer + 1
  );
  candidate_month_start := pg_catalog.make_date(candidate_year, input_anniversary_month, 1);
  candidate_month_end := (
    pg_catalog.date_trunc('month', candidate_month_start) + interval '1 month - 1 day'
  )::date;
  candidate := pg_catalog.make_date(
    candidate_year,
    input_anniversary_month,
    least(input_anniversary_day, extract(day from candidate_month_end)::integer)
  );

  if candidate < input_as_of then
    candidate_year := candidate_year + 1;
    candidate_month_start := pg_catalog.make_date(candidate_year, input_anniversary_month, 1);
    candidate_month_end := (
      pg_catalog.date_trunc('month', candidate_month_start) + interval '1 month - 1 day'
    )::date;
    candidate := pg_catalog.make_date(
      candidate_year,
      input_anniversary_month,
      least(input_anniversary_day, extract(day from candidate_month_end)::integer)
    );
  end if;

  return candidate;
end
$$;

revoke all on function app_private.next_card_anniversary(date, integer, integer, date) from public;

drop function app.list_current_user_cards();
drop function app.get_current_user_card(uuid);

create function app.list_current_user_cards()
returns table (
  id uuid,
  issuer_name text,
  product_name text,
  nickname text,
  opened_on date,
  anniversary_month smallint,
  anniversary_day smallint,
  lifecycle_timezone text,
  next_review_on date,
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
    card.anniversary_month,
    card.anniversary_day,
    card.lifecycle_timezone,
    case
      when card.opened_on is null or card.anniversary_month is null or card.anniversary_day is null then null
      else app_private.next_card_anniversary(
        card.opened_on,
        card.anniversary_month,
        card.anniversary_day,
        (statement_timestamp() at time zone card.lifecycle_timezone)::date
      )
    end,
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
  anniversary_month smallint,
  anniversary_day smallint,
  lifecycle_timezone text,
  next_review_on date,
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
    card.anniversary_month,
    card.anniversary_day,
    card.lifecycle_timezone,
    case
      when card.opened_on is null or card.anniversary_month is null or card.anniversary_day is null then null
      else app_private.next_card_anniversary(
        card.opened_on,
        card.anniversary_month,
        card.anniversary_day,
        (statement_timestamp() at time zone card.lifecycle_timezone)::date
      )
    end,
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

create function app.correct_current_user_card_dates(
  input_card_id uuid,
  input_opened_on date,
  input_anniversary_month integer,
  input_anniversary_day integer,
  input_timezone text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_card app.user_cards%rowtype;
  event_recorded_at timestamptz;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;
  if input_timezone is null
     or char_length(input_timezone) > 64
     or not exists (
       select 1 from pg_catalog.pg_timezone_names where name = input_timezone
     ) then
    raise check_violation using message = 'Card dates are invalid';
  end if;
  if input_opened_on is null
     or input_opened_on > (statement_timestamp() at time zone input_timezone)::date
     or input_anniversary_month is null
     or input_anniversary_day is null
     or input_anniversary_month not between 1 and 12
     or input_anniversary_day < 1
     or input_anniversary_day > (case
       when input_anniversary_month = 2 then 29
       when input_anniversary_month in (4, 6, 9, 11) then 30
       else 31
     end) then
    raise check_violation using message = 'Card dates are invalid';
  end if;

  select card.*
  into target_card
  from app.user_cards as card
  where card.owner_user_id = owner_id
    and card.id = input_card_id
  for update;

  if not found then
    raise insufficient_privilege using message = 'Card is unavailable';
  end if;

  if target_card.opened_on = input_opened_on
     and target_card.anniversary_month = input_anniversary_month
     and target_card.anniversary_day = input_anniversary_day
     and target_card.lifecycle_timezone = input_timezone then
    return 0;
  end if;

  update app.user_cards
  set opened_on = input_opened_on,
      anniversary_month = input_anniversary_month,
      anniversary_day = input_anniversary_day,
      lifecycle_timezone = input_timezone,
      updated_at = statement_timestamp()
  where owner_user_id = owner_id
    and id = input_card_id;

  select greatest(
    clock_timestamp(),
    coalesce(max(lifecycle_event.recorded_at) + interval '1 microsecond', clock_timestamp())
  )
  into event_recorded_at
  from app.card_lifecycle_events as lifecycle_event
  where lifecycle_event.owner_user_id = owner_id
    and lifecycle_event.user_card_id = input_card_id;

  insert into app.card_lifecycle_events (
    owner_user_id,
    user_card_id,
    event_type,
    occurred_on,
    note,
    recorded_at
  )
  values (
    owner_id,
    input_card_id,
    'opened',
    input_opened_on,
    'Card dates corrected by the owner.',
    event_recorded_at
  );

  return 1;
end
$$;

revoke update on app.user_cards from authenticated;

revoke all on function app.list_current_user_cards() from public;
revoke all on function app.get_current_user_card(uuid) from public;
revoke all on function app.correct_current_user_card_dates(uuid, date, integer, integer, text) from public;

grant execute on function app.list_current_user_cards() to authenticated;
grant execute on function app.get_current_user_card(uuid) to authenticated;
grant execute on function app.correct_current_user_card_dates(uuid, date, integer, integer, text) to authenticated;

commit;
