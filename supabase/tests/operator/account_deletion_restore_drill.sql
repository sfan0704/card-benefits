begin;

delete from audit.account_deletion_events
where owner_user_id = 'e0000000-0000-0000-0000-000000000005';
delete from app_private.deleted_identity_tombstones
where identity_digest = app_private.identity_digest(
  'https://identity.example/auth/v1',
  '80000000-0000-4000-8000-000000000008'
);
delete from app_private.users
where id = 'e0000000-0000-0000-0000-000000000005';

insert into app_private.users (id)
values ('e0000000-0000-0000-0000-000000000005');

insert into app_private.user_identities (owner_user_id, issuer, subject)
values (
  'e0000000-0000-0000-0000-000000000005',
  'https://identity.example/auth/v1',
  '80000000-0000-4000-8000-000000000008'
);

insert into app.user_cards (id, owner_user_id, card_product_id, nickname, identification_source)
values (
  'e1000000-0000-0000-0000-000000000005',
  'e0000000-0000-0000-0000-000000000005',
  '20000000-0000-0000-0000-000000000001',
  'Synthetic restore drill card',
  'manual'
);

create temporary table restore_drill_users as
select * from app_private.users
where id = 'e0000000-0000-0000-0000-000000000005';

create temporary table restore_drill_identities as
select * from app_private.user_identities
where owner_user_id = 'e0000000-0000-0000-0000-000000000005';

create temporary table restore_drill_cards as
select * from app.user_cards
where owner_user_id = 'e0000000-0000-0000-0000-000000000005';

set role authenticated;
set local request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"80000000-0000-4000-8000-000000000008","role":"authenticated"}';

do $$
declare
  requested_at timestamptz;
begin
  requested_at := app.request_account_deletion();
  if requested_at is null then
    raise exception 'Synthetic deletion request was not recorded';
  end if;
end
$$;

reset role;

do $$
declare
  receipt jsonb;
begin
  receipt := app_private.complete_account_deletion('e0000000-0000-0000-0000-000000000005');
  if receipt #>> '{deleted_counts,user_cards}' <> '1' then
    raise exception 'Deletion receipt did not count the synthetic card';
  end if;
  if exists (
    select 1 from app_private.users
    where id = 'e0000000-0000-0000-0000-000000000005'
  ) then
    raise exception 'Synthetic tenant remained after deletion';
  end if;
  if exists (
    select 1 from app.user_cards
    where owner_user_id = 'e0000000-0000-0000-0000-000000000005'
  ) then
    raise exception 'Synthetic card remained after deletion';
  end if;
  if not exists (
    select 1 from app_private.deleted_identity_tombstones
    where identity_digest = app_private.identity_digest(
      'https://identity.example/auth/v1',
      '80000000-0000-4000-8000-000000000008'
    )
  ) then
    raise exception 'Deletion tombstone was not retained';
  end if;
  if (
    select count(*) from audit.account_deletion_events
    where owner_user_id = 'e0000000-0000-0000-0000-000000000005'
  ) <> 2 then
    raise exception 'Deletion audit events were incomplete';
  end if;
end
$$;

delete from audit.account_deletion_events
where owner_user_id = 'e0000000-0000-0000-0000-000000000005';
delete from app_private.deleted_identity_tombstones
where identity_digest = app_private.identity_digest(
  'https://identity.example/auth/v1',
  '80000000-0000-4000-8000-000000000008'
);

insert into app_private.users
select * from restore_drill_users;

insert into app_private.user_identities
select * from restore_drill_identities;

insert into app.user_cards
select * from restore_drill_cards;

set role authenticated;
set local request.jwt.claims = '{"iss":"https://identity.example/auth/v1","sub":"80000000-0000-4000-8000-000000000008","role":"authenticated"}';

do $$
declare
  payload jsonb := app.export_current_user_data();
begin
  if app_private.current_owner_id() <> 'e0000000-0000-0000-0000-000000000005'::uuid then
    raise exception 'Restored identity did not resolve to its tenant';
  end if;
  if payload #>> '{user_cards,0,nickname}' <> 'Synthetic restore drill card' then
    raise exception 'Restored export did not contain the synthetic card';
  end if;
end
$$;

reset role;

delete from app_private.users
where id = 'e0000000-0000-0000-0000-000000000005';
delete from audit.account_deletion_events
where owner_user_id = 'e0000000-0000-0000-0000-000000000005';
delete from app_private.deleted_identity_tombstones
where identity_digest = app_private.identity_digest(
  'https://identity.example/auth/v1',
  '80000000-0000-4000-8000-000000000008'
);

commit;

select 'operator account deletion and logical restore drill passed' as result;
