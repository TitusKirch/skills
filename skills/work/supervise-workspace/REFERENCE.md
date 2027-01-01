# Workspace reference

<!-- worker-preflight: task-v4 -->

## Discovery

Use a trusted installation (`skill`), PATH, Git, Python 3, jq and T3 Code (`t3`). Clear Git redirects and unrelated bindings. Pass private assignments by reference. Run [workspace](templates/workspace.py) from the physical parent with one JSON object on stdin. Require one valid reply and exit zero.

```sh
umask 077
workspace() { python3 -I "$skill/templates/workspace.py" "$1"; }
checker=$skill/templates/check-dependencies.sh
bindings=$(sh "$checker" "$skill") || exit
checked() { sh "$checker" "$skill" --recheck "$bindings" >/dev/null; }
```

Export other registry roots in `TITUSKIRCH_RUNTIME_SCOPES` (absolute, one per line). Match the full plan on resume. Run `checked` before using any dependency, even optional ones. Verify the supervisor path. Invoke its registry link to retain siblings. Check visit, lock, guard and setup compatibility.

Give `workspace scan` local Forgemap CLI evidence as `source`.

- Exact checker `plan`, settings fingerprint `config`, lowercase host lists per forge in `hosts`.
- Complete `listing` with integer exit `status`, boolean `complete` and all `rows` (`forge,owner,repo,localPath`). Map absolute paths in `tags` to verified freeze checks (`path,status,frozen`). Verify main clones. Mark temporary copies, external stores and aliases with a non-`main` `role`.

Show exclusions and failed checks. Choose one main clone per repo under this root. Defer new discoveries. Incomplete discovery, provider drift, invalid replies or shared failures stop dispatch. Preserve state and name the fix.

## Confirmation

For each checkout and client follow the supervisor's **Reading the config**, **Private coordination** and **Workspace visits**. Use fresh authorized reads (bound `gh` host and account on GitHub). No fetch, project commands, model, claim or tracker write. Count eligible work, handoffs and upkeep. Show denied reads. Check recipe, client, capability, model, effort, sign-in and restrictions. Record restrictions via each confirmed clone's guard before dispatch. Only the operator can lift them.

Give `workspace preview` the `source`, `t3` with this thread's `environment` and `project` IDs, confirmed epoch `until` and ordered `choices` (each candidate `path` once with `selection` include, skip or decline). Show and bind these details for included clones.

- Full `pre` reply. Bind `limits.starts` and `limits.seconds`. Supply explicit `null` for each absent ceiling including `until` and `deadline`. Hold unreadable grants. Preserve prior values. Show tighter limits, approvals, disabled sources, locks and local changes.
- Allowed `actions` from `review,implement,refine,reconcile,upkeep,probe,publish,tracker-write,close-accepted,upkeep-push,merge-dev`. Bind narrower scope as private `constraints` references. Check applicable pushed policy. `upkeep` covers routine work, and major updates only if the confirmation names them.
- Empty `merges` unless explicitly granted `merge-dev`. Then list issue ID strings in order. Bind `delivery` with `provider` github, verified `target`, `default`, non-default `branch` dev and `pre.destination`. Require independent acceptance, fresh checks and **Protected delivery**. Never skip or add items.
- `clients` with `provider,model,effort,billing` and, for paid or unknown routes, the operator's approval as `paid`, both as in **Launching a worker**. With known paid credits `billing` stays `subscription` and the approval's is `overage`. Disclose unseen paid credits once. Park a paid route without approval.
- Name clones that rely on their own client settings such as hooks. The client starts in this coordinator's project and never loads them.
- For Linear without a model-free reader include `probe` as action and object with low-cost `client` and `access` (`verified`, `denied` or `unknown`).

Only when authorized, bind `rehearsal` to a separate coordinator checkout (absolute `path`), covered `client` and positive `seconds`. Verify now. Never move a visit there.

Show order, prior choices, declines, changes and new, missing or moved paths. Group `gaps` with affected paths, clients, owner and proof needed. Offer repair, exclusion or skip. The confirmation covers exactly the listed clones for this run. They need no T3 project or saved client trust.

On explicit confirmation send `workspace confirm` the identical plan with `token`, `operator:true` and private approval reference `authority`. Include `run,t3,authority` thereafter. Recheck the grant on wake. Export `TITUSKIRCH_SKILLS_UNATTENDED=1` throughout.

## One turn

Read `workspace status`. Reconcile intent, T3 threads, workers, receipts, locks, charges, ledger and tracker. Recheck discovery, identity, scope and preflight on launch and resume. Follow `next` immediately.

- `reconcile` requires [recovery](#recovery).
- `visit` takes the queue head. Give `workspace begin` fresh `source,repo,pre`, selected `client`, `launcher` (own `T3CODE_THREAD_ID`) and `reconciled:true`. Preserve `used`, strictest `limits`, deadline and station counts. Omit `pre` for vanished or excluded clones. Substitute `preError` with cause and remedy for local failures. Park gaps and continue. On `recheck: upkeep` (even after `absent`) check upkeep once on the same task and deadline with a covered client. Block dependent sources. Never retry withdrawn work.
- `rehearsal` runs once before waiting. Give `workspace rehearse` settlement checks and `launcher` or a `hold` reason. Synthetic descriptions only. No children, project work or live credit.
- Otherwise report blockers immediately. Group equivalent setup gaps once per request in the private report, keeping each repository and distinct remedy. Revisit `parked` tasks only on relevant new evidence. Give `workspace recheck` a unique private `change` reference, settlement checks and fresh begin inputs. Record changed blockers even on partial recovery. Never poll.

Dispatch only fresh tickets. A `probe` reads queues once. After settlement preflight with its Linear result. Denied access permits only due upkeep. Never replace denied readers. Incomplete reads with verified access permit bounded reconciliation, never quiet. Refresh next turn. Empty queues allow upkeep.

Use the supervisor's checked **Launching a worker** in `implement-issue`'s COORDINATION at both ends. Honor refusals. No alternate launcher, permission override or provider subagent. A supervisor is an ordinary worker, so Stop ends it with this coordinator. Supervisors directly parent workers and repeat all checks.

Before charging or launching fetch `workspace entry` by `supervisor`. Check scope, checkout, task and deadline. Enforce the grant and later restrictions on supervisors and children at each admission. For descriptions add `describe-only` to affected repos' `constraints`. Require read-only access and forbid real operations.

Use that entry as `ticket`. Build `selection` with the ticket's path as `checkout`, `launch` as this coordinator's T3 project folder, `nested: true` for supervisors only, and as `paid` the client's approval or the one its workers need, else null. Its `prompt` names opaque IDs and tells the worker to read the target clone's agent instructions first and pass that on, because its client loaded only the coordinator's. Bind `workspace_ref,supervisor_ref,worker_ref` to checked references and `guard` to `implement-issue`'s. Run once with `--dry-run` before charging, then without.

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

Call the printed tool and record the guard's receipt at once. End the turn until the supervisor finishes.

## Recovery

Check intent and receipts first. Never replay. Give `workspace receipt` the guard's `receipt` with its `assignment` and the fresh `thread` from `t3 thread show`. On a lost reply follow **Start, accept, wait, read** in implement's COORDINATION. Observe live supervisors and never start past one.

- If silent, use `workspace stop` once with live `thread,supervisor`. Then run the guard's `revoke-assignment` and one `task_cancel`. After `observeUntil` report unresolved. Never force termination or dispatch past uncertainty.
- **Settlement checks** require the finished subtree, reconciled operations, `reconciled:true` and empty `workers,locks,charges`. Before receipt prove non-start via `workspace absent` with `supervisor,notStarted:true` and private `absence` reference. Give the failed prerequisite as `hold`. Follow `next` immediately.
- Give `workspace settle` settlement checks, `supervisor`, fresh `thread`, `task_status` as `status` and validated `result` including its `assignment`. For rehearsal supply only `assignment` and an `evidence` reference. For probe use `assignment`, ticket `repo,workspace,supervisor,task`, `status` and `evidence`. Otherwise use the supervisor result helper. Check actual operations. After reconciliation use `result:null` for missing, foreign, malformed or conflicting evidence and for any run that did not complete. Never replay. Yield puts remaining work last with cumulative limits. After the last charged pass recheck upkeep even at the start ceiling.
- Verify destination, issue, accepted head and protected candidate. Report new `merged` then `queued` IDs in grant order. For earlier submissions affected by narrowing include `prior` with ordered `issues` and private `evidence`. Reconcile between turns and before finishing. Never resubmit. Give `workspace landed` original `repo,task,supervisor,destination`, queued `issue` and verified merge commit `evidence`. Readbacks grant nothing.
- `workspace narrow` with `operator:true` shortens `until`, withdraws `rehearsal:false` or restricts a queued or parked `repo`. Append `constraints` or reduce `limits,actions,clients,merges` in order. Notify descendants and record restrictions immediately. Use `workspace cancel` with `reason` cancelled or revoked. Stop admissions on expiry or lost authority, thread, lock or shared evidence. Observe and settle.

## Report

Recover via `workspace report`. End the grant with `workspace finish` and settlement checks. Retain receipts. Show limits, owners, skips, unreached work and outstanding live checks. Separate simulated evidence, accepted, merged, queued and unpublished items.

Keep owner-only `tituskirch-skills/workspaces` under XDG state outside checkouts. Report damage or orphan owner, age and exact removal command. Only on operator direction use `workspace unlock` from the original root and run with `operator:true`, settlement checks and no unresolved launch. Never reclaim automatically. Confirm each new run separately.

A run begun with an earlier version is refused. Finish it with that skill set. To roll back, stop starts, drain work and restore compatible copies together. Single-repo supervision remains available.
