# Connected-card discovery research

## Objective

Identify which credit cards a user holds through consent-based issuer connections while avoiding transaction ingestion and payment-card credentials.

## Current findings

The detailed public-document spike is recorded in [CAR-6: privacy-minimal connected-card discovery](spikes/CAR-6-connected-card-discovery.md).

The current decision is provisional: evaluate whether Akoya Account Information can be contractually and technically configured to omit every prohibited field, preserve manual card entry, and do not select a production connector until hands-on issuer tests and pricing are complete.

### Akoya

Akoya's standalone Account Information product is the closest fit discovered so far. Its documented response can include a persistent account identifier, display number, marketed product name, account type, status, line of business, and provider-specific attributes without requiring its Balances or Transactions products. Because the MVP contract prohibits even transient receipt of a display number or masked suffix, Akoya remains disqualified unless provider validation proves that field can be omitted before the application trust boundary.

### Plaid

Plaid can return account type, subtype, name, official name, mask, and an opaque account identifier. However, Link requires initialization with a supported product; there is no dedicated account-identification-only product. Account responses also contain balance fields even when the application discards them, and credit-card-compatible product choices collect broader data than this MVP needs.

### MX

MX exposes account metadata and a beta rewards product that can associate a connected account with a credit-card product. Transaction aggregation can be disabled for some connection flows, but the documented rewards workflow gathers broader account and transaction data, so its data-minimization characteristics require validation.

### Direct issuer APIs

Major issuers expose selected APIs, but access is partnership-driven and inconsistent. Published account-sharing APIs generally focus on account, balance, transaction, payment, or rewards-redemption use cases rather than a normalized inventory of card benefits and per-user usage.

## Information not expected from a standard connection

- Complete and versioned card-benefit definitions
- Annual-fee and earning-rate terms
- Benefit enrollment or redemption state
- Personalized merchant offers
- Welcome-offer terms and progress
- Reliable opening or anniversary date
- Product-change and downgrade history

These fields require the application's own catalog, manual user confirmation, or a future issuer-specific integration.

## Benefit-utilization automation

The separate [CAR-23 automatic benefit-utilization spike](spikes/CAR-23-benefit-utilization-automation.md) evaluates whether a future opt-in feature could aggregate issuer-style `used / remaining` benefit progress.

The public-document decision is:

- Akoya, Plaid, and MX do not document a normalized per-benefit utilization feed.
- Akoya and MX expose selected rewards-balance fields, which are not the same as merchant-credit or airline-fee benefit progress.
- Plaid, Akoya, and MX transaction products can provide evidence for benefit-specific inference, but doing so requires transaction receipt and an application-owned rules engine.
- MX Rewards explicitly gathers account and transaction information.
- No reviewed Amex, Chase, or Citi public catalog exposes cardholder benefit enrollment, earned, remaining, statement-credit, and reversal state as one customer-authorized API.
- Manual usage remains the MVP source of truth; any automation must be separately opt-in and label values as user-reported, issuer-reported, or transaction-inferred.

## Feasibility spike

Evaluate Akoya, Plaid, and MX against representative Amex, Chase, Citi, Capital One, Bank of America, Wells Fargo, and U.S. Bank accounts.

Measure:

- Supported issuers and credit-card account coverage
- Accuracy of marketed product names
- Stability of opaque account identifiers after reconnection
- Availability of open/closed status
- Consent duration and reconnection behavior
- Fields received even when not requested
- Ability to exclude transactions and balances contractually and technically
- Production access requirements and pricing
- Webhook support for new, changed, and disconnected accounts

## Decision gate

Do not select the application architecture around a provider until the hands-on phase demonstrates that at least Amex, Chase, and Citi cards can be discovered and mapped with acceptable reliability. Always preserve manual card entry as a fallback.

## Primary references

- Akoya Account Information: https://docs.akoya.com/reference/account-info
- Plaid Accounts: https://plaid.com/docs/api/accounts/
- Plaid Link products: https://plaid.com/docs/api/link/
- Plaid OAuth: https://plaid.com/docs/link/oauth/
- MX Rewards: https://docs.mx.com/api-reference/rewards/overview/fetching-rewards/fetch-rewards-api/
- Amex Open Banking: https://www.americanexpress.com/en-us/company/open-banking/
- Chase Developer: https://developer.chase.com/
- Citi Developer: https://developer.citi.com/
