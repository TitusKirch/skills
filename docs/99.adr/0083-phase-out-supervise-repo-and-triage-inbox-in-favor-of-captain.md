---
title: 'Phase out supervise-repo and triage-inbox in favor of Captain'
description: 'Make Captain the single entry point once it preserves workspace visits, scheduled work and independent advisory triage.'
status: 'accepted'
date: '2027-01-01'
---

# ADR-0083 — Phase out supervise-repo and triage-inbox in favor of Captain

## Context

For [#1023](https://github.com/TitusKirch/skills/issues/1023), the maintainer chose one workflow. Operators should be able to request supervision or advice without choosing a coordinator or granting extra permissions.

### Matched trials

Both sides used [390df960](https://github.com/TitusKirch/skills/tree/390df960b839ef2c191452dd095a142f22a08f2c) (suite 0.50.0). On independent disposable copies we compared rounds with Captain watchers and inbox batches with explicit `triage-issue` assessments. Helpers ran offline with simulated T3, tracker events, approvals and clocks. Scores count completed decisions or handoffs over attempts. Required holds count as success, absent operations as incomplete. Grants exclude the initial request. Every pair had zero rescues, duplicate effects or handoffs lacking a fixture recipient or explicit hold. Model cost was unavailable. No live dispatch or publication occurred.

| Replay and evidence                                                                                                                                       | Original | Substitute | Required decisions and recovery                                                                                                        |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- | :--------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| [Core queues](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/captain-watchers.test.ts)                           | 5/5      | 5/5        | One approval after refinement. Implement, review, correct, review. No repeat charge.                                                   |
| [Protected delivery](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/work-loop-landing.test.ts)                   | 2/2      | 2/2        | Acceptance alone withheld submission. One bounded dev grant allowed one enqueue despite a lost reply. Both tracked push CI separately. |
| [Closure, upkeep and exploration](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/supervise-repo-recipes.test.ts) | 3/3      | 0/3        | Pushed closure opt-in, committed due step and explicit probe (two actions, ten seconds). Captain lacked all three roles.               |
| [Workspace](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/supervise-workspace.test.ts)                          | 2/2      | 0/2        | One confirmation, two sequential clones, one start and 60 seconds each. Both visits required the original supervisor.                  |
| [Restart](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/captain-restart.test.ts)                                | 2/2      | 2/2        | No new grants. A waiting worker continued. After timeout, even a late receipt left it held.                                            |
| [Inbox](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/triage-issue.test.ts)                                     | 5/5      | 5/5        | No writes. Four supplied classifications and one hold. We simulated prose judgments.                                                   |
| [Advisory posting](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/triage-inbox-recipes.test.ts)                  | 1/1      | 0/1        | Pushed opt-in and attended confirmation permitted one maintained advisory. The substitute inherited no grant.                          |

We interrupted dispatch before acknowledgement (six starts allowed, 60-second reservation). Both copies kept the charge and pending draft, refused a competing supervisor in a linked worktree and matched the live fixture thread to its receipt. Captain also checked its private index, refused a repeated review notice and let admitted work settle during pause. Stop blocked late wakes and removed only owned schedules. [Without native Captain](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/captain.test.ts) T3 still worked. Removing T3 thread access held both starts without substitution.

## Decision

Make Captain the single user entry point. Retire each public name independently, allowing internal reuse. Preserve both until separately approved migrations meet these criteria.

### Repository supervision

Phase out [supervise-repo](/ai-work-loop/supervise-repo). Operators should be able to include upkeep without switching coordinators. Captain already shared the supervisor lock. With delivery and recovery selected, pending or red push CI suspended submissions to that target. After target recovery the verified revision’s owner received an immediate notice to recheck eligibility. The failing peer stayed blocked.

Require parity for default review, implementation and refinement rounds, `work: false`, `superviseRepo` opt-outs and protected delivery. Preserve default-off `superviseRepo.closeAccepted` for landed acceptances without high findings, due-only [maintenance](/repo-upkeep/maintain-repo) under `maintainRepo.schedule` and explicit, bounded `explore-behavior` requests. Keep this assessment’s [workspace visits](/ai-work-loop/supervise-workspace) sequential, locally limited and unable to explore. The separate overlap option leaves this baseline intact under [ADR-0068](/adr/0068-confirm-one-sequential-workspace-run), [ADR-0073](/adr/0073-delegate-work-through-t3-code) and [ADR-0074](/adr/0074-accept-t3-setup-and-subscription-sign-ins).

### Advisory triage

Phase out [triage-inbox](/ai-work-loop/triage-inbox). Let operators ask Captain for an advisory batch without selecting a queue. Default to standalone reports even with work disabled. Preserve `triageInbox: false`, `triageInbox.cap`, cursor, revision ledger, holds and one owned advisory under pushed `triageInbox.comment` with attended confirmation. Duplicate and solved findings recommend closure. Mixed requests wait for a decision or split.

Keep [routing](https://github.com/TitusKirch/skills/blob/390df960b839ef2c191452dd095a142f22a08f2c/test/triage-issue-queue.test.ts) off by default. Enabling `work.triage.enabled` transfers no inbox grant. Classification labels, comments and lifecycle changes need separate authority. A confirmed external bug (missing export header) reached refinement once via an authorized evidence-only brief. Changed discussion invalidated it. The original stayed unadopted. Implementation still required human approval.

## Consequences

Before removing each name, move documented and scheduled callers, verify both install layouts and repeat the trials with equivalent grants, full coverage, no duplicate or lost work and measured cost and operator effort. The plugin and skills.sh manifests had no alternate aliases.

If a visit or scheduled step is lost or owners compete, freeze starts, stop owned wakes and reconcile receipts, reservations, drafts and delivery effects before restoring the supervisor and schedules. If triage skips a revision or writes unexpectedly, stop triage and routing, reconcile comments and labels against their separate records and restore advisory intake. Restore compatible skills, core and settings together. Resume only after settlement and fresh checks.

## Alternatives considered

Retention preserves coverage but duplicates guidance and leaves operators choosing between workflows. A supervisor wrapper calling Captain would create a cycle. Removing the supervisor broke Captain and workspace binding in shared and standalone installs. Captain also required `implement-issue`. Workspace required external Forgemap.

The triage queue and Captain bound without the inbox, but a permanent inbox wrapper would still own batch state and comment identity. Staging preserves both until Captain can take over.
