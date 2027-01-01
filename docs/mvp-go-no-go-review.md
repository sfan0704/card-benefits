# MVP go/no-go review

- Review date: 2026-09-08 (updated for CAR-25)
- Scope: constrained, manual-first private beta
- Decision: **conditional go for the manual private beta; no-go for connected discovery**
- Production data used during verification: none created, edited, or deleted

This review records the original private-beta decision and evidence. Check the [canonical target state](target-state.md) and [CAR-146](https://linear.app/shihhao-fan/issue/CAR-146) for current hosted readiness before invitations or reuse.

## Product cut line

The releasable product is a private, transaction-free card-benefit and lifecycle tracker. A user can sign in, manually add a card, confirm a supported catalog product, see reviewed benefit periods, report cumulative benefit and welcome-offer progress, use the Use Soon queue, configure in-app reminders, record annual review evidence, preserve tracker-only lifecycle outcomes, export their data, and request account deletion.

The following are deliberately unavailable:

- provider-assisted card discovery, refresh, reconnect, and disconnect;
- email, SMS, push, and background external reminder delivery;
- transactions, merchants, balances, statements, payments, budgets, household sharing, and issuer actions.

The private beta must be described as manual-first and catalog-limited. The reviewed catalog currently supports the U.S. consumer American Express Platinum product; unsupported cards can be inventoried manually but do not receive invented catalog benefits.

## Acceptance evidence

| Criterion | Result | Evidence |
| --- | --- | --- |
| Two isolated users complete the core journey | Pass | `zzzzzzzz_mvp_end_to_end_test.sql` creates two synthetic owners; user A completes manual card mapping, benefit usage, welcome-offer progress, annual review, Use Soon, reminders, export, and deletion while user B remains intact. |
| Cross-tenant cards, benefits, lifecycle, reminders, and exports fail closed | Pass | Integrated two-user test plus every feature-specific database isolation suite. Direct IDs and mutations are exercised, not only list filtering. |
| Prohibited payment, purchase, balance, and budget data is absent | Pass | The integrated database test rejects prohibited application/catalog column names. Adapter and UI-boundary tests reject prohibited inputs. Source inspection found no application logging calls. |
| Manual discovery fallback works without a provider | Pass | Hosted manual card creation and exact reviewed-product confirmation are deployed. The integrated journey verifies six generated reviewed periods and zero provider/external-account rows. |
| Provider disconnect outcome | Not applicable to this cut | Connection UI is disabled and no provider is approved. The future data contract requires revocation and identifier deletion while preserving manual history; connected discovery remains no-go until that workflow is implemented and tested. |
| Export and deletion have documented outcomes | Pass after migration `20260822000700` | Export schema 6 includes all owner-maintained lifecycle/reminder history without owner IDs. Deletion is idempotently requested, operator-only, tombstones the identity, deletes every owner-scoped application/private row, preserves the other tenant, and rejects stale reprovisioning. |
| Append-only history and deletion both work | Pass after migration `20260822000700` | CAR-18 found that unconditional append-only delete triggers blocked a real account cascade. The fix permits only the owner-scoped cascade running inside the operator-only deletion function; direct root deletion remains blocked. |
| Core question: available benefits | Pass for supported mapped products | Card detail lists current reviewed periods with enrollment, allowance, manual used/remaining state, and redemption instructions. Unknown remains distinct from unused. |
| Core question: what expires soon | Pass | Owner-scoped Use Soon and in-app reminders prioritize stored benefit, welcome-offer, and annual-review dates without transactions. |
| Core question: welcome-offer progress | Pass, manual cumulative only | Terms, cumulative total, remaining amount, deadline, correction, completion/cancellation, and export history are tested. No purchase is stored. |
| Core question: annual-fee review | Pass as decision support | Catalog fee evidence, recurring vs first-year/one-time values, four explicit safety checks, retention evidence, and tracker-only closure/downgrade outcomes are tested. The app never recommends or initiates an issuer action. |
| Core question: Best Card | Pass for the reviewed catalog subset | CAR-25 adds owner-scoped current-card evidence and reviewed American Express Platinum 5X flight and prepaid Amex Travel hotel rules. Valuation and cap status are one-page inputs, no purchase detail is collected, and missing or stale evidence withholds the recommendation. |
| Reminder delivery | Pass for in-app only | Owner-derived sync, timezone/lead controls, mute, snooze, occurrence dismissal, bounded failure, idempotent retry, RLS, service isolation, export, and explicit external-channel boundary are tested. |
| Authentication/session/deletion exercise | Pass | The CAR-13 hosted two-user runbook records Google OAuth, concurrent sessions, RLS, export, deletion, Auth-user revocation, stale-session rejection, and cleanup evidence. |

## End-to-end database journey

The CAR-18 disposable PostgreSQL test performs one continuous product journey rather than relying only on isolated unit tests:

1. Reject prohibited storage column names in the user, private, and catalog schemas.
2. Create two synthetic application users and identities.
3. Have user A add a manual Platinum card, set correctable dates, and confirm the reviewed product.
4. Generate six benefit periods and record one cumulative benefit total.
5. Create a welcome offer and record cumulative progress.
6. Record annual-review evidence, generate Use Soon/reminder state, and deliver eligible in-app occurrences.
7. Export schema 6 and confirm the complete owner history contains no internal owner ID.
8. Switch to user B and prove direct/list/export/mutation isolation across user A's card, benefit, welcome offer, and reminder.
9. Request user A deletion twice and prove idempotency.
10. Prove an ordinary privileged delete still cannot rewrite append-only lifecycle history.
11. Complete operator-only deletion, verify every `owner_user_id` table is clear for user A, and prove user B is untouched.
12. Prove user A's tombstoned identity cannot be reprovisioned by a stale authenticated claim.

## Responsive product acceptance

The local sample-only app was exercised in the in-app browser on all primary routes and a representative card detail. No forms were submitted.

| Viewport | Routes | Result |
| --- | --- | --- |
| Desktop, 1280 × 720 | Use Soon, My Cards, Best Card, Reminders, Settings, card detail | Pass. Every route rendered its expected H1, primary navigation remained visible, and document width equaled the 1280px viewport with no horizontal overflow. |
| Mobile, 390 × 844 | Use Soon, My Cards, Best Card, Reminders, Settings, card detail | Pass. Every iframe had a real 390px viewport, document/body width stayed at 390px, the desktop rail was hidden, the five-item mobile navigation rendered as a fixed grid at 10px from each side/bottom, and main content occupied exactly the viewport width. |

The temporary same-origin QA frame and local-only frame-header exception were removed after measurement. Production continues to send `X-Frame-Options: DENY`.

## Validation commands and deployment evidence

Required before merge:

- `npm run catalog:validate`
- `npm run typecheck`
- `npm test`
- `npm run test:database`
- `npm run build`
- `git diff --check`
- dependency audit and tracked-file secret-pattern scan

Current branch results:

- catalog validation: 1 approved production package and 1 isolated synthetic fixture passed;
- unit, privacy, adapter, and release-boundary tests: 233 passed across 42 suites;
- disposable PostgreSQL suite: passed, including 21 migration fingerprints, the continuous two-user journey, full-owner deletion, and logical restore drill;
- typecheck and optimized production build: passed;
- production dependency audit: 0 known vulnerabilities after updating transitive `nanoid` from 3.3.17 to 3.3.18 in the lockfile;
- secret-pattern scan: no GitHub, Supabase, payment-provider, JWT, or private-key shaped content found outside ignored dependencies/build output;
- diff integrity: passed.

The CAR-18 deletion correction is merged and production includes migration `20260822000700`. CAR-25 remains subject to the ordinary green-PR, production-deployment, migration-presence, and signed-in read-only smoke gates below.

## Residual risks and launch conditions

### Conditions for a manual private beta

- Keep migration `20260822000700` present and use the operator-assisted deletion runbook.
- Keep provider connection controls disabled and keep Best Card limited to reviewed, current catalog evidence.
- Tell testers that catalog-backed benefits currently cover only the reviewed supported cohort.
- Keep deletion operator-assisted and follow the exact Auth-user-first deletion runbook.
- Use no-cost individual MFA or passkeys wherever the current provider plan includes them. Do not upgrade solely for organization-wide enforcement during the five-person private beta; protect any provider without no-cost MFA using a unique password, provider security alerts, and active-session review.
- Use synthetic data for any deletion/recovery drill; never run the restore drill against production.

### Explicit no-go decisions

- **Connected discovery:** no-go until one provider passes CAR-6/CAR-7/CAR-20/21/22 and disconnect/revocation is executable.
- **Hosted Best Card recommendation:** go only for reviewed American Express Platinum 5X flight and prepaid Amex Travel hotel evidence, with owner-derived cards and ephemeral valuation/cap inputs. Unsupported categories and incomplete evidence remain no-go.
- **External reminders:** no-go until privacy, retention, region, cost, payload, reliability, and deletion reviews pass.
- **General/public launch:** no-go; this review covers a constrained private beta, not external penetration testing, legal certification, or public scale.

## Recommendation

Proceed with a small manual-first private beta. The CAR-18 deletion fix is deployed, and the operator accepted a lightweight MVP posture on August 25, 2026: paid upgrades, a formal support system, and separate participant acknowledgements are not launch gates. Adding an invited Google account to the private OAuth tester allowlist remains a just-in-time sign-in step. This cut is honest about its limited catalog and makes unsupported guidance unavailable rather than guessing. Describe Best Card only as catalog-only guidance for its reviewed categories, never as issuer-connected, purchase-aware, or guaranteed merchant coding.
