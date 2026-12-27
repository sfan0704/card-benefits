\set ON_ERROR_STOP on

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-a","role":"authenticated"}';

-- Keep the offer active relative to the clock used by the projection.
select set_config(
  'test.car37_today',
  (statement_timestamp() at time zone 'America/New_York')::date::text,
  false
);

select app.add_manual_card(
  'CAR-37 Test Issuer',
  'CAR-37 Private Welcome Card',
  'CAR-37 owner card',
  current_setting('test.car37_today')::date - 90
) as card_id
\gset car37_

select set_config('test.car37_card_id', :'car37_card_id', false);

select app.create_current_user_welcome_offer(
  current_setting('test.car37_card_id')::uuid,
  current_setting('test.car37_today')::date - 90,
  current_setting('test.car37_today')::date + 30,
  5000,
  80000,
  'Points',
  'America/New_York'
) as offer_id
\gset car37_

select set_config('test.car37_offer_id', :'car37_offer_id', false);

do $$
declare
  offer record;
begin
  select * into offer
  from app.get_current_user_card_welcome_offer(current_setting('test.car37_card_id')::uuid);

  if offer.offer_id <> current_setting('test.car37_offer_id')::uuid
     or offer.progress_state <> 'unknown'
     or offer.reported_total is not null
     or offer.remaining_amount is not null
     or offer.spend_target <> 5000
     or offer.reward_amount <> 80000
     or offer.reward_unit <> 'points'
     or offer.timezone <> 'America/New_York'
     or offer.term_event_count <> 1 then
    raise exception 'Initial owner-scoped welcome-offer projection is invalid';
  end if;

  begin
    perform app.create_current_user_welcome_offer(
      current_setting('test.car37_card_id')::uuid,
      current_setting('test.car37_today')::date - 90,
      current_setting('test.car37_today')::date + 30,
      1000,
      10000,
      'points',
      'America/New_York'
    );
    raise exception 'A second current welcome offer was accepted';
  exception
    when unique_violation then null;
  end;

  begin
    perform app.create_current_user_welcome_offer(
      current_setting('test.car37_card_id')::uuid,
      current_setting('test.car37_today')::date - 89,
      current_setting('test.car37_today')::date - 90,
      1000,
      10000,
      'points',
      'Not/A_Timezone'
    );
    raise exception 'Invalid welcome-offer terms were accepted';
  exception
    when check_violation then null;
  end;
end
$$;

do $$
begin
  if app.set_current_user_welcome_offer_total(current_setting('test.car37_offer_id')::uuid, 1000) <> 1 then
    raise exception 'Initial welcome-offer total was not appended';
  end if;
  if app.set_current_user_welcome_offer_total(current_setting('test.car37_offer_id')::uuid, 800) <> 1 then
    raise exception 'Welcome-offer correction was not appended';
  end if;
  if app.set_current_user_welcome_offer_total(current_setting('test.car37_offer_id')::uuid, 800) <> 0 then
    raise exception 'Identical welcome-offer total was not idempotent';
  end if;

  if (select reported_total from app.get_current_user_card_welcome_offer(current_setting('test.car37_card_id')::uuid)) <> 800 then
    raise exception 'Corrected cumulative welcome-offer total is invalid';
  end if;
  if (
    select coalesce(sum(progress_delta), 0)
    from app.welcome_offer_progress_events
    where welcome_offer_id = current_setting('test.car37_offer_id')::uuid
  ) <> 800 then
    raise exception 'Welcome-offer correction rewrote or corrupted the append-only ledger';
  end if;

  if app.set_current_user_welcome_offer_state(current_setting('test.car37_offer_id')::uuid, 'unknown') <> 1 then
    raise exception 'Welcome-offer unknown state was not appended';
  end if;
  if (select progress_state from app.get_current_user_card_welcome_offer(current_setting('test.car37_card_id')::uuid)) <> 'unknown' then
    raise exception 'Welcome-offer projection did not become unknown';
  end if;
  if app.set_current_user_welcome_offer_total(current_setting('test.car37_offer_id')::uuid, 800) <> 1 then
    raise exception 'Confirming the same total did not restore known progress';
  end if;

  if app.correct_current_user_welcome_offer_terms(
    current_setting('test.car37_offer_id')::uuid,
    current_setting('test.car37_today')::date - 90,
    current_setting('test.car37_today')::date + 45,
    4000,
    90000,
    'miles',
    'America/Los_Angeles'
  ) <> 1 then
    raise exception 'Welcome-offer term correction was not appended';
  end if;
  if app.correct_current_user_welcome_offer_terms(
    current_setting('test.car37_offer_id')::uuid,
    current_setting('test.car37_today')::date - 90,
    current_setting('test.car37_today')::date + 45,
    4000,
    90000,
    'miles',
    'America/Los_Angeles'
  ) <> 0 then
    raise exception 'Identical welcome-offer term correction was not idempotent';
  end if;

  if not exists (
    select 1
    from app.get_current_user_card_welcome_offer(current_setting('test.car37_card_id')::uuid) as offer
    where offer.spend_target = 4000
      and offer.deadline = current_setting('test.car37_today')::date + 45
      and offer.reward_amount = 90000
      and offer.reward_unit = 'miles'
      and offer.timezone = 'America/Los_Angeles'
      and offer.reported_total = 800
      and offer.remaining_amount = 3200
      and offer.term_event_count = 2
      and offer.progress_event_count = 4
  ) then
    raise exception 'Corrected welcome-offer projection is invalid';
  end if;

  begin
    perform app.correct_current_user_welcome_offer_terms(
      current_setting('test.car37_offer_id')::uuid,
      current_setting('test.car37_today')::date + 2,
      current_setting('test.car37_today')::date + 30,
      4000,
      90000,
      'miles',
      'America/Los_Angeles'
    );
    raise exception 'Offer start moved after existing progress history';
  exception
    when check_violation then null;
  end;
end
$$;

do $$
begin
  if app.set_current_user_welcome_offer_state(current_setting('test.car37_offer_id')::uuid, 'completed') <> 1
     or app.set_current_user_welcome_offer_state(current_setting('test.car37_offer_id')::uuid, 'completed') <> 0 then
    raise exception 'Welcome-offer completion was not idempotent';
  end if;
  if (select progress_state from app.get_current_user_card_welcome_offer(current_setting('test.car37_card_id')::uuid)) <> 'completed' then
    raise exception 'Welcome offer was not manually completed';
  end if;

  if app.set_current_user_welcome_offer_state(current_setting('test.car37_offer_id')::uuid, 'reopened') <> 1 then
    raise exception 'Welcome offer was not reopened';
  end if;
  if (select progress_state from app.get_current_user_card_welcome_offer(current_setting('test.car37_card_id')::uuid)) <> 'tracking' then
    raise exception 'Reopened welcome offer did not resume tracking';
  end if;

  if app.set_current_user_welcome_offer_state(current_setting('test.car37_offer_id')::uuid, 'cancelled') <> 1
     or app.set_current_user_welcome_offer_state(current_setting('test.car37_offer_id')::uuid, 'cancelled') <> 0 then
    raise exception 'Welcome-offer cancellation was not idempotent';
  end if;
  if (select progress_state from app.get_current_user_card_welcome_offer(current_setting('test.car37_card_id')::uuid)) <> 'cancelled' then
    raise exception 'Welcome offer was not cancelled';
  end if;

  if app.export_current_user_data() ->> 'schema_version' <> '6'
     or jsonb_array_length(app.export_current_user_data() -> 'welcome_offers') < 1
     or jsonb_array_length(app.export_current_user_data() -> 'welcome_offer_term_events') < 2
     or jsonb_array_length(app.export_current_user_data() -> 'welcome_offer_progress_events') < 7 then
    raise exception 'Account export omitted private welcome-offer history';
  end if;
  if app.export_current_user_data()::text like '%owner_user_id%' then
    raise exception 'Internal owner identifier leaked through welcome-offer export';
  end if;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-b","role":"authenticated"}';

do $$
begin
  if exists (
    select 1 from app.get_current_user_card_welcome_offer(current_setting('test.car37_card_id')::uuid)
  ) then
    raise exception 'User B can read user A welcome offer';
  end if;

  begin
    perform app.set_current_user_welcome_offer_total(current_setting('test.car37_offer_id')::uuid, 1);
    raise exception 'User B changed user A welcome offer';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform app.correct_current_user_welcome_offer_terms(
      current_setting('test.car37_offer_id')::uuid,
      current_setting('test.car37_today')::date - 90,
      current_setting('test.car37_today')::date + 45,
      1,
      1,
      'points',
      'America/New_York'
    );
    raise exception 'User B corrected user A welcome-offer terms';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.create_current_user_welcome_offer(uuid,date,date,numeric,numeric,text,text)', 'execute')
     or has_function_privilege('anon', 'app.set_current_user_welcome_offer_total(uuid,numeric)', 'execute')
     or has_function_privilege('anon', 'app.get_current_user_card_welcome_offer(uuid)', 'execute') then
    raise exception 'Anonymous role can execute private welcome-offer commands';
  end if;

  begin
    update app.welcome_offer_term_events
    set spend_target = 1
    where welcome_offer_id = current_setting('test.car37_offer_id')::uuid;
    raise exception 'Welcome-offer term history was edited in place';
  exception
    when raise_exception then
      if sqlerrm = 'Welcome-offer term history was edited in place' then raise; end if;
  end;
end
$$;

select 'private welcome-offer command database tests passed' as result;
