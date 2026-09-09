# CAR-23: automatic benefit-utilization data feasibility

- Status: public-document phase complete; provider and issuer validation pending
- Research date: 2026-08-02
- Linear parent: [CAR-23](https://linear.app/card-benefits/issue/CAR-23/spike-automatic-benefit-utilization-data-feasibility)
- Related discovery spike: [CAR-6](CAR-6-connected-card-discovery.md)

> Research snapshot: Provider and issuer capabilities below reflect public documentation reviewed on the research date. Revalidate them before any provider selection or expansion of the data boundary.

## Decision summary

Keep **manual benefit usage as the MVP source of truth**.

The published Akoya, Plaid, and MX schemas do not expose a normalized, cross-issuer equivalent of an issuer's per-benefit `earned`, `remaining`, enrollment, statement-credit, and reversal state. The providers expose different subsets of account identity, rewards balances, card-product metadata, and transactions. Those fields can support card discovery or transaction-based estimates, but they do not establish authoritative benefit utilization.

Automatic tracking remains a possible post-MVP, separately opt-in capability. Do not add transaction receipt to the MVP or weaken the current data boundary based on this public-document phase.

If automatic tracking is later approved, every displayed value must identify its source:

- `user_reported`: entered or corrected by the user
- `issuer_reported`: supplied by an issuer or contracted provider as benefit state
- `transaction_inferred`: calculated from transaction evidence and benefit rules

An inferred value must never be presented as issuer-confirmed.

## What an issuer benefit tracker knows

A benefit progress card is not just a categorized-spend total. It combines at least five types of state:

1. **Entitlement:** the benefit terms attached to the exact card-product version.
2. **Enrollment:** whether the user enrolled, selected a provider, or chose an eligible airline.
3. **Qualifying activity:** an eligible purchase with sufficient merchant, category, amount, date, and status evidence.
4. **Issuer adjudication:** whether the issuer awarded a statement credit or rejected the purchase under internal rules.
5. **Lifecycle:** monthly or annual reset, posting delay, cancellation, refund, correction, or reversal.

An aggregator category such as `Entertainment` or `Air Travel` cannot prove that a purchase was made with an eligible partner, qualified as an incidental fee, or received a statement credit. Merchant identity, merchant category code, original description, enrollment state, issuer-specific rules, and later credits or reversals may all matter.

## Published capability matrix

| Capability | Akoya | Plaid | MX | Direct issuer APIs |
| --- | --- | --- | --- | --- |
| Identify a credit-card account | Account Information is the strongest published metadata-only fit. | Account metadata is available after a supported Link product is initialized. | Account metadata and a beta credit-card product reference may be available. | Issuer-specific and partnership-dependent. |
| Return a rewards balance | Balances may include `currentRewardsBalance`, `pointsAccrued`, and `pointsRedeemed`. | No general rewards-balance or card-benefit endpoint is documented in the public product catalog. | Beta Rewards can return balance, unit type, balance type, and expiration. | Amex, Chase, and Citi publish selected points/payment capabilities, not a normalized benefit-activity feed. |
| Return a card's benefit catalog | Not documented. | Not documented. | Credit-card product metadata is documented, but the published fields do not establish a complete, versioned benefit catalog. | May exist internally; public partner availability is unproven. |
| Return benefit enrollment | Not documented for card benefits. | Not documented for card benefits. | Rewards enrollment date and level fields are documented; merchant-credit or selected-airline enrollment is not. | Not found in the reviewed public catalogs. |
| Return authoritative used / remaining amounts per benefit | Not documented. | Not documented. | Not documented; Rewards records represent reward balances rather than individual statement-credit utilization. | Not found in the reviewed public catalogs; requires partner inquiry. |
| Support transaction inference | Transactions supplies type, amount, dates, description, status, category, debit/credit direction, and reversal references where available. | Transactions supplies amount, merchant/entity enrichment, category, dates, status, credits/refunds, and incremental changes. | Transactions supplies amount, merchant, MCC, category, original description, dates, status, and credit/debit type. | Issuers have richer internal evidence, but a customer-authorized external feed is unproven. |
| Privacy impact | Balances and Transactions receive substantially more data than Account Information. | Transactions is a distinct product and can retrieve up to 24 months of history. | Fetch Rewards explicitly gathers rewards, account, and transaction information. | Contract, scope, consent, and returned fields are issuer-specific. |

## Provider findings

### Akoya

Akoya separates Account Information, Balances, and Transactions.

The Balances product can include credit-card reward fields such as:

- `currentRewardsBalance`
- `pointsAccrued`
- `pointsRedeemed`

It also includes broader credit data such as current balance, available credit, credit line, payment amounts, due dates, and statement fields. Reward-point totals do not identify whether a monthly merchant credit or annual incidental benefit was used.

Akoya Transactions provides historical and current transactions with amounts, dates, descriptions, status, and transaction type. Its current schema also documents `category`, debit/credit direction, line items, and `referenceTransactionId` for reversals. These fields could support inference, but the application would be consuming transaction history and building the benefit decision itself.

Provider-access validation must ask whether raw, provider-specific `fiAttributes` ever include benefit balances or statement-credit identifiers. Such fields must not be assumed portable or retained without a separate allowlist.

### Plaid

Plaid has the clearest published transaction-enrichment path of the three candidates. Its Transactions product supports credit-card accounts and can return:

- posted and authorized date/time
- amount and currency
- merchant or counterparty identity where available
- personal-finance category and confidence
- pending, added, modified, and removed state
- refunds and credits as negative amounts on credit-card feeds

This is useful evidence for a benefit-specific rules engine, but Plaid does not document a card-benefit utilization endpoint. A merchant match can indicate a likely qualifying purchase; it cannot prove enrollment, issuer adjudication, or final statement-credit settlement.

Transactions is also broader than a benefit tracker needs. It may retrieve up to 24 months of history, and the minimum requested history and institution behavior require hands-on validation. Using it would make Card Benefits a transaction-processing product from a privacy and data-governance perspective even if raw transactions were immediately discarded and never shown in a budgeting interface.

### MX

MX Rewards is the closest named capability but does not provide the issuer-style result required here.

The beta Rewards response documents:

- reward balance and balance type
- reward unit, such as points
- expiration date
- account and member references
- a `credit_card_product_guid`
- rewards enrollment and reward-level fields on associated account data

The published workflow states that fetching Rewards gathers rewards, account, and transaction information. Its list response models reward balances, not separate merchant credits with earned, remaining, enrollment, posting, and reversal state.

MX Transactions includes merchant identity, merchant category code, category, description, original description, amount, date, posting status, and credit/debit direction. It could support inference, but only after the same privacy and accuracy decisions required for Plaid.

## Direct issuer evidence

### American Express

American Express publicly lists an Account and Transaction API for customer-authorized account data under PSD2 and payment-oriented products such as Global Pay with Points. Its developer documentation says some products are private or unlisted and require direct contact.

No public U.S. API for a cardholder's merchant-credit, airline-fee-credit, enrollment, earned, remaining, or reversal state was found. The correct next step is a partner inquiry, not screen scraping.

### Chase

Chase publicly lists a Rewards Balance API as part of a Pay with Points solution. This proves that selected rewards data can be shared with approved partners, but it does not establish access to a cardholder's benefit-by-benefit utilization.

Chase states that its APIs are currently available to existing partners and require a business relationship and onboarding. CAR-23 must ask specifically for customer-authorized benefit catalog, enrollment, and statement-credit progress rather than assuming the Rewards Balance API covers them.

### Citi

Citi's public consumer catalog advertises account dashboards, customer data, statements, and Pay with Points or Shop with Points capabilities. No published benefit-activity endpoint was found in the reviewed catalog.

CAR-23 must confirm whether an unlisted partner API exists and whether it covers U.S. consumer cards. Public institutional and commercial-card reporting APIs are not evidence of consumer benefit access.

## Inference is benefit-specific, not budget categorization

A future inference engine would need rules such as:

```text
BenefitRule
  eligible card-product version
  active and enrollment dates
  benefit period and reset timezone
  eligible merchant identities and descriptors
  allowed or excluded merchant category codes
  minimum, maximum, and cumulative amount rules
  selected provider or airline when required
  expected statement-credit descriptors and timing
  refund and reversal policy
```

For each transaction observation, the engine would need to decide whether it is:

- an eligible purchase
- an ineligible purchase at a similar merchant
- a pending or posted version of the same purchase
- a refund or cancellation
- an issuer statement credit
- a reversal of a prior credit

The output must be a confidence-bearing observation, not a silently asserted fact.

## Proposed future boundary

This boundary is a research proposal only. CAR-7 must approve or reject it before implementation.

```text
BenefitUsageObservation
  benefit_period_ref
  source                    user_reported | issuer_reported | transaction_inferred
  observed_amount
  occurred_at
  state                     candidate | confirmed | reversed | corrected
  confidence                exact | high | medium | low | unknown
  explanation_code          stable non-sensitive reason for the result
  created_at
```

Do not persist merchant names, raw descriptions, MCCs, raw transaction IDs, balances, or provider payloads in this derived record. If reconciliation requires an opaque evidence reference, CAR-7 must decide whether it is necessary, how it is encrypted, and when it is deleted.

User corrections must be preserved as separate events and must not rewrite the global benefit catalog or the original observation.

## Product tiers

### Tier 1: manual MVP

- No transaction receipt or storage.
- User records partial, complete, skipped, corrected, and reversed usage.
- Catalog terms generate benefit periods, remaining amounts, and reminders.
- This tier delivers the core product promise and is not blocked by CAR-23.

### Tier 2: issuer-reported enhancement

- Available only if a provider returns explicit benefit state.
- Display issuer reporting date and preserve a manual correction path.
- Prefer this over transaction inference when coverage and terms are acceptable.

### Tier 3: transaction-inferred enhancement

- Separately opt-in with plain-language consent.
- Process only the narrowest provider product and field set approved by CAR-7.
- Keep raw transactions out of application storage, logs, analytics, support tools, and error reports.
- Display confidence and distinguish likely qualifying activity from confirmed issuer credits.
- Provide immediate disconnect and derived-data deletion.

## Provider-access test protocol

For each provider and Amex, Chase, and Citi representative card:

1. Use only synthetic sandbox data in repository fixtures.
2. Capture a field-name and data-type inventory without real values.
3. Confirm whether benefit catalog, enrollment, earned, remaining, statement-credit, and reversal fields exist.
4. Test monthly, annual, merchant-specific, enrollment-gated, and selected-airline benefit shapes.
5. Compare a qualifying purchase, posted purchase, statement credit, refund, and reversal lifecycle.
6. Measure merchant/entity quality, category and MCC availability, pending-to-posted identity, and refresh latency.
7. Record whether the provider fetched transaction data even when the application did not call a transaction endpoint.
8. Record production approval, consent language, retention requirements, minimums, and price.
9. Compare provider output with the issuer's own benefit tracker locally; do not upload real screenshots or values to GitHub or Linear.

## Exit criteria

The spike can move to Done when:

- Akoya, Plaid, and MX provider-access results distinguish reward balances from per-benefit utilization.
- Amex, Chase, and Citi have responded to the specific benefit-activity partner inquiry or are recorded as unavailable after a documented attempt.
- The provider-by-issuer-by-benefit matrix is populated with measured results.
- CAR-7 explicitly approves or rejects transient transaction processing.
- CAR-8 and CAR-16 model source, confidence, correction, and reversal without making automation mandatory.
- A final recommendation selects manual-only, optional inference, issuer-reported automation, or no viable automation.

Until then, the decision remains **manual MVP; no transaction receipt; automation unproven**.

## Primary sources

### Akoya

- [Account Information](https://docs.akoya.com/reference/account-info)
- [Balances](https://docs.akoya.com/reference/balances)
- [Balances v3 schema](https://docs.akoya.com/reference/balances-akoya-v3-0-0)
- [Transactions](https://docs.akoya.com/reference/transactions)
- [Transactions v3 schema](https://docs.akoya.com/reference/transactions-akoya-v3-0-0)

### Plaid

- [Transactions overview](https://plaid.com/docs/transactions/)
- [Transactions API](https://plaid.com/docs/api/products/transactions/)
- [Accounts API](https://plaid.com/docs/api/accounts/)
- [Enrich](https://plaid.com/docs/enrich/)

### MX

- [Fetch Rewards guide](https://docs.mx.com/api-reference/rewards/overview/fetching-rewards/fetch-rewards-api/)
- [Fetch Rewards reference](https://docs.mx.com/api-reference/rewards/reference/fetch-rewards)
- [List Rewards reference](https://docs.mx.com/api-reference/rewards/reference/list-rewards)
- [Transactions overview](https://docs.mx.com/api-reference/atrium/reference/transactions/overview/)
- [List Transactions](https://docs.mx.com/api-reference/platform-api/v20111101/reference/list-transactions)

### Issuers

- [American Express developer catalog](https://developer.americanexpress.com/documentation)
- [American Express Account and Transaction API](https://developer.americanexpress.com/products/nextgen-amex-account-connect/overview)
- [Chase Developer catalog](https://developer.chase.com/)
- [Chase Rewards Balance](https://developer.chase.com/products/rewards-balance/)
- [Chase partner process](https://developer.chase.com/solutions/chase-our-process/)
- [Citi Developer catalog](https://developer.citi.com/)
