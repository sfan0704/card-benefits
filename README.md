# Card Benefits

A privacy-first credit card benefits and lifecycle tracker.

The product helps people who manage multiple rewards cards understand what each card offers, what remains unused, what expires next, and whether a card is worth keeping before its annual fee renews.

## Product boundary

Card Benefits is not a budgeting or transaction-tracking application. It will not store full card numbers, security codes, issuer credentials, or transaction history.

The private beta uses manual card entry and a versioned catalog while users track benefit usage manually. Issuer and open-banking discovery remains disabled until a metadata-only provider passes the privacy and deletion gates.

## MVP capabilities

- Private user accounts with strict data isolation
- Manual card entry with exact reviewed-product confirmation
- Canonical card and benefit catalog
- Monthly, quarterly, annual, and cardmember-year benefit periods
- Manual benefit usage and enrollment tracking
- Sign-up bonus and annual-fee lifecycle tracking
- Owner-scoped Use Soon dashboard and configurable in-app reminders
- Annual keep, downgrade, or close review

## Project resources

- [Product brief](docs/product-brief.md)
- [Data boundaries](docs/data-boundaries.md)
- [Privacy, security, and retention contract](docs/privacy-security-contract.md)
- [Integration research](docs/integration-research.md)
- [CAR-6 connected-card feasibility spike](docs/spikes/CAR-6-connected-card-discovery.md)
- [CAR-20 Akoya validation and no-go decision](docs/spikes/CAR-20-akoya-sandbox-validation.md)
- [CAR-21 Plaid validation and no-go decision](docs/spikes/CAR-21-plaid-trial-validation.md)
- [CAR-22 MX validation and no-go decision](docs/spikes/CAR-22-mx-transaction-free-validation.md)
- [CAR-23 benefit-utilization automation spike](docs/spikes/CAR-23-benefit-utilization-automation.md)
- [Reviewed catalog publication runbook](docs/runbooks/catalog-publication.md)
- [MVP go/no-go review](docs/mvp-go-no-go-review.md)
- [Private-beta participant guide](docs/private-beta-participant-guide.md)
- [Private-beta operations runbook](docs/runbooks/private-beta-operations.md)
- [Linear MVP project](https://linear.app/card-benefits/project/mvp-178adfc597d5)

## Status

The manual-first private MVP and its operating materials are ready for up to five invited participants. Adding each invited Google account to the private OAuth tester allowlist is a just-in-time sign-in step, not an outstanding product decision. Paid upgrades, a formal support system, and separate participant acknowledgements are not required for this cohort. Authentication, tenant isolation, manual card entry, reviewed catalog matching, benefit and welcome-offer tracking, annual-fee review evidence, safe tracker-only lifecycle outcomes, the owner-scoped Use Soon queue, catalog-only Best Card guidance, in-app reminders, export, and operator-assisted deletion are implemented. Best Card currently covers only reviewed American Express Platinum 5X flight and prepaid Amex Travel hotel rules, uses comparison inputs only for the current page, and fails closed when evidence is incomplete. Provider-assisted discovery remains disabled until its evidence gates pass.
