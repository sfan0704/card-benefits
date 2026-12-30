# Fixture rewards tools

2026-12-30 · [CAR-164](https://linear.app/shihhao-fan/issue/CAR-164)

The in-process TypeScript adapter runs against fictional data. The trusted fixture harness supplies a fixed instant and per-owner collections keyed by opaque principal object identity. Assemble one fixture period reference for each normalized shared cap and period, and keep planned purchase references unique within that period. The adapter rejects duplicate references in these scopes and takes a private snapshot before accepting calls.

| Tool | Accepted arguments | Result |
| --- | --- | --- |
| `get_priorities` | Empty object | Active, non-exhausted periods in Use Soon order, with catalog review first. Returns the reason, next step and last date in the period under verified terms. The date applies to the period even when usage needs review. Any supported value requires current terms, evidenced enrollment and a fresh manual report. Shared caps have no aggregate subtotal. |
| `get_benefit` | `periodId` | Period dates, allowance, assessed usage and its dated provenance, and the evidence behind supported or conditional amounts. A fully used period is available here even when it drops out of priorities. |
| `assess_purchase` | `periodId`, `purchaseId` | Assessment of a previously defined fictional plan, with its proposed charge date, channel and cost, the evidence used, a reason and conditional credit or net cost when supported. Reminder decisions are read-only timing guidance. |

Arguments accept only the listed keys and opaque fixture references. The caller supplies no owner, clock, allowance, usage, enrollment, terms, coverage or eligibility evidence. The purchase reference resolves planned details, economic payment identity and dated eligibility within the caller's period. Free-form purchase text and arbitrary purchase values are outside this fixture slice. Anonymous or unrecognized principal objects receive `unauthorized`. Cross-owner and nonexistent references both return `not_found`.

Use Soon ranking and manual-report evidence come from the existing domain logic. The [Resy decision contract](resy-decision-contract.md) governs assessed usage, provenance, eligibility, uncertainty and attention. A dated past report can explain a stale or conflicting result. An unknown remainder is `null`, a supported exhausted remainder is `"0"`, and amounts dependent on a future credit stay in conditional fields. Results contain period facts, selected and conflicting observations, and next steps. They omit internal payment and owner identities, raw attribution events, account records and reminder controls. Reading leaves the fixture and reminder state intact.

This completes the in-process portion of [CAR-145](https://linear.app/shihhao-fan/issue/CAR-145), including a synthetic three-tool loop. Client discovery, OAuth sign-in and owner mapping, revocation, a live transport, normalization of real proposed purchases and feasibility on the intended client and device remain open. The adapter has no route, database, financial provider, booking or reminder delivery integration. The [privacy contract](privacy-security-contract.md) governs any later work at those boundaries.
