# implement-issue — Coordination

<!-- worker-preflight: task-v4 -->

Read only needed sections and their subsections per [REFERENCE.md](REFERENCE.md).

- **Drain**: [Cap](#cap-and-concurrency), [Reconcile](#reconcile) with [holds](#holds-in-a-queue), [Rolling admission](#rolling-admission), [Parallel-batch mutex](#parallel-batch-mutex), [Queue state](#queue-state), [Between issues](#between-issues), [the startup sweep](#sweeping-worktrees-at-startup), [the locks](#coordinating-the-locks).
- **Delegate**: [Launching a worker](#launching-a-worker). A delegated worker checks its hand-off [here](#before-any-issue-is-claimed).
- **Split one issue**: [Integrating contributions](#integrating-contributions).

## Phase evidence

Read optional evidence only for eligibility, authority, capacity, reconciliation, outcomes and blockers. Check structured status, coverage and failures before expanding gaps. Preserve full reads, pagination, revision checks and limits. Never delegate to save input.

Keep scope, endpoint, task, drain, limits and deadline. Per repo, issue, attempt and revision retain owner, result pointers, pending effects and next check. After compaction rebuild from live records and task. Pointers grant nothing. Report gaps, keep locks and charges until reconciled and never replay uncertain writes.

## Cap and concurrency

Apply `work.cap` per loop per task and `taskAllowance` across stages. Count finite selections. Rescan authorized arrivals until stop. Report next event or remedy once per refusal. See [admission](#rolling-admission).

## Reconcile

Before selection reconcile this queue's orphans idempotently. Change only tracker state and assignee. Respect [holds](#holds-in-a-queue).

**Implement** — Open, sole `implementing` leases only. Respect live locks and report orphans. Acquire absent locks. Advance a [newer bound artifact](REFERENCE.md#binding-the-pushed-artifact) to `awaitingReview` only after verifying stack membership and handoff where applicable and the [closing declaration](trackers/github.md#closing-declaration) without repair. Failure also bars reclaim. Include the [lifecycle report](REFERENCE.md#pr-lifecycle-report).

Without a newer artifact restore the opening label or block only if unassigned, yours under distinct identities or older than a legitimate lease. Assume shared identity unless proven otherwise. Check before [restoring approval](REFERENCE.md#setting-approved-back). Only [verified witnessed exits](#early-recovery) bypass the reclaim guard.

**Review** (`review-issue-queue`)

- For `awaitingReview`, an authorized human merge of the unique [bound](REFERENCE.md#binding-the-pushed-artifact) PR means `accepted` (native layers require matching acceptance and trunk landing). Human closure without merge means `blocked`. Hold on forks, competing candidates or failed reads. On `local` without a forge the human edits issue `state`.
- Return orphaned `reviewing` leases to `awaitingReview` under the same lock and guard.
- For CI-only escalation on the same open PR and head, pass late results to `review-issue` without sweep writes or worker lease. Apply its activity guard including completed holds.
- Report red checks on accepted heads without relabeling.

See **A late CI result** in review-issue's REFERENCE for both CI cases.

### Holds in a queue

[List held issues](REFERENCE.md#the-hold) before capping. They consume no slot and keep no loop alive. Count live leases until reclaimable. Reconcile waits on holds before reclaim, advance, external review transitions or late CI handoff. Check local [store snapshots under lock](trackers/local.md#writing-a-transition). `supervise-repo` follows its closing rules.

## Between issues

Requery eligibility each turn, even after [ordering](REFERENCE.md#dependency-ordering). Halt on a dirty tree. Scope shared Linear teams by repo (`trackers/linear.md`).

## Sweeping worktrees at startup

Sweep every implementation and review drain, even empty. Skip previews. Follow [cleanup](REFERENCE.md#cleaning-up-worktrees). Match expected paths against `git worktree list --porcelain -z`. Report and retain unregistered trees. Take registered trees’ locks after worker release. Require a merged or closed unique [bound request](REFERENCE.md#binding-the-pushed-artifact) even for accepted or blocked implementations. For review require the checkout verdict per **Sweeping runner checkouts** in review-issue’s COORDINATION.

## Queue starts

Implementation and review queues apply [launch checks](#launching-a-worker) through parents before locks, claims, charges, starts, retries and resumes. Include task, station and issue.

- Announce `task limits`. Follow [Rolling admission](#rolling-admission) across queues with stage and drain ID for workers and isolated checks. Report fallback at first decision.
- Check eligibility, approval, head and history. Apply [Task effort](REFERENCE.md#task-effort), [usage](#worker-usage-records) and [launch through settlement](#start-accept-wait-read). Heartbeat drain and tree each iteration.
- Follow [Progress updates](REFERENCE.md#progress-updates). Reconcile uncertainty per step 2 without relaunch or shorter leases. Stop even on unconfirmed `error` or `gateUnavailable`. Report cause and release reconciled locks.
- Give the [PR lifecycle report](REFERENCE.md#pr-lifecycle-report) once per handoff or verdict including recovery. Preserve unrelated labels and comments. Never poll, repair, trust or gate on external label sync.

## Rolling admission

1. **Scope.** `task begin TASK` once per coordinating clone. Share turns across Git’s common directory. Bind finite drains with `task drain TASK STAGE DRAIN SCOPE_JSON` (ordered qualified refs including dependencies). Resume without scope. Arrivals and returns need continuous authority.
2. **Preview.** Prioritize failures and late CI on start, handoff, exit, evidence or wake. Pipe JSON to `templates/work-loop.sh admit` with `scope` (refs or null for continuous intake), explicit `cap` or null, epoch seconds `now`, finite `deadline`, ordered `candidates` and `attempts`. Rows need `ref`, optional `mutex` and `slots` (one or indivisible pair). Candidates may add `wait: {reason, until, wakeAt?}`. Attempts need `state` (starting, live, unresolved, ended or noStart).
3. **Pressure.** Sum group `needs`. Give fresh `telemetry` signals `{available, observedAt, expiresAt, retryAt?}` for `cpu` cores, `memory` and `disk` bytes and `provider` starts net of outside use. The helper deducts reservations. Use verified `pools` IDs including volumes, never models. Named CPU and memory need `host` and container signals. Zero exempts. Omit unknowns. Missing signals hold queues and linked targets. Other unenrolled work may start singly from reconciled idle.
4. **Queue exception.** Pass `queue` or for mixed previews per-row `stage` and `drain`. Only implement, review, refine, triage and triageInbox allow `available:"unreported"` on successful fresh count-free reads. Percentages give no count. Share `verified` (provider, opaque account, scope, `slots`) and `overlap` (same tuple, concurrent successes in `slots`, observation and expiry times). Allow one trial above fresh overlap within headroom. Invalidate on pressure, throttling or rebinding. On `pressure:true` or mismatch probe once per idle pool. Count unknown pools everywhere. Pass tighter ceilings including `work.cap` as `slotLimit`. Report fallback, load, bound, cause and remedy.
5. **Turns.** Recheck owners, revisions, authority, stops, holds, contradictions, prerequisites, locks, claims, mutexes, retries, effort, spending and isolation before dispatch. For `task status TASK SNAPSHOT_JSON` and reservations give telemetry, optional pools, verified `ready` keys `[task,id,revision]` (null if absent) even if empty, proven losses in `withdrawn` and `reconciled:true` only after reconciliation. Captain may tighten limits and rank by integer `priority` (lower first). Serve fitting stages before repeats. When a grant prevents an otherwise fitting job, protect its resource demand oldest first until served, changed or ineligible. Allow surplus use.
6. **Account.** Charge and launch once on `admitted` from `task admit TASK ID STAGE ITEM REVISION DRAIN MUTEX_JSON RESERVATION_JSON`. Checks and auxiliary groups need `reserved` from `task reserve TASK ID RESERVATION_JSON` with stable `item`, no item charge. Give unique `workers` IDs together or one in `checks`, deadline and resources. After verified exit or non-start, readback and cleanup run `task finish TASK ID OUTCOME [issue-local] PROOFS_JSON` with each `{id,state,proof}` (`ended` or `noStart`). Use `error` on failure. Retries need `retry: {id,authorized:true,evidence}` with failed ID and fresh progress.
7. **Throttling.** Immediately record refusals before settlement via `task throttle TASK [--pool ID] [RETRY_EPOCH]`. Omit unverified pools for global pause. Preview with `throttle` and `throttles`. Missing retry times and failed probes need explicit clearance then `task throttle TASK [--pool ID] clear`. Reconcile and resample after retry. Restore overlap after one successful idle probe.
8. **Resume.** Read `task continue TASK` and `task drain` including stops. Match threads, `guard status`, locks and claims. Count survivors once until settlement. Keep checks and launch mutexes, add current relations. Mark survivors from other drains `priorDrain:true`. Pause on uncertainty including provenance or usage, lost authority, launch failure, hard error or unavailable gate. Keep work, charges and ceilings even at old defaults. Refill eligible work. Admit reviews separately. Report survivors, limits, waits and remedies. [Yield](#start-accept-wait-read) until completion. Without workers wait for `wakeAt` or report pending work. Batch-only hosts stop admissions. Keep tasks across yields. Stop starts at deadline. Follow [queue state](#queue-state) and unlock between drains.

Share capacity per host user under one local `XDG_STATE_HOME` (default `~/.local/state`). After uncertain writes the owner runs `task continue` before retry. Report aggregate `headroom`, reason and clearing event only. For upgrades or rollback stop starts, reconcile and drain all clients, then switch readers and writers together. Preserve holds.

Shared quotas require a designated owner with private `TITUSKIRCH_PROVIDER_OWNER` and verified `TITUSKIRCH_PROVIDER_INSTANCE`. Recheck assignment, scope, cost authority and binding at dispatch. Record refusals via `task throttle TASK pool ALIAS [RETRY_EPOCH|clear]`. Report alias, dimension, headroom or uncertainty and clearing event. Reconcile lost contact or receipts before starts. Settlement frees slots, retaining usage and spend through reset. Never switch accounts or revert to local counters.

### Building the order

Order `worktree` by priority and `branch:<name>` topologically by priority before capping. Check external prerequisites, skip cycles and report deferrals.

### Parallel

Wait for scheduled parents. Recheck edges at refill and lease. Handoff can prove shared landing or GitHub stack eligibility before slot release. Serialize shared integration under [gate lock](REFERENCE.md#the-shared-branch-gate-lock).

For parallel implementation pass `branch: "worktree"` to [admission](#rolling-admission). Rebuild private evidence at selection, resume, refill, admission, completion, scope or PR changes and wakes.

- Normalize candidate `priority`. Give each row repo/base `target` and repo-relative `writes` from authorized briefs, attempts and generation rules. Count derived outputs, exclude reads. Include starting, live and unresolved peers.
- Include open `pulls` and drafts with `ref`, `target`, paginated head paths in `writes` and verified issue `owner` for self-exclusion. Keep hits. Flag incomplete or stale data `partial: true` or omit unknown writes. Report `unknown` and listing gaps.

Within equal priority prefer fits without known overlap. Preserve ties and fill despite collisions. Preview with `bypassed` from `task continue TASK`’s `bypassed[DRAIN]` or []. Reserve only newly bypassed refs. One successful competing admission restores their turn across restarts in this drain. Refusal or proven non-start spends none.

Privately explain bypasses by issue, peer or PR, shared path and next refill. Never publish paths. Recheck approval, eligibility, capacity and mutexes at dispatch. Predictions grant nothing.

## Parallel-batch mutex

Both strategies block peers symmetrically. Separate GitHub/GitLab `mutex: <group>` labels (whole group) from Linear `related` prerequisites (pairs only). Compare initial and fresh keys against starting and live peers including gate waiters. Skip conflicts without writes until slot release.

## Queue state

Recheck cap and queue after exit. Skip withheld, held, deferred, skipped and self-returned items until head or brief changes. Stop on hard errors or `gate unavailable`. Keep task ID. Unlock before reports or waits. Report stale locks and unattended counts.

- `exhausted` — eligible work at shared or stage cap. Stop affected scope, settle and report totals, outstanding work, binding limit and continuation criteria.
- `work remaining` — drain eligible work or late CI.
- `backpressure` — wait for possible input and recheck.
- `quiescent` — after waiting confirm no current or possible input and stop.

### What counts as backpressure

Implement `approved` and `changesRequested`, waiting on `awaitingReview` and `reviewing`. Review `awaitingReview`, waiting on `approved`, `changesRequested` and `implementing`.

Ignore `accepted`, `blocked` and `escalated` except for late CI. Count [held](REFERENCE.md#the-hold) leases only while [reconcile](#reconcile) keeps them.

### The bound is the counterpart's heartbeat, not a round count

Watch counterpart drain and issue locks, even direct runs. Wait while any `refreshed` advances. When all readable beats go stale stop and report likely orphans and removal commands.

Absent locks can hide restarts or other clones. Wait on fresh `updatedAt` until stale, then count unattended issues. Confirm quiescence for terminal states without late CI.

### How long to wait

Recheck on events or nearest progress, heartbeat, capacity or operator deadline. Bound `sh "$skill/templates/worklock.sh" watch review <seconds>` (or `implement`) by remaining time. Requery on `moved`, `released` or `quiet`. For `absent` or `unreadable` check tracker with bounded backoff. Report wake conditions. Stop on expiry.

### The wait interval is not the stale window

Check often. Four hours only diagnoses frozen locks. Never auto-reclaim.

## Launching a worker

Directly or under Captain use one watcher per queue per task (`use: watch`, `issue: queue:ROLE`, `phase: drain`, `nested: true`). Watchers select, admit, reconcile and settle. Owners check, account and clean up locally.

Require T3 delegation. Honor requested roles. Reuse suitable children and keep consensus pairs across phases with independent first turns. Weigh context and parallel gains against cost. Read small inputs locally. On losing write access stop writes. Use fresh children or local reads for permitted lookups.

Show run, items or backlog including additions, purposes, sign-ins, restrictions, model, effort and dry-run `disclose` once per provider at task start. Never call subscriptions free or included.

Before locks, claims, charges or starts trace [authority](REFERENCE.md#reusing-a-confirmed-decision) privately through parents. Recheck [sign-in](#sign-in-and-extra-cost). Respect refusals, expiry, revocation and limits. Extra cost or scope requires explicit approval. Ask once per gap. Honor approved setup, subscription and capacity. Give remedies and continue independent work.

Inherit permissions (omit `runtimeMode`). Hold Codex under `approval-required`. Verify availability, outward grants and separate merge grants. No isolation setting needed.

```json
{ "issue": { "language": "de" }, "pr": { "base": "dev" } }
```

### Isolation by operation

- For `implement` or `writes: true` match T3 `worktree: {supported: true, projectId, base}` to parent project and full launch HEAD. Accept, lock and work only in the new registered checkout bound by receipt to child, request and base. Branch from verified revisions. Hold conflicts. For `follows` require exclusive reuse at current HEAD.
- `maintenance` writers share launch context. Use `enter` for the exclusive registered pass or trial at its own HEAD.
- Share stable trees for coordination or tracker reads without mutable inputs. Run generators, tests and cache writes in isolated scratch or worktrees. Keep [verification isolation](REFERENCE.md#separate-verification-from-operator-authority).
- Review fresh, independent and read-only. Verify pinned snapshot and required shared tip separately.

Hold on missing proof and name it. Before rollback stop starts, reconcile and settle.

### Linked workers

Omit `placement` locally. For one implement, review or refine unit require a reviewed identity and artifact transfer contract. Keep Captain, index, drains, locks, charges, leases, delivery and reconciliation local. Defer pairs, nested work and follow-ups. Never switch on pin failure.

Check `t3_environment_links` and delegation independently of desktop balancing. Match setup, permissions, restrictions, sign-in, spend, provider, project, revision, isolation and installs. Verify serialized private guard records, live reads of both owners and T3 subtree, and private byte transfer. Defer gaps with next check.

1. Preview [admission](#rolling-admission) on both hosts. Add `placement` to [selection](#before-any-issue-is-claimed) per [guard](templates/worker-guard.py) `route`. Supply reviewed contract, revision, allowed IDs, pin or null, fingerprints and ordered offers. Prove common Git identity or explicit isolated exception. Accept native selection only if reservable before start.
2. Lock and claim locally by attempt. On target use the same task and ID for `task reserve` with `checks:[ID]`, preview binding as `item` and `placement`, host demand and zero provider demand. Pass `reserved` row as `placement` in coordinator `task admit` with `workers:[ID]`, local overhead and provider demand. Keep shared quotas. Use separate host-local ledgers.
3. On `admitted` require live `BINDING.placement` per guard `ownership` on every access. Pass preview binding as `selected`. Verify environment and project before dispatch. Bind receipt to physical target checkout. Worker accepts and enters for artifact work only.
4. Preserve grants, claims, drafts and commits through [recovery](#start-accept-wait-read). Verify current input, owner and transferred `ASSIGNMENT.artifact` in the guard vault. For `settle` add `binding` to reconciliation proof. For accepted unrevoked returns include `artifact` SHA-256 and raw worker-result input as `completion`. Inspect content independently and run required gates before handoff.
5. Coordinator confirms one Unit result v2. After verified cleanup or non-start project identical member proof as `settlement` at both owners before `task finish`. Reconcile missing replies by ID. Report target, owner, wait and clearing event at run intervals or existing deadlines.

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

On failure report assignment, source, check and remedy. Never substitute.

- Require `--check launch` and affected action checks on both ends. Keep `TITUSKIRCH_SKILLS_UNATTENDED=0` (1 only by explicit request) through retries and restarts regardless of CI.
- Before reservations verify installed [guard](templates/worker-guard.py) and run `python3 -I "$guard" status` privately per clone. Restrictions cover that Git common directory and grant nothing. Only by direct operator instruction run `restrict PROVIDER MODEL ISSUE RUN UNTIL --operator` or `revoke ID --operator`. Use `codex` or `claude`, T3 model ID, canonical issue, run or attempt. Use `-` for any but specify provider or model. Expiry takes epoch seconds, `today` (verify operator’s midnight) or `-` until revoked. Read back privately. Never publish. Existing workers continue unless stopped.
- Verify `callers` and original checksums at admission and start. Require absolute paths from origin through this recipe, all `worker-preflight: task-v4`. Use `SKILL.md` for queues, `COORDINATION.md` for issue units including direct review, else `REFERENCE.md`.
- Use operator’s T3 clone, linked trees or confirmed workspace clones. Else ask once per run and pass `setup: {run,clone,message}` (task, common Git dir, answer reference). Never write trust entries. Without trust Claude ignores project `permissions.allow` and Codex project `.codex/`.
- For private work pass verified `state,binding,tool` from `sh "$resolver" --project` as `project` with canonical installed `project-store.py`. For recorded refusal add `projectMode:"ordinary"`. Guard and worker independently resolve and hold on differences.

Before claims, locks or charges including resume, pipe private `selection` JSON to `python3 -I "$guard" preflight --dry-run` in the coordinating clone. Holds stop both partners.

- Give stable `task`, qualified `issue` or scoped key, drain `run`, fresh worker `attempt` and `use` (exactly `review` for review).
- Include `authorization` with `run` (task), `issues` (`"backlog"` or list), `uses`, `until` (epoch or null) and `current:true` only after rechecking scope and limits.
- Give `driver`, `instance`, `model`, `effort` and `catalog` (all instance model IDs). Run `search` per restricted name. Missing names hold starts until operator records restrictions again. Set `capability` and `effortSupported` true after checks.
- Pass `billing`, `signIn` (`{login,account,overrides,overage}`) and `paid` (approval or null). Use `claude.ai`, `chatgpt`, `local` or reported login and digest Claude’s login method and organization ID or Codex’s config directory for `account`.
- Supply `checkout`, `launch` (coordinator’s T3 project folder) and `callers`. Outside Git include owned `scratch` containing `checkout`.
- For review require `fresh`, `readOnly` and `independent` true and `reviewed` (full SHA or null). Add `treeHeld:true` for another run’s live tree lock.
- Give `skill`, path-safe lock `ref`, `phase` if no unit result and `follows` for a settled prior phase. Allow `nested:true` only for authorized launches.

Refresh each brief per phase with task, revision, owner, scope, decisions, exclusions, permissions, limits, fresh reads, result format, skill, attendance, queue and notices. Link evidence on demand. Omit discussion. Hold missing decisions.

T3 stores tasks, output and results. Use `prompt` unless private. Private work requires consent (`private:true`, `storedOutput:true`). Omit `prompt`, use `input` and `result`, end with a neutral alias. Exclude secrets and private details from prompts, names, logs and receipts.

### Which worker an issue gets

Verify [approval](REFERENCE.md#which-revision-the-label-approved), edits and qualifications. Hold on doubt. Replacements need fresh proof.

### Start, accept, wait, read

On restart match indexes, T3 parentage, descendants, wakes, `guard status`, reservations, locks, claims and revisions. Check owners, grants and restrictions. Idle reuse also requires matching settlement, receipt, task, role, checkout and result. Pause bars starts. Settle under current grants. Report survivors and changes at run intervals or queue deadlines.

Launch serially with gates and charges per hop.

1. Pipe `selection` to `python3 -I "$guard" preflight`.
2. Invoke `delegate_task` or `t3_thread_send` as given.
3. Immediately pipe its unchanged reply to `python3 -I "$guard" receipt "$assignment"`.
4. Child runs `accept` first (receipt, run, parent, provider, model, effort, mode, project, checkout). Start every shell with `enter` (ownership, attendance, bindings, revocation).

**Uncertain launch or lost reply.** Freeze and `revoke-assignment` atomically against acceptance. Keep charges, reservations, locks and work until verified settlement. Search `t3_thread_list` by `clientRequestId` for leads only. Refusal means missing result. One successor per phase. Retry after settlement with fresh authority and attempt.

Do ready work, heartbeat and end turn for completion wake. Never poll `task_status`.

- For locks across turns set one `schedule_task` wake (run ID, generation) before expiry. Verify thread, `enabled` and time. Check generation, state, authority, locks and survivors before refreshing or rescheduling. Ignore stale wakes. Timers never launch. Disable before final result or drain end.
- Scheduling failure bars starts. Wait in turn with bounded heartbeats for workers or provider retries, else report and finish.
- After interruption, cancellation or Stop await operator permission to start. Before `task_cancel` revoke assignments and disable subtree wakes by `boundThreadId`. Report possible surviving Codex commands. Cancellation proves no exit.

**Recovery.** Only parents record receipts and settle. After both revocations and verified watcher exit its parent takes over in the coordinating clone. Late receipts serve settlement only. Verify request, run and worktree. Preserve dirty and foreign trees. Never restore entry.

Reconcile commands, descendants and effects. Verify exits and save private proof. For takeover pipe `{"watcher":"<assignment>","task":"<task>","survivors":[],"reconciled":true,"proof":"<locator>"}` to `python3 -I "$guard" settle "$child_assignment"`. Settle watcher last. No lock recovery or restart.

Without receipt revoke and hold. To settle add `request` (clientRequestId) and proven `noStart` (`neverInvoked` or explicit T3 `refusedBeforeStart`). Omit `watcher` for direct settlement. `gaveUp` proves start. Replay identical proof only. Restore holds on contradictions even after checkout cleanup. Report and reconcile before release or retry.

On completion read `task_status` once. Get the whole subtree from `t3_thread_list` with `includeSubagents`, all pages. From the drain checkout pipe `{"task": …, "rows": […]}` unchanged except long text to:

```sh
sh "$skill/templates/work-loop.sh" worker-result "$assignment"
```

On lock wake pass only `rows`. On `working` end the turn. On `unread` add the completed task. The helper validates the last message's final JSON block and assignment ID, returning `{state,reason?,task,run,result?}`. Report `indeterminate` reasons.

Confirm `state: result` against fresh [tracker outcomes](REFERENCE.md#outcomes).

- Handoff, verdict or `brief changed` requires matching `outcome`. Match non-null `head` to the bound PR or newest issue commit on shared `origin/<name>`. Review also requires that full SHA in the latest [authorized verdict](REFERENCE.md#author-authority). For headless `escalated` or `blocked` require its explanation.
- `skipped` needs opening state, another live issue lock or [human intervention](SKILL.md). Open issues must lack any possible worker lease or handoff.
- `gateUnavailable` requires no lease and opening or [restored state](REFERENCE.md#setting-approved-back).
- Reconcile `error` without assuming effects.

For review run `python3 -I "$guard" tree "$assignment"`, adding expected HEAD after verified tracker-only commits. Ignore unrelated refs. Unexplained changes mean error. Check `verdict` with live SHA before ready and verdict (null pin allows only `blocked` or `escalated`, never ready). Hold delivery for fresh review after verdict.

Reconcile gaps first. Stop drains on `gateUnavailable` or `error`. Save evidence before settlement. Count one outcome per admission. Ignore duplicates, hold conflicts. Report thread link, item or phase and disposition. `handoff` resumes no worker.

### Worker usage records

For implement and review, from the coordinating clone:

```sh
sh "$skill/templates/work-loop.sh" usage-start "$worker_run" "$station" "$issue"
sh "$skill/templates/work-loop.sh" usage-end "$worker_run" "$boundary" "$event" "$client" "$log"
```

Start before launch. The guard marks `Worker run id: <id>` on its own prompt line. End before settlement with `complete` for witnessed final turn or launch failure, else `partial`.

Give confirmed start event ID (before `:` in lock proof) or authorized verdict ID for unleased review. Use `none` for proven absence, `-` for unknown. Bind one native stream by first prompt. Pass JSONL file or `projects` / `sessions` directory (Codex also checks sibling `archived_sessions`). Omit client and log without evidence.

Keep aggregates in common Git, transcripts private. Report gaps.

### What a worker needs

Grant least privilege. Verify required reads, forge and gate access. Only the publishing owner needs push access.

For unattended Claude cleanup the operator merges [these settings](templates/claude-worker-settings.json) into `~/.claude/settings.json`. Launch passes none. Project settings support the hook but ignore `autoMode`. Never disable the hook, classifier or permission checks.

The hook only refuses. It rejects deletion through `-c` and absolute `rm` or `rmdir` outside checkout and session scratchpad, including shared temp. Quoted data, comments and heredocs are data. Auto mode permits plain literal removal inside. Ambiguous forms go through `hard_deny`, `classifyAllShell` and `$defaults`.

Recheck [permissions](https://code.claude.com/docs/en/permissions), [auto mode](https://code.claude.com/docs/en/auto-mode-config) and [hooks](https://code.claude.com/docs/en/hooks) on changes since Claude Code 2.1.337. Require `jq`. Before 2.1.257 only checkout qualifies.

### Worker effort

Justify client, model and effort by complexity, impact and confidence. Favor high effort for risky work and reviews. Old markers grant nothing.

For [Task effort](REFERENCE.md#task-effort) reserve initial consensus together with the first ID as `coordinator`. Only the refine coordinator reserves further starts. The launcher settles queued starts.

## Integrating contributions

Only the claim owner integrates, publishes and hands off. Before reservations or lease record task, issue, owner and contributor runs, base, sources, parts, owners, interfaces, dependencies, shared outputs and consumers. Plan a small end-to-end example. Stay solo if unsafe.

Apply **Launching a worker**, **Task effort** and **Rolling admission**. Reserve together via `effort reserve` without `parent` or `coordinator`. Contributors need `extra: true` and distinct questions. Never expand solo reservations. Admit the owner once. After lease and authority checks use `task reserve` with stable `item` such as issue plus `:parts` for the group. Reconcile refusals before fallback.

Recheck owner's claim, grants, mutexes, limits, parent and reservations per start. Assign bounded sources in separate T3 worktrees at agreed base. Contributors hold, refresh and release only their own `tree` lock. They return commits privately without claim, push or handoff. Exclude trees from sweeps through recovery.

Verify returns independently against task, issue, owner, run, part, assignment, parent, registered checkout, base, HEAD, scope and component checks. Keep UTC receipt, evidence, disposition and snapshot private. Only units use `worker-result` and tracker outcomes. Settle efforts individually and group only after every exit or proven non-start and reconciliation.

On collision, lost reply, return, finding, decision, handoff, restart or wake recheck locks and reconcile. Hold gaps and keep recoverable commits. Patches outside the verified snapshot are **awaiting integration**. Consume eligible results before optional starts or waits. Name owner and clearing event for deferrals.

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

On `consume` apply normal conflict and repair rules, regenerate together and check drift before tests. Rerun with the snapshot. Record `integrated` once. On `already` verify inclusion without replay. Defer `wait`, reconcile `hold`. Keep the last good snapshot and all returns on failure. Stop only dependent work unless the run stops.

For a parser and consumer take each commit promptly, generate the parser and test one input through both in the first common snapshot. Component checks cover only tested inputs. Verify the complete drift-free snapshot before one publication and handoff.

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
