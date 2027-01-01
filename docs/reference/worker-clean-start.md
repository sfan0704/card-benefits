# Worker clean start and resume

On 2027-01-01, [CAR-168](https://linear.app/shihhao-fan/issue/CAR-168) checked the [worker onboarding reference](../worker-onboarding.md) using the repository, CAR issue IDs and task-scoped Linear and GitHub access. The walkthrough used fictional data. The recorded CAR-150 and CAR-151 runs supply historical evidence for their own revisions.

## Clean start

Start with a CAR issue ID and `sfan0704/card-benefits`. Resolve the issue in Linear, including its acceptance criteria, comments, related issues and linked PRs. In GitHub, confirm the source SHA, look for the issue branch or PR and read `AGENTS.md` at that revision. Follow the [issue workflow](../issue-workflow.md) to preserve or claim existing work and the [remote development guide](../remote-development.md) for the verification commands.

| Check | Observed result |
| --- | --- |
| Source | The CAR-168 start record named `fce3907a02d379caa21a1353926ee83921a3b244` and `shihhaofan/car-168-complete-the-agent-onboarding-integration`. The main ref and clean checkout matched that SHA. The remote branch lookup and PR search returned no match. |
| Local capability | `npm run session:setup` installed locked dependencies. `npm run doctor` reported the safe checkout and pinned Node/npm as available. Docker, Supabase CLI 2.117.0 and the Playwright Chromium build were unavailable. `npm run workspace` printed the checkout's project and ports. |
| Synthetic task | The [CAR-150 walkthrough](https://linear.app/shihhao-fan/issue/CAR-150/adopt-pikachus-shared-agent-instructions-and-linear-review-process#comment-423fe588) traced CAR-DEMO through the period and ledger code. With missing history the usage is Unknown. Explicit current zero is Unused. The walkthrough reviewed code and docs. Its [main CI](https://github.com/sfan0704/card-benefits/actions/runs/52210257640) passed at `714cb759048f12b28679913de358de5e0c2ca461`. On the CAR-168 source SHA, `node --test tests/domain/periods.test.ts tests/domain/ledger.test.ts` passed all 26 focused synthetic tests. |
| Full-stack evidence | Full setup, database, browser and signed-in review were unavailable locally. The [source SHA's main CI](https://github.com/sfan0704/card-benefits/actions/runs/52983365727) passed. [CAR-151](https://linear.app/shihhao-fan/issue/CAR-151/unify-local-and-ci-checks-with-a-disposable-signed-in-review#comment-84318fa0) previously verified signed-in review with two synthetic identities. Its CI and review evidence are linked below. |

## Resume from the durable record

For the walkthrough, start with CAR-151 and the repository. The Linear review and completion notes identify [PR #59](https://github.com/sfan0704/card-benefits/pull/59), the issue branch `shihhaofan/car-151-unify-local-and-ci-checks-with-a`, the reviewed PR head `1591ed5a86cfc04e17b5f72afc0d6d33bc210283` and the separate squash SHA `afb8675c9f6ef5624d384c32b17315987621a31c`. The GitHub PR agrees with both SHAs.

1. For active work, compare the Linear handoff SHA with the current GitHub PR head and issue branch before opening or reusing a checkout. Verify local `git rev-parse HEAD` and `git status --porcelain`. If the head moved, read the intervening diff and get evidence for the new revision.
2. For this completed example, `git fetch origin refs/pull/59/head` retrieved the reviewed commit for a detached checkout. `git rev-parse HEAD` matched the recorded SHA and `git status --porcelain` was empty. [CI](https://github.com/sfan0704/card-benefits/actions/runs/52307249613) and the [signed-in review](https://github.com/sfan0704/card-benefits/actions/runs/52307249901) both passed on that head. The review recorded wrong-SHA rejection, two synthetic identities, teardown and [phone and desktop captures](https://github.com/sfan0704/card-benefits/actions/runs/52307249901/artifacts/18054782251). Retained artifacts can expire. Use the Linear review record for the historical inspection and obtain current evidence for a new head.
3. Verify squash acceptance separately with the [main CI run](https://github.com/sfan0704/card-benefits/actions/runs/52375662105) at the squash SHA. The PR is already merged and Linear marks the criteria complete. For an active issue, follow the next recorded action and update the handoff with the verified revisions, results and any remaining blockers.
