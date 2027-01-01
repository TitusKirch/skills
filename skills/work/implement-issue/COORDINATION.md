# implement-issue — Coordination

<!-- worker-preflight: task-v4 -->

Read only needed sections and their subsections per [REFERENCE.md](REFERENCE.md).

- **Drain**: [Cap](#cap-and-concurrency), [Reconcile](#reconcile) with [holds](#holds-in-a-queue), [Rolling admission](#rolling-admission), [Parallel-batch mutex](#parallel-batch-mutex), [Queue state](#queue-state), [Between issues](#between-issues), [the startup sweep](#sweeping-worktrees-at-startup), [the locks](#coordinating-the-locks).
- **Delegate**: [Launching a worker](#launching-a-worker). A delegated worker checks its hand-off [here](#before-any-issue-is-claimed).
- **Split one issue**: [Integrating contributions](#integrating-contributions).

## Phase evidence

Limit optional reads to eligibility, dispatch authority and capacity, reconciliation effects or outcome and blocker evidence. Check structured status, coverage and failures first. Expand unclear evidence at source. Keep full reads, pagination, revision checks and limits. Never delegate to reduce input.

Retain scope, endpoint, task, drain, limits and deadline. Track owner, results with locators, outstanding effects and next check per repo, issue, attempt and revision. After compaction rebuild from live records and task. Pointers grant nothing. Report gaps and retain locks and charges until reconciled. Never replay possible writes.

## Cap and concurrency

Ordinary drains cap at 10. Explicit `work.cap` caps each loop across the task and `taskAllowance` caps all stages together. A finite authorized backlog can continue in one drain. Additional starts need current capacity and atomic reservations. See [rolling admission](#rolling-admission).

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

1. **Scope.** Run `task begin TASK` once per coordinating clone. Turns stay per Git common directory. Bind finite drains with `task drain TASK STAGE DRAIN SCOPE_JSON` (ordered qualified refs including dependencies). Resume by ID without scope. Only authorized continuous drains accept in-scope arrivals and returns.
2. **Preview.** On startup, handoff, exit, new evidence or wake handle failures and late CI first. For preview only, pipe JSON to `templates/work-loop.sh admit` with `scope` and `cap` (qualified refs and length if bounded, null scope if continuous), epoch seconds `now` and finite `deadline`, ordered `candidates` and `attempts`. Rows need `ref`, optional `mutex` and `slots` (one or indivisible pair), optional candidate `wait: {reason, until, wakeAt?}` or attempt state `starting|live|unresolved|ended|noStart`.
3. **Pressure.** Sum eligible group `needs`. Use fresh `telemetry` `{available, observedAt, expiresAt, retryAt?}` for `cpu` cores, `memory` and `disk` bytes and `provider` starts net of outside use only. The helper subtracts reservations. Use verified `pools` IDs including disk volumes, never models. Named CPU or memory pools need `host` and container signals. Zero need exempts a resource. Omit unknowns. Only unenrolled, reconciled idle tasks may start one within known limits on missing data.
4. **Queue exception.** Implementation and review alone pass `queue` (stage). Only fresh successful provider reads lacking concurrency allow `available: "unreported"`. Percentages give no count. Known demand and fresh local capacity allow two worker slots across tasks, worktrees and queues. Pass tighter ceilings including `work.cap` as `slotLimit`. One prevents overlap and keeps charges. Report initial fallback, occupancy, bound, reason and clearing event.
5. **Turns.** Before dispatch refresh evidence and recheck owners, revisions, authority, stops, holds, contradictions, prerequisites, locks, claims, mutexes, retries, effort, spending and isolation. Read `task status TASK SNAPSHOT_JSON` for usage, reservations, headroom and waits. Status and reservations take telemetry, optional pools, verified `ready` keys `[task,id,revision]` (null if no revision) even if empty, proven losses in `withdrawn` and `reconciled: true` only after reconciliation. Captain may tighten limits and rank delivery, reviews and rework by integer `priority` (lower first). Each fitting stage gets one turn before repeats. Count grants that leave an idle-fit job short of a resource they consume. After one bypass protect full demand oldest first until served, changed or ineligible. Allow surplus use.
6. **Account.** Only `admitted` from `task admit TASK ID STAGE ITEM REVISION DRAIN MUTEX_JSON RESERVATION_JSON` charges and permits one launch. Checks and auxiliary groups need `reserved` from `task reserve TASK ID RESERVATION_JSON` with stable `item`, no item charge. Include unique `workers` IDs together or one in `checks`, deadline and resource inputs. After verified exit or non-start, readback and cleanup run `task finish TASK ID OUTCOME [issue-local] PROOFS_JSON` with each `{id,state,proof}` (`ended` or `noStart`). Use `error` for failure. Retry with `retry: {id,authorized:true,evidence}` naming failed ID and fresh progress.
7. **Throttling.** Record refusals before settlement via `task throttle TASK [--pool ID] [RETRY_EPOCH]`. Omit unverified pools for a global pause. Copy `throttle` and `throttles` to previews. Missing retry times and failed probes require explicit clearance then `task throttle TASK [--pool ID] clear`. Then reconcile and resample after retry. Only one successful probe from the idle affected pool restores overlap.
8. **Restart and wait.** Resume via `task continue TASK` and `task drain`, keeping stops. Match T3 threads, `guard status`, locks and claims. Count survivors once through settlement. Retain checks and launch mutexes, add current relations. Mark other drains' survivors `priorDrain: true`. Stop affected starts on uncertainty, lost authority, launch failure, hard error or unavailable gate. Keep work and charges. Refill eligible slots. Admit reviews separately. Report survivors, limits, waits and clearing events. [End the turn](#start-accept-wait-read) until completion. Without workers wait for `wakeAt` in turn or report and finish. Batch-only hosts stop admissions. Follow [queue state](#queue-state) and unlock between drains.

Clones share host capacity under one local `XDG_STATE_HOME` (default `~/.local/state`) per OS user. After uncertain writes the owner runs `task continue` before retry. Report aggregate `headroom`, reason and clearing event only. Before upgrade or rollback stop starts, reconcile and drain all clients, then switch readers and writers together. Never discard holds.

Shared quotas require a designated owner with private `TITUSKIRCH_PROVIDER_OWNER` and verified `TITUSKIRCH_PROVIDER_INSTANCE`. Recheck assignment, scope, cost authority and binding at dispatch. Record refusals via `task throttle TASK pool ALIAS [RETRY_EPOCH|clear]`. Report alias, dimension, headroom or uncertainty and clearing event. Reconcile lost contact or receipts before starts. Settlement frees slots, retaining usage and spend through reset. Never switch accounts or revert to local counters.

### Building the order

Use priority under `worktree`. Under `branch:<name>` order internal edges topologically by priority before capping. Check external prerequisites too. Report deferrals, skip cycles and recheck before lease.

### Parallel

Recheck edges at [admission](#rolling-admission). Wait for scheduled parents. Handoff can prove shared-branch landing or GitHub stack eligibility before slot release.

- `worktree` conflicts require human separation across runs, approval after landing or a [mutex](#parallel-batch-mutex).
- `branch:<name>` isolates trees and serializes integration (push → rebase → retry) under [gate lock](REFERENCE.md#the-shared-branch-gate-lock).

## Parallel-batch mutex

For either strategy block implementation peers symmetrically. Use separate namespaces for GitHub/GitLab `mutex: <group>` labels from selection (all members conflict) and Linear `related` pairs from prerequisite lookup (each pair independent). Compare launch and new keys against starting and live attempts including gate waiters. Skip conflicts without tracker writes until slot release.

## Queue state

After workers finish recheck cap and queue. Exclude withheld, held, deferred, skipped and self-returned items until head or brief changes. Stop on hard errors or `gate unavailable`. Retain task ID. Unlock before reporting or waiting.

- `exhausted` — eligible work at shared or stage cap. Stop affected scope.
- `work remaining` — drain eligible work or late CI.
- `backpressure` — wait for possible input and recheck.
- `quiescent` — after waiting confirm no current or possible input and stop.

### What counts as backpressure

Implement `approved` and `changesRequested`, waiting on `awaitingReview` and `reviewing`. Review `awaitingReview`, waiting on `approved`, `changesRequested` and `implementing`.

Ignore `accepted`, `blocked` and `escalated` except for late CI. Count [held](REFERENCE.md#the-hold) leases only while [reconcile](#reconcile) keeps them.

### The bound is the counterpart's heartbeat, not a round count

Watch counterpart drain and issue locks including direct runs. Wait while any `refreshed` advances. If all readable heartbeats freeze past the stale window stop and report probable orphans and removal commands.

Absent locks exclude only visible local counterparts. Restarts and unsupported clones can be invisible. Wait on fresh `updatedAt`, stopping after the stale window to count unattended issues. Confirm quiescence for terminal states without late CI.

### How long to wait

Recheck on events or nearest progress, heartbeat, capacity or operator deadline. Bound `sh "$skill/templates/worklock.sh" watch review <seconds>` (or `implement`) by remaining time. Requery on `moved`, `released` or `quiet`. For `absent` or `unreadable` check tracker with bounded backoff. Report wake conditions. Stop on expiry.

### The wait interval is not the stale window

Check frequently. Four hours diagnoses frozen locks only. Never reclaim automatically.

## Launching a worker

Run standalone or under Captain. Captain delegates one watcher per queue in one task (`use: watch`, `issue: queue:ROLE`, `phase: drain`, `nested: true`). Watchers select, admit, reconcile and settle units. Owners check, account and clean up locally.

Use T3 delegation only. Hold missing support. Honor requested roles and delegation. Keep consensus pairs across phases with independent first turns. Reuse suitable children. Weigh context and parallel gains against cost. Keep small reads local. When write access ends stop writes and use fresh children or local reads for permitted lookups.

Show run, items or backlog including additions, purposes, sign-ins, restrictions, model, effort and dry-run `disclose` once per provider at task start. Never call subscriptions free or included.

Before locks, claims, charges or starts trace privately [operator authority](REFERENCE.md#reusing-a-confirmed-decision) through parents. Recheck [sign-in](#sign-in-and-extra-cost). Respect refusals, expiry, revocation and limits. Extra cost or scope requires explicit approval. Ask once per gap. Honor approved setup, subscription and capacity. Give remedies and continue independent work.

Inherit permissions (omit `runtimeMode`). Hold Codex under `approval-required`. Verify availability, outward grants and separate merge grants.

German issues targeting `dev` need no isolation setting.

```json
{ "issue": { "language": "de" }, "pr": { "base": "dev" } }
```

### Isolation by operation

- For `implement` and other writers (`writes: true`) match T3 `worktree: {supported: true, projectId, base}` to parent project and full launch HEAD. Accept, lock and work only in the new registered checkout bound by receipt to child, request and base. Branch from verified revisions. Hold conflicting kept work. For `follows` reuse child checkout and current HEAD.
- `maintenance` writers share T3 launch context. Each uses `enter` for its exclusive registered pass or trial checkout at its own HEAD.
- Share stable checkouts for coordination or tracker reads without mutable inputs. Isolate generators, tests and cache writes in scratch or worktrees. Keep [verification isolation](REFERENCE.md#separate-verification-from-operator-authority).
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

On restart match managed indexes to live T3 parentage, descendants, wakes, `guard status`, reservations, locks, claims and revisions. Recheck grants and restrictions. Report survivors. Reattach only matching owners. Match idle child to settled assignment, receipt, task, role, checkout and result before reuse. Pause blocks starts. Settle under existing grants. Report changes at run intervals or queue deadlines.

Apply gates and charges per hop. Launch one at a time.

1. Pipe `selection` to `python3 -I "$guard" preflight`.
2. Call the named `delegate_task` or `t3_thread_send` with unchanged arguments.
3. Immediately pipe the unchanged reply to `python3 -I "$guard" receipt "$assignment"`.
4. The child first runs `accept` to verify receipt, run, parent, provider, model, effort, mode, project and checkout. Begin every shell with `enter` to recheck ownership, attendance, bindings and revocation.

**Lost reply or uncertain launch.** Freeze the item and `revoke-assignment` (atomic against acceptance). Keep charges, reservations, locks and work until verified settlement. Search `t3_thread_list` by `clientRequestId` for leads only. Refusal means missing result. One successor per phase. Retry only after settlement with fresh authority and attempt.

Do ready work, heartbeat and end the turn. Never poll `task_status`. Completion wakes the parent. Reconcile before refill.

- While holding locks across turns keep one `schedule_task` wake before earliest expiry with run ID and generation. Verify bound thread, `enabled` and next time. Before refresh or rescheduling check generation, state, authority, locks and survivors. Ignore stale wakes. Timers never launch. Disable before final result or drain end.
- Scheduling failure stops starts. Wait in turn with bounded heartbeats for workers or provider retries, else report and finish.
- On interruption, cancellation or Stop suspend starts until operator instruction. Before `task_cancel` revoke assignments and disable subtree wakes by `boundThreadId`. Report possible surviving Codex commands. Cancellation proves no exit.

**Recovery.** Only the parent records receipts and settles. After both revocations and verified watcher exit, the watcher's parent takes over both from the coordinating clone. Replay late receipts for settlement only. Verify request, run and worktree. Preserve dirty and foreign trees. Never restore entry.

Reconcile commands, descendants and effects. Verify exits and save private proof. For takeover pipe `{"watcher":"<assignment>","task":"<task>","survivors":[],"reconciled":true,"proof":"<locator>"}` to `python3 -I "$guard" settle "$child_assignment"`. Settle watcher last. No lock recovery or restart follows.

Without a receipt revoke and hold. Only proven absence of invocation or explicit T3 refusal before start permits settlement. Supply the same proof (omit `watcher` for direct settlement) plus `request` (exact clientRequestId) and `noStart` (`neverInvoked` or `refusedBeforeStart` respectively). `gaveUp` proves start. Repeat identical evidence only. On conflict restore the hold, report and reconcile before any release or retry.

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
