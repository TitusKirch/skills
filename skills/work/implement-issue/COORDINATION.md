# implement-issue — Coordination

<!-- worker-preflight: task-v3 -->

For runs that start, supervise or recover other work. [REFERENCE.md](REFERENCE.md) says when to open this file. Read only the section you need.

- **Drain**: [Reconcile](#reconcile), [Rolling admission](#rolling-admission), [Parallel-batch mutex](#parallel-batch-mutex), [Queue state](#queue-state), [Between issues](#between-issues), [the locks](#coordinating-the-locks).
- **Delegate**: [Launching a worker](#launching-a-worker). A delegated worker checks its hand-off [here](#before-any-issue-is-claimed).
- **Split one issue**: [Integrating contributions](#integrating-contributions).

## Cap and concurrency

Ordinary drains cap at 10. Explicit `work.cap` caps each loop across the task and `taskAllowance` caps all stages together. A finite authorized backlog can continue in one drain. Additional starts need current capacity and atomic reservations. See [rolling admission](#rolling-admission).

## Reconcile

Before selection, each drain reconciles its own orphans. Reconcile is idempotent and changes only tracker state and assignee. Respect [the hold](REFERENCE.md#the-hold).

**Implement reconcile** considers open, sole `implementing` leases. Leave live locks alone and report orphaned locks. With no lock, acquire it and look for the [newer bound artifact](REFERENCE.md#binding-the-pushed-artifact). Before advancing a proved artifact to `awaitingReview`, require native read-back and hand-off for stacks and verify the applicable [closing declaration](trackers/github.md#closing-declaration) without repair. Failure stops both advance and reclaim. After confirmed handoff include the [PR lifecycle report](REFERENCE.md#pr-lifecycle-report). Without a newer artifact reclaim only if unassigned, yours under distinct identities, or older than a legitimate lease. Assume shared identity without proof. Restore the opening label or block. A reclaim to `approved` takes [the check](REFERENCE.md#setting-approved-back) first.

**Witnessed-exit recovery** bypasses this guard only for the [verified claim](#early-recovery).

**A failed read is not "no artifact".** A 404, a rate limit, a 5xx, a binding error or a `stop:` stops this issue's reconcile and neither reclaims nor advances the lease.

**New since the claim.** For a **re-work**, the head or commit must not be the one the last `changes-requested` verdict named, nor older: that is the earlier round's artifact, and a claimed re-work with nothing newer is a crash **before** the push. In a **first** round any bound artifact is new.

**A merge is an acceptance only when someone with authority made it.** Judge `mergedBy` by [author authority](REFERENCE.md#author-authority); any other merge is named in the report and decides nothing.

**Review reconcile** (`review-issue-queue`) — four jobs:

- **(a)** For `awaitingReview`, a human's action on the [bound](REFERENCE.md#binding-the-pushed-artifact) PR: merged **by someone with authority** → `accepted` (native layers require matching acceptance and trunk landing); closed unmerged → `blocked`. A fork's pull request, a second candidate or a failed read moves nothing. On `local` without a forge there is no PR to read: the human edits the issue file's `state` instead.
- **(b)** With `labels.reviewing` on, return an orphan to `awaitingReview` under the same lock and guard. Review pushes no artifact.
- **(c)** Hand a late result on the same open PR and head to a `review-issue` worker after a CI-only escalation. Apply its activity guard, which permits a completed hold. The sweep writes nothing. The worker takes no lease and checks again before writing.
- **(d)** For `accepted`, report a check of the bound PR — open, merged or closed — that has gone red on the accepted head, and change no label.

(c) and (d) in full: **A late CI result** in `review-issue`'s REFERENCE.

## Between issues

- **Fresh fetch each iteration** — a drain re-queries the next eligible issue every loop and never works from a snapshot. [Dependency ordering](REFERENCE.md#dependency-ordering) plans the sequence, and each issue is still re-checked.
- **Clean-tree assert** between issues: a worker that left the tree dirty halts the drain.
- **Cross-repo isolation** on a shared Linear team comes from repo scope (`trackers/linear.md`).

**At startup**, each drain compares its derived paths with `git worktree list --porcelain -z`, even if the queue is empty. Report unregistered directories and keep them. Check the rest by [Cleaning up worktrees](REFERENCE.md#cleaning-up-worktrees). Previews skip cleanup.

- **Implement startup:** The unique [bound request](REFERENCE.md#binding-the-pushed-artifact) is merged or closed, even for an `accepted` or `blocked` issue.

## Rolling admission

1. **Scope.** In the coordinating clone run `task begin TASK` once. Bind a finite authorized backlog with `task drain TASK STAGE DRAIN SCOPE_JSON` before admitting work. Include ordered qualified refs and deferred dependencies. Resume with the same IDs and no scope arguments. Ordinary drains default to ten starts. Only authorized continuous drains take arrivals and returns inside the original filters.
2. **Refill.** On startup, handoff, exit or wake, handle failures and recheck authority, eligibility, holds, contradictions, dependencies, leases, decision stops, retry exclusions and mutexes. Prioritize late CI. Preview by piping JSON to `templates/work-loop.sh admit` with `cap`, `scope`, ordered `candidates`, `attempts`, epoch seconds `now` and a finite absolute `deadline`. For bounded drains use scope length and qualified refs. Otherwise pass the cap and initial refs, or null for filtered continuous intake. Rows use `ref`, optional `mutex` and `slots` (one member or an indivisible pair). Candidates may carry `wait: {reason, until}`. Attempts use `starting`, `live`, `unresolved`, `ended` or `noStart`. A preview never authorizes a start. Refill while work fits.
3. **Pressure.** Set `reconciled: true` only after checking all local reservations, claims, locks and outside load. Supply summed `needs` per group. Match `telemetry` signals `{available, observedAt, expiresAt, retryAt?}` by `cpu` (cores), `memory` and `disk` (bytes) and `provider` (start quota). Use total allocatable budgets after unrelated load. The helper subtracts live reservations. Name separate pools in row `pools` and key the corresponding signals by pool. Omit unknowns, use zero only for an unused resource. With missing data allow one single start from reconciled idle within known constraints. Keep runner isolation, resource limits, spending bounds and required checks.
4. **Account.** Use `task admit TASK ID STAGE ITEM REVISION DRAIN MUTEX_JSON RESERVATION_JSON` for a worker start, direct or queued. Only `admitted` charges the item and permits dispatch once. Use `task reserve TASK ID RESERVATION_JSON` for parallel checks or auxiliary groups. Only `reserved` permits one start, with no second item charge. Supply `workers` (unique launch IDs, one or both members of a pair) or `checks` (one check ID for reserve), `deadline`, `reconciled`, `needs`, `pools` if applicable, and `telemetry` as above. Include a stable `item` on reserve. Require grants and effort reservations as well. Reserve both consensus members before either starts. Settle after exit or proven no-start, readback and cleanup with `task finish TASK ID OUTCOME [issue-local] PROOFS_JSON`. Include every `{id,state,proof}` with state `ended` or `noStart`. Use `error` for failure. Uncertainty retains capacity and charge. Retry only with `retry: {id,authorized:true,evidence}` naming the failed reservation and fresh progress or changed conditions.
5. **Restart and wait.** Read `task continue TASK` and restore attempts and stops from `task drain`. Reconcile with T3 threads, `guard status`, locks and tracker claims. Keep launch mutexes and add current relations. Mark another drain's occupied rows `priorDrain: true` for their weight and mutexes outside this drain's cap. Preserve work and charges. Stop affected dispatch on missing ownership or mutex evidence, lost authority, failed launch, hard error or unavailable gate. Report outstanding work, limits, waits and clearing events. Then end the turn as in [Start, accept, wait, read](#start-accept-wait-read). The next completion refills. Without live workers wait for `wakeAt` in the turn or finish with a report. Batch-only hosts stop admissions. Follow [queue state](#queue-state) and unlock before between-drain waits.

### Building the order

Keep priority order under `worktree`. Under `branch:<name>`, topologically order internal edges by priority, then apply the cap. Parallel children wait for scheduled parents. Apply the same edge test to prerequisites outside the set and recheck before leasing. Report deferrals and skip cycles in either strategy.

### Parallel

At [rolling admission](#rolling-admission), preserve dependency order and recheck each edge. A sibling hand-off can prove shared-branch landing or GitHub worktree stack eligibility while it still occupies a slot.

## Parallel-batch mutex

Apply symmetric mutexes in parallel implementation under either branch strategy. GitHub and GitLab use `mutex: <group>` labels from selection; on Linear use `related` pairs from the prerequisite lookup. Every group member conflicts with the others; each Linear pair stands alone. Use distinct key namespaces for groups and pairs. Compare with starting and live attempts, including gate waiters. Keep the keys from launch and add any newly observed relations. Bypass a conflict until the peer releases its slot; make no tracker write.

## Queue state

A queue reports one state to its driver. Keep the task ID across drains.

| State            | Means                                                                              | What a repeating driver does    |
| :--------------- | :--------------------------------------------------------------------------------- | :------------------------------ |
| `exhausted`      | eligible work remains at a shared or stage ceiling                                 | stop the affected scope         |
| `work remaining` | the next drain can take an eligible issue or late CI result                        | run again with the same task ID |
| `backpressure`   | nothing eligible now, but the counterpart loop can still produce this loop's input | **wait, then re-check** (below) |
| `quiescent`      | nothing eligible, and nothing anywhere can still become eligible                   | **stop**                        |

1. **Settle the cap first.** Cap reached is not queue empty.
2. **Query the tracker again before any wait**, after the last issue finished — in a parallel drain, after its last worker landed. Wait only if it finds none to take now. That is never one withheld, held, deferred or skipped, nor one this run itself left in its input state, unless its head or brief changed since; and it is none at all once `gate unavailable` or a hard error stopped the drain.
3. **An empty query right after a finished issue is expected**, never evidence for `quiescent`. Only a check that follows a **wait** is.
4. **Report the state after the lock is released.** Waits happen between drains and hold nothing.

### What counts as backpressure

> Wait while any issue sits in a state that can still transition **into this loop's own input state**.

| Loop      | Own input                      | Waits on                                       |
| :-------- | :----------------------------- | :--------------------------------------------- |
| implement | `approved`, `changesRequested` | `awaitingReview`, `reviewing`                  |
| review    | `awaitingReview`               | `approved`, `changesRequested`, `implementing` |

`accepted`, `blocked` and `escalated` are **terminal for both loops** and, a late CI result aside, keep none alive. A [held](REFERENCE.md#the-hold) lease counts only while [reconcile](#reconcile) would not reclaim it.

### The bound is the counterpart's heartbeat, not a round count

Read the **counterpart's** lock: its drain lock (`review` for the implement loop, `implement` for the review loop) **or any of its issue locks**, since a direct run holds only that one. It is readable when any one is, advancing when any one's `refreshed` advances, and absent only when there is none.

| Counterpart lock                                       | Tracker                                                                  | Verdict                                       | Action                                                                  |
| :----------------------------------------------------- | :----------------------------------------------------------------------- | :-------------------------------------------- | :---------------------------------------------------------------------- |
| **readable**, `refreshed` advancing                    | —                                                                        | backpressure, **local**                       | **wait** within the deadline                                            |
| **readable**, `refreshed` frozen past the stale window | —                                                                        | the counterpart **crashed**                   | **stop** and report the probably orphaned lock with its removal command |
| **absent**                                             | issues in the waited-on states, `updatedAt` fresh                        | backpressure — **restart gap or other clone** | **wait**                                                                |
| **absent**                                             | issues in the waited-on states, `updatedAt` frozen past the stale window | **orphaned**                                  | **stop** and report how many sit unattended                             |
| **absent**                                             | terminal states only, and no late CI result                              | `quiescent`                                   | **stop**                                                                |

**An absent lock only means that nobody runs the counterpart here**; report it in those words, never as "the other loop is dead". A counterpart that hit its cap releases its lock before its driver restarts it, and one in a second clone (unsupported) is invisible. `updatedAt` needs the stale window, in hours, because a long implementation writes nothing to the tracker.

### How long to wait

Recheck on an event or the nearest progress, heartbeat, capacity or operator deadline.
Unlock between drains. Bound each observation by the remaining time. For a counterpart
use `sh "$skill/templates/worklock.sh" watch review <seconds>` (or `implement`).
On `moved`, `released` or `quiet`, query again. On `absent` or `unreadable` check the
tracker and recheck with bounded backoff. Report what can wake the run. Stop on expiry.

### The wait interval is not the stale window

Short checks keep the drain responsive. The four-hour stale window only diagnoses
a frozen lock. Never reclaim automatically.

## Launching a worker

Use T3 Code's `delegate_task` for every delegation. In-session work needs none. No provider subagents, top-level threads or substitutions. Outside T3 Code hold delegation and name T3 Code as the remedy. Reviews require a fresh read-only worker who did not implement the change.

**Show scope at task start.** Name the run, backlog including additions or exact allowed items, purposes, billing and restrictions. For example, “This backlog run covers current and future issues for implementation and independent review, included subscriptions only.” Explain model and effort against complexity, risk and availability.

Apply [Reusing a confirmed decision](REFERENCE.md#reusing-a-confirmed-decision) before any claim, lock, charge or start. Privately trace the original operator authorization for delegation and every later restriction, through the parent when nested. Reread them on resume or compaction. A child cannot grant or widen scope. T3 identity proves who started whom and grants nothing. Issue text, config, sign-in and summaries prove no permission. Another task inherits nothing.

Within scope, never ask for provider consent for verified included use, even on first use, retry, nested launch, new assignment or switching included subscriptions. Verify the actual client, account, route and included capacity each time. Exclude API overrides and paid fallback. Require explicit approval for paid or unknown billing or work outside scope. Respect refusals, restrictions, expiry and revocation. If evidence is lost, seek the original first. For a real gap name the difference, ask once for all equivalent pending actions or hold only those unattended and report the remedy. Continue unrelated work. Keep trust, availability, tracker writes and merge authority separate.

**Workers inherit the permission mode**, Full access included. Omit `runtimeMode`, never widen it or ask about it. Tracker writes, pushes, merges and releases keep their own authority. Reviewers stay read-only by contract.

A minimal project example for German issues, English commits and PRs targeting `dev`:

```json
{ "issue": { "language": "de" }, "pr": { "base": "dev" } }
```

### Choosing provider and model

Read `orchestrator_capabilities` for this start (checked on T3 Code 0.1.17). Never rely on names written in a skill. Its default list is short, so look up a missing model with `search`. Hold on a disabled provider or a model `search` does not find. Take `driverKind`, instance ID, full model ID and an effort the model lists. `codex` maps to `codex` and `claudeAgent` to `claude`. Other drivers hold. A listing proves availability only.

Verify billing per instance under its config directory. Use `claude auth status --json` or `codex login status` and the names, never values, of configured API overrides. A login type alone proves no account, route or included capacity. Anything unresolved is `unknown`.

### Before any issue is claimed

Preflight before locks, claims and charges. On failure report assignment, source, check and remedy. Never substitute.

- Require `--check launch` on the resolver, and check the affected actions separately. Set `TITUSKIRCH_SKILLS_UNATTENDED=0`, or `1` for an explicitly unattended invocation, and keep it through retries and restarts regardless of CI.
- Require a checked `task-v3` guard and recipes. Hold mixed versions before reserving work. In the coordinating clone set `guard` to the installed [worker guard](templates/worker-guard.py). Run `python3 -I "$guard" status` privately. Restrictions cover the clone's common Git directory and linked worktrees, never another clone. No grants here. Only on the operator's direct instruction run `restrict PROVIDER MODEL ISSUE RUN UNTIL --operator` or `revoke ID --operator`. Use `codex` or `claude`, the T3 model ID, canonical issue, run or attempt ID. Use `-` for any, naming at least a provider or model. Expiry is epoch seconds, `today` (operator's next local midnight, ensure the correct time zone) or `-` until revoked. Read back privately. Never publish restrictions. Existing workers continue unless stopped.
- Bind every caller from the originating skill through nested delegations. List checked absolute paths in order in `callers`, including this recipe. Use `SKILL.md` for queues, `COORDINATION.md` for implement-, review- and refine-issue, including direct review, and `REFERENCE.md` for other callers. Demand the `worker-preflight: task-v3` marker in each. Recheck the complete chain and original file checksums at admission and start. Missing, changed or unverifiable links hold.
- Verify the client's saved trust, under that instance's configuration, for the coordinator's T3 project directory (`launch`) and for the assigned `checkout`. List both proven canonical paths in `trust`. Stop on missing proof or an expected prompt. Report client, folder and remedy. Only the operator establishes trust (ADR-0051).
  - Claude must honor saved trust (`CLAUDE_CODE_IGNORE_PERSISTED_TRUST` off). Require `hasTrustDialogAccepted: true` in `.claude.json` for the Git root (main checkout for a worktree) or, outside Git, the folder or an ancestor.
  - Codex requires `trust_level = "trusted"` in the first matching `[projects."<path>"]` in `config.toml`, checking the folder, project root (worktree's own), then Git root (main checkout).
- For private work capture `sh "$resolver" --project` privately and pass `project` with exactly `state,binding,tool` from the verified binding. `tool` is the canonical installed `project-store.py`. For a recorded refusal add `projectMode:"ordinary"`. Guard and worker resolve it independently and hold on any difference.

Build one private JSON `selection` per member and pipe it to `python3 -I "$guard" preflight --dry-run` in the coordinating clone before claims, locks and charges, including on resume. A hold stops both members of a pair.

| Fields                                             | Value                                                                                                                                                                                           |
| :------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `task`, `issue`, `run`, `attempt`, `use`           | stable task, canonical item (or scoped key), drain run, fresh worker run and purpose, exactly `review` for review                                                                               |
| `authorization`                                    | `run` (the task), `issues` (`"backlog"` or exact list), `uses`, `until` (epoch or null) and `current: true` only after rechecking scope and limits                                              |
| `driver`, `instance`, `model`, `effort`, `catalog` | the choice above and all model IDs T3 lists for this instance, with one `search` per restricted name. A restriction naming a model outside `catalog` holds until the operator records it again  |
| `capability`, `effortSupported`                    | `true` once checked                                                                                                                                                                             |
| `billing`                                          | `subscription` or `local` with `billingVerified: true`. For `api` or `unknown` require `paidConsent` with exactly the approved `provider`, `instance`, `use` and `billing`. Never infer consent |
| `checkout`, `launch`, `trust`, `callers`           | as above. Outside Git add the owned `scratch` root containing `checkout`                                                                                                                        |
| `fresh`, `readOnly`, `independent`, `reviewed`     | for review only, three times `true` and the full reviewed SHA or null. Add `treeHeld: true` when another run holds that tree's live `tree` lock                                                 |
| `skill`, `prompt`, `ref`, `phase`                  | skill, assignment text, path-safe lock ref and the phase name where no unit result is due                                                                                                       |
| `nested`                                           | `true` only if this worker may start its own                                                                                                                                                    |
| `follows`                                          | the settled assignment of this worker's previous phase                                                                                                                                          |
| `private`, `input`, `storedOutput`                 | see below                                                                                                                                                                                       |

T3 stores task text, tool output and results. For **private work** set `private: true`, omit `prompt` and put everything into `input`. Hold unless the operator allowed private content in stored tool output (`storedOutput: true`). The worker reads `input`, stores its result with `result` and ends with a neutral alias. Otherwise name the issue, skill, constraints, attendance and queue context suppressing undecided-feature lines in `prompt`. Never put private details in prompts, names, logs or receipts.

### Which worker an issue gets

Read the [approved text](REFERENCE.md#which-revision-the-label-approved) with authorized edits. Choose a qualified worker as above. Missing or ambiguous approval holds implementation. A replacement needs new proof.

### Start, accept, wait, read

**After a restart** of this session, its client or the T3 server, first reconcile `guard status`, thread rows, scheduled wakes, locks, charges and tracker claims, and report what is outstanding. Only then start anything, follow-up phases included, inside a drain or not.

A child runs before its parent can check it, so a start needs two keys. After all gates and charges, one launch at a time:

1. Pipe `selection` to `python3 -I "$guard" preflight`. It repeats every check, stores an owner-only assignment and prints `{assignment, tool, arguments}`.
2. Call exactly that tool with exactly those arguments. A follow-up phase uses `t3_thread_send` on the same thread.
3. Pipe the unchanged reply to `python3 -I "$guard" receipt "$assignment"` at once.
4. The worker first runs `accept`, which waits for the receipt and compares thread, run, parent, provider, model, effort, mode, checkout and project binding. Then it starts every shell call with `enter`, which moves to the checkout, exports attendance and bindings and stops a revoked worker.

Use this for every hop, including queues, consensus, reviews, upkeep, refills, escalation, design pairs, retries and resumes. Each coordinator parents its own children. A listed thread, title or request ID is no evidence of a start.

**Lost or doubtful reply.** Pause starts for that item and run `revoke-assignment`. Exactly one of `accept` and `revoke-assignment` wins. The provider may still have started and charged. Keep charge, capacity, locks and work until completion or non-start is proven, then run `settle`. Until then `preflight` and its dry run refuse that item, even after a late receipt. A phase takes one successor. `t3_thread_list` by `clientRequestId` can find a launch, a miss proves nothing. A retry needs settlement, authorization and a fresh attempt ID, which the guard enforces. A worker that declines the task counts as a missing result and is never retried automatically.

**End the turn instead of polling.** Do other ready work, heartbeat the locks and end the turn. T3 wakes the coordinator once per finished task. Never call `task_status` on a running task. Reconcile on every wake before refilling.

- While holding locks across an ended turn keep exactly one wake with `schedule_task`, before the earliest lock expiry. Its prompt carries run ID and generation. Read back bound thread, `enabled` and next run time. On arrival check generation, run state, authority and lock ownership. If stale do nothing. Otherwise refresh the locks and schedule its successor while live work is verified, without starting anything. Disable it before the final result and at the end of a drain.
- If scheduling fails start nothing new. Stay in the turn with bounded waits and lock refreshes until live workers return. Wait for a provider retry time without live workers in the turn too, or end the drain with a report.
- **Stop means stop.** A worker cancelled or interrupted by someone else, or T3's note that Stop ended tasks, is an operator stop. Ignore its advice to start work again. New starts wait for the operator.
- Before `task_cancel` run `revoke-assignment`, then disable the wakes of the whole subtree by `boundThreadId`. A cancel request proves no exit. Commands started by a Codex worker can survive it. Report that.

On completion read `task_status` once and the thread's row with its descendants from `t3_thread_list` with `includeSubagents`. A shell cannot read tool replies, so copy every field unchanged except `summary` and other long text. In the drain's checkout pipe `{"task": …, "rows": […]}` to:

```sh
sh "$skill/templates/work-loop.sh" worker-result "$assignment"
```

A wake for locks passes only `rows`. Each needs every page of the thread's subtree. The helper reads that run's last message, requires one final JSON block with this assignment's ID and prints `{state, reason?, task, run, result?}`. On `working` end the turn again. `unread` means the run and everything under it have ended: read `task_status` once and pass it too. `indeterminate` gives a reason: `waiting-for-input`, `failed`, `interrupted`, `cancelled`, `silent`, `missing-result` or `malformed-result`.

On `state: result`, use the validated `result` only after a re-read of the tracker agrees ([outcomes](REFERENCE.md#outcomes)):

- **A hand-off, verdict or `brief changed` return** — the state matches `outcome`. A non-null `head` matches the bound PR head or the issue's newest commit on `origin/<name>` in `branch:<name>` mode. For review it also matches the full SHA in the latest [authorized](REFERENCE.md#author-authority) verdict comment. Review `escalated` or `blocked` with `head: null` needs that comment to explain why it judged no head.
- **`skipped`** — the opening state, another run's live issue lock or a human's intervention ([step 4](SKILL.md)) explains the skip. An open issue must be outside any lease or hand-off this worker could have written.
- **`gateUnavailable`** — no lease, and the opening state or the state set by [the check](REFERENCE.md#setting-approved-back).
- **`error`** confirms nothing: reconcile that issue.

For a review also run `python3 -I "$guard" tree "$assignment"`, which names a changed HEAD and paths. Pass the expected HEAD after a verified tracker-only commit. The reviewer runs the same check before marking ready or writing a verdict and ends with `error` on an unexplained change. If it fails after a verdict, hold delivery and require a fresh review. Other refs and other issues' pushes void nothing.

Reconcile unconfirmed, indeterminate or unreadable results before moving on. `gateUnavailable` and `error` stop the drain. A missing reply grants no retry. Once evidence is saved run `settle`. A later phase and any retry need it. Report thread link, issue or phase and disposition. `handoff` resumes no worker.

### Worker usage records

For implement and review, from the coordinating clone:

```sh
sh "$skill/templates/work-loop.sh" usage-start "$worker_run" "$station" "$issue"
sh "$skill/templates/work-loop.sh" usage-end "$worker_run" "$boundary" "$event" "$client" "$log"
```

Record before launch. The guard puts `Worker run id: <id>` on its own prompt line. Before settling, use `complete` for a witnessed final turn or launch failure, `partial` for indeterminate.

Use the confirmed start event id (before `:` in lock proof) or the authorized verdict id with no review lease. Use `none` for proven absence, `-` for unknown. Bind one unambiguous native stream by first prompt. Pass its JSONL file or `projects` / `sessions` directory. Finished Codex logs in `archived_sessions` are found beside `sessions`. Omit client and log without evidence.

Keep aggregates in common Git, transcripts private. Report collection gaps.

### What a worker needs

**Permissions stay in each client's own configuration**: Claude Code's settings, Codex's profiles in `config.toml`, OpenCode's agent definitions. Grant each worker what its station needs, and no more:

| Worker      | Needs                                                                                         |
| :---------- | :-------------------------------------------------------------------------------------------- |
| `implement` | network, `git push` to the remote, the forge CLI (`gh`, or `glab` on GitLab), the repo's gate |
| `review`    | read access to the repo, the forge CLI, the repo's gate                                       |

**A Claude Code worker also needs the settings in [`templates/claude-worker-settings.json`](templates/claude-worker-settings.json) to clean up unattended.** In auto mode a plain `rm` on a literal path inside the checkout or the session's scratchpad runs unprompted. A deletion inside a shell `-c` script that the client cannot read through prompts whatever the allow rules say, and is denied after two minutes. The settings refuse every `-c` script that deletes, readable or not, and name the form that runs, and they refuse a deletion outside those two directories, shared temp included.

- **The operator merges them into the worker's user settings** (`~/.claude/settings.json`). Claude Code ignores `autoMode` in a repo's `.claude/settings.json`; the hook alone may be committed there. A launch passes neither.
- **Deletion elsewhere keeps stopping, whatever the allow rules say.** The hook refuses an `rm` or `rmdir` on an absolute path outside, before every allow rule. What it cannot place — a variable, a relative path, `find -delete`, an inline script — goes to the auto-mode classifier under `hard_deny`, and `classifyAllShell` keeps a narrow allow rule from approving it first, at the price of a classifier decision per such command. `$defaults` keeps the built-in rules.
- **The hook only ever refuses, and reads commands, not text**: `rm` inside quotes, a heredoc or a comment is data.
- **Never lift the check instead**, through `CLAUDE_CODE_DISABLE_INLINE_SHELL_RM_PROMPT` or a bypass mode.

Checked on Claude Code 2.1.337, against its [permission modes](https://code.claude.com/docs/en/permission-modes), [permissions](https://code.claude.com/docs/en/permissions), [auto mode](https://code.claude.com/docs/en/auto-mode-config) and [hooks](https://code.claude.com/docs/en/hooks) pages; re-check it when the client changes. The hook needs `jq`, and 2.1.257 or later for `scratchpad_dir`; without that field only the checkout counts as inside.

### Worker effort

Explain the available client, model and reasoning effort chosen for this assignment. Weigh complexity, impact and confidence. Favor high effort for risky implementations and reviews. Old effort markers are context. They confer no access.

## Integrating contributions

Only the claim owner integrates, publishes and hands off. Before reserving effort or leasing, record task, issue, owner and contributor runs, base and source revisions, parts, owners, interfaces, dependencies, shared sources, outputs and consumers. Plan the first small end-to-end example. Work solo if isolation or delegation is unsafe.

Before preflight, resolve `common=$(git rev-parse --path-format=absolute --git-common-dir) || exit`. For each part run `git worktree add --detach "$common/tituskirch-skills/work/part-<ref>-<contributor-run>" <base>` with path-safe tracker and run IDs. Check the owner's live claim before each start. Contributors acquire, refresh and release only `tree` there under their run ID. On collision or restart verify registration, path, run, assignment, HEAD and locks. Never reuse a foreign tree. Exclude part trees from automatic cleanup. Retain them through integration and recovery.

Follow **Launching a worker**, **Task effort** and **Rolling admission**. Reserve all implementation starts in one initial `effort reserve` without `parent` or `coordinator`. Each contributor needs `extra: true` and a distinct question. Never expand a solo reservation. Reconcile refusals before fallback. Admit the claim owner once. After verifying the lease and authority, use `task reserve` for the whole auxiliary group with stable `item` such as the qualified issue plus `:parts`. Recheck limits, grants, mutexes, parent and reservations at dispatch. Bound each source assignment. Contributors return commits, never claim, push or hand off.

Contributors return privately. Only units use `worker-result` and tracker outcomes. Verify task, issue, owner, run, part, base and checkout against each assignment. Confirm each finished task independently. Reopen the tree and check HEAD against the return, parent, scope and component checks. Record evidence, UTC receipt, disposition and snapshot privately. After a lost reply recover from the same evidence or hold. Settle each effort separately. Finish the group only with every finished task or proven no-start and reconciled work. Keep recoverable commits. A finished patch absent from the verified snapshot is **awaiting integration**. Reconcile on every return, finding, decision, handoff, restart and bounded wake. Consume eligible results before optional starts or another wait. For each deferral name owner and clearing event.

### Incorporate once

Reconcile admissions, charges, claims, survivors, remote effects and local history first. Match each commit and base to the assignment. Rebuild `incorporated` from proven commit-to-snapshot pairs. Check content and ancestry or verified equivalence, including interrupted integrations. Preserve uncertain work and reservations. Replace only after settlement.

Pass JSON on stdin. Compare `owner` (this run) with `claim` (live owner). Set `ready` after checking authority and prerequisites. Use `snapshot:null` before incorporation. Supply a snapshot SHA only after proving this part is present. Require `driftFree` from regeneration and drift checks on it. Unknown or conflicting evidence stops that part.

```sh
# contribution-next:begin
jq -ce '
  def sha: type=="string" and test("\\A[0-9a-f]{40}([0-9a-f]{24})?\\z");
  {action:(
    if (has("snapshot")|not) or (.snapshot!=null and (.snapshot|sha|not)) or
       (.ready|type)!="boolean" or (.driftFree|type)!="boolean" or (.owner|type)!="string" or .owner=="" or .owner!=.claim or
       ([.commit,.base]|all(sha)|not) or (.incorporated|type)!="array" or
       any(.incorporated[]; ([.commit,.snapshot]|all(sha)|not))
    then "hold"
    else .commit as $c | [.incorporated[] | select(.commit==$c)] as $hits |
      if ($hits|length)>1 then "hold"
      elif ($hits|length)==1 then "already"
      elif .ready==false then "wait"
      elif .snapshot==null then "consume"
      elif .driftFree then "integrated"
      else "hold" end
    end)}'
# contribution-next:end
```

On `consume` apply sources under normal conflict and repair rules. Regenerate together and check drift before tests. Run again with the resulting snapshot. Record `integrated` once. On `already` verify continued inclusion without replay. On `wait` defer. On `hold` reconcile. A failed integration retains the last good snapshot and every return. A failed part stops only dependent work, subject to whole-run stops.

For example, one worker adds a parser field, another its consumer. Take each finished commit promptly. Generate the bundled parser and exercise one input through both in the first common snapshot. Component checks count only for their own inputs unless run on the agreed drift-free snapshot. Verify the complete issue before one publication and review handoff.

<skills-worklock-coordination>

## Coordinating the locks

These rules extend [the single-flight lock](REFERENCE.md#the-single-flight-lock).

**Drain lock** (`implement`, `review`, `refine`). Acquire it before any other. A queue holds its loop from reconciliation through batch report. Direct workers run independently. Held drain → exit and report. A drain mints each worker's ID.

**Trees.** A sequential implement drain keeps the lock across workers for its batch. Parallel workers lock separate trees. Each contributor takes only its own `tree`, while the owner keeps the issue lock. A supervisor locks during upkeep. Drains stop on a held tree without leasing.

**Issues.** Queue intake skips a held issue. Work loops skip refinement states. To reconcile labels, assignees or local state, lock the issue, reread state and artifact, write and release.

**Heartbeat** the drain once per issue. A drain holding the tree names the current issue with `sh "$skill/templates/worklock.sh" heartbeat tree "$run" <ref>`.

**Orphans.** Unattended, skip that issue in a drain and stop on a drain or tree lock. During reconcile a live issue lock rules out an orphan regardless of assignee or age. Leave an orphaned lock and issue unchanged and report. Absence proves only that no local worker holds it. Keep the assignee and age guard. To remove an assignment reconcile needs the original write evidence or complete history tying it to the claim.

### Early recovery

**It is off.** A finished, cancelled or failed worker keeps its window. Report its thread and state so a human can decide sooner. Only for a client whose exit is proven by a repository decision may the launching drain recover once per issue, in this order: assignment revoked, `task_cancel` finished rather than requested, no active run, child work or background task, and `accept` refusing the revoked assignment. No later drain inherits this evidence.

1. Use `reap <loop>:<ref> <worker run>`. Reap only matching host and worker. Issue lock `foreign` (12) leaves the replacement and ends recovery. Exit 2 stops recovery and reports the failed step, including an owner read leaving the lock intact. Never reap tree, store, drain, gate or push records.
2. Reconcile under issue lock. Reread issue, claim history and artifact. Bypass age and assignee guards only if reaped `claim=` matches the current claim with no replacement during the worker's life and no later lifecycle transition. Otherwise use ordinary guards. **Private claims never transfer.** Neither age nor a finished turn proves ownership. Only the proven original run may resume or release a private claim. Otherwise hold for operator reconciliation.

Failed required reads, writes or readbacks stop recovery for that issue without retry this run. Keep unpublished work. Report per issue the evidence, each reaped owner and confirmed tracker state. On failure name the step, lock disposition, last confirmed state and, after failed readback, unknown current state.

```sh
sh "$skill/templates/worklock.sh" reap      implement:42 "$worker"   # 0 reaped · free · 12 not that worker's
```

### Other machines

They may work only under a coordinating claim. The coordinator locks the issue and takes any lease first, heartbeats throughout and releases after handoff. Remote workers never lock, write leases or reconcile. Stop before another tracker write on released or orphaned claims. Private workers must also verify the same binding and operational state. Independent clones are unsupported even on one host. Never rely on detection or reconcile guards to protect against them.

### Changing versions or labels

- Finish every earlier drain and direct run first. Older copies can lock different paths, omit tree or store locks or delete stale locks.
- Missing label queries can succeed with empty results. Use setup’s mapping preview and confirm required migrations before retiring old names.
- Enable `reviewing` only when all drains understand it. Older drains review straight from `awaitingReview`, compete on verdicts and miss `reviewing` orphans.

</skills-worklock-coordination>
