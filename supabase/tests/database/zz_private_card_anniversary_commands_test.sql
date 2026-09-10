\set ON_ERROR_STOP on

do $$
begin
  if app_private.next_card_anniversary('2026-08-22', 8, 22, '2026-08-22') <> '2027-08-22' then
    raise exception 'First anniversary calculation is invalid';
  end if;
  if app_private.next_card_anniversary('2024-02-29', 2, 29, '2026-03-01') <> '2027-02-28' then
    raise exception 'Leap-day anniversary did not clamp deterministically';
  end if;
  if app_private.next_card_anniversary('2020-04-30', 4, 31, '2026-04-01') <> '2026-04-30' then
    raise exception 'Short-month anniversary did not clamp deterministically';
  end if;
  if app_private.next_card_anniversary('2020-01-15', 8, 22, '2026-08-22') <> '2026-08-22' then
    raise exception 'Review due today was moved into the future';
  end if;
  if app_private.next_card_anniversary(null, 5, 26, '2026-09-10') <> '2027-05-26' then
    raise exception 'Anniversary-only calculation is invalid';
  end if;
end
$$;

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-a","role":"authenticated"}';

select app.add_manual_card(
  'CAR-38 Test Issuer',
  'CAR-38 Private Anniversary Card',
  'CAR-38 owner card',
  null
) as card_id
\gset car38_

select set_config('test.car38_card_id', :'car38_card_id', false);

select app.add_manual_card(
  'CAR-38 Test Issuer',
  'CAR-38 Anniversary-Only Card',
  'CAR-38 anniversary-only card',
  null
) as card_id
\gset car38_anniversary_only_

select set_config('test.car38_anniversary_only_card_id', :'car38_anniversary_only_card_id', false);

do $$
declare
  card record;
begin
  if app.correct_current_user_card_dates(
    current_setting('test.car38_card_id')::uuid,
    '2026-08-01',
    8,
    1,
    'America/Los_Angeles'
  ) <> 1 then
    raise exception 'Initial card date correction was not saved';
  end if;

  if app.correct_current_user_card_dates(
    current_setting('test.car38_anniversary_only_card_id')::uuid,
    null,
    5,
    26,
    'America/New_York'
  ) <> 1 then
    raise exception 'Anniversary-only correction was not saved';
  end if;

  select * into card
  from app.get_current_user_card(current_setting('test.car38_anniversary_only_card_id')::uuid);

  if card.opened_on is not null
     or card.anniversary_month <> 5
     or card.anniversary_day <> 26
     or card.next_review_on is null then
    raise exception 'Anniversary-only projection is invalid';
  end if;

  if not exists (
    select 1
    from app.card_lifecycle_events as lifecycle_event
    where lifecycle_event.user_card_id = current_setting('test.car38_anniversary_only_card_id')::uuid
      and lifecycle_event.event_type = 'note'
      and lifecycle_event.note like 'Card anniversary corrected%'
  ) then
    raise exception 'Anniversary-only correction did not append fixed audit evidence';
  end if;

  if app.correct_current_user_card_dates(
    current_setting('test.car38_card_id')::uuid,
    '2026-08-01',
    8,
    1,
    'America/Los_Angeles'
  ) <> 0 then
    raise exception 'Identical card date correction was not idempotent';
  end if;

  select * into card
  from app.get_current_user_card(current_setting('test.car38_card_id')::uuid);

  if card.opened_on <> '2026-08-01'
     or card.anniversary_month <> 8
     or card.anniversary_day <> 1
     or card.lifecycle_timezone <> 'America/Los_Angeles'
     or card.next_review_on is null then
    raise exception 'Owner-scoped anniversary projection is invalid';
  end if;

  if (
    select count(*)
    from app.card_lifecycle_events as lifecycle_event
    where lifecycle_event.user_card_id = current_setting('test.car38_card_id')::uuid
      and lifecycle_event.event_type = 'opened'
      and lifecycle_event.note = 'Card dates corrected by the owner.'
  ) <> 1 then
    raise exception 'Card date correction did not append fixed audit evidence';
  end if;

  if app.correct_current_user_card_dates(
    current_setting('test.car38_card_id')::uuid,
    '2026-07-15',
    7,
    15,
    'America/New_York'
  ) <> 1 then
    raise exception 'Second card date correction was not appended';
  end if;

  if (
    select count(*)
    from app.card_lifecycle_events as lifecycle_event
    where lifecycle_event.user_card_id = current_setting('test.car38_card_id')::uuid
      and lifecycle_event.event_type = 'opened'
  ) <> 2 then
    raise exception 'Card date correction history was overwritten';
  end if;

  begin
    perform app.correct_current_user_card_dates(
      current_setting('test.car38_card_id')::uuid,
      '2999-01-01',
      1,
      1,
      'America/New_York'
    );
    raise exception 'Future opening date was accepted';
  exception
    when check_violation then null;
  end;

  begin
    perform app.correct_current_user_card_dates(
      current_setting('test.car38_card_id')::uuid,
      '2026-01-01',
      2,
      30,
      'Not/A_Timezone'
    );
    raise exception 'Invalid anniversary or timezone was accepted';
  exception
    when check_violation then null;
  end;

  if app.export_current_user_data()::text like '%owner_user_id%'
     or not exists (
       select 1
       from jsonb_array_elements(app.export_current_user_data() -> 'user_cards') as exported_card
       where exported_card ->> 'id' = current_setting('test.car38_card_id')
         and exported_card ->> 'opened_on' = '2026-07-15'
         and exported_card ->> 'lifecycle_timezone' = 'America/New_York'
     ) then
    raise exception 'Account export omitted corrected private card dates';
  end if;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-b","role":"authenticated"}';

do $$
begin
  if exists (
    select 1 from app.get_current_user_card(current_setting('test.car38_card_id')::uuid)
  ) then
    raise exception 'User B can read user A corrected card dates';
  end if;

  begin
    perform app.correct_current_user_card_dates(
      current_setting('test.car38_card_id')::uuid,
      '2026-01-01',
      1,
      1,
      'America/New_York'
    );
    raise exception 'User B corrected user A card dates';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

do $$
begin
  begin
    update app.user_cards
    set opened_on = '2020-01-01';
    raise exception 'Authenticated role directly updated card dates';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if has_function_privilege(
    'anon',
    'app.correct_current_user_card_dates(uuid,date,integer,integer,text)',
    'execute'
  ) then
    raise exception 'Anonymous role can correct private card dates';
  end if;
end
$$;

select 'private card anniversary command database tests passed' as result;
