begin;

create function app.list_current_user_use_soon_benefits()
returns table (
  period_id uuid,
  user_card_id uuid,
  issuer_name text,
  product_name text,
  nickname text,
  benefit_definition_id uuid,
  benefit_name text,
  starts_on date,
  ends_on date,
  allowance numeric,
  unit text,
  currency text,
  timezone text,
  instructions text,
  usage_state text,
  used_amount numeric,
  remaining_amount numeric,
  event_count bigint,
  catalog_status text,
  catalog_verified_on date,
  catalog_next_verification_on date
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
    benefit.period_id,
    card.id,
    coalesce(issuer.display_name, card.private_issuer_name, 'Issuer not set'),
    coalesce(product.display_name, card.private_product_name),
    card.nickname,
    benefit.benefit_definition_id,
    benefit.benefit_name,
    benefit.starts_on,
    benefit.ends_on,
    benefit.allowance,
    benefit.unit,
    benefit.currency,
    benefit.timezone,
    benefit.instructions,
    benefit.usage_state,
    benefit.used_amount,
    benefit.remaining_amount,
    benefit.event_count,
    case
      when benefit_version.verification_status = 'verified'
        and (
          benefit_version.next_verification_on is null
          or benefit_version.next_verification_on >= (statement_timestamp() at time zone benefit.timezone)::date
        ) then 'verified'
      else 'stale'
    end,
    (benefit_version.verified_at at time zone 'UTC')::date,
    benefit_version.next_verification_on
  from app.user_cards as card
  left join catalog.card_products as product on product.id = card.card_product_id
  left join catalog.issuers as issuer on issuer.id = product.issuer_id
  cross join lateral app.list_current_user_card_benefits(card.id) as benefit
  join app.benefit_periods as period
    on period.owner_user_id = owner_id
   and period.id = benefit.period_id
  join catalog.benefit_versions as benefit_version on benefit_version.id = period.benefit_version_id
  where card.owner_user_id = owner_id
    and card.lifecycle_status = 'active'
    and benefit.usage_state in ('unknown', 'unused', 'partial')
  order by
    benefit.ends_on nulls last,
    benefit.remaining_amount desc nulls last,
    coalesce(issuer.display_name, card.private_issuer_name, 'Issuer not set'),
    coalesce(product.display_name, card.private_product_name),
    benefit.benefit_name,
    benefit.period_id;
end
$$;

revoke all on function app.list_current_user_use_soon_benefits() from public;
grant execute on function app.list_current_user_use_soon_benefits() to authenticated;

notify pgrst, 'reload schema';

commit;
