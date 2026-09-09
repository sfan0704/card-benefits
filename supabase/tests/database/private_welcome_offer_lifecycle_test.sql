\set ON_ERROR_STOP on

set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-a","role":"authenticated"}';

insert into app.welcome_offers (
  id,
  owner_user_id,
  user_card_id,
  starts_on,
  deadline,
  spend_target,
  reward_amount,
  reward_unit
)
values (
  'aa000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'a1000000-0000-0000-0000-000000000001',
  '2026-06-01',
  '2026-09-01',
  4000,
  80000,
  'points'
);

insert into app.welcome_offer_progress_events (
  id,
  owner_user_id,
  welcome_offer_id,
  event_type,
  progress_delta,
  reported_total,
  occurred_on
)
values (
  'aa100000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'aa000000-0000-0000-0000-000000000001',
  'set_total',
  1000,
  1000,
  '2026-08-01'
);

insert into app.welcome_offer_progress_events (
  id,
  owner_user_id,
  welcome_offer_id,
  event_type,
  progress_delta,
  reported_total,
  occurred_on
)
values (
  'aa100000-0000-0000-0000-000000000002',
  app_private.current_owner_id(),
  'aa000000-0000-0000-0000-000000000001',
  'set_total',
  -200,
  800,
  '2026-08-02'
);

insert into app.welcome_offer_progress_events (
  id,
  owner_user_id,
  welcome_offer_id,
  event_type,
  progress_delta,
  reverses_event_id,
  occurred_on
)
values (
  'aa100000-0000-0000-0000-000000000003',
  app_private.current_owner_id(),
  'aa000000-0000-0000-0000-000000000001',
  'reverse',
  200,
  'aa100000-0000-0000-0000-000000000002',
  '2026-08-03'
);

insert into app.welcome_offer_progress_events (
  id,
  owner_user_id,
  welcome_offer_id,
  event_type,
  occurred_on
)
values (
  'aa100000-0000-0000-0000-000000000004',
  app_private.current_owner_id(),
  'aa000000-0000-0000-0000-000000000001',
  'mark_completed',
  '2026-08-03'
);

insert into app.card_lifecycle_events (
  id,
  owner_user_id,
  user_card_id,
  event_type,
  occurred_on,
  note
)
values (
  'aa200000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'a1000000-0000-0000-0000-000000000001',
  'annual_fee_reviewed',
  '2026-08-03',
  'Reviewed recurring value separately from the welcome offer.'
);

set role authenticated;

do $$
begin
  if (
    select coalesce(sum(progress_delta), 0)
    from app.welcome_offer_progress_events
    where welcome_offer_id = 'aa000000-0000-0000-0000-000000000001'
  ) <> 1000 then
    raise exception 'Welcome-offer correction and reversal did not preserve the reported total';
  end if;
  if (
    select count(*)
    from app.card_lifecycle_events
    where id = 'aa200000-0000-0000-0000-000000000001'
  ) <> 1 then
    raise exception 'User A cannot read its lifecycle event';
  end if;

  begin
    insert into app.welcome_offer_progress_events (
      owner_user_id,
      welcome_offer_id,
      event_type,
      progress_delta,
      reported_total,
      occurred_on
    )
    values (
      app_private.current_owner_id(),
      'aa000000-0000-0000-0000-000000000001',
      'set_total',
      500,
      2000,
      '2026-08-03'
    );
    raise exception 'Direct welcome-offer progress insert was accepted';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into app.card_lifecycle_events (
      owner_user_id,
      user_card_id,
      event_type,
      occurred_on
    ) values (
      app_private.current_owner_id(),
      'a1000000-0000-0000-0000-000000000001',
      'note',
      '2026-08-03'
    );
    raise exception 'Direct lifecycle insert was accepted';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-b","role":"authenticated"}';

do $$
begin
  if exists (select 1 from app.welcome_offers) then
    raise exception 'User B can read user A welcome offer';
  end if;
  if exists (select 1 from app.welcome_offer_progress_events) then
    raise exception 'User B can read user A welcome-offer progress';
  end if;
  if exists (select 1 from app.card_lifecycle_events) then
    raise exception 'User B can read user A lifecycle history';
  end if;

  begin
    insert into app.card_lifecycle_events (
      owner_user_id,
      user_card_id,
      event_type,
      occurred_on
    )
    values (
      app_private.current_owner_id(),
      'a1000000-0000-0000-0000-000000000001',
      'closed',
      '2026-08-03'
    );
    raise exception 'User B appended lifecycle history to user A card';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
begin
  begin
    update app.welcome_offer_progress_events
    set occurred_on = '2026-08-04'
    where id = 'aa100000-0000-0000-0000-000000000001';
    raise exception 'Welcome-offer progress was edited in place';
  exception
    when raise_exception then
      if sqlerrm = 'Welcome-offer progress was edited in place' then raise; end if;
  end;

  begin
    delete from app.card_lifecycle_events
    where id = 'aa200000-0000-0000-0000-000000000001';
    raise exception 'Lifecycle history was deleted';
  exception
    when raise_exception then
      if sqlerrm = 'Lifecycle history was deleted' then raise; end if;
  end;
end
$$;

select 'private welcome-offer and lifecycle database tests passed' as result;
