# Canonical card and benefit data model

- Status: CAR-8 logical model reference subordinate to the [canonical target state](target-state.md).
- Decision date: 2026-08-02
- Linear parent: [CAR-8](https://linear.app/card-benefits/issue/CAR-8/design-the-canonical-card-and-benefit-data-model)
- Scope: transaction-free, single-user MVP

Read the model and examples as design detail. The exact [migration history](../supabase/migrations) and its tests define current physical schema and behavior. Current usage distinguishes owner, issuer and inferred reports with dated provenance. Connector entities, evidence attestations and automatic shared-cap continuity described by later proposals each require their own approval and implementation. Follow the target state for their status.

## Decision summary

The model separates three kinds of truth:

1. **Global catalog truth** describes a card product and immutable versions of its public terms.
2. **User-owned truth** describes one person's card, dates, benefit periods, usage, preferences, and lifecycle.
3. **Connector evidence** helps identify a card but never becomes the source of benefit usage.

A user's card is not the same record as a card product. A catalog version is never edited after publication. A user's benefit usage is an append-only ledger, so partial use, reversals, and corrections remain explainable.

The MVP contains no transaction, merchant, balance, payment, budget, credit-score, household, invitation, or role model.

## Design rules

- Every user-owned row carries an immutable `owner_user_id`, including child rows.
- Every child-to-parent relationship uses both record ID and owner ID so a cross-user relationship cannot be formed accidentally.
- Global catalog rows never contain user IDs or provider secrets.
- Published catalog versions are immutable. A correction or terms change creates a new version.
- Catalog versions carry both issuer-effective time and Card Benefits recorded time so a late correction does not erase what the system previously believed.
- User events are append-only. Corrections use compensating events; history is not rewritten.
- Connector mappings record evidence and confidence separately from user confirmation.
- Disconnecting a provider deletes its external identifiers and secrets but preserves the user's card and manually maintained history.
- Amounts use a numeric value plus a unit and, for money, an ISO currency code. Never use floating-point values for money.
- Dates and instants are distinct. Calendar benefits use dates and an explicit benefit timezone; security and audit events use UTC instants.

## Ownership map

| Domain | Examples | Ownership |
| --- | --- | --- |
| Identity | application user reference | Authentication system; application stores only the stable subject ID it needs |
| Public catalog | issuer, card product, product version, benefit definition/version, earning rule, source | Global and versioned |
| Portfolio | user card, term assignment, welcome offer, review, lifecycle event | Exactly one application user |
| Benefit ledger | benefit period, usage event, enrollment state, preference, reminder | Exactly one application user |
| Connector | provider connection, external card account, mapping evidence/decision | Exactly one application user; identifiers are deleted on disconnect |

## Relationship diagram

```mermaid
erDiagram
    APPLICATION_USER ||--o{ PROVIDER_CONNECTION : owns
    APPLICATION_USER ||--o{ EXTERNAL_CARD_ACCOUNT : owns
    APPLICATION_USER ||--o{ USER_CARD : owns

    ISSUER ||--o{ CARD_PRODUCT : publishes
    CARD_PRODUCT ||--o{ CARD_PRODUCT_VERSION : has
    CARD_PRODUCT ||--o{ BENEFIT_DEFINITION : defines
    BENEFIT_DEFINITION ||--o{ BENEFIT_VERSION : has
    CARD_PRODUCT_VERSION ||--o{ PRODUCT_VERSION_BENEFIT : includes
    BENEFIT_VERSION ||--o{ PRODUCT_VERSION_BENEFIT : included_as
    CARD_PRODUCT_VERSION ||--o{ EARNING_RULE_VERSION : specifies
    CATALOG_SOURCE ||--o{ CATALOG_CITATION : supports

    PROVIDER_CONNECTION ||--o{ EXTERNAL_CARD_ACCOUNT : discovers
    EXTERNAL_CARD_ACCOUNT ||--o{ MAPPING_OBSERVATION : produces
    CARD_PRODUCT ||--o{ MAPPING_OBSERVATION : candidate
    EXTERNAL_CARD_ACCOUNT ||--o{ MAPPING_DECISION : resolved_by

    CARD_PRODUCT ||--o{ USER_CARD : identifies
    USER_CARD ||--o{ USER_CARD_TERM_ASSIGNMENT : follows
    CARD_PRODUCT_VERSION ||--o{ USER_CARD_TERM_ASSIGNMENT : applies
    USER_CARD ||--o{ BENEFIT_PERIOD : receives
    BENEFIT_VERSION ||--o{ BENEFIT_PERIOD : instantiates
    BENEFIT_PERIOD ||--o{ BENEFIT_USAGE_EVENT : records
    USER_CARD ||--o{ ENROLLMENT_STATE : has
    BENEFIT_DEFINITION ||--o{ ENROLLMENT_STATE : concerns

    USER_CARD ||--o{ WELCOME_OFFER : has
    WELCOME_OFFER ||--o{ WELCOME_OFFER_PROGRESS_EVENT : records
    USER_CARD ||--o{ ANNUAL_REVIEW : has
    USER_CARD ||--o{ LIFECYCLE_EVENT : records
    USER_CARD ||--o{ REMINDER : schedules
    USER_CARD ||--o{ USER_OVERRIDE : customizes
```

The diagram omits `owner_user_id` edges from user-owned child tables for readability. Those columns are mandatory in the physical schema.

## Global catalog model

### `issuers`

Stable issuer identity.

| Field | Meaning |
| --- | --- |
| `id` | Internal UUID |
| `slug`, `display_name` | Stable key and current public name |
| `status` | Active, renamed, merged, or retired |

### `card_products`

Stable identity for a public card family, independent of changing terms.

| Field | Meaning |
| --- | --- |
| `id`, `issuer_id` | Identity and issuer |
| `slug`, `display_name` | Stable key and current display name |
| `network` | Visa, Mastercard, American Express, Discover, or unknown |
| `audience` | Consumer, business, or other |
| `status` | Active, closed-to-new-applicants, or retired |
| `successor_product_id` | Optional explicit successor; never silently remap old cards |

Name history and aliases live in a separate `card_product_aliases` table with effective dates. Provider labels are aliases, not canonical identifiers.

### `card_product_versions`

Immutable public terms for a product during a stated interval.

| Field | Meaning |
| --- | --- |
| `id`, `card_product_id`, `version_number` | Identity and monotonic version |
| `effective_from`, `effective_to` | Half-open validity range `[from, to)`; end may be null |
| `annual_fee_value`, `annual_fee_currency` | Published fee for this version |
| `terms_summary` | Human-readable summary, not an executable rule engine |
| `verification_status` | Draft, verified, disputed, superseded, or retired |
| `verified_at` | Most recent evidence review instant |
| `supersedes_version_id` | Prior version when applicable |
| `recorded_at`, `superseded_at` | System-time history of when Card Benefits accepted and replaced this revision |
| `corrects_version_id` | Optional erroneous revision corrected by this immutable revision |

Publishing makes the row and its attached benefit/rule rows immutable. Overlapping effective ranges require an explicit catalog exception for targeted or grandfathered terms.

### `benefit_definitions`

Stable identity for one named benefit on one card product, such as a digital-entertainment credit or annual hotel discount.

| Field | Meaning |
| --- | --- |
| `id`, `card_product_id` | Stable product-scoped identity |
| `slug`, `display_name` | Stable key and user-facing name |
| `benefit_kind` | Credit, discount, access, status, insurance, bonus, or other |
| `tracking_mode` | Amount, count, boolean, checklist, or informational |
| `status` | Active or retired |

### `benefit_versions`

Immutable terms for one benefit definition.

| Field | Meaning |
| --- | --- |
| `id`, `benefit_definition_id`, `version_number` | Identity |
| `effective_from`, `effective_to` | Terms validity range |
| `period_kind` | Calendar month, quarter, half-year, year, cardmember year, statement cycle, rolling window, or one-time |
| `period_interval` | Number of period units; for example `4 years` for a rolling credit |
| `benefit_timezone` | Timezone used to calculate calendar boundaries |
| `allowance_value`, `allowance_unit`, `currency` | Trackable entitlement per period; unit is currency, points, uses, percent, or boolean |
| `face_value_value`, `face_value_currency` | Optional value when the tracking unit is not currency |
| `minimum_eligible_amount` | Optional qualifying threshold, distinct from the benefit value |
| `enrollment_requirement` | Not required, required, selected option required, or unknown |
| `redemption_channel` | Issuer portal, provider portal, direct merchant, statement credit, manual claim, or other |
| `redemption_instructions` | User-facing instructions |
| `terms_summary` | Concise limitations and exclusions |
| `verification_status`, `verified_at` | Evidence state |
| `supersedes_version_id` | Previous version |
| `recorded_at`, `superseded_at` | System-time history |
| `corrects_version_id` | Optional erroneous revision corrected by this revision |

Uncommon eligibility restrictions live in typed `benefit_eligibility_rules` rows. Supported rule types include merchant set, category, geography, minimum purchase, booking channel, selected airline, enrollment, and eligible date window. The application allowlists rule types and operators; catalog prose is always retained because not every legal term can or should become executable logic.

### `product_version_benefits`

Links a product version to the exact benefit version included in those terms. The unique key is `(card_product_version_id, benefit_definition_id)`.

This join prevents a new benefit version from silently changing an old product version.

### `earning_rule_versions`

Versioned public earning guidance used by the future “which card should I use?” view. It stores category or booking-channel identifiers, multiplier, reward currency, caps, and effective dates. It never stores purchases or category totals.

### `catalog_sources` and `catalog_citations`

`catalog_sources` stores a URL, publisher, document title, publication/effective date when known, retrieved date, source type, and content fingerprint. `catalog_citations` links a source to a specific product version, benefit version, earning rule, or field assertion and records the quoted section locator without copying full copyrighted documents.

Conflicting evidence sets the affected catalog row to `disputed`; it is not silently resolved by whichever source was fetched last.

## User-owned portfolio model

### `application_users`

Stores only the application UUID, authentication-provider subject, status, created time, and deletion state needed by the application. Email and authentication factors should remain at the authentication provider where practical.

### `user_cards`

One durable card instance in a user's portfolio.

| Field | Meaning |
| --- | --- |
| `id`, `owner_user_id` | User-owned identity |
| `card_product_id` | Current confirmed or selected canonical product |
| `nickname` | Optional private label |
| `opened_on`, `approved_on` | User-maintained dates; either may be unknown |
| `anniversary_month`, `anniversary_day` | Explicit anchor when the exact opening date is unknown |
| `status` | Active, downgrade-planned, closed, or archived |
| `maintenance_mode` | Connected, stale, or manual |
| `mapping_status` | Confirmed, needs-confirmation, or unresolved |
| `mapping_source` | Manual, connector-confirmed, or operator-catalog correction |
| `closed_on` | Optional user-maintained date |

The record survives provider disconnect. It contains no PAN, expiration date, balance, or transaction-derived field.

### `user_card_term_assignments`

Temporal link from one user card to the catalog version the user believes applies.

| Field | Meaning |
| --- | --- |
| `id`, `owner_user_id`, `user_card_id` | User-owned identity |
| `card_product_version_id` | Applicable immutable catalog version |
| `effective_from`, `effective_to` | User-card applicability range |
| `assignment_source` | Catalog default, user confirmed, or reviewed correction |
| `confidence` | Confirmed, high, medium, low, or unknown |
| `note` | Optional private explanation without financial activity |

Assignments do not overlap for the same user card. A product conversion closes the prior assignment and creates a new one; it does not rewrite historical periods.

### `user_overrides`

Stores a private override without mutating the global catalog.

| Field | Meaning |
| --- | --- |
| `id`, `owner_user_id`, `user_card_id` | User ownership |
| `target_type`, `target_id` | Allowlisted target such as benefit definition or card version |
| `field_key` | Allowlisted overridable field, such as personal valuation, reminder lead time, applicability, or display label |
| `value` | Typed value validated for that target and field |
| `effective_from`, `effective_to` | Optional temporal range |
| `reason`, `created_at`, `superseded_at` | Auditability |

Neither clients nor database callers may invent arbitrary target types or field keys.

## Connector and mapping model

### `provider_connections`

| Field | Meaning |
| --- | --- |
| `id`, `owner_user_id` | User-owned identity |
| `provider`, `institution_id` | Approved connector and normalized institution reference |
| `secret_reference` | Reference to encrypted server-side token material, never the token itself |
| `status` | Pending, active, attention-required, revoked, or disconnected |
| `consent_expires_at`, `last_success_at` | Connection health |
| `scope_profile` | Versioned identifier for the approved metadata-only connector configuration |

### `external_card_accounts`

Short-lived connector evidence for one provider-reported credit-card account.

| Field | Meaning |
| --- | --- |
| `id`, `owner_user_id`, `provider_connection_id` | User-owned identity |
| `external_account_id_ciphertext` | Encrypted opaque provider ID when refresh requires it |
| `institution_id`, `provider_product_label` | Allowlisted mapping metadata |
| `masked_suffix` | Disabled by default and present only after a documented UX decision |
| `account_state`, `first_seen_at`, `last_seen_at` | Lifecycle evidence |

The row is deleted on disconnect. Its observations and connector-specific decisions are cascade-deleted with it. The corresponding `user_card` retains only the confirmed canonical product, user-entered dates, benefit history, and a non-identifying `mapping_source`; it keeps no provider account or connection identifier.

### `mapping_observations`

Each observation represents one candidate match between an external account and a canonical product.

| Field | Meaning |
| --- | --- |
| `id`, `owner_user_id`, `external_card_account_id`, `candidate_card_product_id` | Candidate |
| `matcher_version` | Reproducible matching logic version |
| `score` | Numeric score used only for ranking |
| `confidence_band` | High, medium, low, or unknown |
| `evidence_codes` | Allowlisted signals such as exact alias, issuer match, network match, or ambiguous family |
| `observed_at` | Evidence time |

The model does not equate a high algorithmic score with user confirmation.

### `mapping_decisions`

Append-only decisions: user confirmed, user rejected, automatically accepted under an approved threshold, or invalidated after a provider/catalog change. A decision records the chosen product, actor type, decision time, matcher version, and the observations considered.

Automatic acceptance is disabled for the first release. The user confirms every new connector-derived mapping, including reconnects; the application may preselect a strong existing-card candidate but cannot submit the decision.

### Reconnect behavior

1. Create a new provider connection and external-account observation.
2. Compare it with the user's active and stale cards using non-secret mapping evidence.
3. If exactly one existing user card matches the confirmed canonical product and non-secret evidence, propose that card.
4. Require confirmation when zero, multiple, or materially changed candidates exist.
5. Link the new external account to the existing `user_card`; never duplicate its benefit periods or ledger.
6. Delete the superseded connector identifiers under the retention contract. If the prior connection was fully disconnected, require confirmation because no durable provider identifier remains.

## Benefit ledger

### `benefit_periods`

Materialized entitlement window for one user card and one immutable benefit version.

| Field | Meaning |
| --- | --- |
| `id`, `owner_user_id`, `user_card_id`, `benefit_version_id` | Ownership and terms |
| `period_key` | Deterministic idempotency key |
| `starts_on`, `ends_on` | Half-open window; one-time periods may have no end |
| `allowance_value`, `allowance_unit`, `currency` | Snapshot of entitlement for this period |
| `generation_source` | Catalog schedule, user correction, or migration |
| `availability` | Available, unavailable, unknown, or ended |
| `availability_reason` | Enrollment missing, terms not applicable, card closed, user marked, or other allowlisted reason |

The unique key `(owner_user_id, user_card_id, benefit_version_id, period_key)` prevents duplicate periods. Existing periods keep their original benefit-version reference when catalog terms change.

### `benefit_usage_events`

Append-only ledger attached to a benefit period.

| Field | Meaning |
| --- | --- |
| `id`, `owner_user_id`, `benefit_period_id` | Ownership |
| `event_type` | Consume, set-total, reverse, correct, mark-unknown, skip, unskip, mark-unavailable, or restore |
| `consumed_delta` | Positive use or negative reversal/correction in the period's unit |
| `entry_mode` | Add amount, set current total, or state change |
| `source_type` | User-reported, issuer-reported, or transaction-inferred |
| `confidence` | Confirmed, high, medium, low, or unknown |
| `occurred_on`, `recorded_at` | User-effective date and system audit time |
| `corrects_event_id` | Optional prior event being corrected; prior row remains unchanged |
| `note` | Optional private note that must not contain transaction details |

Only `user-reported` is enabled in the transaction-free MVP. The other source values reserve explicit semantics for later reviewed tiers; their presence in the schema does not authorize collection.

#### Usage provenance and conflict policy

Provenance is a three-value field: `issuer_reported`, `user_reported`, or `transaction_inferred`. Resolution is deterministic: issuer-reported wins over user-reported, which wins over transaction-inferred. The latest observation within each source participates. An issuer value may become the displayed effective value without another confirmation because it is the issuer's own tracker state, but a different user report remains visible as a conflict that requires acknowledgement; neither observation is overwritten. Inferred activity never overrides either direct source.

Issuer-reported values are not freshness-exempt. Their observation date uses the same period-scaled freshness window and final-week check as a user report because provider refreshes can fail or lag. Transaction-inferred values also carry their evidence time and confidence. The three visual labels are **Issuer reported**, **You reported**, and **Estimated from activity**; inference is intentionally styled as an estimate rather than confirmation.

The production MVP still creates only `user_reported` events. The expanded database constraint and domain resolver reserve and test the other states but do not expose an ingestion API or authorize transaction access. Enabling either automated source requires the CAR-23/CAR-7 review boundary.

Derived values:

- a new period begins with usage knowledge `unknown`; zero is not inferred from an empty ledger
- consume, set-total, reverse, and correct events make the numeric state known; mark-unknown explicitly returns it to unknown without deleting prior events
- when known, `used = max(0, sum(consumed_delta))`
- when known, `remaining = max(0, allowance - used)`
- state is `skipped` when the latest unmatched skip is active
- otherwise state is `unavailable`, `unknown`, `unused`, `partial`, `used`, or `ended` from availability, dates, and totals

For “set current total,” the server calculates and appends only the delta between the prior derived total and the new user-entered total. It never overwrites history.

### `enrollment_states`

Append-only state changes for a user card and benefit definition: unknown, not-required, required, enrolled, not-enrolled, selected-option-required, or unavailable. Each row stores source, effective date, recorded time, and optional selected option from a catalog-controlled list.

## Period-generation rules

| Period kind | Required anchor | Example key | Generation behavior |
| --- | --- | --- | --- |
| Calendar month | Benefit timezone | `2026-08` | First day through first day of next month |
| Calendar quarter | Benefit timezone and optional fiscal offset | `2026-Q3` | Three-month fixed calendar window |
| Calendar half-year | Benefit timezone and optional offset | `2026-H2` | Six-month fixed calendar window |
| Calendar year | Benefit timezone | `2026` | January 1 through next January 1 unless catalog specifies an offset |
| Cardmember year | Exact open/anniversary anchor | `year-03` | Anniversary through next anniversary |
| Statement cycle | User-confirmed cycle anchor | `2026-08-cycle` | Generated only when the anchor is known; otherwise show tracking as unavailable/unknown |
| Rolling window | Qualifying usage event or user-confirmed last-use date | Event-based | Eligibility reopens after the configured interval; overlapping fixed periods are not generated |
| One-time | User card or offer effective date | `lifetime` | One open entitlement unless terms explicitly create another |

Leap-day anniversaries use a documented policy of February 28 in non-leap years unless issuer terms prove a different boundary. Boundary logic must be deterministic and covered by timezone, daylight-saving, month-end, leap-year, version-change, and idempotent-regeneration tests.

If a term changes mid-period, the catalog record must explicitly choose one of these outcomes:

- old terms finish the current period; new terms start next period
- the current period is split into two non-overlapping periods
- targeted/grandfathered users keep the old assignment

The importer may not guess.

## Welcome offers

Actual welcome offers are user-owned because offers can vary by application channel and date.

### `welcome_offers`

Stores reward amount/unit, user-entered spend target, eligibility window, deadline, status, terms note, and source. The source may be user entry or a reviewed offer page; it is never inferred from transactions.

### `welcome_offer_progress_events`

Append-only cumulative-progress adjustments with `progress_delta`, effective date, recorded time, and correction link. These events represent a user-maintained total, not individual purchases or merchants.

## Annual review and lifecycle

### `card_annual_review_events`

Append-only review snapshots per user card. Each stores the server-derived catalog version, annual fee, recurring catalog face value, separate user-entered expected/realized/first-year/one-time values, and four explicit safety checks. It preserves decision evidence without storing transactions or making a keep/close recommendation.

### `card_retention_offer_events`

Append-only user-reported retention evidence. Currency and the applicable product version are derived from the confirmed catalog assignment; the app never accepts an offer or contacts the issuer.

### `card_product_change_events`

Immutable tracker lineage between one historical source card and one active successor card. A safe downgrade requires a resolved annual-review checklist and a reviewed target from the same issuer with the same currency and an equal-or-lower annual fee. The command preserves the source card, generates only the successor's reviewed tracking periods, is idempotent, and never submits an issuer product change.

### `lifecycle_events`

Append-only fixed evidence such as opened, annual-fee reviewed, retention offer recorded, product changed, and closed in the tracker. Product-change lineage may create a new card and term assignment but never erases the old card, assignment, benefit, offer, review, or lifecycle history. The system records completed tracker outcomes; it never submits an issuer action.

## Reminders

`reminders` are user-owned records derived from active benefit periods, welcome-offer deadlines, and card anniversaries. They retain an allowlisted target type/ID, reason code, source due date, timezone, lead time, active state, and safe card-action path. Owner controls append configuration, enable/disable, snooze, and occurrence-specific dismissal events; a changed source date creates a new occurrence rather than inheriting the prior dismissal.

The MVP delivers reminders only while the authenticated owner is inside Card Benefits. Delivery attempts are append-only, limited to `delivered` or a bounded `render_unavailable` failure, and safely retryable without accepting an owner identifier. Email, SMS, push, provider payloads, and background external delivery remain disabled pending separate privacy, retention, region, reliability, and cost review.

## Representative card examples

These examples are structural snapshots verified from issuer-controlled pages on 2026-08-02. They demonstrate model shapes; the catalog must create new versions when issuer terms change.

### 1. American Express Platinum: monthly pooled credit with enrollment

American Express describes a digital-entertainment benefit of up to $25 in statement credits per month across participating partners, with enrollment required. The model uses:

- one stable benefit definition
- a benefit version with `period_kind = calendar_month`
- `allowance_value = 25`, `allowance_unit = currency`, `currency = USD`
- an enrollment state
- one period per month, with partial manual usage events
- merchant-set eligibility rules and direct-merchant redemption instructions

Source: [American Express Platinum membership guide](https://www.americanexpress.com/en-us/account/get-started/additional-card-member/platinum).

### 2. Chase Sapphire Preferred: anniversary benefit plus rolling credit

Chase currently describes an annual Chase Travel hotel credit that resets each account anniversary year and a Global Entry, TSA PreCheck, or NEXUS credit every four years. The model uses two benefit definitions with different clocks:

- the hotel credit uses a cardmember-year period anchored to the user's anniversary
- the application-fee credit uses a four-year rolling window anchored to user-confirmed usage
- both remain attached to the same product version but generate different user periods
- if the anniversary is unknown, hotel-credit tracking stays `unknown` rather than assuming a calendar year

Source: [Chase Sapphire Preferred benefits](https://www.chase.com/sapphire-cards/personal/preferred).

### 3. Citi Strata Premier: single-use calendar-year discount with a threshold

Citi describes $100 off one eligible hotel stay of at least $500, excluding taxes and fees, booked through Citi Travel once per calendar year. The model uses:

- `period_kind = calendar_year`
- `allowance_value = 1`, `allowance_unit = uses`
- `face_value_value = 100`, `face_value_currency = USD`
- `minimum_eligible_amount = 500`
- a Citi Travel booking-channel rule
- a single consume event to mark the use; cancellation can append a reversal

This keeps the $500 eligibility threshold separate from the $100 benefit value and the one-use allowance.

Source: [Citi Strata Premier card page](https://www.citi.com/credit-cards/citi-strata-premier-credit-card).

## Required invariants and tests

### Ownership and isolation

- Every user-owned table has `owner_user_id NOT NULL` and an owner-scoped index.
- Composite foreign keys prevent a child owned by A from referencing a parent owned by B.
- Authorization and database row policies deny all cross-user reads and writes, including nested, batch, export, reminder, and background-job paths.
- Public catalog queries cannot be used to expand into another user's records.

### Version integrity

- Published catalog rows and attached terms are immutable.
- Effective time and recorded time are both preserved; retroactive corrections append a revision and never overwrite what was previously published.
- Effective ranges do not overlap unless a reviewed targeting rule distinguishes them.
- A period always points to the exact benefit version used to create it.
- Product changes close and append term assignments; they do not update old periods.

### Ledger integrity

- Usage and progress events are append-only.
- A correction or reversal references an event in the same owner and period/offer.
- Event units match the parent period or offer.
- Derived totals are deterministic under replay.
- Concurrent idempotent requests cannot create duplicate periods or events.

### Mapping and reconnect

- Candidate score and user confirmation are separate fields and events.
- A connector account cannot attach to two active user cards without an explicit merge decision.
- A reconnect cannot duplicate benefit periods or erase manual events.
- Disconnect removes provider secrets and identifiers while the user card changes to manual or stale maintenance.

### Schedule engine

- Tests cover month/quarter/year boundaries, account anniversaries, statement cycles, rolling windows, one-time benefits, timezones, daylight-saving changes, leap years, missing anchors, term changes, and repeated generation.

## Read models

The UI consumes derived, owner-scoped views rather than recomputing domain rules in the browser:

- `owned_card_summary`: card identity, connection state, next anniversary, mapping state
- `active_benefit_summary`: current period, enrollment, used, remaining, expiration, confidence, instructions
- `use_soon_item`: reason, deadline, estimated personal value, explanation, source freshness
- `best_card_rule`: owned card, earning rule, user valuation, cap note, catalog version and source
- `annual_review_summary`: recurring realized/expected value, annual fee, first-year-only value, decision checklist

Every read model carries its source version and freshness. “Unknown” is a first-class result; the UI must not convert missing data to zero or unused.

## Explicitly excluded data

Do not add fields or tables for:

- transactions, merchants, merchant category codes, receipts, or individual purchases
- balances, credit limits, statements, payments, due amounts, or utilization
- issuer usernames/passwords, PAN, CVV/CVC/CID, PIN, or expiration date
- household membership, shared portfolios, invitations, delegated users, or roles
- issuer-calculated benefit usage unless a future reviewed integration supplies it under a new privacy contract

## Implementation sequence

1. Implement public catalog identity, immutable versions, citations, and validation.
2. Implement authenticated user cards with owner-scoped database policies.
3. Implement period generation and append-only manual usage/enrollment.
4. Add welcome offers, lifecycle events, reminders, and annual reviews.
5. Add connector tables behind a feature flag only after provider field validation.
6. Add mapping observations and mandatory user confirmation.
7. Add read models and isolation/version/ledger/schedule test suites.

## CAR-8 acceptance check

- [x] Every user-owned record has an explicit owner.
- [x] Product and benefit changes preserve historical terms through immutable versions and assignments.
- [x] Monthly, quarterly, annual, cardmember-year, statement-cycle, rolling, and one-time periods are representable.
- [x] Partial use, skip, reversal, and correction behavior is append-only and auditable.
- [x] Disconnect and reconnect preserve user-maintained history.
- [x] Mapping confidence and user confirmation are separate.
- [x] The relationship diagram covers the required entities.
- [x] Three structurally different current card examples exercise the model.
- [x] Transaction, budget, balance, payment, and shared-workspace schemas are excluded.
