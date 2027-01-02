# Card Benefits runbooks

Start with the situation you are handling. The [infrastructure and access reference](../reference/infrastructure-inventory.md) records the environment boundaries, observed deployment paths, and open readiness checks. Follow the [privacy contract](../privacy-security-contract.md) for permitted data and evidence. Check the linked Linear decision before any hosted action that requires approval.

| Situation | Start here |
| --- | --- |
| Google sign-in, current-device sign-out, or session revocation | [Auth setup](supabase-auth-private-beta.md#application-environment) and [hosted sign-in and sign-out checks](supabase-auth-private-beta.md#hosted-validation-gate). Use **Sign out** in the signed-in app to end the current session. Follow [privacy incident response](../privacy-security-contract.md#incident-triggers-and-response) for suspected compromise or [account deletion](supabase-auth-private-beta.md#private-beta-export-and-deletion) when closing an account. |
| Verify which environment, configuration or access tier applies | [Infrastructure and access reference](../reference/infrastructure-inventory.md) and [production configuration gate](release.md#release-sequence). Hosted reuse checks are tracked in [CAR-146](https://linear.app/shihhao-fan/issue/CAR-146). |
| Release an approved beta change or review the controlled release cutover | [Private-beta deployment gate](private-beta-operations.md#deployment-gate) and [controlled release and maintenance](release.md). [CAR-153](https://linear.app/shihhao-fan/issue/CAR-153) owns the cutover decision. |
| Promote a database migration or investigate drift | [Tracked Supabase migration promotion](supabase-migration-promotion.md) and [controlled release database gate](release.md#release-sequence). |
| Roll back an application deployment or recover data | [Beta application rollback](private-beta-operations.md#application-regression-and-rollback), [controlled release rollback](release.md#rollback) and [backup and recovery](private-beta-operations.md#backup-and-recovery). |
| Publish or correct reviewed catalog evidence | [Reviewed catalog publication](catalog-publication.md) and [correction by supersession](private-beta-operations.md#catalog-correction-and-rollback-by-supersession). |
| Contain an isolation, security or prohibited-data incident | [Private-beta incident playbooks](private-beta-operations.md#incident-playbooks) and [privacy incident triggers and response](../privacy-security-contract.md#incident-triggers-and-response). |
| Invite or support a participant, or diagnose an in-app reminder | [Beta invitation checklist](private-beta-operations.md#mvp-readiness-and-invitation-steps), [support intake and triage](private-beta-operations.md#support-intake-and-triage) and [in-app notification failure](private-beta-operations.md#in-app-notification-failure). Share the [participant guide](../private-beta-participant-guide.md) through the approved invitation process. |
| Respond to an export or verified deletion request | [Private-beta export and deletion](supabase-auth-private-beta.md#private-beta-export-and-deletion), [deletion failure](private-beta-operations.md#deletion-failure) and [privacy response](private-beta-operations.md#deletion-and-privacy-response). |

## Planned procedures

| Procedure | Owning issue and scope |
| --- | --- |
| Connect an MCP agent, troubleshoot access and revoke authorization | [CAR-145](https://linear.app/shihhao-fan/issue/CAR-145). The [in-process fixture adapter](../fixture-rewards-tools.md) proves three owner-scoped read operations with synthetic data. Client discovery, transport authentication, cross-owner denial and revocation remain gated. Document operator steps alongside an authorized, verified connector. |
| Monitor a reminder schedule, handle delivery failures and stop pending delivery | [CAR-148](https://linear.app/shihhao-fan/issue/CAR-148). Start with a fixture dry run. An authorized pilot still requires consent, a scoped worker identity, revalidation, deduplication and cancellation on disconnect. Document operator steps alongside verified delivery. |

The [strict non-receipt boundary](../privacy-security-contract.md) applies to these planned capabilities and their tests. Keep hosted MCP discovery, provider connections, and live reminder scheduling or delivery disabled until their separate approval gates pass.
