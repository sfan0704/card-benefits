# Data and privacy boundaries

## Product promise

Card Benefits never needs a user's payment credentials or purchase history to deliver its core value.

## Prohibited data

The application must not receive, store, log, or display:

- Full primary account numbers
- CVV, CVC, or CID values
- PINs or magnetic-stripe/chip data
- Issuer usernames or passwords
- Transaction history
- Bank balances, statement balances, or payment activity
- Card expiration dates unless a separately reviewed feature creates a legitimate need

## Minimally retained connection data

- Application user ID
- Connector and issuer identifiers
- Encrypted provider access or refresh token
- Opaque provider connection and account IDs
- Provider-reported product/display name
- Optional masked last four digits
- Account status and last successful synchronization time
- Consent expiration and reconnection state
- Canonical product mapping and mapping confidence

## User-maintained data

- Card nickname
- Opening and anniversary dates
- Welcome-offer terms and cumulative progress
- Benefit enrollment and usage state
- Retention, downgrade, and closure notes
- User-specific valuations and catalog overrides

## Required behaviors

- Scope every user-owned record by its authenticated owner.
- Encrypt connector secrets and keep them out of client code and logs.
- Preserve last known card state after a connection becomes stale.
- Require user confirmation before merging a reconnected account with an existing card when identity is uncertain.
- Revoke provider access when a user disconnects or deletes their account.
- Support export and deletion of user-maintained data.
- Document every external data field received, persisted, discarded, and displayed.
