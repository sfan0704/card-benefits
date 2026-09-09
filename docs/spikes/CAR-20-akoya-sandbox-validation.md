# CAR-20: Akoya Account Information validation

- Status: complete — no-go at the pre-credential data-contract gate
- Validation date: 2026-09-08
- Linear issue: [CAR-20](https://linear.app/card-benefits/issue/CAR-20/run-akoya-account-information-sandbox-and-issuer-coverage-validation)
- Parent research: [CAR-6](CAR-6-connected-card-discovery.md)

## Decision

Do not create an Akoya sandbox application or call the Account Information endpoint under the current Card Benefits privacy contract.

Akoya remains technically interesting, but its published v3 Account Information contract explicitly includes a masked account number in the response. Card Benefits prohibits receiving a PAN, masked suffix, or last four digits at its application trust boundary. The endpoint documents controls for standardized response values and selected account IDs, but no response-field projection or option that suppresses `accountNumberDisplay`.

This is a preflight no-go, not a failed integration. We intentionally stopped before creating credentials, receiving a token, consenting a test user, or retrieving a payload because the published response contract already fails the non-receipt gate.

## Evidence

| Question | Official evidence | Finding |
| --- | --- | --- |
| Is Account Information a standalone product? | [Account Information v3 reference](https://docs.akoya.com/reference/account-information-akoya-v3-0-0) | Yes. It uses `GET /accounts-info/v3/{providerId}` and does not require a Balances or Transactions call. |
| Does its contract include masked account data? | [Account Information v3 reference](https://docs.akoya.com/reference/account-information-akoya-v3-0-0) | Yes. Akoya describes the endpoint as including a masked account number and lists `accountNumberDisplay` in account response shapes. |
| Can the caller suppress that field? | [Account Information v3 reference](https://docs.akoya.com/reference/account-information-akoya-v3-0-0) | Not in the published API. The documented query parameters are `mode` and `accountIds`; neither projects response fields. |
| Are balances and transactions separate? | [Balances guide](https://docs.akoya.com/reference/balances) and the Account Information reference | Yes. The Balances product adds current balance, payments, credit limits, rewards, and other financial fields. No Balances or Transactions call is needed to reach the Account Information no-go. |
| Can public sandbox prove issuer coverage? | [Sandbox overview](https://docs.akoya.com/guides/sandbox-overview) | No. The public sandbox exposes only the synthetic Mikomo provider. Provider details and representative provider test users require Data Recipient Hub access. |
| Can provider support be queried? | [Apps Management API guide](https://docs.akoya.com/reference/management-api) | Yes, after Hub access and service credentials. The API can list providers valid for purchased products and application subscriptions. |
| Is exact provider field coverage public? | [Data Providers guide](https://docs.akoya.com/akoya/guides/hub-manual-data-providers) | No. Provider data inventory and the downloadable data dictionary are Hub features, and the complete data dictionary is described as available once an app is in production. |
| What is required for production? | [Production access guide](https://docs.akoya.com/guides/guide-for-production-access) | Sandbox integration, onboarding questionnaire, security and risk review, and a legal agreement. |
| What does it cost? | [Akoya pricing](https://akoya.com/pricing) | Sandbox is free. Standard covers fewer than 10,000 monthly connections, but no dollar rate is published; setup or implementation fees may apply. |

## Contract comparison

| Published Akoya field or behavior | Card Benefits treatment | Result |
| --- | --- | --- |
| `accountId` | Conditionally allowed opaque account reference | Potentially compatible |
| `accountType` | Required to retain only credit-card observations | Compatible |
| `productName` | Conditionally allowed mapping evidence | Potentially compatible; quality remains unmeasured |
| `status` | Conditionally allowed connection/card state | Potentially compatible |
| `accountNumberDisplay` | Receipt prohibited, even transiently | **Blocking incompatibility** |
| `currency`, `balanceType`, interest and last-activity fields in response shapes | Not needed for discovery; several overlap prohibited financial activity | Incompatible unless omitted before the application boundary |
| Raw provider payload | May reach Card Benefits only when its response contract excludes all prohibited fields | Current public contract fails |

## Why no sandbox fixture was captured

CAR-20 originally called for a sanitized sandbox payload fixture. That is superseded by the stricter CAR-7 decision: receiving prohibited data and then sanitizing it is not allowed. Akoya's sandbox also requires a Hub app, credentials, an authorization flow, and an ID token, while exposing only Mikomo rather than live issuer connections.

A synthetic fixture that pretended `accountNumberDisplay` was absent would not prove that Akoya can omit it. A real fixture would require making a call whose published contract permits the prohibited field. Neither would establish compliance.

## Reconsideration gate

Reopen Akoya evaluation only if Akoya provides both:

1. written confirmation that the production and sandbox response can omit masked account numbers, balances, transactions, reward data, and all other prohibited fields before they reach Card Benefits; and
2. a technically enforceable provider-side projection, separately scoped endpoint, or Akoya-managed boundary demonstrating that omission.

If those conditions are met, the remaining hands-on plan is:

- create one sandbox app using a dedicated callback and server-side secret storage;
- subscribe only to Account Information;
- verify the complete standardized response contract before retrieving data;
- test only synthetic Mikomo users and immediately stop on an unexpected field;
- compare refresh, revocation, and reconnect identifiers;
- use Hub provider inventory to evaluate Amex, Chase, Citi, Capital One, Bank of America, Wells Fargo, and U.S. Bank;
- request an exact Standard-plan quote and document onboarding obligations; and
- keep all credentials, tokens, raw payloads, account identifiers, and financial data out of GitHub and Linear.

## Product consequence

- Manual card entry remains the MVP path.
- No Akoya secrets, schema, callback, connection UI, or persistence are added.
- This result does not authorize Plaid or MX. CAR-21 and CAR-22 must independently pass the same pre-receipt field gate.

