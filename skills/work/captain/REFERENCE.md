# Captain reference

<!-- worker-preflight: task-v4 -->

## Preflight

Identify clone with `git rev-parse --path-format=absolute --git-common-dir`. From installed Captain run `sh "$skill/templates/check-dependencies.sh" "$skill"`, with `--scope DIR` per extra registry and `--optional NAME` per selected queue. Repeat with same flags plus `--recheck "$plan"` before use. Verify runtimes and apply supervise-repo's Reading the config, Attended or not, Private coordination and Installation freshness. Check queue preflights, opt-outs, pushed policy, mappings, forge, account, work, launch, labels and grants. Prefer authorized native GitHub operations, permitted gh only for gaps. Verify each route and all pages. Never bypass denial. Require human approval support for refinement.

Report task, scope, endpoint, owners, limits, costs, unknowns and checks. Verify T3 project, environment, parent, checkout, guard versions, authorization, effort, modes and subscriptions across hops. Prove launch, required nesting, receipts, continuation, descendant inspection, completion and wake ownership live or by authorized simulation. Hold gaps.

`adapters` takes `verified` flags for threads, status and interaction and `uncertain` names. Use T3 and this chat unless native matches parentage, guard, receipts, visibility, controls and permissions. Reconcile holds before retry or switch.

## Run index

Pipe JSON to `python3 -I "$skill/templates/index.py"` here. Pass op and (except adapters) task. Writes need supervisor lock ID as `supervisor` and latest version (initially 0). On errors, holds or conflicts reconcile `status` against live records before retry. Never infer grants, capacity or settlement.

`begin` once with roles, owner thread ID, project ID, boolean routed from work.triage.enabled (default false), epoch now, optional continuous boolean and positive health/report seconds. For `work.branch: branch:<name>` also bind `branch` to that name. Exclude disabled roles first. Keep task and lock ID privately. `pause` and `resume` take role. Requery on resume.

## Notices

Verify both owners live via guard, receipts and locks. For `route` match `notice` to `current` rebuilt independently from fresh queue reads. Match strings for task, project, source and recipient ([role, thread, assignment], follows when idle), outcome, qualified item and revision. Recheck branch mode on resume and routing. For shared-branch awaitingReview and changesRequested use target=branch and head=last full SHA from fresh issue-range. Omit pr. PRs require pr, head and target. For CI add target, tip, run (workflow, attempt and job identity), and candidate for PRs. Relay once to the returned owner for recheck. Reconcile lost replies. Report absent or excluded owners and next steps. Never launch from notices.

- Routing off keeps direct intake. Routing on requires assessment even without triage. Triage releases before sending needsRefinement to refine. Recheck intake under lock. External bugs need separately authorized evidence-only briefs. Refine signals approved to implement only after human approval of this revision.
- Implement sends awaitingReview to independent review on each head. Review sends changesRequested to implement or accepted to deliver. Before starting delivery require separate bounded merge authority. Recheck accepted head and candidate before submission.
- Review, implement or deliver send incident to recover-ci. On pending, unknown or red target push CI observe submissions but suspend new ones. After target recovery send recovered immediately per verified revision to its owner. Hold failing peers. Delivery always rechecks repair, target CI and candidates independently.

## Watcher turns

Apply Start, accept, wait, read at both hops. Refill across roles before waiting. Keep room for the first unit. Keep one thread per role across drains. Pass protocol, queue, checkout, task, filters, deadline, endpoint and controls. Use fresh unit workers if delegated. Deliver inline under verified Captain ownership. Return decisions here.

1. Guard dry preflight with issue `queue:ROLE`, use watch, phase drain, queue skill, nested true except delivery, drain run and fresh attempt ID. Require explicit coverage. Include this reference, queue SKILL and implement-issue COORDINATION in callers. Keep project and clone. Pass settled assignment as follows on continuation.
2. Preview `stage: aux`, `ref: queue:ROLE`. On selection record `start` with role,attempt. Only on reserve use `task reserve TASK ATTEMPT JSON` with that item, `workers: [ATTEMPT]`, no `queue`, and rolling inputs including outside use. Require reserved. This watcher shares its role’s turn and count-free provider fallback. Other auxiliaries stay separate. Only after proven nonstart, reconciliation and settlement use `abort` with role,attempt,settled:true,noStart:true.
3. Recheck stops before launch. Use exact preflight output, delegate_task or t3_thread_send and immediate receipt. Verify acceptance. Record `bind` with role,attempt,assignment,thread. Repeat tuple for child and finish events. Freeze uncertain launches for guard recovery.
4. Recheck eligibility and controls. Record `child` with unique id and eligible:true before each reservation including rework. Use original task admit for issues, reserve for auxiliaries and only the delivery ledger for submissions. Recheck controls after reservation. Settle proven nonstarts. Record `release` with id,settled:true after verified settlement. Signal returns promptly. Use index and verified non-launch messaging for controls.
5. Return assignment, role, task, drain, queue state, heads, survivors, decisions, next event and evidence in guard final object. After reconciliation and queue release record `finish` with settled:true and queue state. Lost owner requires proven exit, settlement and safe reclaim with state:failed,reclaimed:true. Before acceptance or bind require exited:true too and verify tuple from guard and receipt. Keep charge. Replacement requires fresh authority, capacity, preflight, retry proof and reservation.

## Recovery

Recheck authority, bindings and locks. Compare index with task continue, drains, effort, guard, receipts, threads and descendants across all pages. Reconcile claims, transitions, reservations, drafts, submissions, decisions, CI, exact heads and wakes through owners. Count each reservation once. Preserve uncertainty and charges. Resolve discrepancies before refill.

Silence, cancellation, stale heartbeat or duplicate results prove no exit. External interruption means stop. Never reap. Validate worker-result once with descendants and read back effects. Require member exit or nonstart proof, cleanup, guard settlement and task finish before release. Resume verified owners under original task and parent.

## Monitoring

Report each owner, progress, outstanding attempts, waits and next event with T3, issue and PR links. Keep logs local. Report changes only unless given intervals. Escalate urgent blockers immediately.

Follow guard wake rules. After readback record one `schedule` per live lock owner with id,thread. Verify generation, task, enabled state, binding, next run, ownership and grant. Ignore stale deliveries. Use `tick` with pair, now, earliest queue/lock/run deadline, optional waitingUntil and stale flag. Honor earliest next, wait or report deadline and reportDue. Inspect overdue owners against heartbeats, CI and provider waits. Reconcile stalls. Health wakes only refresh and report. Use in-turn fallback on scheduler failure.

Wait, recheck all queues together and use `quiet` with waited:true,clear:true only without active, eligible or unresolved work. Continue on watch. On cleanup or `stop` (stopped, exhausted or blocked) freeze starts. Reconcile survivors, settle and disable only owned schedules and subscriptions through descendants. Verify each before `remove` with indexed pair and disabled:true. Preserve unresolved ownership. After cleanup use `end` with clear:true. Report disposition, limits, remaining work, decisions and owners. Release supervisor last.

## Delivery ownership

On resume and before each action including submission require fresh index status, bound worklock as lock, live JSON from verified parent and guard, and `task continue TASK` as budget. Stop on failure.

```sh
# parent:begin
rc=0
held=$(sh "$lock" judge supervisor) || rc=$?
[ "$rc" = 10 ] || exit 1
jq -en --argjson s "$status" --argjson l "$live" --argjson b "$budget" --arg held "$held" '
  $s.roles.deliver as $d |
  $b.task==$s.task and
  ([$b.outstanding[]|select(.item=="queue:deliver")|[.id,.workers]]==[[$d.attempt,[$d.attempt]]]) and
  $s.stopped==false and $d.paused==false and
  ([$held|splits("\n")|select(startswith("run="))]==["run="+$s.supervisor]) and
  all("task","project","owner","supervisor","assignment","thread","attempt";
    . as $k | ($l[$k]|type=="string" and length>0) and $l[$k]==($s+$d)[$k])'
# parent:end
```
