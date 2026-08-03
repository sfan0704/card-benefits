# Connected-card discovery research

## Objective

Identify which credit cards a user holds through consent-based issuer connections while avoiding transaction ingestion and payment-card credentials.

## Current findings

### Akoya

Akoya's standalone Account Information product is the closest fit discovered so far. Its documented response can include a persistent account identifier, display number, product name, account type, status, line of business, and provider-specific attributes without requiring its Balances or Transactions products.

### Plaid

Plaid can return account type, subtype, name, official name, mask, and an opaque account identifier. However, Link requires initialization with a supported product; there is no dedicated account-identification-only product. Account responses also contain balance fields even when the application discards them.

### MX

MX exposes account metadata and a rewards product that can associate a connected account with a credit-card product. The documented rewards workflow is connected to broader account aggregation and includes beta response behavior, so its data-minimization characteristics need validation.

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

Do not select the application architecture around a provider until the spike demonstrates that at least Amex, Chase, and Citi cards can be discovered and mapped with acceptable reliability. Always preserve manual card entry as a fallback.

## Primary references

- Akoya Account Information: https://docs.akoya.com/reference/account-info
- Plaid Accounts: https://plaid.com/docs/api/accounts/
- Plaid Link products: https://plaid.com/docs/api/link/
- Plaid OAuth: https://plaid.com/docs/link/oauth/
- MX Rewards: https://docs.mx.com/api-reference/rewards/overview/fetching-rewards/fetch-rewards-api/
- Amex Open Banking: https://www.americanexpress.com/en-us/company/open-banking/
- Chase Developer: https://developer.chase.com/
- Citi Developer: https://developer.citi.com/
