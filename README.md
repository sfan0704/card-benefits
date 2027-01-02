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

- [Canonical technical target state and change history](docs/target-state.md)
- [Worker onboarding and access](docs/worker-onboarding.md)
- [Operational runbooks](docs/runbooks/README.md)
- [Infrastructure and access reference](docs/reference/infrastructure-inventory.md)

- [Product brief](docs/product-brief.md)
- [Data boundaries](docs/data-boundaries.md)
- [Privacy, security, and retention contract](docs/privacy-security-contract.md)
- [Integration research](docs/integration-research.md)
- [CAR-6 connected-card feasibility spike](docs/spikes/CAR-6-connected-card-discovery.md)
- [CAR-20 Akoya validation and no-go decision](docs/spikes/CAR-20-akoya-sandbox-validation.md)
- [CAR-21 Plaid validation and no-go decision](docs/spikes/CAR-21-plaid-trial-validation.md)
- [CAR-22 MX validation and no-go decision](docs/spikes/CAR-22-mx-transaction-free-validation.md)
- [CAR-23 benefit-utilization automation spike](docs/spikes/CAR-23-benefit-utilization-automation.md)
- [Historical MVP go/no-go review](docs/mvp-go-no-go-review.md)
- [Private-beta participant guide](docs/private-beta-participant-guide.md)
- [Linear MVP project](https://linear.app/card-benefits/project/mvp-178adfc597d5)

## Status

The repository implements the manual-first private MVP, including owner-scoped portfolio and benefit tracking, Use Soon, in-app reminders, export and operator-assisted deletion. Best Card covers previously reviewed American Express Platinum 5X flight and prepaid Amex Travel hotel rules and withholds guidance when evidence is stale or incomplete. The historical beta plan capped participation at five invitations. Hosted sign-in, database and recovery readiness remain open in [CAR-146](https://linear.app/shihhao-fan/issue/CAR-146). Prepared production release and weekly maintenance workflows remain disabled pending a separate [CAR-153](https://linear.app/shihhao-fan/issue/CAR-153) cutover decision. The rewards tools run in process on fictional data. Hosted agent connections, financial providers and external reminder delivery remain gated.
