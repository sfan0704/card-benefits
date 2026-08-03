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
- Use Soon dashboard and reminders
- Annual keep, downgrade, or close review

## Project resources

- [Product brief](docs/product-brief.md)
- [Data boundaries](docs/data-boundaries.md)
- [Privacy, security, and retention contract](docs/privacy-security-contract.md)
- [Integration research](docs/integration-research.md)
- [CAR-6 connected-card feasibility spike](docs/spikes/CAR-6-connected-card-discovery.md)
- [CAR-23 benefit-utilization automation spike](docs/spikes/CAR-23-benefit-utilization-automation.md)
- [Linear MVP project](https://linear.app/card-benefits/project/mvp-178adfc597d5)

## Status

Connected-card discovery feasibility is in progress. Akoya Account Information is the provisional first candidate; issuer testing and commercial validation remain open. Manual benefit usage remains the MVP default while automatic benefit-utilization data is evaluated separately.
