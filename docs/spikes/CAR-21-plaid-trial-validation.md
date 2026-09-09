# CAR-21: Plaid credit-card discovery validation

- Status: complete — no-go at the pre-credential data-contract gate
- Validation date: 2026-09-08
- Linear issue: [CAR-21](https://linear.app/card-benefits/issue/CAR-21/run-plaid-credit-card-discovery-trial-validation)
- Parent research: [CAR-6](CAR-6-connected-card-discovery.md)

## Decision

Do not create a Plaid integration or run a live-data Trial for Card Benefits under the current privacy contract.

Plaid does not offer a credit-card identity-only Link configuration. A new Link flow requires at least one product, and credit-card-compatible paths use products such as Liabilities or Transactions. Regardless of which product is initialized, Plaid's account object includes a `balances` object and a `mask`. Plaid also documents that Balance is automatically initialized when any other product is initialized.

Card Benefits prohibits receiving balances, amounts owed, credit limits, transactions, or masked card digits at its application trust boundary. Receiving those fields through `/accounts/get` and discarding them in an adapter is not approved. We therefore stopped before creating credentials, linking an Item, retrieving a payload, or connecting a real card.

## Evidence

| Question | Official evidence | Finding |
| --- | --- | --- |
| Can Link initialize without a product? | [Link API reference](https://plaid.com/docs/api/link/) | No for a new Item. At least one product is required outside update mode. |
| Is Balance avoidable during product initialization? | [Link API reference](https://plaid.com/docs/api/link/) | No. Plaid says `balance` is not an initialization value because Balance is automatically initialized when any other product is initialized. |
| What does the common account object return? | [Accounts API reference](https://plaid.com/docs/api/accounts/) | `balances` includes cached `available`, `current`, and `limit` values where supplied; `mask` contains the last two to four account characters. |
| Can Auth provide a narrow credit-card path? | [Link troubleshooting](https://plaid.com/docs/link/troubleshooting/) | No. Credit-card accounts do not support Auth and are omitted when Auth is required. |
| Can Liabilities identify credit cards without transactions? | [Liabilities overview](https://plaid.com/docs/liabilities/) | It supports credit cards without detailed transaction history, but intentionally retrieves debt data including balances, next payments, rates, and limits. |
| Can Transactions identify credit cards? | [Product initialization guide](https://plaid.com/docs/link/initializing-products/) | Yes, but it initializes transaction retrieval and is explicitly outside the product boundary. |
| Is a real-data trial available? | [Plaid billing](https://plaid.com/docs/account/billing/) | New eligible US/Canada teams can use up to 10 real Production Items on a free Trial. That does not cure the response-contract failure. |
| What is paid pricing? | [Plaid billing](https://plaid.com/docs/account/billing/) | Exact prices are not public in the docs. They appear during the Production application or through sales; Liabilities is a per-Item monthly subscription while the Item remains active. |

## Narrowest evaluated configurations

| Configuration | Credit cards available? | Data necessarily received | Result |
| --- | --- | --- | --- |
| `products: ["auth"]` | No | Depository account data | Not functional for this use case |
| `products: ["liabilities"]` | Yes where supported | Common account mask and cached balances, plus credit-card debt details | **No-go** |
| `products: ["transactions"]` | Yes where supported | Common account mask and balances plus transaction history | **No-go** |
| Any product followed only by `/accounts/get` | Depends on initialized product | Common account mask and balances are still returned | **No-go** |
| Empty `products` for new Link Item | No | Rejected by the documented API contract | Not a configuration |

Account subtype filtering can narrow selection to credit cards, but it does not project fields out of the returned account object. Optional or additional-consent product arrays change availability, consent, and billing timing; they do not create an identity-only product or remove account masks and balances.

## Why no Plaid payload or consent screenshot was captured

The original CAR-21 plan predated CAR-7's strict non-receipt decision. A sanitized fixture would prove only that Card Benefits can delete prohibited fields after receipt, which the contract rejects. A live Trial would also expose real financial account data and consume one of the Trial's limited Items without answering the already-settled compatibility question.

The official response schema and initialization contract are sufficient for the no-go. No Plaid Dashboard account, API key, Link session, access token, Item, webhook, or real account was created.

## Reconsideration gate

Reopen Plaid only if Plaid offers a supported configuration that:

1. links credit-card accounts without initializing Transactions, Liabilities, Balance, or another broader financial-data product;
2. omits `mask`, every balance field, credit limits, payment data, transactions, rewards, and other prohibited data before the response reaches Card Benefits; and
3. provides written product, institution, consent, retention, deletion, and pricing terms consistent with that narrow configuration.

If such a product becomes available, use synthetic Sandbox data first, then a separately approved Trial plan. Do not connect real Amex, Chase, or Citi accounts until the complete response contract passes CAR-7.

## Product consequence

- Manual card entry remains the MVP path.
- No Plaid SDK, script, secret, schema, Link UI, webhook, or persistence is added.
- Amex, Chase, and Citi live coverage is not tested because every currently documented credit-card path fails before the institution-coverage gate.
- This result does not authorize MX; CAR-22 must pass the same pre-receipt test independently.

