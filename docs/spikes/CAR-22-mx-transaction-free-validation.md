# CAR-22: MX transaction-free aggregation and Rewards validation

- Status: complete — no-go at the pre-credential data-contract gate
- Validation date: 2026-09-08
- Linear issue: [CAR-22](https://linear.app/card-benefits/issue/CAR-22/run-mx-transaction-free-aggregation-and-rewards-validation)
- Parent research: [CAR-6](CAR-6-connected-card-discovery.md)

## Decision

Do not create an MX integration or request production access under the current Card Benefits privacy contract.

MX can suppress transaction aggregation in some flows, but that does not create an identity-only credit-card response. The current Platform API 2026 account resource includes `account_number_display`, described as a masked or partial account number. The published endpoint has no response-field projection. The older account contract also includes balances, credit availability, limits, payments, and other debt data.

MX Rewards offers the strongest exact-card signal evaluated: a connected credit-card account may include `credit_card_product_guid`. However, Rewards must be separately enabled and its official workflow gathers account and transaction data, returns reward balances, and extends the account response with reward fields. That is outside both the strict non-receipt boundary and the product's non-budgeting scope.

This is a preflight no-go, not a failed integration. We intentionally stopped before requesting credentials, creating an MX user or member, opening Connect, or retrieving a payload because every documented path that could identify a connected credit card includes at least one prohibited field before the application boundary.

## Evidence

| Question | Official evidence | Finding |
| --- | --- | --- |
| Can the current account endpoint identify a credit-card account? | [Platform API 2026: Read account](https://docs.mx.com/api-reference/platform-api-2026/reference/read-account) | Yes. It returns type, subtype, name, nickname, account/member identifiers, and institution context; `CREDIT_CARD` is a documented type. |
| Does the narrow current response include masked account data? | [Platform API 2026: Read account](https://docs.mx.com/api-reference/platform-api-2026/reference/read-account) | Yes. `account_number_display` is part of the response and is described as a masked or partial account number. |
| Can the caller suppress that field? | [Platform API 2026: Read account](https://docs.mx.com/api-reference/platform-api-2026/reference/read-account) | No response-field selection or omission control is documented. The endpoint accepts only the version header and user/account path identifiers. |
| Can transaction aggregation be disabled? | [Connect Widget configuration](https://docs.mx.com/other/legacy-connectivity-guides/configure-your-connect-widget) | `include_transactions=false` is documented, and background aggregation can be disabled. MX also warns that this flag does not affect future foreground or background aggregations. It does not remove account fields. |
| Does the older account contract include broader financial data? | [Accounts overview](https://docs.mx.com/api-reference/platform-api/v20111101/reference/accounts) | Yes. It documents account numbers, balances, available credit, credit limits, statement balances, payments, and other debt fields. Standard account endpoints always return masked numbers. |
| Is exact product mapping available? | [Fetch Rewards with the API](https://docs.mx.com/api-reference/rewards/overview/fetching-rewards/fetch-rewards-api) | Potentially. A rewards-enabled credit-card account can return `credit_card_product_guid`, which resolves to a product with name, annual fee, and reward characteristics. |
| Is that exact mapping transaction-free? | [Fetch Rewards with the API](https://docs.mx.com/api-reference/rewards/overview/fetching-rewards/fetch-rewards-api) | No documented path proves this. The guide starts an aggregation, describes fetching up to 90 days of account and transaction data, returns reward balances, and requires MX to enable Rewards. |
| What does development access cost? | [MX developer sign-up](https://dashboard.mx.com/sign_up) | MX advertises a free developer environment for up to 100 users at selected institutions. That does not establish representative issuer coverage or production rights. |
| What does production cost? | [Request API keys](https://www.mx.com/api-access/) | Public pages route production access through MX sales and do not publish usable dollar pricing. |

## Narrowest evaluated paths

| Path | Useful card signal | Prohibited data in the published contract | Result |
| --- | --- | --- | --- |
| Platform API 2026 account read | Type, name, nickname, opaque GUIDs | `account_number_display` | **No-go** |
| Aggregation with `include_transactions=false` and background aggregation disabled | Account identity without the initial transaction fetch | Masked account field remains; older/current product versions may also expose financial fields | **No-go** |
| Account verification | Account and routing-number verification | Payment account identifiers; not an exact credit-card discovery product | Not suitable |
| Rewards | `credit_card_product_guid` and product metadata | Account number, balances, reward balances/levels, and transaction collection in the documented workflow | **No-go** |

Transaction suppression is valuable but insufficient. Card Benefits cannot receive a masked number and then discard it, and it cannot enable Rewards merely to obtain a product GUID when the product contract gathers broader financial activity.

## Why no MX payload or issuer matrix was captured

CAR-22 originally called for hands-on development access, representative institution queries, and sanitized payloads. CAR-7 subsequently made receipt—not merely retention—of masked account numbers, balances, transactions, and issuer credentials prohibited.

The official schemas already establish that the narrowest useful account response contains a prohibited field. A sanitized fixture would prove only that Card Benefits can delete it after receipt. Connecting Amex, Chase, Citi, or another institution would expose data without changing that conclusion, so no MX account, API key, user, member, consent flow, or real issuer connection was created.

## Reconsideration gate

Reopen MX only if MX provides all of the following:

1. a supported credit-card identity or product-mapping configuration that does not initialize Transactions or Rewards activity;
2. a technically enforced response projection that omits account numbers and masks, balances, limits, payments, reward balances, transactions, identity/contact data, and arbitrary extra fields before they reach Card Benefits;
3. written confirmation that the projection applies to the intended Amex, Chase, Citi, and other issuer connections; and
4. production onboarding, retention, deletion, consent, and exact pricing terms compatible with the private MVP.

Only then should a synthetic development test measure institution coverage, product-name quality, GUID stability, reconnect behavior, revocation, and deletion.

## Product consequence

- Manual card entry remains the only approved MVP path.
- No MX SDK, secret, schema, Connect UI, webhook, user/member record, or persistence is added.
- Akoya, Plaid, and MX have now all failed the strict pre-receipt gate under their current public contracts.
- Connected-card automation remains a future reconsideration item, not an MVP dependency.
