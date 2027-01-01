# Captain reference

<!-- worker-preflight: task-v4 -->

## Preflight

Verify clone via `git rev-parse --path-format=absolute --git-common-dir`. With installed Captain as `$skill` run `sh "$skill/templates/check-dependencies.sh" "$skill"`, adding `--scope DIR` per extra registry and `--optional NAME` per selected queue. Repeat each with identical flags and `--recheck "$plan"` before use. Verify runtimes and apply supervise-repo's Reading the config, Attended or not, Private coordination and Installation freshness. Check queue preflights, opt-outs, pushed policy, mappings, forge, account, work, launch, labels and applicable action grants. GitHub only via gh. Require human approval support for refinement.

Report task, scope, endpoint, owners, limits, costs, unknowns and checks. Verify T3 project, environment, parent, checkout, guard versions, authorization, effort, modes and subscriptions across hops. Prove launch, required nesting, receipts, continuation, descendant inspection, completion and wake ownership live or by authorized simulation. Hold gaps.

For `adapters` pass `verified` booleans per threads, status and interaction plus `uncertain` operation names. Prefer native only with equivalent parentage, guard, receipts, visibility, controls and permissions. Otherwise use ordinary T3 delegation, inspection and this conversation. On hold reconcile before switching or retrying.

## Run index

Pipe JSON to `python3 -I "$skill/templates/index.py"` in the clone. Except adapters pass task, op and for mutations supervisor lock ID as `supervisor` and last returned version (initially 0). On error, hold or conflict reread `status` and reconcile. Never replay blindly. Rebuild missing hints from live records. Never infer authority, capacity or settlement.

`begin` once with roles, owner thread ID, project ID, boolean routed from work.triage.enabled (default false), epoch now, optional continuous boolean and positive health/report seconds. Exclude disabled roles first. Keep task and lock ID privately. `pause` and `resume` take role. Requery on resume.

## Notices

Before forwarding, verify both owners live against guard, task, project, assignment, receipts and locks. Use `route` with structured `notice` and independently rebuilt `current` from fresh queue reads. Match task, project, source and recipient (each [role, thread, assignment] using follows when idle), outcome, qualified item and revision. Use strings. Include pr, head and target for PRs. For CI add target, tip, run (workflow, attempt and job identity), and candidate for PRs. Only relay once to the returned owner for fresh eligibility checks. Reconcile pending work on lost replies. Name missing or excluded owners and the next action. Never launch from notices.

- Disabled routing keeps direct intake. Enabled routing requires verified assessment even without triage selected. After triage releases ownership send needsRefinement to refine. Repeat intake under lock. Require separately authorized evidence-only briefs for external bugs. Await human approval of the current brief before refine signals approved to implement.
- Implement sends awaitingReview to independent review. Return changesRequested to implement and review each new head. Review sends accepted to deliver. Require separate bounded merge authority before delivery starts and fresh checks on the accepted head and candidate before submission.
- Review, implement or deliver send incident to recover-ci. Delivery observes submissions but suspends new ones on pending, unknown or red target push CI. After verified target recovery send recovered per verified revision to its responsible owner immediately. Keep failing peers held. Delivery independently rechecks current repair, target CI and candidates even without recovery selected.

## Watcher turns

Follow Start, accept, wait, read on both hops. Keep one thread per role across drains. Pass this protocol, queue, checkout, task, filters, deadline, endpoint and controls. Require fresh unit workers where delegated. Delivery runs inline under verified Captain ownership. Return decisions here.

1. Guard dry preflight with issue `queue:ROLE`, use watch, phase drain, queue skill, nested true except delivery, drain run and fresh attempt ID. Require explicit coverage. Include this reference, queue SKILL and implement-issue COORDINATION in callers. Keep project and clone. Pass settled assignment as follows on continuation.
2. Record `start` with role,attempt. Only on reserve use `task reserve TASK ATTEMPT JSON` with that item, workers [attempt] and rolling inputs including outside use. Require reserved. Only after proven nonstart, reconciliation and settlement use `abort` with role,attempt,settled:true,noStart:true.
3. Recheck stops before launch. Use exact preflight output, delegate_task or t3_thread_send and immediate receipt. Verify acceptance. Record `bind` with role,attempt,assignment,thread. Repeat tuple for child and finish events. Freeze uncertain launches for guard recovery.
4. Recheck eligibility and controls. Record `child` with unique id and eligible:true before each reservation including rework. Use original task admit for issues, reserve for auxiliaries and only the delivery ledger for submissions. Recheck controls after reservation. Settle proven nonstarts. Record `release` with id,settled:true after verified settlement. Signal returns promptly. Use index and verified non-launch messaging for controls.
5. Return assignment, role, task, drain, queue state, heads, survivors, decisions, next event and evidence in guard final object. After reconciliation and queue release record `finish` with settled:true and queue state. Lost owner requires proven exit, settlement and safe reclaim with state:failed,reclaimed:true. Before acceptance or bind require exited:true too and verify tuple from guard and receipt. Keep charge. Replacement requires fresh authority, capacity, preflight, retry proof and reservation.

## Recovery

Recheck authority, bindings and locks. Compare index with task continue, drains, effort, guard, receipts, threads and descendants across all pages. Reconcile claims, transitions, reservations, drafts, submissions, decisions, CI, exact heads and wakes through owners. Count each reservation once. Preserve uncertainty and charges. Resolve discrepancies before refill.

Silence, cancellation, stale heartbeat or duplicate results prove no exit. External interruption means stop. Never reap. Validate worker-result once with descendants and read back effects. Require member exit or nonstart proof, cleanup, guard settlement and task finish before release. Resume verified owners under original task and parent.

## Monitoring

Report each owner, progress, outstanding attempts, waits and next event with T3, issue and PR links. Keep logs local. Report changes only unless given intervals. Escalate urgent blockers immediately.

Follow guard wake rules. After readback record one `schedule` per live lock owner with id,thread. Verify generation, task, enabled state, binding, next run, ownership and grant. Ignore stale deliveries. Use `tick` with pair, now, earliest queue/lock/run deadline, optional waitingUntil and stale flag. Honor earliest next, wait or report deadline and reportDue. Inspect overdue owners against heartbeats, CI and provider waits. Reconcile stalls. Health wakes only refresh and report. Use in-turn fallback on scheduler failure.

After waiting and joint recheck of all queues with no active, eligible or unresolved work use `quiet` with waited:true,clear:true. Continue on watch. Otherwise or on `stop` (reason stopped, exhausted or blocked) freeze starts. Reconcile survivors, settle and verify disabling only owned schedules and subscriptions through descendants. Record `remove` with each indexed pair and disabled:true after readback. Preserve unresolved ownership. Use `end` with clear:true only after cleanup. Report disposition, limits, remaining work, decisions and owners. Release supervisor last.

## Delivery ownership

Require success before admission and submission. Use fresh index status, bound worklock path as lock and live JSON from verified parent, guard and reservation.

```sh
# parent:begin
rc=0
held=$(sh "$lock" judge supervisor) || rc=$?
[ "$rc" = 10 ] || exit 1
jq -en --argjson s "$status" --argjson l "$live" --arg held "$held" '
  $s.roles.deliver as $d |
  $s.stopped==false and $d.paused==false and
  ([$held|splits("\n")|select(startswith("run="))]==["run="+$s.supervisor]) and
  all("task","project","owner","supervisor","assignment","thread","attempt";
    . as $k | ($l[$k]|type=="string" and length>0) and $l[$k]==($s+$d)[$k])'
# parent:end
```
