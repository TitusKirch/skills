# Workspace reference

<!-- worker-preflight: task-v4 -->
<!-- workspace-visit: 2 -->

## Discovery

Use a trusted installation (`skill`), PATH, Git, Python 3, jq and T3 Code (`t3`). Clear Git redirects and unrelated bindings. Pass private assignments by reference. Run [workspace](templates/workspace.py) from the physical parent with one JSON object on stdin. Require one valid reply and exit zero.

```sh
umask 077
workspace() { python3 -I "$skill/templates/workspace.py" "$1"; }
checker=$skill/templates/check-dependencies.sh
bindings=$(sh "$checker" "$skill") || exit
checked() { sh "$checker" "$skill" --recheck "$bindings" >/dev/null; }
```

Export extra absolute registry roots in `TITUSKIRCH_RUNTIME_SCOPES`, one per line. Recheck the original bindings with `checked` before every use, including optional calls and recovery. Use the supervisor's verified registry link. Require compatible visit, ledger, lock, guard and setup helpers.

Give `workspace scan` fresh local Forgemap CLI evidence as `source`.

- Checker `plan`, settings fingerprint `config` and lowercase `hosts` per forge.
- Complete `listing` with integer exit `status`, boolean `complete` and all `rows` (`forge,owner,repo,localPath`). Map absolute paths in `tags` to verified freeze checks (`path,status,frozen`). Mark aliases, temporary copies and stores with non-`main` `role`.

Show exclusions. Select one main clone per repository. Defer new discoveries. On incomplete discovery, provider drift, invalid replies or shared failures preserve state, stop starts and name the remedy.

## Confirmation

Follow the supervisor's **Reading the config**, **Private coordination** and **Workspace visits** in every clone. Use authorized reads (bound `gh` host and account on GitHub). No fetch, project commands, model, claim or tracker write. Count work, handoffs and upkeep. Show denied reads. Check recipes, capabilities, sign-ins and restrictions for each client. Record restrictions in each clone's guard before dispatch. Only the operator can lift them.

Give `workspace preview` the `source`, this T3 `t3` (`environment,project`), epoch `until` and ordered `choices` (every candidate `path` with `selection` include, skip or decline). Show `overlap` (default false) and `slotLimit` counting all supervisors and workers. Bind each included clone's details.

- Full `pre` reply including verified write targets and dependencies where known. Show `limits.starts`, `limits.seconds`, approvals, holds, locks and local changes. Use explicit null for absent limits and deadlines. Hold unreadable grants. Preserve tighter ceilings.
- Allowed `actions` from `review,implement,refine,reconcile,upkeep,probe,publish,tracker-write,close-accepted,upkeep-push,merge-dev`. Bind narrower scope via private `constraints` references. Check pushed policy. Major updates require explicit confirmation.
- Empty `merges` unless granted `merge-dev`. Then list issue ID strings in order. Bind `delivery` to `provider` github, verified `target`, `default`, non-default `branch` dev and `pre.destination`. Require independent acceptance, fresh checks and **Protected delivery**. Never skip or add items.
- `clients` with `provider,model,effort,billing` and explicit `paid` approval for paid or unknown routes per **Launching a worker**. Known paid credits use `subscription` with `overage` approval. Disclose unseen credits once per provider. Park unapproved routes. Flag client settings like hooks that the coordinator's project won't load.
- For Linear without a model-free reader include `probe` as action and object with low-cost `client` and `access` (verified, denied or unknown).

Only if authorized include `rehearsal` with a separate verified coordinator checkout (`path`), covered `client` and positive `seconds`. Never move a visit there.

Show prior choices, declines, changes and new, missing or moved paths. Group `gaps` by remedy with affected paths, clients, owner and required proof. Offer repair, exclusion or skip. One confirmation covers these clones for this run, without per-clone T3 projects or saved trust. Expansion needs another grant.

On explicit confirmation send `workspace confirm` the identical plan with `token`, `operator:true` and private approval reference `authority`. Include `run,t3,authority` thereafter. Recheck on wake. Export `TITUSKIRCH_SKILLS_UNATTENDED=1` throughout.

## One turn

Read `workspace status`. Reconcile all `visits` by supervisor ID, including receipts, threads, workers, locks, charges, ledgers and tracker. Recheck `ready` immediately on settlement or capacity change. Preserve order among fits. Honor `waiting` until verified clearance.

- `reconcile` requires [recovery](#recovery).
- For `visit` give `workspace begin` fresh `source,repo,pre`, selected `client`, `launcher` (own `T3CODE_THREAD_ID`) and `reconciled:true`. Recheck grants, restrictions, discovery, limits, effort, dependencies and direct owners. Preserve `used`, tightest limits, deadline and stage counts. Omit `pre` for vanished clones. Substitute `preError` with cause and remedy on local failure. Park affected work and dependents. On `recheck: upkeep` check upkeep once under the original limits with a covered client.
- `rehearsal` runs once before waiting. Give `workspace rehearse` settlement checks and `launcher` or a `hold` reason. Synthetic descriptions only. No children, project work or live credit.
- Report unresolved blockers immediately. Revisit `parked` only on relevant new evidence via `workspace recheck` with a unique private `change` reference, settlement checks and fresh begin inputs. Report partial recovery. Never poll.

A `probe` reads queues once. Preflight again after settlement. Denial permits only due upkeep. Never replace denied readers. Incomplete verified reads allow bounded reconciliation. Empty queues allow upkeep.

### Capacity and dispatch

Sequential grants stay sequential. Without shared proof keep the ordinary solo path only where authorized and feasible. Never ignore failed checks. Overlap requires distinct Git common directories, disjoint verified targets and cleared dependencies. Include queued submissions. Unknown independence requires isolation.

For overlap pass `capacity` to status, begin and entry with fresh epoch `observedAt,expiresAt` and numeric `available` slots net of outside load, including this run's reservations. Add `live` mapping each peer ID to its fresh active T3 thread and `first` listing the first required group's unique worker IDs, empty for an in-session turn. Never infer slots from percentages.

1. Persist intent via begin. For a fresh ticket run the checked launch below dry. Follow **Rolling admission** in implement's COORDINATION including stage turns, mutexes, effort, host and provider checks. Use unreported fallback only for eligible worker queues with fresh matching evidence.
2. Use `task begin T` once per clone task, then `task continue T`. Reserve supervisor `S` via `task reserve T S` with `item` equal to `workspace:T` and `workers:[S]`. Reserve the entire first group via `task admit T ID STAGE ITEM REV S MUTEX_JSON RESERVATION_JSON` with `workspace:"hold"`, `ID` the first member and `workers` the full list. Require `reserved` twice before dispatch when a group is needed. Neither hold charges an item. On refusal reconcile both and report reason and clearing event.
3. Before launch, charge or resume read `workspace entry` by `supervisor`, adding the fresh `task continue T` reply as `ledger` for funded visits. Match scope, checkout, task and deadline. The supervisor transfers the group. Recheck entry after transfer.

Use checked **Launching a worker** in implement's COORDINATION at both levels. Respect refusals. No alternate launcher, permission override or provider subagent. Supervisors directly parent their workers. Stop ends the subtree.

Use the current entry as `ticket`. Build `selection` with `checkout` its path, `launch` the coordinator's T3 project folder, `nested: true` for supervisors only and `paid` the client or worker approval, else null. For descriptions add `describe-only` to constraints and require read-only access. In `prompt` give opaque IDs and require reading the assigned clone's instructions first at both levels. Bind `workspace_ref,supervisor_ref,worker_ref` to checked references and `guard` to implement's. Run with `--dry-run` before charging, then without.

```sh
# workspace-launch:begin
[ "$TITUSKIRCH_SKILLS_UNATTENDED" = 1 ] || exit 1
printf '%s\n' "$selection" "$ticket" | jq -se --arg me "$T3CODE_THREAD_ID" \
  --arg a "$workspace_ref" --arg b "$supervisor_ref" --arg c "$worker_ref" '
  length==2 and (.[1] as $t | .[0] | .provider=({codex:"codex",claudeAgent:"claude"}[.driver])
    | .checkout==$t.path and $me==$t.launcher
    and .task==$t.workspace and .run==$t.task and .issue==$t.task and .attempt==$t.supervisor
    and .callers==[$a,$b,$c] and .use==$t.kind and ($t|has("deadline")) and .authorization.until==$t.deadline
    and .authorization.issues==[$t.task] and .authorization.uses==[$t.kind]
    and ((.nested==true)==($t.kind=="supervisor"))
    and ({provider,model,effort,billing})==($t.client | {provider,model,effort,billing})
    and ($t.clients | index($t.client)!=null)
    and (.paid as $p | $p==null or any($t.clients[]; .paid==$p))
    and ($t.actions | index($t.turn)!=null)
    and ((($t.constraints // []) | index("describe-only"))==null or .readOnly==true)
    and ($t.turn=="upkeep" or (($t.limits|has("starts")) and ($t.limits.starts==null or $t.used.starts<$t.limits.starts)))
    and (if $t.kind=="supervisor" then $t.turn!="probe" and $t.turn!="describe"
         else .readOnly==true and ([$t.kind,$t.turn]==["probe","probe"] or
              ([$t.kind,$t.turn]==["rehearsal","describe"] and $t.actions==["describe"])) end))' >/dev/null || exit 1
target=$(printf '%s\n' "$ticket" | jq -er .path) && cd -- "$target" || exit 1
printf '%s\n' "$selection" | python3 -I "$guard" preflight "$@"
# workspace-launch:end
```

Call the printed tool. Record the guard receipt immediately. Start other fits before ending the turn for T3 completions.

## Recovery

Recheck all intents before dispatch. Never replay. Give `workspace receipt` the `supervisor`, guard `receipt` including `assignment` and fresh `thread` from `t3 thread show`. On lost replies follow **Start, accept, wait, read** in implement's COORDINATION. Freeze starts on uncertainty.

- For silence use `workspace stop` once with live `thread,supervisor`. Revoke the assignment and call `task_cancel` once. Report unresolved after `observeUntil`. Never force termination.
- **Settlement checks** require verified subtree exit or proven non-start, effects read back, `reconciled:true` and empty `workers,locks,charges`. Check surviving commands even after a finished turn. Settle guards and `task finish` each reservation, group before supervisor. Require `noStart` for unused holds. For funded visits supply `commands:[]`, final `ledger` and on exit `exited:true`.
- Before receipt use `workspace absent` with settlement checks, `supervisor,notStarted:true`, private `absence` proof and any prerequisite `hold`. Revoke and settle any guard assignment as `noStart` first. Otherwise give `workspace settle` settlement checks, `supervisor`, fresh `thread`, `task_status` as `status` and validated `result` with `assignment`. For rehearsal add only `evidence`. For probe add `repo,workspace,supervisor,task,status,evidence`. Otherwise use the supervisor result helper. After reconciliation use `result:null` for missing, foreign, malformed or conflicting results or incomplete runs. Yield retains cumulative limits and order. Recheck upkeep after the last charge.
- Verify destination, issue, accepted head and protected candidate. Report `merged` then `queued` in grant order. For earlier submissions affected by narrowing include `prior` with ordered `issues` and private `evidence`. Reconcile between turns and before finishing. Never resubmit. Give `workspace landed` original `repo,task,supervisor,destination`, queued `issue` and merge commit `evidence`. Readbacks grant nothing.
- `workspace narrow` with `operator:true` tightens `until,slotLimit`, withdraws `rehearsal:false` or restricts `repo`. Append `constraints` or reduce `limits,actions,clients,merges` in order. Record restrictions and alert `notify` descendants immediately. Use `workspace cancel` with `reason` cancelled or revoked. Stop admissions on expiry or lost authority, thread, lock or shared evidence. Reconcile every subtree.

## Report

Recover via `workspace report`. End the grant with `workspace finish` and settlement checks. Retain receipts. Show limits, owners, skips, unreached work and outstanding live checks. Separate simulated evidence, accepted, merged, queued and unpublished items.

Keep owner-only `tituskirch-skills/workspaces` under XDG state outside checkouts. Report damage or orphan owner, age and exact removal command. Only on operator direction use `workspace unlock` from the original root and run with `operator:true`, settlement checks and no unresolved launch. Never reclaim automatically. Confirm each new run separately.

A run begun with an earlier version is refused. Finish it with that skill set. To roll back, stop starts, drain work and restore compatible copies together. Single-repo supervision remains available.
