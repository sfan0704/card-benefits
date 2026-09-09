# CAR-6: privacy-minimal connected-card discovery

- Status: public-document phase complete; provider-access validation pending
- Research date: 2026-08-02
- Linear parent: [CAR-6](https://linear.app/card-benefits/issue/CAR-6/validate-privacy-minimal-connected-card-discovery)

> Research snapshot: Provider capabilities, coverage, access requirements, and pricing below reflect public documentation reviewed on the research date. Revalidate them before provider selection or implementation.

## Decision summary

Use **Akoya Account Information as the provisional first provider to validate**, not as an approved connector. It is the only evaluated product with a documented, standalone account-information endpoint that does not require a Balances or Transactions product call. Its schema can still include a display number, so the subsequent CAR-7 strict non-receipt decision disqualifies it unless hands-on and contractual validation proves prohibited fields can be omitted before the application trust boundary.

Do not make a final provider selection yet. Public documentation cannot prove issuer-by-issuer credit-card coverage, exact product-name quality, identifier behavior after a full reconnect, contract pricing, or production approval. Those tests are tracked in:

- [CAR-20: Akoya sandbox and issuer coverage](https://linear.app/card-benefits/issue/CAR-20/run-akoya-account-information-sandbox-and-issuer-coverage-validation)
- [CAR-21: Plaid trial validation](https://linear.app/card-benefits/issue/CAR-21/run-plaid-credit-card-discovery-trial-validation)
- [CAR-22: MX transaction-free aggregation and Rewards validation](https://linear.app/card-benefits/issue/CAR-22/run-mx-transaction-free-aggregation-and-rewards-validation)

[CAR-23: automatic benefit-utilization data feasibility](CAR-23-benefit-utilization-automation.md) separately evaluates whether a future opt-in feature could obtain or infer per-benefit used and remaining amounts. It does not expand CAR-6's transaction-free card-discovery scope.

Manual card entry remains a first-class path regardless of the final provider choice.

## 2026-09-08 validation update

[CAR-20](CAR-20-akoya-sandbox-validation.md) stopped Akoya before credentialed sandbox testing. Akoya's current official Account Information v3 contract explicitly includes a masked account number and documents no response-field suppression control. Under CAR-7's strict non-receipt boundary, Akoya is a no-go unless it can provide a contractual and technically enforceable way to omit prohibited fields before they reach Card Benefits.

Manual card entry therefore remains the only approved MVP path. [CAR-21](CAR-21-plaid-trial-validation.md) also stopped Plaid before credentialed testing because every documented credit-card path returns masked digits and balances, and either Liabilities or Transactions supplies broader financial data. MX remains unapproved pending its independent CAR-22 preflight gate.

## Product constraints

The connector must help identify a user's credit cards without turning Card Benefits into a financial-data or budgeting product.

Non-negotiable constraints:

- Never request, receive, or retain PAN, masked digits, CVV, PIN, expiration date, or issuer login credentials.
- Do not initialize, retrieve, persist, or analyze transaction history.
- Do not persist balances, credit limits, amounts due, statement data, or rewards balances.
- Persist only the minimum opaque connector references and product-identification metadata needed to maintain a user's portfolio.
- Treat all raw provider payloads as transient and prohibit them from application logs, analytics, support tooling, and error reports.
- Support explicit disconnect, token revocation, deletion, reauthentication, and manual-card fallback.

CAR-7 subsequently resolved the policy distinction in favor of strict non-receipt. A configuration is disqualified if it sends balances, masked digits, or other prohibited fields to Card Benefits, even when the application would immediately discard them. Provider validation therefore must prove omission at the provider or an infrastructure boundary outside the application.

## Comparison

| Criterion | Akoya Account Information | Plaid | MX Platform API / Rewards |
| --- | --- | --- | --- |
| Metadata-only connection product | Yes. Account Information is documented as a standalone product and endpoint. | No. Link requires at least one supported product; there is no account-identification-only product. | Partially. Aggregation can suppress transactions, but the exact fields returned still require validation. |
| Credit-card identity fields | Opaque account ID, account type, display number, description, nickname, marketed product name, status, and line of business are documented. | Account ID, mask, name, official name, type, and subtype are documented. | Account/member GUIDs, display number, type/subtype, name, nickname, and institution/member metadata are documented in the current account response. |
| Balances received | Not required when only `/accounts-info` is called, although the schema can include other fields that must be discarded. | `/accounts/get` always includes a balances object with cached balance values or nulls. | Older and product-specific account schemas contain extensive balance and credit fields; current-version behavior must be captured. |
| Transactions received | No separate Transactions call is required. | A credit-compatible Link product is still required. Transactions is the broadest documented option and pre-fetches transaction data, so it is not acceptable for this MVP. | `include_transactions=false` is documented, but Rewards examples and reward mode include account and transaction data. |
| Exact product mapping | `productName` is explicitly described as the marketed product name, making this the strongest public fit. | `official_name` may help, but product-name accuracy is not guaranteed and institution coverage varies by initialized product. | `credit_card_product_guid` could be highly useful, but the Rewards path is beta and carries substantial additional data. |
| Identifier stability | `accountId` is described as a long-term persistent identity owned by the institution. Reconnect behavior still needs testing. | `account_id` can change when Plaid cannot reconcile the account or after an Item is removed and recreated. | GUIDs are defined by MX, but public docs do not establish stability across deletion and reconnection. |
| Closed accounts | Account status includes open, closed, pending, delinquent, and paid states. Provider behavior must be tested. | Only active accounts are returned; disappearance can indicate closure. | Older schemas include `is_closed`; current production behavior requires validation. |
| Consent and reconnect | OAuth/OIDC tokens; refresh-token expiration is provider-specific. Consent-update and consent-revocation webhooks are documented. | OAuth/update mode, `consent_expiration_time`, pending-disconnect events, and Item removal are documented. Several major institutions require periodic consent refresh. | Connect supports OAuth and credential-based institutions. Connection-status webhooks exist; consent behavior depends on product and connection method. |
| Production access and price | Free self-service sandbox. Standard is positioned below 10,000 monthly connections; no public dollar amount and setup fees may apply. | Sandbox and trial options exist. Exact pricing is shown during production application or through sales, not in public API docs. | Development access and product enablement are required. Public pages direct prospects to sales; no usable public price list was found. |
| Provisional disposition | **First validation candidate; not approved while display-number receipt remains possible** | **Disqualified unless prohibited fields can be omitted before the application boundary** | **Exploratory; disqualified unless prohibited fields can be omitted before the application boundary** |

## Provider findings

### Akoya

Akoya is the closest semantic match to the product.

The v3 Account Information endpoint is separate from Balances and Transactions. Its response schema includes:

- `accountId`, described as a long-term persistent identity rather than an account number
- `accountType`
- `accountNumberDisplay`
- `description` and `nickname`
- `productName`, described as the marketed product name
- `status`
- `lineOfBusiness`

The endpoint may also return fields that Card Benefits does not need, including a display number, interest, transfer-eligibility, and last-activity fields. An adapter allowlist is still required for permitted fields, but it cannot cure receipt of a prohibited field. Akoya can proceed only if validation proves prohibited fields are omitted before the application trust boundary.

Akoya uses provider-hosted consent with OAuth 2.0 and OpenID Connect. The app receives an ID token and refresh token, not the consumer's bank password. ID tokens are short-lived; refresh-token lifetime is controlled by the provider and can be perpetual, fixed, or rolling. A reconnect may be required after expiration or revocation.

Akoya documents webhooks for consent updates, consent revocation, and network maintenance. This is sufficient to model `healthy`, `reauthentication_required`, and `revoked` connection states without polling transaction data.

Remaining risks:

- Provider and product availability is exposed through the Data Recipient Hub and management APIs, not a complete public issuer matrix.
- `productName` quality and exact-card resolution must be measured using real representative cards.
- The account ID's documented long-term persistence does not by itself prove stability after full token revocation and reconsent.
- Pricing has no public dollar amount, and setup or implementation fees may apply.

### Plaid

Plaid has the strongest public evidence of broad U.S. OAuth coverage. Its official guidance lists American Express, Chase, Citi, Capital One, Bank of America, Wells Fargo, and U.S. Bank among major OAuth institutions. That proves a connection path exists, but not that every issuer exposes every credit-card product under a privacy-minimal Plaid configuration.

The main mismatch is product initialization. Plaid Link requires at least one product. There is no account-information-only Link product. Credit cards are compatible with Transactions and Liabilities, but:

- Transactions is explicitly out of scope and can pre-fetch transaction history when initialized.
- Liabilities is narrower and avoids transaction details, but it is a debt-data product and returns payment, interest, balance, and related liability information.
- `/accounts/get` is free, but it is only available after an Item exists and its response always includes cached balance fields.

Plaid's account identity also has lifecycle limits. `account_id` can change if Plaid cannot reconcile an account and normally changes if an Item is removed and later recreated. Closed accounts are not returned. The application would need a reconciliation strategy based on institution, current account ID, names, and user confirmation rather than treating the ID as permanent.

Plaid has useful operational support: OAuth consent expiration, update mode, pending-disconnect and new-account webhooks, access-token rotation, and Item removal. These features make Plaid a credible fallback if Akoya coverage fails, but only after CAR-21 proves a non-Transactions configuration and the privacy contract explicitly accepts transient cached balance fields.

### MX

MX offers two potentially valuable capabilities:

1. Connect Widget configuration can set `include_transactions=false`, and background aggregation can be disabled.
2. The beta Rewards response can expose a `credit_card_product_guid` that links a connected account to an MX credit-card product.

The Rewards advantage comes with a large privacy cost. MX's own Rewards guide describes a workflow that collects account and up to 90 days of transaction data, and its reward mode gathers rewards plus associated account and transaction data. Rewards is enabled separately and its account extensions require a beta media type.

The Platform API 2026 account example is narrower than older account schemas, but older and product-specific responses include account numbers, balances, available credit, limits, payment dates, and other fields Card Benefits must not retain. CAR-22 must capture the actual current payload produced with transaction aggregation disabled.

MX supports connection-status and aggregation webhooks and represents users, members, institutions, and accounts with GUIDs. Its institution API also warns that one real-world bank may have multiple institution objects, including separate credit-card divisions. Public documentation does not establish issuer-specific product coverage or GUID stability after deletion and reconnect.

MX remains worth testing because product-level card mapping could reduce catalog-matching errors. It should not be the MVP default unless that mapping is available without reward-mode transaction collection and without storing broader account data.

## Public issuer evidence

Public evidence is intentionally distinguished from a successful representative-card test.

| Issuer | Akoya | Plaid | MX |
| --- | --- | --- | --- |
| American Express | Provider/product availability must be queried in the Hub. | Documented OAuth institution; Plaid's institution page lists credit accounts and Assets, Balance, and Transactions. No metadata-only path is documented. | Institution and product behavior require an authenticated institution query. |
| Chase | JPMorgan Chase is publicly described as part of Akoya's network, but Account Information subscription and card behavior require Hub validation. | Documented OAuth institution. Institution-specific product support and exact-card naming require Dashboard/API and live testing. | Legacy documentation includes a Chase institution example, but current credit-card behavior requires an authenticated query. |
| Citi | Citi is publicly described as part of Akoya's network, but Account Information subscription and card behavior require Hub validation. | Documented OAuth institution; periodic consent refresh is documented. Product support and exact-card naming require live testing. | Authenticated institution and account testing required. |
| Capital One | Publicly named in Akoya network material; product-level coverage requires Hub validation. | Documented OAuth institution with institution-specific non-depository limitations. | Authenticated institution and account testing required. |
| Bank of America | Publicly named in Akoya network material; product-level coverage requires Hub validation. | Documented credit account and OAuth support. | Authenticated institution and account testing required. |
| Wells Fargo | Provider/product availability must be queried in the Hub. | Documented OAuth institution. | Authenticated institution and account testing required. |
| U.S. Bank | Provider/product availability must be queried in the Hub. | Documented OAuth institution. | Authenticated institution and account testing required. |

This table is not enough to close CAR-6. It establishes where a connection is documented and where provider credentials are necessary for verification.

## Proposed normalized boundary

Provider adapters may receive broader payloads, but the application boundary should emit only this conceptual record:

```text
ConnectorCardObservation
  connector                 akoya | plaid | mx | manual
  connection_ref            internal reference to an encrypted connector secret
  institution_ref           provider-scoped institution identifier
  provider_account_ref      opaque provider account identifier; encrypted if retained
  account_type              credit_card | unsupported
  provider_product_name     optional issuer-provided marketed or official name
  account_status            open | closed | pending | unavailable | unknown
  observed_at               timestamp of this observation
  mapping_confidence        exact | likely | ambiguous | unmatched
```

Persist a separate connection record containing only:

- owning application user ID
- connector name and provider institution reference
- encrypted refresh/access token material or an external secret-vault reference
- consent expiration when supplied
- connection state and last successful refresh time
- token revocation and deletion timestamps

The provider or an infrastructure boundary outside Card Benefits must omit prohibited fields before they reach the application. Reject the integration if it cannot prevent receipt of:

- account number or display mask
- balances, credit limits, amounts due, and statement data
- transactions and merchant data
- payment or routing identifiers
- reward balances and transaction-derived reward activity
- identity/contact information
- arbitrary provider attributes not present on the allowlist

Raw provider responses must not be logged. Sanitized fixtures used for tests should contain synthetic values only.

## Mapping and fallback

Connected-card discovery does not eliminate the need for a card catalog or user confirmation.

1. Match the provider's institution and product name against effective-dated catalog aliases.
2. Assign a confidence level and explain the match to the user.
3. Require confirmation for likely or ambiguous matches.
4. Preserve user corrections separately from the global catalog.
5. Offer manual card entry when the issuer is unsupported, the user declines connection, or the product name is insufficient.
6. Treat product changes as new observations requiring confirmation; do not silently rewrite historical card identity.

Manual entry should ask for issuer, card product, opened/approved date if known, annual-fee review date, and optional nickname. It must not ask for PAN, CVV, expiration date, balance, or transaction access.

## Test protocol for provider-access phase

For each provider and representative issuer:

1. Connect one test card through the provider-hosted or embedded consent flow.
2. Save a synthetic schema fixture containing field names and data types, not real values.
3. Compare the provider product name with the exact physical card product.
4. Refresh normally and compare connection and account identifiers.
5. Add or remove a consented account and observe webhooks and account state.
6. Revoke consent and verify token failure, local state, and deletion behavior.
7. Reconnect the same card and compare identifiers and mapping.
8. Verify that no transaction request was made and inspect whether the provider nevertheless fetched or returned transaction or balance data.
9. Record the production approval path, contract restrictions, monthly minimums, per-connection costs, and setup fees.

Real payloads, credentials, tokens, account identifiers, and screenshots containing personal financial data must stay out of GitHub and Linear.

## Exit criteria

CAR-6 can move to Done only when:

- Amex, Chase, and Citi each have a documented and successfully tested credit-card connection path.
- The selected path does not require Transactions and does not expose issuer credentials to Card Benefits.
- All received fields are cataloged and the persistence allowlist is approved under CAR-7.
- Exact product mapping and reconnect stability are measured rather than assumed.
- Pricing and production onboarding are recorded from an actual provider quote or dashboard.
- The provider choice or no-provider decision is updated in this document.

Until then, the decision remains **provisional Akoya-first with manual entry**.

## Primary sources

### Akoya

- [Account Information guide](https://docs.akoya.com/reference/account-info)
- [Account Information v3 reference](https://docs.akoya.com/reference/account-information-akoya-v3-0-0)
- [Token overview](https://docs.akoya.com/guides/token-overview)
- [Webhooks introduction](https://docs.akoya.com/reference/webhooks-intro)
- [Apps Management API guide](https://docs.akoya.com/reference/management-api)
- [Requirements and best practices](https://docs.akoya.com/guides/requirements)
- [Pricing](https://akoya.com/pricing)

### Plaid

- [Accounts API](https://plaid.com/docs/api/accounts/)
- [Link API](https://plaid.com/docs/api/link/)
- [Choosing how to initialize products](https://plaid.com/docs/link/initializing-products/)
- [OAuth guide](https://plaid.com/docs/link/oauth/)
- [Items API](https://plaid.com/docs/api/items/)
- [Webhooks API](https://plaid.com/docs/api/webhooks/)
- [Pricing and billing](https://plaid.com/docs/account/billing/)
- [American Express institution page](https://plaid.com/institutions/american-express/)
- [OAuth institutions](https://support.plaid.com/hc/en-us/articles/15687521555607-What-OAuth-institutions-does-Plaid-support)

### MX

- [Platform API 2026: Read account](https://docs.mx.com/api-reference/platform-api-2026/reference/read-account/)
- [Request widget URL](https://docs.mx.com/api-reference/platform-api/v20111101/reference/request-widget-url/)
- [Connect Widget transaction configuration](https://docs.mx.com/other/legacy-connectivity-guides/configure-your-connect-widget)
- [Fetch Rewards with the API](https://docs.mx.com/api-reference/rewards/overview/fetching-rewards/fetch-rewards-api/)
- [Webhooks](https://docs.mx.com/resources/webhooks/)
- [Institutions overview](https://docs.mx.com/api-reference/platform-api-2026/reference/institutions/)
- [Connectivity product](https://www.mx.com/products/connectivity/)
