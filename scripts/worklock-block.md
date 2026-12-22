Canonical spec for the work loops' single-flight lock. `scripts/gen-skills.ts` writes it
inside each work skill's `<skills-worklock>` element; `pnpm skills:check` fails if a copy
drifts. Edit it here, never in a skill.

Everything below is self-contained: a skill can be installed alone, so it must not link
to another skill or to a file at the repo root.

It is mirrored into the three **units** that take a lock (`implement-issue`, `review-issue`,
`refine-issue`), not into the three queues. A queue cannot run without its worker, so it
**names** the worker's REFERENCE for this spec and keeps it out of its `SKILL.md`.

How a lock is made, stamped, judged and released is `scripts/worklock.sh` and is held by
`test/worklock.test.ts`. This text says which lock a run takes, when, and what its
answer means.

<!-- worklock:body -->

## The single-flight lock

One coordinating clone serves the repository. Run every drain, direct unit and reconcile there, across its main and linked worktrees. Locks live under `$(git rev-parse --git-common-dir)/tituskirch-skills/work/`, including `<loop>.lock` and `<loop>/<ref>.lock`. Only `tree` uses that checkout's own Git dir. Keep this layout for both local stores.

Use the tracker number, Linear key or local file ID as `<ref>`. For private local issues use only the bare decimal number in issue slots, stamps and worktree suffixes. Never include a private path, slug, title or text. Disclose coordination metadata and approved worktrees.

**Use [`templates/worklock.sh`](templates/worklock.sh) inside the repo for every lock step.** Set `$skill` to this skill's directory. Mint one literal ID per run. A drain mints each worker's ID and the worker uses the one in its prompt.

```sh
run=$(sh "$skill/templates/worklock.sh" id)                       # ONCE per run; a literal in every later command — a drain's worker takes the id its prompt names
sh "$skill/templates/worklock.sh" acquire   implement:42 "$run"   # 0 acquired · 10 held · 11 orphaned
sh "$skill/templates/worklock.sh" heartbeat implement:42 "$run"   # 0 refreshed · 12 not this run's any more
sh "$skill/templates/worklock.sh" release   implement:42 "$run"   # 0 released · 12 not this run's
sh "$skill/templates/worklock.sh" judge     implement:42          # 0 free · 10 held · 11 orphaned
sh "$skill/templates/worklock.sh" reap      implement:42 "$worker"   # 0 reaped · free · 12 not that worker's
```

Branch on exit status. `2` means call failure. Held and orphaned reports include path, `host=`, `run=`, `issue=`, `refreshed=`, `age=` and `window=`. **On ownership loss (`12`) stop and report before any further tracker write.**

**Acquire in order** and explicitly release this run's locks in reverse on every exit. A command trap releases too soon.

1. **Drain** (`implement`, `review`, `refine`). A queue holds its loop from reconciliation through batch report. Direct workers run independently.
2. **Tree** (`tree`). Implementers lock before the issue and edits through handoff. A sequential implement drain keeps the lock across workers for its batch. Parallel workers lock separate trees. Each contributor takes only its own `tree`, while the owner keeps the issue lock. A supervisor locks during upkeep.
3. **Issue** (`implement:<ref>`, `review:<ref>`, `refine:<ref>`). Direct and queued workers lock before any lease through handoff, block, verdict or record. Review's lock covers its isolated gate tree. Refine locks even with `refining` off. Work loops skip refinement states. To reconcile labels, assignees or local state, lock the issue, reread state and artifact, write and release. Leave locked issues alone.
4. **Tracker lease** where enabled. Reread under the issue lock. Server leases narrow races but lack compare-and-swap. Local leases offer no cross-clone protection. **Neither local store takes a review lease.**
5. **[Shared branch gate](#the-shared-branch-gate-lock)** (`gate:<name>` or `push:<name>`) for each gate or push.
6. **Local store** (`store`) for each transition. In-tree, protect index and branch tip. Assert the branch, reread state, write and commit only the issue file, then release.

**Private local store.** Follow **Private project store** in `tituskirch-skills-setup`'s REFERENCE for confirmed `resolve.issues`. Hold on unresolved storage. Use the same short `store` lock last for each mutation including allocation, holds, review entries and linkage. Keep long work and publication outside it. Use the station run for store and claim. Verify any separate coordinating tree owner (`treeRun`). Recheck owners, binding, authority, expected hash, state and hold under lock. For transitions use the verified tool through atomic replacement, readback, journal completion and operational checkpoint. Release on every exit. Never use private Git or a tracker commit. On interruption preserve work, drafts and pending proposals. Use setup's locked recovery, reread and hold outside edits or missing history. Never replay a transition.

**Heartbeat** the drain once per issue and the worker's issue and tree together at every step boundary. A drain holding the tree names the current issue with `sh "$skill/templates/worklock.sh" heartbeat tree "$run" <ref>`.

**Contention.** Wait only for gate or push turns below and for `store` (retry about a minute, then stop and report).

- Held drain → exit and report.
- Held issue → stop and report the holder if named. For self-selection or queue intake skip to the next. Never lease, label or comment on it.
- Held tree → stop before tracker writes and report the holder's issue. Drains and unattended runs stop without leasing. A direct attended `implement-issue` offers a separate worktree, explaining the full install cost. Only on yes use `git worktree add` at `<absolute git-common-dir>/tituskirch-skills/work/implement-<ref>` with the issue's branch strategy. Lock that tree before installing or editing, then lock the issue. After confirmed handoff clean up from the original checkout under both locks per **Cleaning up worktrees** in `implement-issue`'s REFERENCE.

**Orphans.** The 14400-second window must cover the longest step. Within it a lock is held, beyond it orphaned. Malformed stamps count as live. For drain, issue, tree and store, `acquire` and `judge` also report orphaned when hc confirms the recorded terminal finished on the same host and core. Other observations (including agent status) and all gate and push records use the window.

Treat an orphan as held except for gate and push pacing below. Never reclaim automatically. A suspended holder may resume and competing removers can both enter. Report **probably orphaned** with host, run, issue, age, path and printed removal command. Unattended, skip that issue in a drain and stop on a drain or tree lock. Attended, offer removal. Only on explicit yes run the printed command and acquire again. Another run may win.

During reconcile a live issue lock rules out an orphan regardless of assignee or age. Leave an orphaned lock and issue unchanged and report. Absence proves only that no local worker holds it. Keep the assignee and age guard.

### Lease assignee

A unit or reconcile ending `implementing` or `reviewing` removes only the assignment that lease added, including on confirmed handoffs, verdicts, returns and reclaims. Without a lease preserve assignees.

1. Before claiming read assignees. Add the runner only if absent and existing assignments can be preserved. Confirm label and assignment. Retain before and after lists and proof of addition in the claim write.
2. At exit under issue lock (also `store` on local), reread claim, assignees and assignment history. Remove only a proven addition still in effect. Preserve later assignments including re-adds of the same account. Reconcile needs the original write evidence or complete history tying assignment to claim. Login, claim actor, age and lifecycle alone prove nothing. Preserve and report uncertainty. Leave existing leftovers for the maintainer.
3. Write and read back lifecycle and assignees together where supported. Failure means `error` with last confirmed state. Never reverse a landed transition or retry assignment alone.

<a id="a-worker-seen-to-end"></a>**Bind the claim under the issue lock.** Confirm by write event ID or complete before/after history showing only expected transitions by the writer. For a multi-event swap join claim ID and final lifecycle event ID with `:`. Use the issue commit in-tree. For private issues use the completed journal sequence after matching binding, number, run, claim, transition and hashes. Missing or ambiguous history proves nothing.

Stamp `heartbeat <loop>:<ref> <worker run> <ref> <proof>`. Later heartbeats retain `claim=`. Implement and review workers include a confirmed start event ID as optional `usageEvent` in the [unit result](#unit-result).

**Witnessed exit.** Only the launching drain that directly observed that worker's exit status or signal through `hc` without a unit result may recover immediately, once per issue before finishing. Silence, waiting for input, timeout, failed lookup, malformed or conflicting result, reported `error` or exit of a second consensus worker do not qualify. No later drain inherits this evidence. Otherwise keep the window.

1. Use `reap <loop>:<ref> <worker run>` and on shared branches reap its `push:` or `gate:` record. Reap only matching host and worker. Issue lock `foreign` (12) leaves the replacement and ends recovery. Exit 2 stops recovery and reports the failed step, including an owner read leaving the lock intact. Never reap tree, store or drain locks.
2. Reconcile under issue lock. Reread issue, claim history and artifact. Bypass age and assignee guards only if reaped `claim=` matches the current claim with no replacement during the worker's life and no later lifecycle transition. Otherwise use ordinary guards. **Private claims never transfer.** Neither age nor exit proves ownership. Only the proven original run may resume or release a private claim. Otherwise hold for operator reconciliation.

Failed required reads, writes or readbacks stop recovery for that issue without retry this run. Keep unpublished work. Report per issue the observed exit, each reaped owner and confirmed tracker state. On failure name the step, lock disposition, last confirmed state and, after failed readback, unknown current state.

**Other machines** may work only under a coordinating claim. The coordinator locks the issue and takes any lease first, heartbeats throughout and releases after handoff. Remote workers never lock, write leases or reconcile. Stop before another tracker write on released or orphaned claims. Private workers must also verify the same binding and operational state. Independent clones are unsupported even on one host. Never rely on detection or reconcile guards to protect against them.

**Changing versions or labels**

- Finish every earlier drain and direct run first. Older copies can lock different paths, omit tree or store locks or delete stale locks.
- Missing label queries can succeed with empty results. Use setup’s mapping preview and confirm required migrations before retiring old names.
- Enable `reviewing` only when all drains understand it. Older drains review straight from `awaitingReview`, compete on verdicts and miss `reviewing` orphans.

### The shared-branch gate lock

Apply to every `branch:<name>` gate and push, direct, sequential or parallel. Skip for `worktree`. Multiple gates may run together, as may multiple pushes (remote settles by push → rebase → retry). Waiting pushes precede new gates.

- Review takes `gate:<name>` **before fetching and recording the gate tip** through verdict label move or private verdict readback. On `10` a push waits or lands and review holds no gate.
- Implementer or supervisor takes `push:<name>` only for the push, after rebasing onto the fetched tip and passing checks. On `10` a gate runs and the waiting record keeps new gates out. Keep work unpublished in its tree under `implementing`. Release after landing or rejection, before any rebase. If the tip moved, rebase, check and take another turn.
- Release on every other exit too.

Each wait call lasts at most about nine minutes.

```sh
sh "$skill/templates/worklock.sh" wait push:dev "$run" 42   # 0 this run's turn · 10 still held
```

Heartbeat all other locks before **every** call including the first. `12` stops the run before waiting or pushing. On `10` with positive `left=` repeat with the printed `began=` value as one more argument.

- After one stale window a push gets `0` with `overtaking`. Push and report named gates. Overtaken reviews rerun their gates.
- Never force a gate past a push. At `10` with `left=0` give no verdict, leave or return the issue to `awaitingReview` and report the push.
- Orphaned records alone do not block (`0`). Report them and the printed removal commands. Only a human removes them.

Recheck the tip before verdict. Pacing cannot exclude humans, other clones or overtaking pushes.
