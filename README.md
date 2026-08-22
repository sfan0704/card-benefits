# Card Benefits

A privacy-first credit card benefits and lifecycle tracker.

The product helps people who manage multiple rewards cards understand what each card offers, what remains unused, what expires next, and whether a card is worth keeping before its annual fee renews.

## Product boundary

Card Benefits is not a budgeting or transaction-tracking application. It will not store full card numbers, security codes, issuer credentials, or transaction history.

Issuer and open-banking connections are used to identify which cards a user holds. The application maintains a versioned catalog of card products and benefits, while users track benefit usage manually.

## MVP capabilities

- Private user accounts with strict data isolation
- Connected-card discovery across major issuers
- Canonical card and benefit catalog
- Monthly, quarterly, annual, and cardmember-year benefit periods
- Manual benefit usage and enrollment tracking
- Sign-up bonus and annual-fee lifecycle tracking
- Owner-scoped Use Soon dashboard and configurable in-app reminders
- Annual keep, downgrade, or close review

## Project resources

- [Product brief](docs/product-brief.md)
- [Data boundaries](docs/data-boundaries.md)
- [Integration research](docs/integration-research.md)
- [Reviewed catalog publication runbook](docs/runbooks/catalog-publication.md)
- [MVP go/no-go review](docs/mvp-go-no-go-review.md)
- [Linear MVP project](https://linear.app/card-benefits/project/mvp-178adfc597d5)

## Status

The manual-first private MVP is in final validation. Authentication, tenant isolation, manual card entry, reviewed catalog matching, benefit and welcome-offer tracking, annual-fee review evidence, safe tracker-only lifecycle outcomes, the owner-scoped Use Soon queue, in-app reminders, export, and operator-assisted deletion are implemented. Provider-assisted discovery and hosted Best Card recommendations remain disabled until their evidence gates pass.
