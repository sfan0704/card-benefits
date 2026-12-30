# MVP user flows and wireframes

- Status: proposed interaction contract for CAR-10
- Decision date: 2026-08-02
- Linear parent: [CAR-10](https://linear.app/card-benefits/issue/CAR-10)
- Scope: responsive web MVP for an individual user

## Decision summary

The product opens on **Use Soon**, an action queue that answers what the user should do next. Cards and benefits are supporting structure, not the home page.

Manual setup and manual benefit updates are complete first-class flows. A provider connection only identifies supported cards and must explain that it does not import transactions, balances, statements, or issuer credentials. Unknown state is displayed honestly and never treated as unused.

The MVP has five primary destinations:

1. Use Soon
2. My Cards
3. Best Card
4. Reminders
5. Settings

Annual review, welcome offer, benefit detail, and connection management live within the relevant card or settings context. There is no budget, spending, transaction, household, or shared-workspace navigation.

## User promise in the interface

Every critical surface reinforces these ideas:

- “This helps me use the benefits I already have.”
- “I update benefit usage; the app does not watch my purchases.”
- “Connecting an issuer identifies cards only.”
- “My cards and updates are visible only to my account.”
- “A recommendation explains the catalog terms and my valuation behind it.”
- “Unknown means the app does not know.”

## Information architecture

```mermaid
flowchart TD
    A["Use Soon"] --> A1["Benefit action"]
    A --> A2["Enrollment action"]
    A --> A3["Welcome-offer deadline"]
    A --> A4["Annual review"]

    B["My Cards"] --> B1["Card detail"]
    B1 --> B2["Benefit detail and usage"]
    B1 --> B3["Welcome offer"]
    B1 --> B4["Annual review"]
    B1 --> B5["Card settings"]

    C["Best Card"] --> C1["Category or merchant query"]
    C1 --> C2["Ranked owned cards with explanation"]

    D["Reminders"] --> D1["Upcoming"]
    D --> D2["Snoozed and dismissed"]

    E["Settings"] --> E1["Connections"]
    E --> E2["Notifications"]
    E --> E3["Privacy and data"]
    E --> E4["Account"]
```

## Experience principles

1. **Action before inventory.** Lead with expiring value, missing enrollment, deadlines, and reviews.
2. **One concept per update.** A benefit update changes a total or state; it does not ask for a purchase record.
3. **Manual is not second class.** Every core outcome works without a provider.
4. **Explain the source.** Catalog version, last verification, manual state, and connection freshness are visible where relevant.
5. **Protect by omission.** Do not ask for full card numbers, expiration dates, issuer credentials, transactions, merchant, purchase amount, or statement screenshots.
6. **Make recovery obvious.** Reconnect, correct, reverse, unskip, and restore paths preserve history.
7. **Avoid false precision.** Unknown dates and values remain unknown; estimates are labeled as estimates.
8. **Separate first-year and recurring value.** Welcome offers never inflate annual keep/downgrade/close math.

## Primary journey

```mermaid
flowchart LR
    A["Create account"] --> B{"Add cards"}
    B -->|"Manual"| C["Search catalog"]
    B -->|"Connect"| D["Provider consent"]
    D --> E["Confirm card matches"]
    C --> F["Add dates if known"]
    E --> F
    F --> G["Review active benefits"]
    G --> H["Set enrollment and known usage"]
    H --> I["Use Soon dashboard"]
    I --> J["Update, skip, snooze, or act"]
    J --> I
    I --> K["Annual review before fee"]
```

## Flow 1: account creation and first run

### Entry

The signed-out landing page offers “Create account” and “Sign in.” Marketing copy describes a private benefit and card-lifecycle tracker, never a financial dashboard.

### Steps

1. Create an account through the selected authentication provider.
2. Confirm any required email or passkey step.
3. Show a two-sentence privacy promise.
4. Ask the user to add a first card manually or through a supported connection.
5. Allow “Explore with an example” using synthetic data; never load another user's portfolio.

### Empty-state copy

> Add a card to see its benefits, reset dates, and annual review. You can add it manually without entering a card number.

### Acceptance

- The user can complete onboarding without connecting a provider.
- The user is never asked for an issuer username/password inside Card Benefits.
- Sign-up supports password managers, paste, and accessible authentication.
- Returning users land on Use Soon, not onboarding.

## Flow 2: add a card manually

### Steps

1. Select **Add manually**.
2. Search issuer or card-product name in the verified catalog.
3. Show product name, issuer, card art placeholder, catalog freshness, and a short disambiguator.
4. Confirm the exact product.
5. Optionally enter approval/open date or anniversary month/day.
6. Optionally add a private nickname.
7. Preview which benefits can be tracked and which need an anchor date.
8. Add the card and open its setup checklist.

### Rules

- Never ask for PAN, last four, expiration date, credit limit, or a statement.
- A card missing from the supported catalog can be saved as an “unmatched manual card” with issuer/name only; no benefits are invented.
- Unknown opening or anniversary date is allowed. Anniversary-based periods remain unknown until an anchor is supplied.
- The selected catalog mapping is recorded as user confirmed.

## Flow 3: connect an issuer and confirm mappings

### Permission screen

Before provider handoff, show:

> This connection is used to identify supported credit-card products. Card Benefits does not request transactions, balances, statements, payments, rewards activity, or your issuer password.

Also show a link to the field-level privacy contract and a complete manual alternative.

### Steps

1. Select **Connect an issuer**.
2. Review the allowed and prohibited data summary.
3. Continue to the provider-hosted consent flow.
4. Return to a processing state using only a content-free request ID.
5. For each discovered credit-card account, show ranked catalog candidates.
6. Require the user to confirm, choose another candidate, or leave unmatched.
7. Ask whether a candidate is an existing card or a new card when reconnecting.
8. Create or relink the user card without duplicating benefit history.
9. Show connection health and consent expiry in Settings.

### Mapping screen

Each discovered item shows:

- issuer and provider-reported product label
- proposed canonical product
- plain-language evidence such as “exact product-name match”
- confidence label
- catalog freshness
- actions: Confirm, Choose another, Add as unmatched, Ignore

Do not show an algorithmic confidence score as a percentage; it implies precision the model does not have. Do not automatically confirm in the first release.

### Error and fallback

- Unsupported issuer: offer manual setup immediately.
- Prohibited field appears: stop the connection, persist no raw payload, show a generic safety error, and trigger the privacy incident path.
- Ambiguous reconnect: require the user to choose the existing card or create a new one.
- Consent expired: preserve the card and ledger, label it stale, and offer Reconnect or Keep manual.

## Flow 4: initial card setup

After adding a card, present a checklist rather than a long form:

1. Confirm opening/anniversary date if known.
2. Review benefits that require enrollment or a selected option.
3. Mark any current-period usage the user already knows.
4. Add a welcome offer if applicable.
5. Choose reminder timing.

Every step is skippable. Skipped setup stays visible as “not set,” not an error.

## Flow 5: Use Soon dashboard

### Priority order

1. Connection or data-safety problem that blocks correct state
2. Required enrollment before a near-term benefit can be used
3. Benefit expiring within its configured lead window
4. Welcome-offer deadline
5. Annual-fee review window
6. Catalog terms that became stale or disputed
7. User-created reminder

Within the same level, sort by earliest deadline, then higher user valuation, then stable card/benefit name.

#### Manual benefit queue

Use Soon shows active benefit periods that still need attention. A benefit with unverified terms, missing verification dates or an overdue review comes up for catalog review before enrollment and expiry actions. The next-verification date is inclusive in the benefit's timezone. Previously listed caps and past usage reports can appear as history. Review rows omit spending instructions, use deadlines and remaining amounts.

The USD subtotal includes only listed benefits with current verified terms, any required enrollment and a fresh, explicitly dated cumulative manual report in the current period. An explicit report of zero usage can support the full allowance. Unknown, undated or stale usage contributes nothing to the subtotal and provides no spending guidance. “No current totals” means no listed USD benefit has adequate evidence. A fully used period stays outside the attention queue. The subtotal reflects the owner's reports and does not establish issuer posting or eligibility for a specific purchase.

Use the benefit's local calendar for usage freshness. Reports age out after 7, 21 or 30 days depending on period length. In the last seven eligible days, a report dated before that window is stale. The check-in can reconfirm an existing dated manual total and update its report date. Catalog evidence changes through its own review process.

### Action card anatomy

- action title
- card and benefit name
- reason it appears
- deadline/reset date and days remaining
- known used/remaining state or explicit Unknown
- personal value estimate when available
- source/freshness label
- one primary action and an overflow for snooze/dismiss

### Actions

- Update usage
- Enroll / View enrollment steps
- Mark skipped for this period
- Add missing date
- Review card
- Reconnect or keep manual
- Snooze
- Dismiss with a reversible history entry

### Empty state

> Nothing needs attention right now. Your next tracked reset is September 1.

Do not fill the empty state with spending insights or generic financial content.

## Flow 6: card detail

The card page has four local sections:

- Benefits
- Welcome offer
- Annual review
- Card settings

The default Benefits view groups benefits into Needs action, Available now, Used/skipped, and Informational. Each benefit shows the current period, enrollment, used/remaining, reset, instructions, source, and freshness.

Connection state is secondary metadata. “Connected” means card identity can refresh; it never implies usage is automatic.

## Flow 7: update benefit usage

### Amount-tracked benefit

1. Open **Update usage**.
2. Show allowance, current manually reported total, remaining amount, period, and reset.
3. Let the user set the current total or add an amount.
4. Preview the resulting used and remaining values.
5. Save an append-only delta event.
6. Show confirmation with Undo, which appends a reversal.

The form asks for no merchant, purchase description, card number, receipt, or transaction. The date defaults to today and is optional unless period assignment needs it.

### Count or single-use benefit

Use simple actions such as **Mark used once**, **Add one use**, or **Reverse last update**, according to the catalog unit.

### State actions

- Mark skipped for this period
- Unskip
- Mark unavailable
- Restore availability
- Correct total

Corrections never edit or delete prior activity. The benefit activity panel uses plain language: “You set used to $9,” “You corrected used by −$4,” “You undid the prior update.”

## Flow 8: enrollment

1. Open a benefit requiring enrollment.
2. Show issuer-provided steps and last-verified date.
3. Let the user set Not enrolled, Enrolled, Selected option required, or Unknown.
4. If an option is required, show only catalog-approved choices and an “Option not listed” fallback.
5. Store the state as user reported.

The app does not claim to submit enrollment to an issuer.

## Flow 9: welcome offer

### Setup

The user can enter reward amount/unit, cumulative spend target, eligibility window or deadline, and a short terms note. Offers vary; prefilled catalog examples are suggestions that require confirmation.

### Progress

The user updates one cumulative progress total. The app shows target, reported progress, remaining amount, days remaining, and pace as an optional simple projection.

The product does not ask for or store the purchases that produced the total. Welcome-offer value is visibly marked “first year only” and excluded from recurring annual-review value.

### Edge cases

- Unknown deadline: show “Add deadline” rather than inventing one.
- Corrected target or offer: append a correction and preserve the prior terms.
- Completed offer: mark completed manually; do not infer issuer award receipt.
- Closed card: preserve history and stop future progress reminders.

## Flow 10: Best Card

### Steps

1. Enter a category, merchant, or travel situation.
2. Match the query to catalog earning rules and benefits for cards the user owns.
3. Rank by expected user value using the user's reward valuations.
4. Show the best choice and up to two alternatives.
5. Explain multiplier, cap/booking restriction, valuation, applicable benefit, catalog freshness, and uncertainty.

The query is not a transaction and is not retained by default. It is never sent to behavioral analytics.

### Unknowns

If a valuation, cap status, or eligibility fact is missing, say what is missing and allow the user to provide it. Never assume a cap is unused because transactions are absent.

## Flow 11: reminders

The app derives one owner-scoped reminder for each active benefit expiration, welcome-offer deadline, and annual-fee review date. Users can change the lead time, mute or enable a reminder, snooze it, and dismiss only the current due-date occurrence.

The MVP records delivery only inside the authenticated Card Benefits reminder page. A failed in-app render preserves a bounded failure code and offers a safe retry; it never accepts an owner identifier from the caller.

Email, SMS, push, lock-screen previews, and other external notification payloads are disabled. Adding one requires a separate privacy, retention, region, reliability, and cost review. Snooze, dismiss, configuration, and delivery attempts remain append-only and appear in the owner's export.

## Flow 12: annual keep, downgrade, or close review

### Review window

Create the review a configurable number of days before the anniversary or expected fee date. If the date is unknown, offer a manual reminder.

### Sections

1. Annual fee from the applicable catalog version
2. Recurring benefits used and user valuations
3. Recurring benefits not used, skipped, or unknown
4. Earning and protection value the user chooses to include
5. Welcome-offer value shown separately as first-year-only
6. Retention-offer note without transaction or statement details
7. Downgrade/closure checklist
8. Decision: Keep, Downgrade, Close, Product change, or Undecided

### Output

The app shows an explainable recurring-value estimate, not a command. It does not contact the issuer or claim that closing/downgrading is financially optimal.

### Safety checklist

Before a downgrade or closure decision, prompt the user to consider reward custody, unused benefits, recurring charges outside the app, issuer eligibility rules, and any professional advice they need. The product does not inspect transactions to complete the checklist.

## Flow 13: disconnect, export, and delete

### Disconnect

1. Explain that connection refresh stops while the card and manual history remain.
2. Require recent authentication.
3. Revoke provider access and delete local connector secrets/identifiers.
4. Mark the card manual or stale.
5. Show a content-free receipt and Reconnect/Add manually options.

### Export

1. Require recent authentication.
2. Explain included and excluded data.
3. Generate an encrypted short-lived archive.
4. Provide one authenticated download and expiry time.

### Delete account

1. Show the concrete records that will be deleted and the backup-expiry window.
2. Require recent authentication and an explicit confirmation phrase.
3. Revoke sessions and provider access.
4. Delete application data under the CAR-7 schedule.
5. Show a deletion receipt without internal identifiers.

## Screen inventory

| Route/surface | Primary purpose | MVP state |
| --- | --- | --- |
| Sign up / sign in | Private account access | Required |
| First run | Explain promise and add first card | Required |
| Use Soon | Prioritized cross-card action queue | Required |
| My Cards | Portfolio inventory and state | Required |
| Add card | Manual or provider-assisted discovery | Required; connection feature-gated |
| Mapping confirmation | Resolve external account to canonical product | Required for connections |
| Card detail | Benefits and lifecycle hub | Required |
| Benefit detail/update | Instructions, enrollment, usage ledger | Required |
| Welcome offer | Manual cumulative tracking | Required |
| Best Card | Catalog-only recommendation | Required |
| Reminders | Upcoming/snoozed/dismissed actions | Required |
| Annual review | Keep/downgrade/close decision support | Required |
| Connections | Consent, stale state, reconnect, disconnect | Required when connections launch |
| Privacy and data | Export, delete, data contract | Required |
| Catalog source detail | Terms, source, freshness, dispute state | Required |
| Operator catalog workflow | Maintain global data | Repository workflow first; UI later |

## Low-fidelity desktop wireframes

### Use Soon

```text
┌ Card Benefits ─ Use Soon ─ My Cards ─ Best Card ─ Reminders ─ Settings ┐
│                                                                       │
│ Use Soon                                               [ Add a card ] │
│ The next actions across your cards                                    │
│                                                                       │
│ ┌ Do next ───────────────────────┐  ┌ This month ──────────────────┐  │
│ │ 1 Review benefit terms        │  │ Current reports      $…       │  │
│ │   Why · card · prior allowance │  │ Nearest use deadline …        │  │
│ │   [Review benefit terms]      │  │ USD subtotal                  │  │
│ │                                │  │                              │  │
│ │ 2 Use or skip monthly credit   │  │ Source: catalog + your      │  │
│ │   $… used · $… remaining       │  │ manual updates              │  │
│ │   [Update] [Skip]              │  └──────────────────────────────┘  │
│ └────────────────────────────────┘                                    │
└───────────────────────────────────────────────────────────────────────┘
```

### Card detail

```text
┌ Card name ─ catalog verified date ─ connection/manual state ─ Settings ┐
│ [Benefits] [Welcome offer] [Annual review]                             │
│                                                                        │
│ Needs action                                                           │
│ ┌ Benefit · period · enrollment ────────────────────────────────────┐  │
│ │ $… used                         $… remaining · resets …            │  │
│ │ [Update usage] [Mark skipped] [View terms]                         │  │
│ └────────────────────────────────────────────────────────────────────┘  │
│                                                                        │
│ Available / Used / Informational                                       │
└────────────────────────────────────────────────────────────────────────┘
```

### Add a card

```text
┌ Add a card ────────────────────────────────────────────────────────────┐
│ [ Connect an issuer ]   [ Add manually ]                              │
│                                                                       │
│ Connection can receive: issuer + card-product identity                │
│ Connection cannot receive: transactions, balances, statements,       │
│ payments, rewards activity, or issuer credentials                     │
│                                                                       │
│ [Continue to provider]                    [Read privacy details]       │
└───────────────────────────────────────────────────────────────────────┘
```

## Mobile behavior

- Use a single-column action queue and card list.
- Keep the primary action near the content it changes; do not rely on hover.
- Replace wide benefit tables with labeled rows, not horizontal scrolling.
- Use native date, number, and selection controls with visible labels.
- Keep destructive account/connection actions in Settings, not swipe gestures.
- Provide a non-drag alternative for every reordering or prioritization control.
- Do not truncate the difference between Unknown, Unused, Partial, Used, Skipped, and Unavailable.

## State vocabulary

| Concept | Allowed user-facing states |
| --- | --- |
| Benefit period | Unknown, Unused, Partially used, Used, Skipped, Unavailable, Ended |
| Enrollment | Unknown, Not required, Required, Enrolled, Not enrolled, Selection required, Unavailable |
| Catalog freshness | Verified, Due for review, Stale, Disputed, Incomplete |
| Connection | Connecting, Connected, Needs attention, Consent expired, Disconnected |
| Card mapping | Confirmed, Needs confirmation, Unmatched |
| Welcome offer | Not set, Active, Completed, Missed, Canceled, Unknown |
| Annual review | Not started, In progress, Keep, Downgrade, Close, Product change, Undecided |

Never use a blank, em dash, or `0` when the true state is Unknown.

## Loading, errors, and optimistic updates

- Use skeletons only for short predictable loads; otherwise show a plain status message.
- Do not remove the prior known state while a background refresh runs.
- Manual benefit updates may appear immediately but remain reversible; the server result is authoritative.
- Retry-safe requests carry idempotency keys so a double click cannot duplicate a usage event.
- Validation errors appear beside the field and in a summary, preserving user input.
- Connector errors use sanitized codes and next actions, never provider payloads.
- A catalog dispute disables derived advice for the affected field and explains why.

## Accessibility contract

Target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/).

- Use semantic landmarks, headings, lists, forms, buttons, and native controls before ARIA.
- Preserve a logical focus order and clearly visible focus.
- Keep focused controls unobscured by sticky UI.
- Meet text and non-text contrast requirements in light and dark themes.
- Provide at least the WCAG minimum target size and comfortable spacing for adjacent actions.
- Do not require dragging, color recognition, memory puzzles, or disabled paste/password managers.
- Give dialogs accessible names, initial focus, focus containment, Escape/cancel behavior, and a visible close/cancel action, following the [WAI-ARIA Authoring Practices dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).
- Announce saved, reversed, error, and loading states without unexpectedly moving focus.
- Charts are optional; every value and recommendation must be available as structured text.
- Time limits are avoided. Session expiry warnings allow extension without losing a form.

## Privacy and telemetry in the UI

Allowed product metrics are coarse events such as onboarding completed, manual card added, benefit update succeeded, reminder created, and annual review completed. Do not attach card, benefit, issuer, amount, date, query text, connection ID, email, or note content.

Authenticated pages load no advertising pixels, session replay, behavioral heatmaps, or third-party support chat. Error reports use sanitized codes and random request IDs.

## Content guidelines

- Prefer “used,” “remaining,” “resets,” and “last verified” over rewards jargon.
- Say “manually reported” when the user is the source.
- Say “card identified” rather than “account synced” when only identity metadata is available.
- Say “estimated value” and show the valuation behind it.
- Avoid “we know,” “automatic,” or “real-time” unless the source proves it.
- Use “welcome offer” in the product; include “sign-up bonus” as a search synonym.
- Describe annual review as decision support, not financial advice.

## MVP cut line

Ship first:

- authentication and per-user isolation
- manual card add and mapping
- card detail and catalog source/freshness
- benefit periods, enrollment, manual usage, correction, reversal, and skip
- Use Soon action queue
- reminders
- welcome-offer cumulative progress
- annual review
- Best Card from public catalog rules and user valuations
- export and account deletion

Feature-flag until validated:

- provider-assisted card discovery and reconnect
- notification delivery beyond in-app reminders

Do not ship in the MVP:

- transactions or automatic usage inference
- issuer-specific benefit redemption/enrollment actions
- household sharing, invitations, roles, or public profiles
- automatic downgrade, closure, or product change
- personalized merchant offers
- behavioral personalization based on purchases

## Usability validation plan

Test the prototype with the operator first, then three to five target users who hold several reward cards. Use only synthetic portfolios during recorded or observed sessions.

Core tasks:

1. Add one card manually without looking for a card number.
2. Explain what a provider connection can and cannot access.
3. Correct a partially used monthly benefit.
4. Find a missing enrollment and complete the in-app tracking step.
5. Distinguish Unknown from Unused.
6. Find the best owned card for a category and explain why.
7. Complete an annual review without counting the welcome offer as recurring value.
8. Disconnect while predicting what data remains.

Success means the user completes each core task without assistance, correctly describes the privacy boundary, and does not expect transaction automation. Observations become Linear issues; participants' card portfolios and financial screenshots do not.

## CAR-10 definition of done

- [x] Navigation and page ownership are defined.
- [x] Manual and connected-card onboarding flows are complete.
- [x] Mapping confirmation, reconnect, stale, unsupported, and safety-error paths are explicit.
- [x] Benefit usage supports partial use, skip, correction, reversal, enrollment, unknown, and unavailable states.
- [x] Use Soon prioritization and action anatomy are defined.
- [x] Welcome-offer, Best Card, reminders, annual review, disconnect, export, and delete flows are covered.
- [x] Desktop wireframes, mobile behavior, state vocabulary, errors, accessibility, privacy, and content rules are documented.
- [x] Transactions, budgets, balances, payments, and shared workspaces remain out of scope.
