# Private-beta participant guide

- Audience: invited manual-first beta participants
- Current cohort: at most five participants outside the operator
- Supported catalog cohort: U.S. consumer American Express Platinum
- Connections: unavailable

## What you can do

Card Benefits helps you keep a private list of cards, see reviewed benefits for supported products, report cumulative benefit and welcome-offer progress, notice approaching deadlines, and record your own annual-fee review evidence.

The beta is intentionally manual. It does not import purchases and it does not make, redeem, downgrade, close, or otherwise change anything at an issuer.

Unsupported cards can be kept as manual labels, but the app will not invent benefits for them. Best Card currently compares only reviewed American Express Platinum 5X flight and prepaid Amex Travel hotel rules. It uses a category, point value, and cap status for that page only; it does not collect purchase details and will show no recommendation when evidence is incomplete.

## Before you join

Read the public [private-beta privacy notice](https://card-benefits-snowy.vercel.app/privacy). It is also linked before sign-in. By continuing, you should understand that:

- sign-in uses Google through Supabase Auth, which holds your email, provider identity, and basic profile metadata while application tables copy only the verified issuer/subject mapping;
- the app keeps card product labels, dates, manual cumulative tracker values, reminders, and review/lifecycle evidence;
- it does not ask for card numbers, masked digits, security codes, issuer credentials, purchases, merchants, transactions, statements, balances, payments, or budgets;
- issuer and financial-data-provider connections are not enabled;
- each participant has a separate private portfolio; and
- deletion is operator-assisted during the private beta and targeted within 24 hours of a verified request.

Do not join with an account or data you cannot afford to reconstruct. The current free hosting baseline has passed a logical synthetic restore drill but does not supply automatic platform database backups.

## Invitation template

> You are invited to a small private test of Card Benefits, a manual credit-card benefit and lifecycle tracker. It does not connect to an issuer or import transactions, balances, statements, or card credentials. The reviewed benefit catalog currently supports only the U.S. consumer American Express Platinum; other cards can be listed without generated benefits.
>
> Before signing in, read the privacy notice linked on the sign-in page. Use the app only with labels and cumulative totals you are comfortable storing in the beta. Never enter or send card numbers, masked digits, statements, financial screenshots, issuer logins, transactions, or balances.
>
> Reply directly to this invitation for feedback or a deletion-request follow-up. Do not post private portfolio details in GitHub or Linear.

Immediately before sending, add only that participant's Google account to the private OAuth tester allowlist. This is a required sign-in step while Google Auth remains in Testing, not a separate planning gate. Send invitations one at a time. Do not publish the OAuth app, create a public signup link, or create a group thread containing participant identities.

## Safe feedback

For a product problem, report:

1. the page name;
2. what you tried to do;
3. what you expected;
4. the exact non-sensitive error message, if any; and
5. whether retrying changed the outcome.

For incorrect catalog data, report:

1. the public issuer and card product name;
2. the amount, date, cadence, enrollment rule, or wording that looks wrong; and
3. an issuer-controlled public URL when available.

Never send a screenshot of an issuer account, statement, transaction, balance, card image, Google account page, or Card Benefits portfolio. The operator records only a sanitized problem statement in Linear.

## Core beta exercise

Try the following without assistance:

1. Sign in and explain what the app does not collect.
2. Add one card manually.
3. Confirm the reviewed product only if it is an exact match.
4. Report a cumulative benefit total and distinguish Unknown from a confirmed zero.
5. Add manual welcome-offer terms and progress if applicable.
6. Find the next item in Use Soon and review an in-app reminder.
7. Record annual-review evidence without treating it as issuer action or financial advice.
8. If you confirmed a supported Platinum product, compare one reviewed category in Best Card and explain why an unknown cap or point value withholds the result.
9. Download your JSON export.
10. Explain how you would request deletion.

The operator may ask only whether each task succeeded and what was confusing. Do not send the contents of your portfolio or export.

## Leaving the beta

You can stop using the app without deleting immediately, download your export, or type `DELETE` in Settings to request complete account deletion. Reply directly to the invitation if the operator has not acknowledged a deletion request within one business day. The operator removes your Google account from the private OAuth tester allowlist when you leave or deletion completes.
