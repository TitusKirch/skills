# Workspace reference

<!-- worker-preflight: task-v2 -->

## Discovery

Use the trusted installed skill directory as `skill`. Start at the physical parent folder and return there for every [workspace command](templates/workspace.py). Require Python 3, trusted Git and jq, a private state directory outside checkouts and a proven Herdr core. Use a private, trusted PATH. Clear inherited Git redirects and unrelated project bindings. Keep all prompts, input files, replies and evidence private. Pass only references to private assignments on command lines.

```sh
umask 077
workspace() { python3 -I "$skill/templates/workspace.py" "$1"; }
checker=$skill/templates/check-dependencies.sh
bindings=$(sh "$checker" "$skill") || exit
checked() { sh "$checker" "$skill" --recheck "$bindings" >/dev/null; }
```

Export any other active registry roots in `TITUSKIRCH_RUNTIME_SCOPES`, absolute and one per line, before binding. Require the exact complete plan on resume. Run `checked` before every dependent step. Match the installed `supervise-repo` entry to its physical skill row. Invoke it through the visible registry path so linked generations retain their siblings. Recheck that supervisor’s own bindings, including participating optional calls. Use its **Reading the config** and **Private coordination** within the clone. The workspace never resolves, overlays or copies settings. Require the workspace visit interface on supervisor, lock, guard and any setup tool before the first read. Upgrade incompatible copies together.

Call the bound **forgemap** skill for a complete main listing and each freeze decision. Use only its local installation and CLI. No fetch, participation tag, guessed checkout, recursive search or substitute listing. Stop and name the installation, configuration or listing to fix on any incomplete inventory, changed provider, invalid output or missing access to shared state. Leave a pending run intact.

Send one JSON object on stdin per command. Require one valid reply and exit zero. `workspace scan` takes `source` with these fields.

- `plan` is the unmodified checker output, `config` a fingerprint of verified Forgemap settings and `hosts` the verified hostnames per forge, in lowercase arrays.
- `listing` carries integer exit `status`, boolean `complete` and all `rows` with `forge,owner,repo,localPath`. `tags` maps each exact absolute path to its verified `path,status,frozen` result. A failed check holds that path. Supply a non-`main` `role` for temporary copies, external stores and aliases. Verify every main clone before relying on this default.
- Recheck the same source and physical Git identity before each start. The scan lists only eligible main clones under this root. Show relevant exclusions, including frozen, missing and unverifiable checkouts. A complete empty selection needs no start. For duplicate clones have the operator choose one. Newly discovered projects wait for a new confirmation.

## Confirmation

Within each candidate follow **Workspace visits** in the checked supervisor’s reference. Run its read-only preflight with fresh permitted observations. Use its own GitHub rules, including `gh` and the bound account and host, at every read. No fetch, client launch, claim, tracker write or checkout command from the project. Verify enabled stations, pending handoffs, other authorized work, and the optional upkeep schedule. Filter eligible counts by scope without counting missing permission as empty. Check the installed launch recipe, client availability, capability, model, effort, trust, billing and guard status. Record each operator restriction through the delegation guard in every confirmed clone before dispatch and show coverage. Unverified coverage holds the affected work. Only the operator can lift a restriction.

Send `workspace preview` the complete `source`, verified Herdr `core` ID, editable absolute `until` in epoch seconds (propose 72 hours), and ordered `choices`. Include every candidate `path` once with `selection` set to `include`, `skip` or `decline`. For each inclusion show and bind all of the following.

- `pre` is the complete supervisor preflight reply. Propose `limits` of 10 starts across stations and 14,400 seconds per repository. Show tighter ceilings, disabled sources, approval counts, active locks, local changes, access gaps and remedies. Fix, exclude or confirm known skips.
- `actions` lists only permitted work from `review`, `implement`, `refine`, `reconcile`, `upkeep`, `probe`, `publish`, `tracker-write`, `close-accepted`, `upkeep-push` and `merge-dev`. List narrower item, grant and destination limits as private `constraints` references. Bind them in the task and recheck them at both ends. Require fresh pushed policy wherever applicable. Neither a binding nor the state file supplies authority.
- `merges` is empty unless `merge-dev` is explicit. Then list exact issue IDs in order as strings. Include `delivery` with `provider` set to `github`, verified `target`, `default`, `branch` set to `dev` and the preflight `destination` fingerprint. Require non-default `dev`, independent acceptance, current checks and every protection in **Protected delivery**. Never skip past a missing predecessor. Other accepted work waits.
- List permitted `clients` with `provider`, `model`, `effort` and `billing`. Recheck included subscription or local coverage each time. For API, overage or uncertain billing, require express coverage of the specific route, use and cost in the confirmation (`paid:true`), or park it. Included use within scope covers approved switches, retries and resumptions.
- For participating Linear stations without a model-free reader include `probe` as an action and object. Show its specific low-cost `client` and `access` (`verified`, `denied` or `unknown`). Do not run that model yet.

Render the full order, proposed changes, remembered selections and declines, new, missing and moved paths, grants, limits and holds. On an explicit yes send the same proposal to `workspace confirm` with the returned `token`, `operator:true` and `authority` identifying the actual private approval evidence. Keep the returned `run` ID. On every subsequent command include `run,core,authority`. Verify the original request independently on each wake. Export `TITUSKIRCH_SKILLS_UNATTENDED=1` at every level. Nobody may ask another question in this run.

## One turn

Read `workspace status`. With no outstanding intent, select only the queue head. Reconcile Herdr, workers, receipts, locks, charges, task ledger and tracker first. Repeat discovery, eligibility, scope and preflight on each visit and resume. Supply the saved `used`, tightest `limits`, original or shorter deadline and current stage counts. Give `workspace begin` the fresh `source,repo,pre`, exact selected `client`, proven `launcher` address and `reconciled:true`. Omit `pre` for a vanished or excluded clone. On a local preflight failure give `preError` with the cause and remedy instead. Shared failures stop dispatch. Only a new ticket permits a launch attempt. A reasoned outcome advances without a start except for `recheck: upkeep`. This can also follow `workspace absent` if narrowing prevented the reserved start. Recheck upkeep once on the same task and deadline with a covered client. Mark dependent sources blocked (`linear: denied` for Linear). Keep the hold and never retry the withdrawn turn.

A `probe` ticket permits only one read-only check for review, implementation and refinement. Record the verified read as `complete`, `incomplete` with access proven or `denied`. Reconcile before another start. Use the resulting observation in a fresh supervisor preflight. Denial parks tracker work. Only independently due upkeep can still run. Recheck with `linear: denied` and never launch a replacement reader. An incomplete read permits bounded reconciliation and never proves quiet. After a checked complete reconciliation use fresh reads on the next turn. A complete empty queue still permits due upkeep.

Use **Launching a worker** from the supervisor's checked `implement-issue` provider. Without that recipe hold the visit. Apply **Project handoff** at both ends, including a recorded refusal. Use its exact client argv and absolute executables. No alternate launcher, permission override, dialog or built-in agent. Run in the assigned clone using the same proven core. Each supervisor parents its own workers directly and repeats the guard for them.

Before any charge or start obtain `workspace entry` for the `supervisor` ID. Match the private ticket, scope, checkout, current task and deadlines. Never forward another repository's data. Recheck on every admission inside the supervisor and narrow or stop immediately. Use `task_run=workspace`, `run=task`, `issue=task` as the non-issue scope and `worker_run=supervisor` for this dispatch. In `selection` use this singleton item, `kind` as the sole purpose, and the ticket deadline. Pin `workspace_ref,supervisor_ref,worker_ref` to those three checked references. Load the verified `hc` functions, proof, project exports, selection and private dispatch directory. In that shell pass the full literal client argv as positional parameters, including the attendance prefix and required private bindings. For a probe require read-only client access.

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
    and ($t.turn=="upkeep" or $t.used.starts<$t.limits.starts)
    and (if $t.kind=="probe" then $t.turn=="probe" and .readOnly==true
         else $t.kind=="supervisor" and $t.turn!="probe" end))' >/dev/null || exit 1
get_ticket() { printf '%s\n' "$ticket" | jq -er --arg k "$1" '.[$k]'; }
task_run=$(get_ticket workspace) && run=$(get_ticket task) && issue=$run &&
worker_run=$(get_ticket supervisor) && name=$(get_ticket name) && worker_use=$(get_ticket kind) || exit 1
outlive=no
if [ "$worker_use" = supervisor ]; then outlive=yes; fi
hc_preflight "$@" && hc_start "$@" || exit 1
# workspace-launch:end
```

## Recovery

Record the emitted receipt with `workspace receipt` using `receipt` and a fresh `terminal` from Herdr. Verify the original address, creation time, labels, parent and lifetime. After parent loss require the original persistent launch receipt, matching identity and verified exit (`launcherEnded:true`). Update `receipt` before proceeding. Only observation and settlement remain. Never infer fresh operator confirmation from an address. Without proof required by **Under hc**, the survivor cannot claim or start children. Reprove the next coordinator separately. A different parent always holds. On interruption inspect the durable launch intent and the private dispatch receipts before doing anything else. Recover a lost reply only from complete matching proof. Observe a live session. Never replay a launch from saved intent.

- An unanswered question parks the dependent work. On a silent session use `workspace stop` once with live `terminal` and `supervisor`. Relay one stop request and observe until `observeUntil`. Report unresolved after that. No forced termination or dispatch past a possible survivor.
- Settle only after proving the whole tree ended and reconciling all operations. Supply `reconciled:true` and empty `workers,locks,charges` for this visit. A verified non-start before a receipt uses `workspace absent` with `supervisor,notStarted:true` and an `absence` evidence reference. Any uncertainty retains ownership.
- For `workspace settle` supply `supervisor`, fresh finished `terminal` and the supervisor’s validated `result`. For a probe use the ticket’s `repo,workspace,supervisor,task`, read `status` and private `evidence` reference. Otherwise validate through the supervisor’s result helper, compare actual operations and report only new deliveries (`merged` then `queued` issue IDs) in exact current grant order. Never resubmit a queued entry. Unlisted accepted issues wait for authority. Treat missing, foreign, malformed or conflicting evidence as unknown (`result:null`) only after reconciliation. No replay. A checked yield appends remaining work to the tail with the same task and cumulative limits. After the last charged pass recheck authorized upkeep, even at the start ceiling. One pass or due step per visit. Never split groups, repeat completed work, spin on waits or restart failures.
- Verify every queue effect against the original destination, issue, accepted head and protected candidate. Restrict new actions immediately on narrowing. At settlement a submission verified to predate that change may still be reported with `prior` containing the submitted `issues` in sequence and private `evidence` for each submission against the order then in force. Reconcile pending entries between turns and before finishing. On a confirmed later merge use `workspace landed` with the original `repo,task,supervisor,destination`, queued `issue` and `evidence` reference to the verified merge commit. Keep uncertain entries pending. Readbacks grant nothing.
- `workspace narrow` with `operator:true` can shorten `until` or reduce a queued `repo`’s `limits,actions,clients,merges`. Keep item order. Immediately notify all descendants and record applicable restrictions locally. For cancellation or revocation use `workspace cancel` with `reason` set to `cancelled` or `revoked`. Stop new admissions at expiry or loss of authority, core, lock or shared evidence. Observe and settle existing work.

## Report

Use `workspace report` to recover the private summary. On completion or expiry use `workspace finish` with the same reconciliation and empty lists. Preserve all original receipts. Lead with decisions, remedies and unknowns, then totals and every repository, including skips and unreached work. Distinguish accepted, merged, queued and unpublished items. Attach causes, evidence, operative limits, outstanding actions and owners. Send nothing to a different project.

State lives under `tituskirch-skills/workspaces` in the user’s XDG state directory. Keep owner-only files and directories. Report damaged state or an orphan with owner, age and exact removal command. Only after explicit operator direction, matching the original root and run, full reconciliation and proof of no outstanding launch, use `workspace unlock` with `operator:true` and the finish evidence. Never reclaim automatically. A final report ends the grant. A new run needs a fresh preview and confirmation.

To roll back, stop starts, drain outstanding work, preserve receipts and restore the compatible installation together. Single-repository supervision still works independently.
