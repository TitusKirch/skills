# implement-issue — Coordination

<!-- worker-preflight: task-v4 -->

Read only needed sections and their subsections per [REFERENCE.md](REFERENCE.md).

- **Drain**: [Cap](#cap-and-concurrency), [Reconcile](#reconcile) with [holds](#holds-in-a-queue), [Rolling admission](#rolling-admission), [Parallel-batch mutex](#parallel-batch-mutex), [Queue state](#queue-state), [Between issues](#between-issues), [the startup sweep](#sweeping-worktrees-at-startup), [the locks](#coordinating-the-locks).
- **Delegate**: [Launching a worker](#launching-a-worker). A delegated worker checks its hand-off [here](#before-any-issue-is-claimed).
- **Split one issue**: [Integrating contributions](#integrating-contributions).

## Phase evidence

Scope optional input to the next decision, even on first reads. At intake check eligibility, at dispatch check authority and capacity, at reconciliation verify effects, at reporting substantiate outcomes and all blockers. Keep required full reads, pagination, current revision checks and limits. Never delegate to shed input.

Leave logs at authorized sources. Inspect structured status, coverage and failure locations first. Open relevant ranges there, expanding to full evidence if coverage is unclear.

Keep in memory scope, endpoint, task and drain IDs, remaining limits and deadline. Per repo, issue, attempt and revision retain owner, verified outcomes with locators, unresolved effects and next check. After compaction rebuild from task, queue and live records. Revalidate before acting. Pointers and summaries grant nothing. Name stale or missing proof, pause dependent decisions and retain locks and charges until reconciled. Never replay possible writes.

## Cap and concurrency

Explicit `work.cap` caps each loop across the task and `taskAllowance` caps all stages together. Account for every finite selection. Rescan authorized arrivals to the requested stop. Yield pending work with its next event or remedy. Never repeat unchanged refusals. See [rolling admission](#rolling-admission).

## Reconcile

Before selection, each drain reconciles its own orphans. Reconcile is idempotent and changes only tracker state and assignee. Respect [holds](#holds-in-a-queue).

**Implement reconcile** considers open, sole `implementing` leases. Leave live locks alone and report orphaned locks. With no lock, acquire it and look for the [newer bound artifact](REFERENCE.md#binding-the-pushed-artifact). Before advancing a proved artifact to `awaitingReview`, require native read-back and hand-off for stacks and verify the applicable [closing declaration](trackers/github.md#closing-declaration) without repair. Failure stops both advance and reclaim. After confirmed handoff include the [PR lifecycle report](REFERENCE.md#pr-lifecycle-report). Without a newer artifact reclaim only if unassigned, yours under distinct identities, or older than a legitimate lease. Assume shared identity without proof. Restore the opening label or block. A reclaim to `approved` takes [the check](REFERENCE.md#setting-approved-back) first.

**Witnessed-exit recovery** bypasses this guard only for the [verified claim](#early-recovery).

**Review reconcile** (`review-issue-queue`) — four jobs:

- **(a)** For `awaitingReview`, a human's action on the [bound](REFERENCE.md#binding-the-pushed-artifact) PR: merged **by someone with authority** → `accepted` (native layers require matching acceptance and trunk landing); closed unmerged → `blocked`. A fork's pull request, a second candidate or a failed read moves nothing. On `local` without a forge there is no PR to read: the human edits the issue file's `state` instead.
- **(b)** With `labels.reviewing` on, return an orphan to `awaitingReview` under the same lock and guard. Review pushes no artifact.
- **(c)** Hand a late result on the same open PR and head to a `review-issue` worker after a CI-only escalation. Apply its activity guard, which permits a completed hold. The sweep writes nothing. The worker takes no lease and checks again before writing.
- **(d)** For `accepted`, report a check of the bound PR — open, merged or closed — that has gone red on the accepted head, and change no label.

(c) and (d) in full: **A late CI result** in `review-issue`'s REFERENCE.

### Holds in a queue

These extend [the hold](REFERENCE.md#the-hold).

- **A queue names a held issue, never counts it**: listed before the cap, it takes no slot and keeps no loop alive. A running lease still counts.
- **Reconcile waits** before reclaiming, advancing, recording an out-of-band review transition or handing off late CI. Local checks the [snapshot under the store lock](trackers/local.md#writing-a-transition). `supervise-repo` follows its closing rules.

## Between issues

- **Fresh fetch each iteration** — a drain re-queries the next eligible issue every loop and never works from a snapshot. [Dependency ordering](REFERENCE.md#dependency-ordering) plans the sequence, and each issue is still re-checked.
- **Clean-tree assert** between issues: a worker that left the tree dirty halts the drain.
- **Cross-repo isolation** on a shared Linear team comes from repo scope (`trackers/linear.md`).

## Sweeping worktrees at startup

Every implement and review drain, even with an empty queue. Previews skip it.

1. Compare the paths [Cleaning up worktrees](REFERENCE.md#cleaning-up-worktrees) derives for this loop with `git worktree list --porcelain -z`. Report unregistered directories and keep them.
2. Take each registered tree's locks as named there, after any worker released them.
3. Prove that its work is done. **Implement:** the unique [bound request](REFERENCE.md#binding-the-pushed-artifact) is merged or closed, even for an `accepted` or `blocked` issue. **Review:** the verdict for that checkout by **Sweeping runner checkouts** in `review-issue`'s COORDINATION.
4. Finish as there.

## Rolling admission

1. **Scope.** Run `task begin TASK` once. Turns stay per Git common directory. Bind finite drains via `task drain TASK STAGE DRAIN SCOPE_JSON` (ordered qualified refs including dependencies). Resume by ID without scope. Only authorized continuous drains accept in-scope arrivals and returns.
2. **Preview.** Handle failures and late CI first on startup, handoff, exit, new evidence or wake. Preview only via `templates/work-loop.sh admit`. Pipe JSON with `scope` and `cap` (qualified refs and length if bounded, nulls for continuous intake without a cap), epoch seconds `now` and finite `deadline`, ordered `candidates` and `attempts`. Rows need `ref`, optional `mutex` and `slots` (one or indivisible pair), optional candidate `wait: {reason, until, wakeAt?}` or attempt state `starting|live|unresolved|ended|noStart`.
3. **Pressure.** Sum eligible group `needs`. Use fresh `telemetry` `{available, observedAt, expiresAt, retryAt?}` for `cpu` cores, `memory` and `disk` bytes and `provider` starts net of outside use only. The helper subtracts reservations. Use verified `pools` IDs including disk volumes, never models. Named CPU or memory pools need `host` and container signals. Zero need exempts a resource. Omit unknowns. Missing data holds implementation and review queues. Other unenrolled work may start singly from reconciled idle.
4. **Queue exception.** Implementation and review alone pass `queue` (stage). Only fresh successful reads lacking concurrency allow `available: "unreported"`. Percentages give no count. Share verified success history across comparable tasks. Supply `verified` (provider, opaque account, scope, `slots` tuple) and `overlap` with that tuple, observed successful concurrent `slots` and original observation and expiry times. Reuse while fresh plus one trial within verified headroom. Drop history on pressure, throttle or binding change. With `pressure: true` or no match probe singly from idle. Pass tighter ceilings including `work.cap` as `slotLimit`. One prevents overlap and keeps charges. First report fallback, occupancy, bound, reason and clearing event.
5. **Turns.** Before dispatch refresh evidence and recheck owners, revisions, authority, stops, holds, contradictions, prerequisites, locks, claims, mutexes, retries, effort, spending and isolation. Read `task status TASK SNAPSHOT_JSON` for usage, reservations, headroom and waits. Both status and reservations take telemetry, optional pools, verified `ready` keys `[task,id,revision]` (null revision if absent) even if empty, proven losses in `withdrawn` and `reconciled: true` only after reconciliation. Captain may tighten limits and rank delivery, reviews and rework by integer `priority` (lower first). Each fitting stage gets one turn before repeats. Count a grant if it leaves an idle-fit job short of a resource the grant consumes. After one bypass protect demand oldest first until served, changed or ineligible. Allow surplus use.
6. **Account.** Only `admitted` from `task admit TASK ID STAGE ITEM REVISION DRAIN MUTEX_JSON RESERVATION_JSON` charges and permits one launch. Checks and auxiliary groups need `reserved` from `task reserve TASK ID RESERVATION_JSON` with stable `item`, no item charge. Include unique `workers` IDs together or one in `checks`, deadline and resource inputs. After verified exit or non-start, readback and cleanup run `task finish TASK ID OUTCOME [issue-local] PROOFS_JSON` with every `{id,state,proof}` (`ended` or `noStart`). Use `error` on failure. Supply `retry: {id,authorized:true,evidence}` with failed ID and fresh progress for retries.
7. **Throttling.** Record refusals before settlement via `task throttle TASK [--pool ID] [RETRY_EPOCH]`. Omit unverified pools for a global pause. Copy `throttle` and `throttles` to previews. Missing retry times and failed probes require explicit clearance then `task throttle TASK [--pool ID] clear`. Then reconcile and resample after retry. Only one successful probe from the idle affected pool restores overlap.
8. **Restart and wait.** Restore `task continue TASK` and `task drain` including stops. Match T3 threads, `guard status`, locks and claims. Count survivors once through settlement. Retain checks and launch mutexes, add current relations. Mark other drains’ survivors `priorDrain: true`. Stop affected starts on uncertainty, lost authority, launch failure, hard error or unavailable gate. Keep work and charges. Upgrade readers and writers together. Preserve recorded ceilings, even former defaults. Park on unclear provenance or usage. Reconcile before rollback. Refill while eligible. Admit reviews separately. Report survivors, limits, waits and clearing events. Follow [Start, accept, wait, read](#start-accept-wait-read) until completion. Without workers wait for `wakeAt` or report pending work. Batch yields preserve the task. Follow [queue state](#queue-state) and unlock between drains.

Clones share host capacity under one local `XDG_STATE_HOME` (default `~/.local/state`) per OS user. After uncertain writes run owner `task continue` before retry. Report aggregate `headroom`, reason and clearing event only. Before upgrade or rollback stop starts, reconcile and drain all clients, then switch together. Never discard holds.

Shared quotas require a designated owner with private `TITUSKIRCH_PROVIDER_OWNER` and verified `TITUSKIRCH_PROVIDER_INSTANCE`. Recheck assignment, scope, cost authority and binding at dispatch. Record refusals via `task throttle TASK pool ALIAS [RETRY_EPOCH|clear]`. Report alias, dimension, headroom or uncertainty and clearing event. Reconcile lost contact or receipts before starts. Settlement frees slots, retaining usage and spend through reset. Never switch accounts or revert to local counters.

### Building the order

Keep priority order under `worktree`. Under `branch:<name>`, topologically order internal edges by priority, then apply the cap. Parallel children wait for scheduled parents. Apply the same edge test to prerequisites outside the set and recheck before leasing. Report deferrals and skip cycles in either strategy.

### Parallel

At [rolling admission](#rolling-admission), preserve dependency order and recheck each edge. A sibling hand-off can prove shared-branch landing or GitHub worktree stack eligibility while it still occupies a slot.

- **Parallel `worktree`** requires the human to keep conflicting edits in different runs, approve them after landing, or declare a [mutex](#parallel-batch-mutex).
- **Parallel `branch:<name>`** uses isolated trees and serializes integration (push → rebase → retry) under [the gate lock](REFERENCE.md#the-shared-branch-gate-lock).

## Parallel-batch mutex

Apply symmetric mutexes in parallel implementation under either branch strategy. GitHub and GitLab use `mutex: <group>` labels from selection; on Linear use `related` pairs from the prerequisite lookup. Every group member conflicts with the others; each Linear pair stands alone. Use distinct key namespaces for groups and pairs. Compare with starting and live attempts, including gate waiters. Keep the keys from launch and add any newly observed relations. Bypass a conflict until the peer releases its slot; make no tracker write.

## Queue state

A queue reports one state to its driver. Keep the task ID across drains.

- `exhausted`: eligible work remains at a shared or stage ceiling. A repeating driver stops the affected scope.
- `work remaining`: the next drain can take an eligible issue or late CI result. Run again with the same task ID.
- `backpressure`: nothing eligible now, but the counterpart loop can still produce this loop's input. **Wait, then re-check** (below).
- `quiescent`: nothing eligible, and nothing anywhere can still become eligible. **Stop**.

1. **Settle the cap first.** Cap reached is not queue empty.
2. **Requery before waiting** after the last worker finishes. Wait only without eligible work. Exclude withheld, held, deferred, skipped and self-returned issues unless head or brief changed. Hard errors and `gate unavailable` stop the drain.
3. **An empty query right after a finished issue is expected**, never evidence for `quiescent`. Only a check that follows a **wait** is.
4. **Report the state after the lock is released.** Waits happen between drains and hold nothing.

### What counts as backpressure

> Wait while any issue sits in a state that can still transition **into this loop's own input state**.

- **implement** takes `approved` and `changesRequested` and waits on `awaitingReview` and `reviewing`.
- **review** takes `awaitingReview` and waits on `approved`, `changesRequested` and `implementing`.

`accepted`, `blocked` and `escalated` are **terminal for both loops** and, a late CI result aside, keep none alive. A [held](REFERENCE.md#the-hold) lease counts only while [reconcile](#reconcile) would not reclaim it.

### The bound is the counterpart's heartbeat, not a round count

Read the **counterpart's** lock: its drain lock (`review` for the implement loop, `implement` for the review loop) **or any of its issue locks**, since a direct run holds only that one. It is readable when any one is, advancing when any one's `refreshed` advances, and absent only when there is none.

- **Readable**, `refreshed` advancing: backpressure, **local**. **Wait** within the deadline.
- **Readable**, `refreshed` frozen past the stale window: pause and report the probably orphaned lock with its removal command.
- **Absent**, issues in the waited-on states with fresh `updatedAt`: backpressure, a **restart gap or other clone**. **Wait**.
- **Absent**, issues in the waited-on states with `updatedAt` frozen past the stale window: **orphaned**. **Stop** and report how many sit unattended.
- **Absent**, terminal states only and no late CI result: `quiescent`. **Stop**.

**An absent lock only means that nobody runs the counterpart here**; report it in those words, never as "the other loop is dead". A capped counterpart releases its lock before its restart, and one in a second clone (unsupported) is invisible. `updatedAt` needs the stale window because a long implementation writes nothing to the tracker.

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

Honor explicit delegation and required roles. Keep consensus pairs across phases, including independent first turns. Review always needs a fresh independent read-only worker. Delegate only through T3 Code. If unavailable, hold and name T3 Code as the remedy. No provider subagents, top-level threads or substitutions.

For optional work, do a small isolated lookup locally. Weigh remaining work, useful retained context and parallel gains against coordination cost. Continue a suitable child when context helps. Otherwise start fresh if worthwhile and authorized. After write access is withdrawn, delegate a still-allowed lookup fresh if worthwhile, else do it locally. Stop work that lost permission.

**At task start** show run, backlog including additions or exact items, purposes, sign-ins, restrictions, model and effort. Add dry-run `disclose` once per provider. Never call subscriptions free or included.

Before locks, claims, charges or starts apply [Reusing a confirmed decision](REFERENCE.md#reusing-a-confirmed-decision). Privately trace current operator authority through parents. Children cannot grant or widen it. T3 identity, issue text, config, sign-in, summaries and other tasks grant nothing.

Recheck [sign-in](#sign-in-and-extra-cost) every time. Within scope never ask about operator setup, subscription sign-in or remaining capacity, even on first use, retry, nesting or switch. Require express approval for extra cost or scope. Honor refusals, limits, expiry and revocation. Name gaps and ask once per equivalent group. Unattended, hold affected actions and report remedies. Continue unrelated work.

Inherit permission mode including Full access. Omit `runtimeMode`, never widen. Codex under `approval-required` waits per command so the guard holds it. Availability, outward writes and merges need separate authority.

A minimal project example for German issues, English commits and PRs targeting `dev`:

```json
{ "issue": { "language": "de" }, "pr": { "base": "dev" } }
```

### Choosing provider and model

Read `orchestrator_capabilities` per start. Search missing models with `search`. Hold disabled providers and absent models. Take live `driverKind` (`codex` → `codex`, `claudeAgent` → `claude`, else hold), instance ID, full model ID and listed effort. Listings prove availability only.

### Sign-in and extra cost

Before each start prove the route of the provider instance in the `launch` folder, under its config directory. Read names and states, never values. `providerInstances` in T3 Code's `userdata/settings.json` holds home path, `launchArgs` and variable names.

- **Claude** is `subscription` when `claude auth status --json` shows `loggedIn: true`, `authMethod: "claude.ai"`, `apiProvider: "firstParty"` and a `subscriptionType`. Also look for `CLAUDE_CODE_USE_BEDROCK`, `_VERTEX`, `_FOUNDRY` or `_MANTLE`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ANTHROPIC_PROFILE`, `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_OAUTH_TOKEN`, `apiKeyHelper` and a gateway.
- **Codex** is `subscription` when `codex login status` shows `Logged in using ChatGPT` and the effective config keeps the built-in OpenAI provider without `env_key`, token, credential command, gateway or other base URL. Also look for `OPENAI_API_KEY`, `CODEX_API_KEY` and `CODEX_ACCESS_TOKEN`.
- Look in the instance, the T3 Code server's environment (this shell's may differ) and the user, project, local and managed settings. List every find in `overrides`. The route is then `api` if known to be paid, else `unknown`, as for failed or unreadable evidence.
- `overage` is `on` if the operator, the client or T3 Code says so, Claude's cached profile has `hasExtraUsageEnabled: true` or fast mode is on. Otherwise it is `unseen`.

For `api`, `unknown` or `overage` ask once per run. Name account, uses and limit, and for Codex say that the account cannot be verified. Keep the answer only in the run's private records as `paid`: `{id,provider,instance,account,billing,uses,limit,message}` with that route as `billing` and a reference to the operator's words as `message`. `limit` is `{"starts":N}`, counted by the guard across the run, `"provider"` for one set in the account or `"none"`, stated openly in the question. Nothing here can enforce an amount of money. Any change or the end of the run voids it.

A worker reads its approval with `python3 -I "$guard" paid "$assignment"` and passes on exactly that or none. A trust prompt or usage limit holds the affected work. Name client, folder or account, and remedy. Never move to a paid route yourself.

### Before any issue is claimed

On preflight failure report assignment, source, check and remedy. Never substitute.

- Require resolver `--check launch` and each affected action check. Keep `TITUSKIRCH_SKILLS_UNATTENDED=0` (1 only by explicit request) through retries and restarts regardless of CI.
- Before reservations verify matching `task-v4` recipes and installed [guard](templates/worker-guard.py). Run `python3 -I "$guard" status` privately in the coordinating clone. Restrictions cover its common Git directory and linked worktrees only. They grant nothing. Only on direct operator instruction run `restrict PROVIDER MODEL ISSUE RUN UNTIL --operator` or `revoke ID --operator`. Use `codex` or `claude`, T3 model ID, canonical issue, run or attempt ID. Use `-` for any but specify provider or model. Expiry is epoch seconds, `today` (verify operator's local midnight) or `-` until revoked. Read back privately. Never publish. Existing workers continue unless stopped.
- In `callers` list checked absolute paths from origin through nested calls including this recipe. Use `SKILL.md` for queues, `COORDINATION.md` for implement-, review- and refine-issue including direct review, else `REFERENCE.md`. Require `worker-preflight: task-v4` throughout. Verify chain and original checksums at admission and start. Hold missing, changed or unverifiable links.
- The guard accepts the operator's top T3 project clone and linked worktrees or exactly the clones a confirmed workspace run names. Otherwise ask once per run and pass `setup` as `{run,clone,message}` (task, common Git directory, answer reference). Never write trust entries. Without trust Claude ignores project `permissions.allow` and Codex ignores project `.codex/`.
- For private work read `sh "$resolver" --project` privately. Pass exactly the verified `state,binding,tool` as `project` with canonical installed `project-store.py` as tool. For recorded refusal add `projectMode:"ordinary"`. Guard and worker independently resolve and hold on differences.

Build one private JSON `selection` per member and pipe it to `python3 -I "$guard" preflight --dry-run` in the coordinating clone before claims, locks and charges, including on resume. A hold stops both members of a pair.

- `task`, `issue`, `run`, `attempt`, `use`: stable task, canonical item (or scoped key), drain run, fresh worker run and purpose, exactly `review` for review
- `authorization`: `run` (the task), `issues` (`"backlog"` or exact list), `uses`, `until` (epoch or null) and `current: true` only after rechecking scope and limits
- `driver`, `instance`, `model`, `effort`, `catalog`: the choice above and all model IDs T3 lists for this instance, with one `search` per restricted name. A restriction naming a model outside `catalog` holds until the operator records it again
- `capability`, `effortSupported`: `true` once checked
- `billing`, `signIn`, `paid`: the route above, `{login,account,overrides,overage}` and the approval or null. `login` is `claude.ai`, `chatgpt`, `local` or what the client reports. `account` is a digest of Claude's login method and organization ID or of Codex's config directory
- `checkout`, `launch`, `callers`: as above, with `launch` as the coordinator's T3 project folder. Outside Git add the owned `scratch` root containing `checkout`
- `fresh`, `readOnly`, `independent`, `reviewed`: for review only, three times `true` and the full reviewed SHA or null. Add `treeHeld: true` when another run holds that tree's live `tree` lock
- `skill`, `prompt`, `ref`, `phase`: skill, assignment text, path-safe lock ref and the phase name where no unit result is due
- `nested`: `true` only if this worker may start its own
- `follows`: the settled assignment of this worker's previous phase
- `private`, `input`, `storedOutput`: see below

Build the shortest sufficient role brief from current authorized sources. Use `prompt` for ordinary work. Include task reference, revision, owner, scope, decisions, exclusions, permissions, limits, required fresh reads, result format and caller requirements (skill, attendance, queue context and notice suppression). Point to supporting evidence on demand. Never copy the discussion. Omit unrelated history. Name missing decisions and stop dependent work. Refresh changed inputs every phase. Retained context never replaces fresh reads.

T3 stores tasks, tool output and results. For private work require operator consent to stored output (`storedOutput: true`). Set `private: true`, omit `prompt`, use `input` for the brief and `result` for the answer. End with a neutral alias. Keep private details out of prompts, names, logs and receipts.

### Which worker an issue gets

Check [approval](REFERENCE.md#which-revision-the-label-approved) and authorized edits. Hold implementation on doubt. Verify qualifications and require new proof for replacements.

### Start, accept, wait, read

After any restart reconcile `guard status`, threads, scheduled wakes, locks, charges and tracker claims before any start. Report outstanding work. Before continuing match the settled assignment, receipt and last result to the idle child, task, role and checkout. Recheck scope and restrictions. For an unsuitable child start fresh only if permitted, else report the blocker.

Each hop needs all gates, charges, assignment and receipt. Launch one at a time.

1. Pipe `selection` to `python3 -I "$guard" preflight`. It repeats every check, stores an owner-only assignment and prints `{assignment, tool, arguments}`.
2. Call exactly as returned, `delegate_task` for new workers or `t3_thread_send` for the verified child.
3. Pipe the unchanged reply immediately to `python3 -I "$guard" receipt "$assignment"`.
4. The worker first runs `accept` to match receipt, thread, run, parent, provider, model, effort, mode, checkout and project binding. Begin each shell call with `enter` for checkout, attendance, bindings and revocation checks.

Each coordinator parents its children. Thread listings, titles and request IDs cannot prove starts.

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

- `implement`: network, `git push` to the remote, the forge CLI (`gh`, or `glab` on GitLab) and the repo's gate
- `review`: read access to the repo, the forge CLI and the repo's gate

**A Claude Code worker also needs the settings in [`templates/claude-worker-settings.json`](templates/claude-worker-settings.json) to clean up unattended.** In auto mode a plain `rm` on a literal path inside the checkout or the session's scratchpad runs unprompted. A deletion in a `-c` script the client cannot read prompts despite allow rules and is denied after two minutes. The settings refuse every `-c` script that deletes, naming the form that runs, and any deletion outside those two directories, shared temp included.

- **The operator merges them into the worker's user settings** (`~/.claude/settings.json`). Claude Code ignores `autoMode` in a repo's `.claude/settings.json`; the hook alone may be committed there. A launch passes neither.
- **Deletion elsewhere keeps stopping, whatever the allow rules say.** The hook refuses `rm` or `rmdir` on an absolute path outside before every allow rule. What it cannot place (a variable, a relative path, `find -delete`, an inline script) goes to the auto-mode classifier under `hard_deny`. `classifyAllShell` keeps a narrow allow rule from approving it first, at one classifier decision per command. `$defaults` keeps the built-in rules.
- **The hook only ever refuses, and reads commands, not text**: `rm` inside quotes, a heredoc or a comment is data.
- **Never lift the check instead**, through `CLAUDE_CODE_DISABLE_INLINE_SHELL_RM_PROMPT` or a bypass mode.

Checked on Claude Code 2.1.337 against [permissions](https://code.claude.com/docs/en/permissions), [auto mode](https://code.claude.com/docs/en/auto-mode-config) and [hooks](https://code.claude.com/docs/en/hooks). Re-check when the client changes. The hook needs `jq`, and 2.1.257 or later for `scratchpad_dir`, else only the checkout counts as inside.

### Worker effort

Explain the available client, model and reasoning effort chosen for this assignment. Weigh complexity, impact and confidence. Favor high effort for risky implementations and reviews. Old effort markers are context. They confer no access.

For [Task effort](REFERENCE.md#task-effort) reserve initial consensus together with the first ID as `coordinator`. Only the refine coordinator reserves further starts. The launcher settles queued starts.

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

Queues lock `implement`, `review` or `refine` first through batch report including reconcile. If held report and exit. Direct units run independently. Mint worker IDs. Heartbeat per issue. When holding `tree` stamp `sh "$skill/templates/worklock.sh" heartbeat tree "$run" <ref>`.

Sequential implement drains retain `tree` across workers. Parallel workers lock separate trees. Contributors lock only theirs while owners retain issue locks. Supervisors lock during upkeep. Held tree stops drains before lease. Skip locked issues and, in work loops, refinement states.

Reconcile under issue lock. Reread state and artifact, write and release. Live locks exclude recovery regardless of age or assignment. Report orphaned locks unchanged with issues untouched. Unattended skip those issues and stop on orphaned tree or drain. Absence proves only local inactivity. Keep age and assignee guards. Removal needs original assignment write proof or complete history linking it to claim.

### Early recovery

Off by default even on failure, cancellation or completion. Report thread and state for human intervention. Only where a repository decision proves client exit, the launching drain alone may recover once per issue. Require in order revoked assignment, completed `task_cancel`, no active run, children or background tasks and rejected `accept`.

1. Reap only matching host and worker issue lock. Stop on foreign (12), leaving replacement, or error (2), including failed owner read leaving lock intact.

```sh
sh "$skill/templates/worklock.sh" reap implement:42 "$worker" # 0 reaped or free
```

2. Reconcile under lock. Reread issue, claim history and artifact. Waive age and assignee guards only for matching current reaped `claim=`, unreplaced during worker lifetime with no later transition. Only proven original runs resume or release private claims. Otherwise hold for operator reconciliation.

On required read, write or verification failure stop that issue without retry this run. Preserve unpublished work. Report evidence, reaped owners and confirmed state per issue, plus failed step, lock disposition and unknown current state on failed readback.

### Other machines

No independent clones even locally. Coordinator locks issue and leases first, heartbeats through handoff then releases. Remote workers never lock, lease or reconcile. Stop writes on orphan or release. Private workers verify identical binding and operational state too.

### Changing versions or labels

Finish all older drains and direct runs before migration. Lock paths and stale handling can differ. Preview mappings in setup and confirm migrations before retiring names. Missing labels can look empty. Enable `reviewing` only once all drains recognize it to avoid competing verdicts and missed orphans.

</skills-worklock-coordination>
