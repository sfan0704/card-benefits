# MVP product brief

## Vision

Card Benefits is a private command center for people who open and manage multiple rewards credit cards. It helps users capture the value they are already entitled to without becoming a budgeting or spending-analysis product.

## Core questions

The MVP should answer:

1. Which benefits are available right now?
2. Which benefits expire soon?
3. Which card should I use for a category, merchant, or travel situation?
4. Am I on track to complete each sign-up bonus?
5. Should I keep, downgrade, or close a card before its next annual fee?

## Target user

An individual who holds several rewards cards, frequently opens cards for welcome offers, and reviews each card near its first anniversary.

## MVP scope

### Account and card discovery

- Users can create an account and sign in across devices.
- Every user-owned record is isolated from every other user.
- The first private beta ships with manual card entry and explicit product confirmation.
- Provider-assisted discovery stays disabled until one metadata-only provider passes the connector, privacy, field, deletion, and cost gates.
- A future approved connection may identify card accounts without importing transaction history; uncertain mappings will always require user confirmation.

### Card and benefit catalog

- The system maintains versioned definitions of card fees, earning rules, benefits, restrictions, and reset schedules.
- Terms have effective dates, sources, and last-verified timestamps.
- User overrides do not mutate the global catalog.

### Benefit ledger

- Benefits support monthly, quarterly, calendar-year, cardmember-year, statement-cycle, rolling, and one-time periods.
- Users can mark benefits unused, partially used, used, skipped, or unavailable.
- Each period exposes its available amount, used amount, remaining amount, reset date, enrollment state, and redemption instructions.

### Card lifecycle

- Track approval date, opening date, welcome offer, spend target, deadline, annual fee, anniversary, retention notes, downgrade, and closure.
- Welcome-offer progress is manually maintained as a cumulative amount; individual purchases are not stored.
- Annual reviews separate first-year bonus value from recurring value.

### Action-oriented experience

- A Use Soon dashboard prioritizes expiring benefits, missing enrollments, welcome-offer deadlines, and annual-fee decisions.
- Best Card guidance compares only active cards in the signed-in user's portfolio against reviewed catalog earning rules. The first hosted cut covers eligible flights and prepaid Amex Travel hotels for the reviewed U.S. consumer American Express Platinum product. The user supplies an ephemeral point valuation and cap status; the app stores no merchant, amount, receipt, purchase, or transaction and withholds the recommendation whenever required evidence is missing.
- Reminders are explainable, configurable, and dismissible.

## Explicit non-goals

- Transaction aggregation or categorization
- Budgets, cash flow, spending charts, or net worth
- Bank balances, bills, payments, credit utilization, or credit scores
- Subscription detection or receipt management
- Household workspaces, sharing, invitations, or roles
- Automated card applications, downgrades, or closures

## Initial success criteria

- A user can manually add cards and confirm an exact supported product mapping; provider-assisted discovery remains feature-gated.
- The user can see every active benefit period and record partial or complete use without entering a transaction.
- The dashboard identifies benefits and lifecycle deadlines requiring action in the next 30 days.
- The annual review explains realized recurring value and presents a decision checklist.
- Export and operator-assisted account deletion preserve clear, tested outcomes. Issuer disconnect becomes a release criterion only when provider-assisted discovery launches.
