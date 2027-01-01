# implement-issue / implement-issue-queue — Design

## Core principle

**The tracker is the queue.** Workers reread labels and Git to resume after crashes without repeating effects. [REFERENCE.md](REFERENCE.md) gives the procedure.

## Four skills, two loops

`implement-issue` pushes one issue. Fresh context in `review-issue` limits author bias. Each model-invocable unit has a user-invoked drain (`implement-issue-queue`, `review-issue-queue`) so autonomous work starts deliberately. Separate locks let drivers schedule the loops independently across machines.

## Key decisions

### Authority and scope

- **One tracker per repo.** Integrations own mirrors. Linear uses the stable repo label for filing and filtering because projects can end. Its required `work.labels.repo` accepts explicit `false` for one repo. An absent key could admit another repo’s work.
- **Labels govern eligibility.** Approval survives stale readiness notes. Warn on disagreements and withhold contradictory labels to expose unfinished triage. Check triage only where available. Old label keys fail with migration guidance because aliases split queues and silent defaults stall them. Operators rename labels. Linear state keys remain separate.
- **The body sets scope.** Newer body edits supersede discussion except explicit revisions of named decisions the body hasn’t addressed. Report both statements so a typo fix cannot erase a decision. For adopted external GitHub reports, [a separate selection](REFERENCE.md#github-plan-comments) preserves the reporter’s words and identifies the plan even after deletion. Approval still requires a human.
- **The implementer fixes demonstrated defects across affected instances.** Broad review fixes caused at least six regressions and settled at least eight product choices silently. Designs covering public contracts, switches, config, concurrency, retries, recovery or architecture tests need express human approval. Reviewer suggestions and agent decisions cannot grant it. Private layout, names, helpers and test shape stay local. Block unfinished scope with the missing decision and options.

### Coordination

- **One coordinating clone owns claims** including remote work (ADR-0050). Atomic directories and fixed acquisition order prevent duplicate owners and deadlocks. Git’s index lock and assignees cannot do this. Only heartbeat age signals staleness because a finished turn may resume and the run ID’s process exits early. Humans remove stale locks because checking and retaking cannot be atomic.
- **Visible leases narrow races.** Servers track approval, implementation, review handoff, review and acceptance. Changes requested reopen work. Labels and [assignment](REFERENCE.md#lease-assignee) lack compare-and-swap, so independent clones could overwrite verdicts. Local review relies on checkout locks.
- **Reconcile at drain startup** to recover without another trigger. Restoring approval requires covered text or the loop could approve outside edits. Closed-unmerged work needs a human decision. An orphaned reviewer leaves no push to recover and returns to awaiting review.
- **Order prerequisites before applying the cap.** Shared branches use priority to break ties and parent links for ordering because epics often outlive children. Worktrees defer without relabelling until authorized landing on `pr.base` or a verified [native stack](REFERENCE.md#native-stack-layers). Proven shared integration also satisfies dependencies. Acceptance alone proves neither.
- **Mutexes separate waves without ordering work.** Linear’s pairwise `related` edges and GitHub’s visible `mutex: <group>` labels keep priority intact. A dependency invents an order. Connected components overconstrain pairs. File predictions, body conventions, manual timing and stale config can miss collisions.
- **A cap limits total work.** Reserve workers and checks together under lock so concurrent decisions cannot spend the same headroom.
- **Drains distinguish work remaining, backpressure and quiescence.** Hitting a cap leaves candidates. An empty queue may receive another round. Accepted, blocked and escalated issues produce no input. Read tracker state first, then bound waits by the [counterpart heartbeat](COORDINATION.md#the-bound-is-the-counterparts-heartbeat-not-a-round-count) or issue update time across gaps. Watch for events within that deadline. Fixed rounds and polling once per stale window miss progress. A frozen heartbeat grants no cleanup.

### Integration and checks

- **Branch strategy and parallelism are independent.** Worktrees isolate concurrent work. One PR per issue starts at the base or verified predecessor. Shared branches serialize integration even with parallel workers.
- **Waiting pushes precede new shared review gates** because one sibling push can invalidate a whole gate (ADR-0052). A clean rebase can still break integration. Conflict resolution needs both intents, commits or PRs. Verify generated output against both inputs and repeat generation to expose instability. Preserve manual sections. Block when evidence cannot support both changes.
- **Fixed procedures belong in helpers.** Selection, approval history, worker choice, commit ranges and kept work use `templates/work-loop.sh`. A lock script avoids client refusals of individual commands under Git metadata. The caller retains authority and fallback rules for optional skills. Diagnosis and conflicts have independent [controls](/adr/0059-use-fixed-optional-integrations).
- **The approved criteria define test seams.** A passing gate alone permits tautological tests. Drive optional `tdd` for code, block missing seams and skip prose. Red is a development step. Review judges the diff against requirements.
- **Verify before handing off.** Install from the tree’s lockfile in isolation to exclude global or sibling dependencies. Reserve disk and memory. For bugs and red gates, optional `diagnosing-bugs` requires reproduction and records attempts. A human-only last step stays unavailable unattended. Block unresolved failures with evidence so the drain can continue. Skill errors stop it.
- **Comments explain constraints, intent and workarounds.** Of 229 sampled blocks, 31% restated code. Check added and rewritten comments during implementation, avoiding ticket references, changes to untouched prose and a separate interactive pruning pass.
- **Push makes work remotely reviewable.** On shared branches review the issue’s own range after landing and fix forward. The rollup still gates release. Record the issue head even after the tip moves. Recover a posted handoff and a failed label change separately to preserve assignments and avoid duplicates.

### Independent review and delivery

- **Acceptance and shipping are separate.** Independent review replaces same-session signoff. Humans handle escalations. GitHub closure and Linear automation depend on default-branch merges. Linear uses `states.accepted` after review and reserves `states.done` for integration or release at promotion. Missing mappings leave state untouched. External automation can overwrite atomic label and state writes, so [state is best effort](REFERENCE.md#the-board-has-a-second-writer). Automatic repair could fight a human move.
- **Drafts move one way.** The reviewer marks ready after checking the work to save CI and avoid hiding results on rework. Attribute red CI only with a reproduction or a diagnostic tied to the diff. Block proved outages and escalate uncertainty. Reruns hide flakes. Only an untouched timeout escalation on the same open head qualifies for late pickup under lock without a review lease. Shared identities obscure human replies. Report later failures on accepted work without relabelling.
- **Block by kind.** Among 213 findings on 25 issues, 38% requested extra hardening. Separating impact from blocking policy prevents speculative rounds. Gate, requirement and severe findings always block. Policy can add hardening and style. Edge cases need realistic triggers. Reviewers use ownership, protection, ambiguity and risk to escalate. Count review entries including reclaims against `maxRounds`. Recurring stable blocker IDs require escalation even as totals fall.
- **Read both feedback destinations** because routing can change without migrating comments. Write to one, normally the PR for worktrees or issue for shared branches and pre-PR stops. This keeps round logs off the brief. Shared GitHub identities cannot formally review their own PRs. Use comments and report fallback on refusal. Branch protection remains independent.
- **Hint routing defaults to no new writes.** Route during rework or at acceptance. Committed follow-up policy alone authorizes individual untriaged issues or collections. Use stable problem and component IDs across revisions. Preserve all matches for human reconciliation. Check reads before parsing. Resolve missing collections with the human or list unattended. Finish routing before acceptance because selection skips accepted work.
- **Conversation can supply feedback** while code review stays on the PR. Direct runs read the reference by section. Only coordination needs a second file. Queues can read worker documents through declared dependencies. See [ADR-0025](https://github.com/TitusKirch/skills/blob/main/docs/99.adr/0025-keep-the-work-loops-reference-whole.md), [ADR-0053](https://github.com/TitusKirch/skills/blob/main/docs/99.adr/0053-let-the-work-loops-references-lose-repetition.md) and [ADR-0076](https://github.com/TitusKirch/skills/blob/main/docs/99.adr/0076-keep-coordination-rules-in-a-second-file.md).

## Deferred (v2)

- Richer branch targets beyond `dev` and `branch:<name>`.
- Structured feedback ingestion if conversational feedback proves insufficient.
