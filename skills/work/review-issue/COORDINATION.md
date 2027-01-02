# review-issue — Coordination

<!-- worker-preflight: task-v4 -->

For review drains, delegated reviewers and late CI results. [REFERENCE.md](REFERENCE.md) says when to open this file. Read only the section you need, with its subsections.

## Launching a reviewer

Require a fresh independent read-only reviewer. For delegation follow **Worker effort** and **Launching a worker** in `implement-issue`'s COORDINATION. Bind this file for direct, queued and retried starts.

## Sweeping runner checkouts

**Sweeping worktrees at startup** in `implement-issue`'s COORDINATION runs this sweep and removes the tree. For its proof find the authorized verdict in issue and bound PR history or the committed local round. Match the exact reviewed SHA or gated tip and verify any required lifecycle write. Keep the tree on incomplete evidence or a newer unfinished review of that checkout.

## Late CI on GitHub

For [a late CI result](REFERENCE.md#a-late-ci-result) a queue hands over.

### Late CI assignee removal

For CI-timeout escalation, prove the recorded claim added the assignee and they held it continuously through the marker. In the paginated issue and PR histories after the marker, the escalation label events and exactly one `unassigned` for that assignee must be contiguous and share the marker author's actor ID. All label events share `created_at` T. Accept removal at T anywhere in the group, or one second later immediately after it. Other times or later assignee changes stop late CI.

### Late CI label mirror

`work.review.githubLabelMirror` is off when absent or false. Accept `{id, login}` only from the repository config committed on the trusted base. Use the config resolver with provenance on that revision. Private overrides and a candidate head cannot grant trust. This setting covers GitHub PR lifecycle label events only.

Prove the issue transition and any lease removal first. Then accept a single subsequent PR mirror if all of these are true.

- The complete histories identify the exact source issue label event IDs and the destination PR label event IDs. An authenticated mirror operation record binds those IDs in one operation for this repository, bound issue and PR. Read that record directly from the integration's existing evidence, where available. Account, order, matching labels and timestamps alone do not link the events.
- Every destination event has the configured GitHub actor ID **and** expected login. Its add/remove and label match the corresponding source event, one for one, using the configured lifecycle labels. The PR's current lifecycle labels reflect that transition.
- The mirror follows the proved issue transition, including any independently proved lease removal. There are no duplicate mirror events, additional changes or unexplained activity in either history.

Missing or conflicting provenance, events or identity stop reuse. Neither the queue nor the worker writes a mirror record.

<skills-worklock-coordination>

## Coordinating the locks

Follow [the single-flight lock](REFERENCE.md#the-single-flight-lock). Hold `implement`, `review` or `refine` first through reconciliation and batch report. If busy report and exit. Direct units remain independent. Mint worker IDs. Heartbeat per issue including `heartbeat tree "$run" <ref>` when held.

Serial drains retain `tree`. Parallel workers lock separate trees, contributors only theirs under the owner’s claim. Supervisors lock for upkeep. Busy tree stops drains before lease. Skip locked issues and, in work loops, refinement states.

Reconcile under issue lock. Reread state and artifact, write and release. Live locks bar recovery. Report orphans unchanged. Unattended skip orphaned issues and stop on orphaned tree or drain. Absence proves only local inactivity. Keep age and assignee guards. Removal needs assignment write proof or full history linking it to claim.

### Early recovery

Default off even on failure, cancellation or completion. Report thread and state. Only a repo decision proving client exit lets the launching drain recover once per issue.

1. Revoke assignment, complete `task_cancel`, verify no active run, children or commands and require rejected `accept`.
2. Run `sh "$skill/templates/worklock.sh" reap implement:42 "$worker"` only for matching host and worker issue lock. Require 0 (free or reaped). On foreign owner (12) or error (2) stop. Preserve replacements and unreadable locks.
3. Reconcile under lock. Reread issue, claim history and artifact. Waive age and assignee guards only for current reaped `claim=`, never replaced during worker lifetime or followed by another transition. Only proven original runs resume or release private claims. Otherwise hold for operator.

On required read, write or verification failure stop that issue without retry this run. Preserve unpublished work. Report proof, reaped owners, lock disposition, failed step and confirmed state per issue. Failed readback leaves current state unknown.

### Other machines

Verify one Git common directory. For isolated target clones follow **Linked workers** in `implement-issue`’s COORDINATION. Require an explicit exception and reviewed identity and artifact transfer contract. Match private binding and operational state. Coordinator locks and claims first, heartbeats through handoff, reconciles and releases. Target grants convey no issue authority. Workers stop writes on ownership loss.

### Changing versions or labels

Drain all clients before migration. Lock paths and stale handling can differ. Preview mappings in setup and confirm migrations before retiring names. Missing labels can look empty. Enable `reviewing` only when all drains recognize it to avoid competing verdicts and missed orphans.

</skills-worklock-coordination>
