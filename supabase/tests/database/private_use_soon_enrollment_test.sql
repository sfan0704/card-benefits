\set ON_ERROR_STOP on

set role authenticated;
set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-a","role":"authenticated"}';

insert into app.benefit_enrollment_events (
  id,
  owner_user_id,
  user_card_id,
  benefit_definition_id,
  event_type,
  occurred_on
)
values (
  'a9000000-0000-0000-0000-000000000001',
  app_private.current_owner_id(),
  'a1000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000001',
  'set_enrolled',
  '2026-08-03'
);

insert into app.benefit_enrollment_events (
  id,
  owner_user_id,
  user_card_id,
  benefit_definition_id,
  event_type,
  selected_option_id,
  occurred_on
)
values (
  'a9000000-0000-0000-0000-000000000002',
  app_private.current_owner_id(),
  'a1000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000001',
  'select_option',
  'reviewed-option-id',
  '2026-08-03'
);

do $$
begin
  if (select count(*) from app.benefit_enrollment_events) <> 2 then
    raise exception 'User A cannot read its enrollment history';
  end if;

  begin
    insert into app.benefit_enrollment_events (
      owner_user_id,
      user_card_id,
      benefit_definition_id,
      event_type,
      selected_option_id,
      occurred_on
    )
    values (
      app_private.current_owner_id(),
      'a1000000-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000001',
      'mark_unknown',
      'not-allowed-for-this-event',
      '2026-08-03'
    );
    raise exception 'State-only enrollment event accepted an option';
  exception
    when check_violation then null;
  end;
end
$$;

set request.jwt.claims = '{"iss":"https://identity.example/","sub":"auth0|user-b","role":"authenticated"}';

do $$
begin
  if exists (select 1 from app.benefit_enrollment_events) then
    raise exception 'User B can read user A enrollment history';
  end if;

  begin
    insert into app.benefit_enrollment_events (
      owner_user_id,
      user_card_id,
      benefit_definition_id,
      event_type,
      occurred_on
    )
    values (
      app_private.current_owner_id(),
      'a1000000-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000001',
      'set_enrolled',
      '2026-08-03'
    );
    raise exception 'User B appended enrollment history to user A card';
  exception
    when foreign_key_violation then null;
  end;
end
$$;

reset role;

do $$
begin
  begin
    update app.benefit_enrollment_events
    set occurred_on = '2026-08-04'
    where id = 'a9000000-0000-0000-0000-000000000001';
    raise exception 'Enrollment history was edited in place';
  exception
    when raise_exception then
      if sqlerrm = 'Enrollment history was edited in place' then raise; end if;
  end;

  begin
    delete from app.benefit_enrollment_events
    where id = 'a9000000-0000-0000-0000-000000000002';
    raise exception 'Enrollment history was deleted';
  exception
    when raise_exception then
      if sqlerrm = 'Enrollment history was deleted' then raise; end if;
  end;
end
$$;

select 'private benefit enrollment database tests passed' as result;
