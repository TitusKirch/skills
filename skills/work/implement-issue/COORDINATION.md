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

Ordinary drains cap at 10. Explicit `work.cap` caps each loop across the task and `taskAllowance` caps all stages together. A finite authorized backlog can continue in one drain. Additional starts need current capacity and atomic reservations. See [rolling admission](#rolling-admission).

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

1. **Scope.** In the coordinating clone run `task begin TASK` once. Bind a finite authorized backlog before dispatch with `task drain TASK STAGE DRAIN SCOPE_JSON` (ordered qualified refs including deferred dependencies). Resume with the same IDs, omitting scope. Only authorized continuous drains take arrivals and returns inside the original filters.
2. **Refill.** On startup, handoff, exit or wake, handle failures and recheck authority, eligibility, holds, contradictions, dependencies, leases, decisions, retries and mutexes. Prioritize late CI. Pipe JSON to `templates/work-loop.sh admit` for preview only. Supply `cap`, initial `scope` (null for continuous intake), ordered `candidates`, `attempts`, `now` and finite `deadline` (epoch seconds). For bounded drains use qualified refs and scope length as cap. Rows carry `ref`, optional `mutex` and `slots` (one or an indivisible pair). Candidates may have `wait: {reason, until}`. Attempts have state `starting`, `live`, `unresolved`, `ended` or `noStart`.
3. **Pressure.** Set `reconciled: true` only after verifying ownership, claims, locks, reservations and outside load. Match summed group `needs` to fresh `telemetry` signals `{available, observedAt, expiresAt, retryAt?}` for `cpu` cores, `memory` and `disk` bytes and `provider` starts. Exclude outside use. The helper subtracts reservations. For separate pools, key signals by row `pools` IDs. Omit unknowns. Zero need means exempt. Missing data permits one single start from reconciled idle within known limits.
4. **Queue exception.** For implementation and review queues only, pass `queue` (stage) to preview and reservation. Use `available: "unreported"` only for fresh successful provider reads lacking a concurrent count. Percentages give no count. Keep failures, refusals and zero distinct. With known demand and fresh local capacity, allow two occupied worker slots across tasks, worktrees and both queues combined. Pass stricter ceilings (including `work.cap`) as `slotLimit`. Set one to disable overlap without releasing slots or charges. Report fallback, occupancy, bound, reason and clearing event at first decision. Keep spending, grant, effort and isolation checks.
5. **Account.** Only `admitted` from `task admit TASK ID STAGE ITEM REVISION DRAIN MUTEX_JSON RESERVATION_JSON` charges and permits one direct or queued launch. Parallel checks and auxiliary groups need `reserved` from `task reserve TASK ID RESERVATION_JSON` with stable `item`, no item charge. Include unique `workers` IDs (reserve both consensus members together) or one ID in `checks`, deadline, reconciliation and resource inputs above. Only after exit or proven no-start, readback and cleanup release with `task finish TASK ID OUTCOME [issue-local] PROOFS_JSON` covering every `{id,state,proof}` (`ended` or `noStart`). Use `error` on failure. Retry requires `retry: {id,authorized:true,evidence}` naming the failed reservation and fresh progress or changed conditions.
6. **Throttling.** Immediately record refusal with `task throttle TASK [RETRY_EPOCH]`. Both queues pause across restarts. Without retry time require explicit clearance then `task throttle TASK clear`. Copy `throttle` from fresh task output into previews. After retry and any clearance reconcile afresh, refresh samples and admit one probe from idle. Only a proven successful finish restores overlap. Record new refusals before settlement. Failed probes require clearance.
7. **Restart and wait.** Restore with `task continue TASK` and `task drain` including stops. Match tasks to T3 threads, `guard status`, locks and claims. Count each worker once from reservation through settlement. Retain `checks` on nonworker rows. Retain launch mutexes and add current relations. Mark survivors from other drains `priorDrain: true` outside this cap. Hold affected starts on uncertain ownership or mutexes, lost authority, failed launch, hard error or unavailable gate. Keep work and charges. Refill while eligible. Review needs separate admission. Report outstanding work, limits, waits and clearing events. Follow [Start, accept, wait, read](#start-accept-wait-read) to end the turn until completion. Without workers wait for `wakeAt` in turn or report and finish. Batch-only hosts stop admissions. Follow [queue state](#queue-state) and unlock between drains.

### Building the order

Keep priority order under `worktree`. Under `branch:<name>`, topologically order internal edges by priority, then apply the cap. Parallel children wait for scheduled parents. Apply the same edge test to prerequisites outside the set and recheck before leasing. Report deferrals and skip cycles in either strategy.

### Parallel

At [rolling admission](#rolling-admission), preserve dependency order and recheck each edge. A sibling hand-off can prove shared-branch landing or GitHub worktree stack eligibility while it still occupies a slot.

- **Parallel `worktree`** requires the human to keep conflicting edits in different runs, approve them after landing, or declare a [mutex](#parallel-batch-mutex).
- **Parallel `branch:<name>`** uses isolated trees and serializes integration (push → rebase → retry) under [the gate lock](REFERENCE.md#the-shared-branch-gate-lock).

## Parallel-batch mutex

Apply symmetric mutexes in parallel implementation under either branch strategy. GitHub and GitLab use `mutex: <group>` labels from selection; on Linear use `related` pairs from the prerequisite lookup. Every group member conflicts with the others; each Linear pair stands alone. Use distinct key namespaces for groups and pairs. Compare with starting and live attempts, including gate waiters. Keep the keys from launch and add any newly observed relations. Bypass a conflict until the peer releases its slot; make no tracker write.

## Queue state

After the last worker, check the cap and query again. Exclude withheld, held, deferred, skipped and self-returned issues until head or brief changes. Hard errors and `gate unavailable` stop the drain. Release locks before reporting one state or waiting between drains. Keep the task ID.

- `exhausted` — eligible work at a shared or stage ceiling. Stop the affected scope.
- `work remaining` — drain eligible issues or late CI again.
- `backpressure` — no eligible work yet. Wait for possible input and recheck.
- `quiescent` — only after waiting and confirming no current or possible input. Stop.

### What counts as backpressure

Implementation takes `approved` and `changesRequested`, waiting on `awaitingReview` and `reviewing`. Review takes `awaitingReview`, waiting on `approved`, `changesRequested` and `implementing`.

Ignore terminal `accepted`, `blocked` and `escalated` except for late CI. Count [held](REFERENCE.md#the-hold) leases only while [reconcile](#reconcile) would keep them.

### The bound is the counterpart's heartbeat, not a round count

Check the other loop's drain and issue locks, including direct runs. Wait locally if any `refreshed` advances. If all readable heartbeats freeze past the stale window, stop and report probable orphans with removal commands.

Only when all locks are absent report “nobody runs the counterpart here”. Restarts and unsupported clones can be invisible. Wait on fresh `updatedAt` in the states above. After the stale window stop and count unattended issues. With only terminal states and no late CI, confirm quiescence.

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

Run queues directly or under Captain. Captain delegates one watcher per active queue within one task (`use: watch`, `issue: queue:ROLE`, `phase: drain`, `nested: true`). Watchers select, admit, reconcile and settle bounded units. Owners check, account and clean up locally.

Delegate only through T3 Code. Hold missing support. Honor requested roles and delegation. Keep consensus pairs across phases with independent first turns. Reuse suitable children. Weigh context and parallel gains against cost before authorized starts. Keep small lookups local. When write access ends stop writes and use fresh children or local reads for permitted lookups.

At task start show run, exact items or backlog including additions, purposes, sign-ins, restrictions, model, effort and dry-run `disclose` once per provider. Never call subscriptions free or included.

Before locks, claims, charges or starts privately trace operator authority through parents per [confirmed decisions](REFERENCE.md#reusing-a-confirmed-decision). Recheck [sign-in](#sign-in-and-extra-cost) each time. Respect refusals, expiry, revocation and limits. Require explicit approval for extra cost or scope. Ask once per gap, never for in-scope setup, subscription or capacity. Hold unattended. Give remedies and continue independent work.

Inherit permissions (omit `runtimeMode`). Hold Codex under `approval-required`. Verify availability and separate outward and merge grants.

This example keeps German issues and targets `dev` without an isolation setting.

```json
{ "issue": { "language": "de" }, "pr": { "base": "dev" } }
```

### Isolation by operation

- For `implement` and other writers (`writes: true`) verify T3 `worktree: {supported: true, projectId, base}` against parent project and full launch HEAD. Lock and work only in the new registered checkout bound by receipt to child, request and base. Accept there. Prepare issue branches from verified revisions. Hold conflicting kept work. For `follows` reuse that child's checkout and current HEAD.
- Serial `maintenance` writers use the pass's exclusive registered worktree or major trial. T3 shares launch context. `enter` selects the assigned checkout at its own HEAD.
- Share stable checkouts for coordination or tracker reads without mutable inputs. Confine generators, tests and cache writes to isolated scratch or worktrees. Keep [verification isolation](REFERENCE.md#separate-verification-from-operator-authority).
- Review fresh, independent and read-only. Verify the pinned snapshot and required shared tip separately.

Hold and name missing proof. Before rollback stop starts, reconcile and settle attempts.

### Choosing provider and model

Check `orchestrator_capabilities` each start. Use `search` for missing models. Require enabled provider, live `driverKind` (`codex` → `codex`, `claudeAgent` → `claude`), instance, full model ID and effort. Availability grants nothing.

### Sign-in and extra cost

Verify instance routing in `launch` under its config directory each start. Read names and states only. See `providerInstances` in T3 Code’s `userdata/settings.json` for home, `launchArgs` and variable names.

- **Claude** is `subscription` when `claude auth status --json` shows `loggedIn: true`, `authMethod: "claude.ai"`, `apiProvider: "firstParty"` and a `subscriptionType`. Also look for `CLAUDE_CODE_USE_BEDROCK`, `_VERTEX`, `_FOUNDRY` or `_MANTLE`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ANTHROPIC_PROFILE`, `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_OAUTH_TOKEN`, `apiKeyHelper` and a gateway.
- **Codex** is `subscription` when `codex login status` shows `Logged in using ChatGPT` and the effective config keeps the built-in OpenAI provider without `env_key`, token, credential command, gateway or other base URL. Also look for `OPENAI_API_KEY`, `CODEX_API_KEY` and `CODEX_ACCESS_TOKEN`.
- Inspect instance, T3 server environment (may differ from shell) and user, project, local and managed settings. List finds in `overrides`. Any override means `api` if paid, else `unknown`. Failed reads mean `unknown`.
- `overage` is `on` if the operator, the client or T3 Code says so, Claude's cached profile has `hasExtraUsageEnabled: true` or fast mode is on. Otherwise it is `unseen`.

For `api`, `unknown` or `overage` ask once per run. State account, uses, limit and Codex account uncertainty. Store consent privately as `paid: {id,provider,instance,account,billing,uses,limit,message}`. Use route as `billing` and answer reference as `message`. State `limit` explicitly, either `{"starts":N}` counted across the run, `"provider"` (account limit) or `"none"`. No monetary enforcement. Changes or run end void consent.

Pass on exactly `python3 -I "$guard" paid "$assignment"` or none. Hold on trust prompts or usage limits. Report client, folder or account and remedy. Never switch to paid yourself.

### Before any issue is claimed

On preflight failure report assignment, source, check and remedy. Never substitute.

- Require resolver `--check launch` and each affected action check. Keep `TITUSKIRCH_SKILLS_UNATTENDED=0` (1 only by explicit request) through retries and restarts regardless of CI.
- Before reservations verify matching `task-v4` recipes and installed [guard](templates/worker-guard.py). Run `python3 -I "$guard" status` privately in the coordinating clone. Restrictions cover its common Git directory and linked worktrees only. They grant nothing. Only on direct operator instruction run `restrict PROVIDER MODEL ISSUE RUN UNTIL --operator` or `revoke ID --operator`. Use `codex` or `claude`, T3 model ID, canonical issue, run or attempt ID. Use `-` for any but specify provider or model. Expiry is epoch seconds, `today` (verify operator's local midnight) or `-` until revoked. Read back privately. Never publish. Existing workers continue unless stopped.
- Verify `callers` chain and original checksums at admission and start. Require absolute paths from origin through this recipe, all `worker-preflight: task-v4`. Use `SKILL.md` for queues, `COORDINATION.md` for issue units including direct review, else `REFERENCE.md`.
- Use operator’s T3 clone, linked trees or confirmed workspace clones. Otherwise ask once per run. Pass `setup: {run,clone,message}` (task, common Git dir, answer reference). Never write trust entries. Without trust Claude ignores project `permissions.allow`, Codex ignores project `.codex/`.
- For private work read `sh "$resolver" --project` privately. Pass exactly the verified `state,binding,tool` as `project` with canonical installed `project-store.py` as tool. For recorded refusal add `projectMode:"ordinary"`. Guard and worker independently resolve and hold on differences.

Pipe each private JSON `selection` to `python3 -I "$guard" preflight --dry-run` in the coordinating clone before claims, locks or charges, even on resume. Holds stop both partners.

- `task`, `issue`, `run`, `attempt`, `use`: stable task, canonical item (or scoped key), drain run, fresh worker run and purpose, exactly `review` for review
- `authorization`: `run` (the task), `issues` (`"backlog"` or exact list), `uses`, `until` (epoch or null) and `current: true` only after rechecking scope and limits
- `driver`, `instance`, `model`, `effort`, `catalog` (all instance model IDs). Run `search` per restricted name. Missing restricted models hold starts until operator records the restriction again.
- `capability`, `effortSupported`: `true` once checked
- `billing`, `signIn`, `paid`: the route above, `{login,account,overrides,overage}` and the approval or null. `login` is `claude.ai`, `chatgpt`, `local` or what the client reports. `account` is a digest of Claude's login method and organization ID or of Codex's config directory
- `checkout`, `launch`, `callers`: as above, with `launch` as the coordinator's T3 project folder. Outside Git add the owned `scratch` root containing `checkout`
- `fresh`, `readOnly`, `independent`, `reviewed`: for review only, three times `true` and the full reviewed SHA or null. Add `treeHeld: true` when another run holds that tree's live `tree` lock
- `skill`, `prompt`, `ref`, `phase`: skill, assignment text, path-safe lock ref and the phase name where no unit result is due
- `nested`: `true` only if this worker may start its own
- `follows`: the settled assignment of this worker's previous phase
- `private`, `input`, `storedOutput`: see below

Refresh the authorized brief each phase. Include task, revision, owner, scope, decisions, exclusions, permissions, limits, fresh reads, result format, skill, attendance, queue and notice requirements. Link evidence on demand. Omit discussion. Hold missing decisions.

T3 stores tasks, output and results. Use `prompt` unless private. Require consent (`private: true`, `storedOutput: true`) for private work, omit `prompt`, use `input` and `result`, end with a neutral alias. Exclude secrets and private details from prompts, names, logs and receipts.

### Which worker an issue gets

Check [approval](REFERENCE.md#which-revision-the-label-approved) and authorized edits. Hold implementation on doubt. Verify qualifications and require new proof for replacements.

### Start, accept, wait, read

On restart match the coordinating clone’s private index (if managed) to live T3 parentage, descendants, wakes, `guard status`, reservations, locks, claims and revisions. Recheck grants and restrictions. Report survivors. Reattach only matching owners. Match settled assignment, receipt, task, role, checkout and result to idle child before follow-up. Pause blocks starts. Settle under existing grants. Report changes at run intervals or queue deadlines.

Apply all gates and charges per hop, one launch at a time.

1. Pipe `selection` to `python3 -I "$guard" preflight` for the checked private assignment.
2. Use returned arguments unchanged with the named tool, `delegate_task` or `t3_thread_send`.
3. Immediately pipe its unchanged reply to `python3 -I "$guard" receipt "$assignment"`.
4. The child first runs `accept` to verify receipt, run, parent, provider, model, effort, mode, project and checkout. Begin every shell with `enter` to recheck ownership, attendance, bindings and revocation.

**Lost or doubtful reply.** Freeze item and `revoke-assignment` (atomic against acceptance). Even with late receipt keep charges, slots, locks and work until proven exit or non-start and `settle`. Search `t3_thread_list` by `clientRequestId` for leads only. One successor per phase. Retry needs fresh authority, settlement and new attempt. Refusal means missing result, no automatic retry.

Do ready work, heartbeat and end the turn. Never poll `task_status`. T3 wakes the parent on completion. Reconcile before refill.

- Across turns holding locks keep one `schedule_task` wake before earliest expiry with run ID and generation. Verify bound thread, `enabled` and next time. Ignore stale wakes. Check generation, state, authority, locks and live work before refreshing and rescheduling. Timers never launch. Disable before final result or drain end.
- Scheduling failure stops starts. Wait in turn with bounded heartbeats until workers return. Without workers wait in turn for provider retries or report and finish.
- On cancellation, interruption or Stop suspend starts until operator instruction. Before `task_cancel` revoke assignments and disable subtree wakes by `boundThreadId`. Report possible surviving Codex commands. Cancellation proves no exit.
- If watcher and child are revoked, only the watcher's original parent can settle the child. Verify both exits including commands and descendants, reconcile as above and save proof. From the clone pipe `{"watcher":"<assignment>","task":"<task>","survivors":[],"reconciled":true,"proof":"<locator>"}` to `python3 -I "$guard" settle "$child_assignment"`. Settle watcher last. This grants no lock recovery or restart.

On completion read `task_status` once. Get the whole subtree from `t3_thread_list` with `includeSubagents`, all pages. From the drain checkout pipe `{"task": …, "rows": […]}` unchanged except long text to:

```sh
sh "$skill/templates/work-loop.sh" worker-result "$assignment"
```

Lock wakes pass only `rows`. On `working` end the turn. On `unread` pass the completed task too. The helper checks the last message's final JSON block and assignment ID and returns `{state,reason?,task,run,result?}`. Report `indeterminate` reasons.

On `state: result`, use the validated `result` only after a re-read of the tracker agrees ([outcomes](REFERENCE.md#outcomes)):

- **A hand-off, verdict or `brief changed` return** — the state matches `outcome`. A non-null `head` matches the bound PR head or the issue's newest commit on `origin/<name>` in `branch:<name>` mode. For review it also matches the full SHA in the latest [authorized](REFERENCE.md#author-authority) verdict comment. Review `escalated` or `blocked` with `head: null` needs that comment to explain why it judged no head.
- **`skipped`** — the opening state, another run's live issue lock or a human's intervention ([step 4](SKILL.md)) explains the skip. An open issue must be outside any lease or hand-off this worker could have written.
- **`gateUnavailable`** — no lease, and the opening state or the state set by [the check](REFERENCE.md#setting-approved-back).
- **`error`** confirms nothing: reconcile that issue.

For review run `python3 -I "$guard" tree "$assignment"`, appending expected HEAD after verified tracker-only commits. Use `verdict` with live SHA before ready and verdict (with null pin only `blocked` or `escalated`, never ready). Ignore unrelated refs. Unexplained changes mean error. After verdict hold delivery for fresh review.

Reconcile gaps first. Stop drains on `gateUnavailable` or `error`. Save evidence before parent settlement. Count one outcome per admission. Ignore duplicates, hold conflicts. Report thread link, item or phase and disposition. `handoff` resumes no worker.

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

Grant least privilege in client settings. Both roles need repository reads, forge CLI and gate access. Implementers also need network and push.

For unattended Claude cleanup the operator merges [these settings](templates/claude-worker-settings.json) into `~/.claude/settings.json`. Launch passes none. Project settings support the hook but ignore `autoMode`. Never disable the hook, classifier or permission checks.

The hook only refuses. It rejects deletion through `-c` and absolute `rm` or `rmdir` outside checkout and session scratchpad, including shared temp. Quoted data, comments and heredocs are data. Auto mode permits plain literal removal inside. Ambiguous forms go through `hard_deny`, `classifyAllShell` and `$defaults`.

Recheck [permissions](https://code.claude.com/docs/en/permissions), [auto mode](https://code.claude.com/docs/en/auto-mode-config) and [hooks](https://code.claude.com/docs/en/hooks) on changes since Claude Code 2.1.337. Require `jq`. Before 2.1.257 only checkout qualifies.

### Worker effort

Justify client, model and effort by complexity, impact and confidence. Favor high effort for risky work and reviews. Old markers grant nothing.

For [Task effort](REFERENCE.md#task-effort) reserve initial consensus together with the first ID as `coordinator`. Only the refine coordinator reserves further starts. The launcher settles queued starts.

## Integrating contributions

Only the claim owner integrates, publishes and hands off. Before reservations or lease record task, issue, owner and contributor runs, base, sources, parts, owners, interfaces, dependencies, shared outputs and consumers. Plan a small end-to-end example. Stay solo if splitting is unsafe.

Follow **Launching a worker**, **Task effort** and **Rolling admission**. Reserve all starts together via `effort reserve` without `parent` or `coordinator`. Contributors need `extra: true` and distinct questions. Never expand solo reservations. Reconcile refusals before fallback. Admit the owner once. After lease and authority checks reserve the auxiliary group with `task reserve` and stable `item` such as issue plus `:parts`.

Before each start recheck owner's claim, grants, mutexes, limits, parent and reservations. Assign bounded sources in separate T3 worktrees at the agreed base. Contributors hold, refresh and release only their own `tree` lock. They return commits privately, never claim, push or hand off. Keep trees outside sweeps through integration and recovery.

Independently verify each return against task, issue, owner, run, part, assignment, parent, registered checkout, base, HEAD, scope and component checks. Keep UTC receipt, evidence, disposition and snapshot private. Only units use `worker-result` and tracker outcomes. Settle efforts individually and the group only after every exit or proven non-start and reconciliation.

On collision, lost reply, return, finding, decision, handoff, restart or bounded wake recheck locks and reconcile from that evidence. Hold gaps and keep recoverable commits. A finished patch outside the verified snapshot is **awaiting integration**. Consume eligible results before optional starts or waits. Name owner and clearing event for deferrals.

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
