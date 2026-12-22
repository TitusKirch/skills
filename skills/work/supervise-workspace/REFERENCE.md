# Workspace reference

<!-- worker-preflight: task-v2 -->

## Discovery

Use a trusted installation (`skill`), PATH, Git, Python 3, jq and verified Herdr core. Clear Git redirects and unrelated bindings. Keep data private. Pass assignments by reference. Run [workspace](templates/workspace.py) from the physical parent folder with one JSON object on stdin. Require one valid reply and exit zero.

```sh
umask 077
workspace() { python3 -I "$skill/templates/workspace.py" "$1"; }
checker=$skill/templates/check-dependencies.sh
bindings=$(sh "$checker" "$skill") || exit
checked() { sh "$checker" "$skill" --recheck "$bindings" >/dev/null; }
```

First export other registry roots in `TITUSKIRCH_RUNTIME_SCOPES` (absolute, one per line). Match the full plan on resume. Run `checked` before dependent steps. Verify the physical supervisor row. Invoke via its registry link to retain siblings. Recheck dependencies in use, including optional ones. Require compatible visit, lock, guard and setup tools.

Give `workspace scan` local Forgemap CLI evidence as `source`.

- Exact checker `plan`, settings fingerprint `config`, lowercase host lists per forge in `hosts`.
- Complete `listing` with integer exit `status`, boolean `complete` and all `rows` (`forge,owner,repo,localPath`). Map absolute paths in `tags` to verified freeze checks (`path,status,frozen`). Verify main clones. Mark temporary copies, external stores and aliases with a non-`main` `role`.

Show exclusions and failed checks. Choose one main clone per repo under this root. Defer new discoveries. Incomplete discovery, provider drift, invalid replies or shared failures stop dispatch. Preserve state and name the fix.

## Confirmation

For each checkout and client follow the supervisor's **Reading the config**, **Private coordination** and **Workspace visits** first. Use fresh permitted reads with bound `gh` host and account on GitHub. No fetch, project commands, model, claim or tracker write. Count eligible stations, handoffs, upkeep and other work. Show denied reads. Check recipe, client, capability, model, effort, trust, billing and restrictions. Record restrictions via each confirmed clone's guard before dispatch. Hold gaps. Only the operator can lift restrictions.

Give `workspace preview` the `source`, Herdr `core` ID, editable epoch `until` (suggest 72 hours) and ordered `choices` (each candidate `path` once with `selection` include, skip or decline). Show and bind these details for included clones.

- Full `pre` reply. Suggest `limits` of 10 starts across stations and 14,400 seconds per repo. Show tighter limits, approvals, disabled sources, locks and local changes.
- Allowed `actions` from `review,implement,refine,reconcile,upkeep,probe,publish,tracker-write,close-accepted,upkeep-push,merge-dev`. Bind narrower scope as private `constraints` references. Check applicable pushed policy.
- Empty `merges` unless explicitly granted `merge-dev`. Then list issue ID strings in order. Bind `delivery` with `provider` github, verified `target`, `default`, non-default `branch` dev and `pre.destination`. Require independent acceptance, fresh checks and **Protected delivery**. Never skip or add items.
- `clients` with `provider,model,effort,billing`. Recheck local or subscription coverage on every start. Park API, overage and uncertain billing without explicit route, use and cost approval (`paid:true`).
- For Linear without a model-free reader include `probe` as action and object with low-cost `client` and `access` (`verified`, `denied` or `unknown`).

Only when authorized, bind `rehearsal` to a separate trusted coordinator checkout (absolute `path`), covered `client` and positive `seconds`. Verify now. Never move a visit there.

Show order, prior choices, declines, changes and new, missing or moved paths. Group `gaps` with affected paths, clients, owner and proof needed (operator trust confirmation per client and checkout). Offer repair, exclusion or skip.

On explicit confirmation send `workspace confirm` the identical plan with `token`, `operator:true` and private approval reference `authority`. Include `run,core,authority` thereafter. Recheck the grant on wake. Export `TITUSKIRCH_SKILLS_UNATTENDED=1` throughout.

## One turn

Read `workspace status`. Reconcile intent, Herdr, workers, receipts, locks, charges, task ledger and tracker before dispatch. Recheck discovery, identity, scope and preflight on launch and resume. Follow `next` immediately.

- `reconcile` requires [recovery](#recovery).
- `visit` takes only the queue head. Give `workspace begin` fresh `source,repo,pre`, selected `client`, proven `launcher` address and `reconciled:true`. Preserve `used`, strictest `limits`, deadline and station counts. Omit `pre` for vanished or excluded clones. Substitute `preError` with cause and remedy for local failures. Park known gaps without polling. Continue independent work. On `recheck: upkeep` (also after `absent`) check upkeep once on the same task and deadline with a covered client. Mark dependent sources blocked. Never retry withdrawn work.
- `rehearsal` runs once before waiting. Give `workspace rehearse` settlement checks below, `launcher` and freshly verified `trust:true`, or a `hold` reason instead. Request descriptions with synthetic inputs only. No children, project work or live credit.
- With no next step, report remaining blockers immediately. Before finishing, revisit a `parked` task only on relevant new evidence. Use `workspace recheck` with a unique private `change` reference, settlement checks and fresh begin inputs including preflight trust proof. No timer retries.

Only fresh tickets allow dispatch. A `probe` reads queues once. After settlement preflight with the Linear result. On `linear: denied` allow only due upkeep. Never replace denied readers. Incomplete reads with verified access permit bounded reconciliation and cannot prove quiet. After reconciliation refresh next turn. Empty queues allow upkeep.

Use the supervisor's checked `implement-issue` **Launching a worker** and **Project handoff** at both ends. Honor refusals. No alternate launcher, permission override, dialog or built-in agent. Supervisors directly parent workers and repeat all checks.

Before charging or launching fetch `workspace entry` by `supervisor`. Verify scope, checkout, task and deadline. Enforce the grant and later restrictions on supervisors and children at each admission. For descriptions only add `describe-only` to each affected repo's `constraints`. Require read-only access throughout and forbid real operations.

Use that entry as `ticket`. Load verified hc functions, proof, project exports, private dispatch directory and `selection` (one task, kind, deadline). Bind `workspace_ref,supervisor_ref,worker_ref` to checked references. Pass exact client argv including absolute executables, attendance prefix and bindings as positional parameters.

```sh
# workspace-launch:begin
[ "$TITUSKIRCH_SKILLS_UNATTENDED" = 1 ] && hc_prove || exit 1
cwd=$(pwd -P) || exit 1
printf '%s\n' "$selection" "$ticket" "$proof" | jq -se --arg d "$cwd" \
  --arg p "$parent" --arg a "$workspace_ref" --arg b "$supervisor_ref" --arg c "$worker_ref" '
  length==3 and (.[1] as $t | .[2] as $proof | .[0] | .checkout==$d and $d==$t.path and $p==$t.launcher and $proof.core==$t.core
    and .callers==[$a,$b,$c] and .use==$t.kind and .authorization.until==$t.deadline
    and .authorization.issues==[$t.task] and .authorization.uses==[$t.kind]
    and (. | {provider,model,effort,billing})==($t.client | {provider,model,effort,billing})
    and ($t.clients | index($t.client)!=null)
    and ($t.actions | index($t.turn)!=null)
    and ((($t.constraints // []) | index("describe-only"))==null or .readOnly==true)
    and ($t.turn=="upkeep" or $t.used.starts<$t.limits.starts)
    and (if $t.kind=="supervisor" then $t.turn!="probe" and $t.turn!="describe"
         else .readOnly==true and ([$t.kind,$t.turn]==["probe","probe"] or
              ([$t.kind,$t.turn]==["rehearsal","describe"] and $t.actions==["describe"])) end))' >/dev/null || exit 1
get_ticket() { printf '%s\n' "$ticket" | jq -er --arg k "$1" '.[$k]'; }
task_run=$(get_ticket workspace) && run=$(get_ticket task) && issue=$run &&
worker_run=$(get_ticket supervisor) && name=$(get_ticket name) && worker_use=$(get_ticket kind) || exit 1
outlive=no
if [ "$worker_use" = supervisor ]; then outlive=yes; fi
hc_preflight "$@" && hc_start "$@" || exit 1
# workspace-launch:end
```

## Recovery

Check intent and receipts first. Never replay. Give `workspace receipt` the `receipt` and fresh Herdr `terminal`. Verify address, creation, labels, parent and lifetime even on lost replies. Observe live sessions. After parent loss require original persistent receipt, identity and exit proof (`launcherEnded:true`). Update receipt. Only observe and settle. Without **Under hc** proof survivors cannot claim or launch. Reprove the coordinator. A different parent holds.

- If silent, use `workspace stop` once with live `terminal,supervisor`. Request stop once. After `observeUntil` report unresolved. Never force termination or dispatch past uncertainty.
- **Settlement checks** require verified tree exit, reconciled operations, `reconciled:true` and empty `workers,locks,charges`. Before receipt prove non-start via `workspace absent` with `supervisor,notStarted:true` and private `absence` reference.
- Give `workspace settle` settlement checks, `supervisor`, fresh finished `terminal` and validated `result`. For rehearsal supply only an `evidence` reference. For probe use ticket `repo,workspace,supervisor,task`, `status` and `evidence`. Otherwise use the supervisor result helper. Check actual operations. After reconciliation use `result:null` for missing, foreign, malformed or conflicting evidence. Never replay. Yield puts remaining work last with cumulative limits. After the last charged pass recheck upkeep even at the start ceiling.
- Verify destination, issue, accepted head and protected candidate. Report new `merged` then `queued` IDs in grant order. For earlier submissions affected by narrowing include `prior` with ordered `issues` and private `evidence`. Reconcile between turns and before finishing. Never resubmit. Give `workspace landed` original `repo,task,supervisor,destination`, queued `issue` and verified merge commit `evidence`. Readbacks grant nothing.
- `workspace narrow` with `operator:true` shortens `until`, withdraws `rehearsal:false` or restricts a queued or parked `repo`. Append `constraints` or reduce `limits,actions,clients,merges` in order. Notify descendants and record restrictions immediately. Use `workspace cancel` with `reason` cancelled or revoked. Stop admissions on expiry or lost authority, core, lock or shared evidence. Observe and settle.

## Report

Recover via `workspace report`. End the grant with `workspace finish` and settlement checks. Retain receipts. Show limits, owners, skips, unreached work and outstanding live checks. Separate simulated evidence, accepted, merged, queued and unpublished items.

Keep owner-only `tituskirch-skills/workspaces` under XDG state outside checkouts. Report damage or orphan owner, age and exact removal command. Only on operator direction use `workspace unlock` from the original root and run with `operator:true`, settlement checks and no unresolved launch. Never reclaim automatically. Confirm each new run separately.

To roll back, stop starts, drain work and restore compatible copies together. Single-repo supervision remains available.
