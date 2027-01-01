# Catalog ingestion and verification workflow

- Status: CAR-9 catalog evidence reference subordinate to the [canonical target state](target-state.md).
- Decision date: 2026-08-02
- Linear parent: [CAR-9](https://linear.app/card-benefits/issue/CAR-9)
- Depends on: CAR-8 canonical data model

Use the [publication runbook](runbooks/catalog-publication.md) for the implemented repository workflow. The proposed repository shape and future monitoring, reviewer and correction procedures below record design options. The current compiler inserts immutable reviewed rows with exact replay checks. Existing-card attestation reads, semantic successor activation and period continuity still require the safeguards tracked in [CAR-163](https://linear.app/shihhao-fan/issue/CAR-163), [CAR-165](https://linear.app/shihhao-fan/issue/CAR-165) and [CAR-166](https://linear.app/shihhao-fan/issue/CAR-166).

## Decision summary

The MVP uses a **human-reviewed, source-backed catalog**. Automation may discover and prefill changes, but it never publishes card terms by itself.

Every published product, benefit, fee, earning rule, and restriction must be traceable to issuer-controlled evidence, an effective date or explicit unknown-date state, a reviewer, and an immutable catalog version. When sources disagree, the catalog records the disagreement and withholds the affected assertion rather than guessing.

The first catalog is intentionally narrow: supported cards are those the project can verify and keep current, not every card a provider might discover.

## Goals

- Give users accurate, current, explainable card and benefit terms.
- Preserve the exact terms used to create historical benefit periods and annual reviews.
- Detect issuer changes without turning an unreviewed page scrape into product truth.
- Let one operator maintain an MVP catalog safely, then grow into a reviewed admin workflow.
- Keep personalized offers, account activity, and user data out of the global catalog.

## Non-goals

- Scraping signed-in issuer pages or user accounts
- Copying entire issuer pages, agreements, or copyrighted articles into the repository
- Publishing targeted welcome offers as universal product terms
- Inferring benefit usage, enrollment, balances, or account-specific eligibility
- Building a general rewards-content site or editorial CMS
- Supporting every historical card before the active-card MVP is trustworthy

## Source policy

### Evidence tiers

| Tier | Evidence | Permitted use |
| --- | --- | --- |
| 1 | Issuer agreement, benefit terms, pricing disclosure, or program rules | Primary evidence for precise terms and restrictions |
| 2 | Issuer product or benefit page | Primary evidence for current public positioning and user-facing instructions |
| 3 | Issuer press release, help article, or authenticated-page screenshot supplied without personal data | Supporting evidence and change discovery; verify against Tier 1 or 2 when possible |
| 4 | Network, partner, or government page named by the issuer | Supporting evidence for partner-specific eligibility or process |
| 5 | Reputable third-party article, award blog, forum, or search result | Discovery lead only; cannot independently support publication |
| 6 | User report | Change alert only; never global truth without issuer-controlled evidence |

The publisher, not the file format, determines the tier. An issuer-hosted PDF can be Tier 1; a third-party copy of the same PDF is not.

### Source requirements

Every catalog assertion records:

- canonical URL and publisher
- document/page title
- source tier and source type
- retrieved timestamp
- publication or “last updated” date when shown
- effective date when stated, otherwise `effective_date_unknown`
- section, heading, page number, footnote, or other locator
- a short operator paraphrase of what the source proves
- content fingerprint for change detection when collection is permitted
- reviewer and verification timestamp

Do not store full source-page HTML, authenticated screenshots, or long copied excerpts. A source locator and concise paraphrase should be enough for a reviewer to reopen the official evidence.

### Source precedence

There is no unconditional “latest page wins” rule.

When sources disagree:

1. Confirm the sources refer to the same product, audience, jurisdiction, application cohort, and effective period.
2. Prefer legally operative, dated terms for precise restrictions, while using current product pages to detect newer public terms.
3. Look for an explicit effective date, change notice, footnote, targeted-offer limitation, or grandfathering rule.
4. Record both assertions and set the affected field to `disputed` if the conflict remains.
5. Do not publish a value merely because it is higher, newer-looking, or more favorable.
6. Reverify through another issuer-controlled channel or direct issuer support before resolving the conflict.

An unresolved conflict may leave a benefit visible with “terms need verification,” but the disputed amount, reset rule, or eligibility condition must not drive a reminder or value calculation.

## Catalog change lifecycle

```mermaid
flowchart LR
    A["Discover change"] --> B["Capture issuer evidence"]
    B --> C["Normalize draft"]
    C --> D["Automated validation"]
    D --> E["Human evidence review"]
    E --> F{"Evidence agrees?"}
    F -- "No" --> G["Mark disputed and investigate"]
    G --> B
    F -- "Yes" --> H["Preview user impact"]
    H --> I["Publish immutable version"]
    I --> J["Generate future periods and reminders"]
    J --> K["Monitor freshness and source changes"]
    K --> A
```

### 1. Discover

A potential change can come from:

- scheduled re-verification
- a safe change-detection job on a public issuer source
- issuer email or press release
- provider product-name change
- user report
- failed catalog validation
- operator observation

Discovery creates a draft change record with no user-visible effect.

### 2. Capture evidence

The operator opens the issuer-controlled source, confirms product and jurisdiction, and records field-level citations. If the page requires authentication or contains personal data, do not capture it into catalog tooling. Find a public source or keep the assertion unverified.

### 3. Normalize

Map evidence into the CAR-8 model:

- stable issuer and card-product identity
- alias changes separately from product identity
- new immutable product or benefit version
- effective interval and verification state
- benefit period, allowance, face value, threshold, enrollment, redemption channel, and restrictions
- earning rule, cap, category, and reward currency
- field-level citations

One source can support several assertions, and one assertion can require several sources.

### 4. Validate

Automated checks reject the draft when:

- a required source, source locator, reviewer, or retrieved date is missing
- a published row would be edited in place
- effective ranges overlap without a reviewed cohort/grandfathering exception
- the same product version includes two versions of one benefit definition
- amount, unit, currency, threshold, or period fields are internally inconsistent
- a calendar rule lacks a timezone or a cardmember-year rule lacks an anchor requirement
- an earning multiplier is negative or a cap has no matching unit/window
- an official-source URL does not match the recorded publisher domain
- the source is a search-results page, URL shortener, affiliate redirect, or third-party cache
- instructions contain account numbers, transaction details, user data, credentials, or copied long-form content

Warnings require review but may not reject:

- source older than its freshness target
- effective date unknown
- marketing page without agreement-level evidence
- renamed partner or redemption channel
- large change in fee, allowance, or earning multiplier
- benefit removal that affects active user cards

### 5. Review

For the solo MVP, the operator performs two explicit passes at different times:

1. **Evidence pass:** does the source prove every changed assertion?
2. **Model pass:** does the normalized record represent the source without changing its meaning?

The interface prevents publishing in the same action that creates the draft. Later, when another maintainer exists, the evidence reviewer and publisher should be different people for high-impact changes.

### 6. Preview impact

Before publication, show:

- changed fields with old and proposed values
- affected product and benefit versions
- proposed effective boundary
- number of active user cards affected, as an aggregate only
- future periods/reminders that would be added, stopped, or split
- whether any historical period would change; this must normally be zero
- unresolved source conflicts and validation warnings

The preview never lists user identities or private card data.

### 7. Publish

Publishing is an atomic operation that:

- freezes the new version and citations
- records publisher, recorded timestamp, and change reason
- links the superseded version without deleting it
- writes an append-only catalog publication event
- queues idempotent creation or adjustment of future user periods
- leaves completed and in-progress historical periods attached to their original version unless the reviewed change explicitly splits the current period
- creates a re-verification date

If period generation fails, the catalog version remains published but is marked `activation_failed`; users continue seeing the last usable version until recovery completes.

### 8. Monitor

Monitoring compares the current public source with its last permitted fingerprint or page metadata. A detected change creates a draft alert; it does not alter the catalog.

Respect publisher terms, access controls, robots directives, rate limits, and copyright. Do not evade bot protection, authenticate as a user, or repeatedly poll personalized pages.

## Authoring approach

### MVP: catalog as reviewed structured data

Use machine-validated structured records as the authoring format, reviewed through a focused GitHub pull request. Each change should contain:

- stable IDs/slugs, not display names as foreign keys
- the proposed immutable version
- field-level source references
- an operator-written change summary
- expected effective date and affected schedule behavior
- generated validation and impact-preview output

The application database remains the runtime source of published truth. A deterministic importer publishes validated catalog packages and records their content hash, so the same package cannot be applied twice.

This gives the solo project reviewable history and rollback-by-supersession without requiring an admin application before the product exists.

### Later: catalog operations interface

Build an operator UI only after catalog maintenance becomes the bottleneck. It must use the same schema, validation, lifecycle, citations, impact preview, and immutable publication rules as the repository workflow. It is not a generic database editor.

## Proposed repository shape

```text
catalog/
  schema/
    card-product.schema.json
    catalog-change.schema.json
  sources/
    issuers.yml
    source-index.yml
  products/
    american-express/
    chase/
    citi/
  fixtures/
    period-cases.yml
    invalid-cases.yml
  changes/
    YYYY-MM-DD-short-description.yml
```

Published packages should be generated deterministically from these records. Do not commit downloaded issuer pages, user screenshots, provider payloads, or secrets.

## Change types

| Type | Example | Required behavior |
| --- | --- | --- |
| Editorial | Typo or clearer instructions without semantic change | New recorded revision or reviewed metadata correction; no period regeneration |
| Alias | Product or provider display-name change | Add effective alias; stable product ID remains |
| Prospective terms | Benefit value changes next month | Create future version; generate periods only at/after effective boundary |
| Immediate terms | Benefit added or removed now | Create version with explicit boundary; preview active-period treatment |
| Retroactive source correction | Catalog encoded the issuer terms incorrectly | Supersede with correction, record original effective truth and correction-recorded time, identify derived data requiring safe repair |
| Grandfathered/cohort | Existing cardmembers keep old terms | Create explicit cohort assignment rule; never apply by guess |
| Product conversion | Card family renamed or migrated | Preserve product identities unless issuer proves a true rename; use successor/conversion mapping |
| Retirement | Card closes to applications or benefit ends | Retire prospectively; keep historical versions and user periods |
| Dispute | Current official sources conflict | Quarantine affected assertions and prevent derived actions |

## Bitemporal correction rule

Catalog truth needs two clocks:

- **effective time:** when the issuer term applies to the cardholder
- **recorded time:** when Card Benefits learned, verified, corrected, or superseded the assertion

A retroactive correction therefore does not overwrite the original database row. It creates a new immutable revision with the issuer-effective interval plus `recorded_at`, links the erroneous revision through `corrects_version_id`, and marks it non-current for new calculations. Existing user events remain untouched; a repair job can recompute affected derived views with an audit record.

This rule should be added to the physical CAR-8 schema before implementation.

## Freshness policy

| Catalog content | Target re-verification |
| --- | --- |
| Monetary credits, discounts, annual fees, and enrollment rules on active cards | Every 30 days |
| Earning categories, multipliers, caps, and redemption channels | Every 30 days |
| Welcome-offer examples | Every 7 days while displayed, with a visible “offers vary” warning |
| Lounge, status, insurance, and travel-protection summaries | Every 90 days and after partner alerts |
| Closed-to-new-applicants products still held by users | Every 180 days |
| Retired products with no active user cards | On report or known issuer change |

“Last verified” is visible to users. Passing the target does not automatically delete a term, but changes its freshness to `stale`, suppresses strong recommendation language, and creates an operator task.

## Supported-card launch gate

A card product is `supported` only when:

- product identity and aliases are verified
- current annual fee and active benefit set have issuer-controlled citations
- every tracked benefit has a period rule, unit, user instruction, and enrollment state
- earning rules used in recommendations are cited and freshness-compliant
- period fixtures pass for a representative opening/anniversary date
- at least one operator has completed both review passes
- no high-impact assertion is disputed

A discovered card that fails this gate is still addable as a private manual card, but the UI labels its catalog coverage as incomplete and does not invent benefits.

## Initial catalog scope

Start with a small, high-confidence cohort:

1. The operator's currently held cards, entered without provider identifiers or personal screenshots.
2. A representative Amex product with monthly and enrollment-dependent benefits.
3. A representative Chase product with account-anniversary and rolling benefits.
4. A representative Citi product with a calendar-year, single-use threshold benefit.
5. One closed or converted product only after the active-product workflow is proven.

Each issuer should have at least one regression fixture that exercises a structurally different period or eligibility rule. Add breadth only when freshness checks and source review remain sustainable.

## Pull-request checklist for a catalog change

- [ ] Stable product and benefit identities are reused correctly.
- [ ] New semantics create immutable versions rather than editing published rows.
- [ ] Every changed assertion has issuer-controlled evidence and a locator.
- [ ] Product, audience, jurisdiction, cohort, and effective period match the source.
- [ ] Amount, unit, currency, threshold, enrollment, channel, and period fields agree with the source.
- [ ] Source conflicts are resolved or marked disputed.
- [ ] Validation, period fixtures, and idempotent import tests pass.
- [ ] Impact preview shows no unintended historical rewrite.
- [ ] User-facing instructions are paraphrased and concise.
- [ ] No user data, authenticated screenshots, provider payloads, secrets, or long source copies are present.
- [ ] Freshness target and next verification date are set.
- [ ] The change summary explains what users will see differently.

## Failure and rollback behavior

- A bad draft has no runtime effect.
- A failed import is atomic and can be retried using the same idempotency key.
- A published semantic error is corrected through a superseding version, never a destructive rollback.
- A dangerous or disputed assertion can be disabled immediately while its last known version remains auditable.
- Derived future periods can be regenerated idempotently; user usage events are never deleted by catalog repair.
- If source access disappears, keep the last verified terms with a stale warning and prioritize re-verification; do not silently substitute a third-party claim.

## Observability without user data

Track aggregate operational measures only:

- products by freshness state
- sources due or overdue for verification
- drafts by lifecycle state and age
- validation failures by rule code
- disputed assertions by issuer and field type
- catalog import success/failure and duration
- period-generation failures by catalog version

Catalog monitoring and issue reports must never contain a user's card portfolio, account identifier, benefit usage, or connector payload.

## Definition of done

- [x] Evidence tiers and issuer-source requirements are explicit.
- [x] Discovery, capture, normalization, validation, review, preview, publication, and monitoring are separated.
- [x] Automation cannot publish without human review.
- [x] Conflicting, stale, targeted, grandfathered, corrected, and retired terms have defined behavior.
- [x] Immutable versioning preserves historical user periods.
- [x] A small supported-card launch gate prevents false breadth.
- [x] The workflow prohibits personal data, authenticated scraping, source-page archives, and secret/provider payload storage.
- [x] Repository authoring, later admin tooling, freshness targets, tests, and rollback behavior are defined.
