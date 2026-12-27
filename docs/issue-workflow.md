# Issue to review

1. **Retrieve the Linear issue.** Open the CAR ID and read the description, criteria, comments, dependencies and linked PRs. Check GitHub for the issue branch, prior PRs and related main commits. Confirm the source revision. If another worker owns active work, coordinate before taking it over. Reuse the existing issue branch when appropriate.
2. **Claim only when work starts.** With owner authorization to implement, assign the issue, set it In Progress and leave a start record with worker, source SHA, branch, planned scope, open criteria and unresolved decisions. Use Linear's branch name. Escalate missing task access and blocking decisions to the primary conversation.
3. **Set up and implement.** Follow the [remote development guide](remote-development.md). Keep the change bounded and add deterministic coverage for changed behavior where appropriate. Update affected contracts and runbooks in the same PR. Record scope or design questions in Linear.
4. **Verify and deliver.** Record the head SHA, commands, results and limitations. Open one PR using the [template](../.github/pull_request_template.md) and the title `type: summary (CAR-###)` (for example, `docs: clarify benefit evidence (CAR-123)`). Link the issue, list criteria with evidence, and leave a Linear review record. Use a draft for incomplete review evidence and set In Review when the PR is reviewable. If the PR covers only part of the issue, say so.
5. **Human review and squash.** The reviewer checks the criteria, privacy and scope, reviews relevant synthetic UI evidence and confirms required checks pass on the current head. Address findings and reverify affected checks. Squash merge when the owner authorizes it and the required checks and review pass.
6. **Check acceptance after merge.** Record the squash commit and verify each criterion on main. Verify the deployed revision and relevant smoke checks for changes that require deployment, following the [operations runbook](runbooks/private-beta-operations.md). Mark Done only when all criteria hold. If automation closed an incomplete issue, reopen it and record what remains.

## Review or handoff record

Record these fields in Linear when requesting review, pausing or handing off, then update the record after merge. Link durable GitHub evidence and use only approved synthetic data.

| Field | Record |
| --- | --- |
| State and owner | Implemented, validated, in review, merged or complete, with worker or reviewer |
| Revisions | Source and head SHAs, branch, PR and squash SHA when available |
| Verification | Command or CI job, result, tested revision, evidence link and any unavailable checks |
| Acceptance | One row per criterion, its status and supporting evidence or remaining gap |
| Decisions and blockers | Scope decisions, limitations, missing decisions or prerequisites and their owner |
| Next action | The next concrete step and who takes it |
