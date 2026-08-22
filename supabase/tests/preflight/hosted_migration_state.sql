\set ON_ERROR_STOP on

begin transaction read only;

do $$
declare
  tracked_baseline_versions text[];
begin
  if to_regclass('app_private.users') is null
     or to_regclass('app.user_cards') is null
     or to_regclass('app.benefit_usage_events') is null
     or to_regprocedure('app_private.current_owner_id()') is null then
    raise exception 'Schema does not match migration 20260803000100';
  end if;

  if to_regprocedure('app.ensure_current_user()') is null then
    raise exception 'Schema does not match migration 20260803000200';
  end if;

  if to_regprocedure('app.export_current_user_data()') is null
     or to_regprocedure('app.request_account_deletion()') is null
     or to_regprocedure('app_private.complete_account_deletion(uuid)') is null then
    raise exception 'Schema does not match migration 20260803000300';
  end if;

  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise notice 'Migration history table is not initialized; verify before repair';
  else
    execute $query$
      select coalesce(array_agg(version::text order by version), array[]::text[])
      from supabase_migrations.schema_migrations
      where version::text = any ($1)
    $query$
    into tracked_baseline_versions
    using array[
      '20260803000100',
      '20260803000200',
      '20260803000300'
    ]::text[];

    raise notice 'Tracked baseline migration versions: %', tracked_baseline_versions;
  end if;
end
$$;

select *
from (
  values
    ('20260803000100', to_regclass('app.user_cards') is not null),
    ('20260803000200', to_regprocedure('app.ensure_current_user()') is not null),
    ('20260803000300', to_regprocedure('app.export_current_user_data()') is not null),
    ('20260803000400', to_regclass('catalog.catalog_packages') is not null),
    ('20260803000500', to_regclass('app.provider_connections') is not null),
    ('20260803000600', to_regclass('app.benefit_enrollment_events') is not null),
    ('20260803000700', to_regclass('app.welcome_offers') is not null),
    ('20260803000800', to_regclass('app.reminders') is not null),
    ('20260803000900', to_regprocedure('app.add_manual_card(text,text,text,date)') is not null),
    ('20260803001000', to_regprocedure('app.set_current_user_benefit_total(uuid,numeric)') is not null),
    ('20260803001100', to_regprocedure('app.list_current_user_use_soon_benefits()') is not null),
    ('20260803001200', to_regprocedure('app.confirm_current_user_card_product(uuid,uuid)') is not null),
    (
      '20260816000100',
      exists (
        select 1
        from catalog.catalog_packages
        where package_key = 'american-express.platinum-card-us-consumer.2025-09-18'
          and review_status = 'approved'
      )
    ),
    (
      '20260816000200',
      to_regprocedure('app.set_current_user_benefit_enrollment(uuid,text)') is not null
        and to_regprocedure('app.set_current_user_benefit_attention_state(uuid,text)') is not null
    ),
    (
      '20260822000100',
      to_regclass('app.welcome_offer_term_events') is not null
        and to_regprocedure('app.create_current_user_welcome_offer(uuid,date,date,numeric,numeric,text,text)') is not null
        and to_regprocedure('app.get_current_user_card_welcome_offer(uuid)') is not null
    ),
    (
      '20260822000200',
      to_regprocedure('app.correct_current_user_card_dates(uuid,date,integer,integer,text)') is not null
        and to_regprocedure('app_private.next_card_anniversary(date,integer,integer,date)') is not null
    ),
    (
      '20260822000300',
      to_regclass('app.card_annual_review_events') is not null
        and to_regprocedure('app.get_current_user_card_annual_review(uuid)') is not null
        and to_regprocedure('app.record_current_user_annual_review(uuid,date,numeric,numeric,numeric,numeric,boolean,boolean,boolean,boolean,text)') is not null
    ),
    (
      '20260822000400',
      to_regclass('app.card_retention_offer_events') is not null
        and to_regprocedure('app.get_current_user_card_lifecycle_outcomes(uuid)') is not null
        and to_regprocedure('app.close_current_user_card_in_tracker(uuid,date,text)') is not null
    ),
    (
      '20260822000500',
      to_regclass('app.card_product_change_events') is not null
        and to_regprocedure('app.get_current_user_card_product_change(uuid)') is not null
        and to_regprocedure('app.list_current_user_downgrade_targets(uuid)') is not null
        and to_regprocedure('app.downgrade_current_user_card_in_tracker(uuid,uuid,date,text)') is not null
    ),
    (
      '20260822000600',
      to_regclass('app.reminder_delivery_events') is not null
        and to_regprocedure('app.list_current_user_reminders()') is not null
        and to_regprocedure('app.deliver_current_user_in_app_reminders()') is not null
        and to_regprocedure('app_private.record_in_app_reminder_delivery_attempt(uuid,text,text)') is not null
    ),
    (
      '20260822000700',
      position(
        'app_private.account_deletion_owner_id'
        in pg_get_functiondef('app_private.complete_account_deletion(uuid)'::regprocedure)
      ) > 0
        and not has_function_privilege(
          'service_role',
          'app_private.complete_account_deletion(uuid)',
          'execute'
        )
    )
) as migration_state(migration_version, schema_present)
order by migration_version;

commit;
