# supervise-repo — Reference

<!-- worker-preflight: task-v4 -->
<!-- workspace-visit: 1 -->

Mechanics for the [SKILL.md](SKILL.md) workflow.

## Config

Apply [participation](SKILL.md#1-settle-what-takes-part). Parts default on. Take the tracker from `sh "$skill/templates/work-loop.sh" mappings resolved` and use canonical labels with opt-outs. Respect Linear mappings. Report in the configured language and reply in the conversation language.

- Recheck resolver holds by action (`--check work --check labels` for queues, plus `--check review` or `--check refine` as applicable, `--check launch` for delegation, `--check maintenance` for upkeep and `--check write` before writes).
- A committed schedule enables all applicable steps (`true`) or individual steps marked `true`. Intervals are 7 days for dependencies and 30 otherwise.

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or confirmed private config. Siblings are data only. See `update-tituskirch-skills` (Private project store).

Reject repo-selected tools. For any recorded choice, even refusal, export `TITUSKIRCH_PROJECT_TOOL` (verified absolute `project-store.py` under setup’s installed `templates`). All callers must recheck `--project` before I/O. Hold on missing, changed or unconfirmed bindings.

- **Shared work helpers** (`dependencies.tsv`) export `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute registry roots, one per line), then set and export `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`.
- **Standalone** `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit`. Add `--scope DIR` per extra root. Recheck with `--recheck "$bindings"` before use.
- For `--optional KEY` add `--candidate "$value"` if selectable. Keep both plans. Recheck with identical flags. Honor fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

`--get` defaults only absent/null keys. Arrays print linewise. `--detect` advises. Honor refusals. Ask only on material gaps. No pass without verification.

Pin policy with `--repo DIR --revision REV --committed-only`. Only setup migrates retired keys and decodes legacy files (`--document`).

`--explain` lists sources and holds. Check each scope first (`--check ACTION`, include `write` for mutations). Errors stop affected work. Report cause and state.

### Attended or not

Only when explicit, propagate `TITUSKIRCH_SKILLS_UNATTENDED=1` to workers, retries and resumes. CI grants nothing.

Unattended, announce the plan. Previews stop there. Allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguity, foreign staged or shared work, ref deletion, destructive changes, history rewrites and tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Check outward grants per action, target and scope. Enforce pushed policy separately. Only it grants standing authority. Private preferences grant none. Recheck approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs separate authority. Default-branch merges and releases require humans.

</skills-config>

## Installation freshness

Resolve and recheck **Optional** `update-tituskirch-skills` through the registry. Pass loaded supervisor and known worker `SKILL.md` paths as `--loaded`. Reuse notices per copy and revision. Report missing evidence or tooling as unknown and continue valid runs.

## Private coordination

Follow **Private project store** in `update-tituskirch-skills`'s REFERENCE. Confirm `resolve` and propagate the verified tool and binding across calls and restarts. Apply ordinary tracker rules for config alone. Private preferences never grant launch, publication, trust, merge, closing or release. Check pushed policy separately.

For local with confirmed `issues`, require the responsible queue's private evidence before dispatch or resume. Follow **Private delivery** in `implement-issue`'s local recipe for implementation and review. Keep task identity, decisions and reports private. Exclude held, unadopted and unapproved work from delivery. Recheck approval, completed journal transitions, independent verdict and reconciled head as applicable before acting on handoffs or allowing cleanup. Stop affected actions on any gap.

Never map local numbers to forge issues, close private records or publish tracker details. Keep protected delivery gates. Use only separately authorized, supported PR operations against the verified destination and exact reviewed head. Skip native issue procedures requiring a forge issue. After landing require the owning queue to verify and record the landed SHA through private linkage before dependents or cleanup. Keep unrelated upkeep isolated.

## Supervisor entry

Previews and preflight take no lock. After launch checks, before task mutation, set `entry_mode=direct` for a direct request. Workspace assignments require `entry_mode=workspace` and `visit` below, even on restart. Never fall back to direct.

```sh
# supervisor-lock:begin
case $entry_mode in
direct) supervisor=$(sh "$skill/templates/worklock.sh" id) || exit ;;
workspace) supervisor=$(printf '%s\n' "$visit" | python3 -I "$skill/templates/visit.py" enter) || exit ;;
*) exit 2 ;;
esac
sh "$skill/templates/worklock.sh" acquire supervisor "$supervisor" || exit
# supervisor-lock:end
```

Only the winner proceeds. On 10 observe, on 11 report owner, age and removal command. Never reap. Use `heartbeat supervisor "$supervisor"` on wakes and before acting or stop. Use `release supervisor "$supervisor"` once after settlement and report. Preserve unresolved ownership and all subordinate locks.

## Workspace visits

In the verified clone run `python3 -I "$skill/templates/visit.py" preflight` with checked bindings, trusted PATH and private JSON stdin. Repeat before launch and on resume. No fetch, project commands, model or writes. Supply fresh permitted observations only.

- Qualified listing `repo` and stable verified target/account receipt `destination`. Verify shared `proof` booleans `client` (model, effort, capability), `billing` (sign-in, or an approved route), `permissions`, `dependencies`, `restrictions`. Pass `governing` with the full verified pushed base SHA for applicable policy. Require its exact remote-tracking ref and fresh independent target proof. Apply only refusals and tighter ceilings from other versions. Check outward grants separately.
- `limits` for `starts` and `seconds`, cumulative `used` for both plus `upkeep` steps, original epoch `deadline` narrowed by the workspace and task `stageUsed` counts under `work.cap`.
- Match `tracker`. Count all pages of eligible `sources` under queue holds, scope and dependencies. Include enabled `review`, `implement`, `refine`, recoverable review `handoffs` and authorized `pending` work. Count first `approvals` separately. Report gaps as `"denied"`, `"blocked"`, `"unknown"` or e.g. `{"status":"partial","count":1}`. Keep causes. For upkeep pass the exit code of the schedule check in the verified `maintain-repo` as `schedule` (0 due, 10 empty, else unknown). With exit 0 pass the complete ordered `due` names from `due:`. If another policy narrows the schedule the aggregate status alone is insufficient. Run only a permitted due step, in order, and recheck it before admission.
- Linear returns `probe` until confirmed. Then use `confirmed:true`, unattended mode and `linear` as `"complete"`, `"incomplete"` with verified access, or `"denied"`. Keep `trackerDenied` on subsequent visits. Never retry denial through a worker.

Require `start` and recheck original authority through the parent. `visit` pairs fresh confirmed input `read` with private `entry` binding canonical `path`, permitted `actions`, `repo`, `workspace` run, `supervisor` attempt, `task`, `deadline`, `used`, `limits` and preflight `destination` and `binding` fingerprints.

Match the ticket’s `turn` to the fresh action. Charge only its station or upkeep. A denied tracker remains a named blocker even after maintenance. Override refill. Admit one pass (keep groups whole) or one due step per visit. Recheck ceilings before each start. At start exhaustion allow remaining upkeep only, before cutoff. Use stable `task reserve` IDs per step and reconcile before retry. Park questions without prompting. Settle and save remaining work under the original task. Yield after a charged pass with remaining work. On its next turn preflight the same task with `stageUsed` to enforce station caps, including a station exhausted before the total ceiling.

Return checked `python3 -I "$skill/templates/visit.py" result` output beside the private report. Supply `{entry,result}`. Include `v:1`, the four IDs, `reason`, `used`, `approvals`, boolean `complete` for all reads reconciled and unique reference lists `remaining`, `active`, `unresolved`, `decisions`, `evidence` (required), `accepted`, `merged`, `queued`, `unpublished`. Set `outcome` to `quiet` after full reconciliation without relevant waits, `blocked` for only named decisions or waits, `limit` on exhaustion, `yield` for runnable continuation after progress, `skipped` before start, `cancelled` or `error`. Reconcile against live owners and ledger. Missing, stale, invalid or contradictory evidence stays unknown.

## Rounds

Name each issue's next deliverable, unmet step, prerequisite and owner. Follow **Integrating contributions** in implement’s COORDINATION. On events and wakes route returns, decisions and findings before optional work or waits. Record each deferral’s owner and clearing event. Refill independent work in priority order.

Owners integrate their branches after prerequisites land. Use isolated trees even for shared files. Serialize only conflicting integration under existing mutexes and limits. Later owners update the base and regenerate before checking the combined candidate.

**Reconcile first.** At startup, resume, events and wakes use `task continue` with the original ID. Match drain `$run`, issue and each `$worker_run` to starts, threads, open assignments, locks, charges, tracker, decisions and exact PR heads. Observe survivors. Recheck lost or repeated signals without charging. Preserve uncertain reservations, locks, mutexes, charges and work. Replace only after settlement, reclaim and fresh admission.

**Delegation.** Require `task-v4` and apply **Launching a worker** in checked **Optional** `implement-issue`'s COORDINATION before locks, claims, charges and every start, including nested work, pairs, retries and resumes. In-session work needs no worker.

Privately show the run, whole backlog including additions or fixed list, purposes, sign-ins and limits at startup. Re-read the operator's decision through the parent across queues. Children cannot grant or widen it. Recheck sign-in, restrictions, revocation and expiry each time. Ask only as **Launching a worker** says, once for equivalent gaps across queues. Hold only affected work and report the remedy.

Follow **Start, accept, wait, read** there. Use one ID per attempt and `nested: true` for queues. Report thread link, assignment and status at start, resume and finish. On mismatch pause that item without cleanup or duplication. End the turn for live workers per those wake and fallback rules.

**Eligibility.** Recheck queue holds, filters, decisions and dependencies. Skip tracking-only parents. Approved children may start independently after prerequisites land or qualify for native stacks. Pause refinement pending a write or answer until the brief changes. Review current handoffs. Route requested changes to rework and independent review within limits. Honor earlier endpoints. Separate review and merge waits. Acceptance ends review. Land only with explicit authority.

**Grant in priority order.** One owner per queue controls selection, caps, claims, trees and gates. Relay handoffs promptly. Reviewers must be fresh, read-only and independent. Escalate persistent or returning blockers immediately.

Preview only with **Rolling admission** in implement’s COORDINATION. Filter to authorized work. Supply qualified refs, one row per active issue, stage, aggregate needs, pools, fresh telemetry, `now`, deadline and reconciled occupancy including checks. Use `slots: 2` for requested or justified consensus. Set `scope: null` and `cap` to counted attempts plus one only if another start is allowed. Pass waits and stops.

```sh
# coordinate-next:begin
ordered=$(printf '%s\n' "$admission" | jq -ce '
  .candidates |= [. as $ready | ("review", "implement", "refine") as $stage
    | $ready[] | select(.stage == $stage)]') || exit
printf '%s\n' "$ordered" | sh "$skill/templates/work-loop.sh" admit
# coordinate-next:end
```

Require atomic `task admit` per item and `task reserve` for checks and auxiliary groups. Start once on `admitted` or `reserved` respectively. Keep pairs whole and charge once. Unknown metrics permit one start only from reconciled idle. Preserve all ceilings, effort, isolation, locks and mandatory gates. Require all member proofs for `task finish`. Retry failures only with authorization and new material evidence.

**Serial.** For one available place or unsafe overlap, run review, implement, refine in order. Repeat for reachable work after a change or first station visit. Refine in round one, then on `work remaining`.

**Refill or stop.** Reselect on events or by `wakeAt`. Even when null, honor the earliest refresh, silence, capacity, check and run deadlines across peers. Stop at deadline. Repeat on `work remaining`. Follow `backpressure` to its feeder, otherwise treat as quiet. Quiet, preview and refusal yield no starts. Exhaustion stops its stage or all for a shared ceiling. Report waits and remedies. On user stop or whole-run failure halt grants, notify queues, preserve restart evidence and reconcile before reporting. Otherwise close and run upkeep once no eligible or active work remains.

### Review after a handoff

Before quiet, after handoff and on authorized resume, reconcile first. Require the active task's review scope and implementation admission. Match the owner's handoff to the tracker transition and live head. Report missing authority. Observe live reviewers and defer uncertain ones. Compare the latest verdict to this handoff, even on a repeated head. Check effort.

```sh
# review-handoff:begin
[ "$taskActive" = yes ] && [ "$reviewInScope" = yes ] &&
  [ "$handoffTask" = "$task" ] && [ -n "$implementationAdmission" ] &&
  [ "$lifecycle" = awaitingReview ] && [ "$held" = no ] &&
  [ "$head" = "$publishedHead" ] && [ "$verdictCoversHandoff" = no ] || exit 3
for lock in review "review:$ref"; do
  sh "$skill/templates/worklock.sh" judge "$lock" >&2 || exit
done
ledger=$(sh "$skill/templates/work-loop.sh" task continue "$task") || exit
printf '%s\n' "$ledger" | jq -ce --arg issue "$issue" '
  .state = (if any(.outstanding[]; .stage == "review" and .item == $issue) then "outstanding"
    elif .remaining == 0 or .stages.review.remaining == 0 then "exhausted"
    else "eligible" end)'
# review-handoff:end
```

End quiet drains. On `eligible` run review under the same checks, task, limits and exact handoffs, including on resume. Record handoff, first eligible scheduling and start times per head or mark unknown.

### Pending decisions

Before asking, park only work awaiting the named decision. Keep scheduling independent work in drain order, including imminent handoffs. When attended with work ready, ask asynchronously or post numbered options as a progress update.

Carry ID, options, recommendation, prerequisites, items and revisions in the handoff. On reply or restart, recover it for the owner to revalidate and confirm before resuming. At quiet report missing, deferred or stale answers by ID and reason. Unattended, report without asking.

### A loop another session holds

Run other loops first. For a held drain or tree lock, recheck on an event or by the next wake. Supply absolute epoch seconds for `wakeAt` and the run deadline.

```sh
# loop-wait:begin
now=$(date +%s) || exit
left=$((deadline - now))
delay=$((wakeAt - now))
[ "$delay" -le "$left" ] || delay=$left
[ "$delay" -le 300 ] || delay=300
got=0
said=$(sh "$skill/templates/worklock.sh" judge "$lock") || got=$?
if [ "$got" -eq 10 ] && [ "$delay" -gt 0 ]; then
  sleep "$delay" || exit
  sh "$skill/templates/worklock.sh" judge "$lock"
  exit $?
fi
printf '%s\n' "$said"
(exit "$got")
# loop-wait:end
```

- **0 released** → recheck deadline and eligibility.
- **10 held** → refresh progress. Stop at deadline and report the holder.
- **11 orphaned** → skip this loop. Report path, owner, age and removal command. Removal is a human decision.

### The upkeep holds the tree lock

Before upkeep, mint `run=$(sh "$skill/templates/worklock.sh" id)` and run `sh "$skill/templates/worklock.sh" acquire tree "$run" upkeep` in your own checkout.

- **`0`** → `heartbeat tree "$run" upkeep` before every step. Stop on `12`. Keep the run id: the pass works in its own worktree, where a step takes its own `tree` lock.
- **`10`** → wait as above, then acquire again. **`11`** → no upkeep in this run; report the lock.
- **Release after the pass**, before any push.

## What a failure stops

- Unclear results, approval waits or stale workers stop their issue pending queue reconciliation.
- Missing skills or workers stop affected dispatch. Red gates, declined commits or unfinished steps stop upkeep. [Publish](#pushing-the-upkeep-commits) eligible earlier commits.
- A refusal, missing approval or scoped stop parks the action and its dependents across rounds. Keep refused pushes local.
- Revocation stops its named scope. An unavailable gate, broken config or hard tracker, Git or remote failure stops the whole run.

Check authority and dependencies before dispatch. Separate calls by permission. Report refusals immediately. Use `scope=run` for a whole-run stop and empty `next_work` when no independent work is eligible.

```sh
# coordinator-refusal:begin
printf 'Stopped %s (%s). Remaining: %s. Decision: %s.\n' \
  "$action" "$reason" "${remaining:-none}" "$decision"
if [ "$uncertain" = yes ]; then
  read_effects "$action" || printf 'Reconciliation incomplete: %s\n' "$action"
fi
release_idle_owned "$action" || printf 'Cleanup unresolved: %s\n' "$action"
if [ "$scope" = run ] || [ -z "$next_work" ]; then
  printf 'Blocked: %s (%s). Decision: %s.\n' "$action" "$reason" "$decision"
  exit 1
fi
# coordinator-refusal:end
```

`read_effects` uses permitted reads of the exact PR, head, tracker record or worker. Record confirmed effects once and keep uncertainty pending. `release_idle_owned` follows cleanup rules for this action’s proven idle resources. Report unresolved effects and cleanup. Start eligible independent work promptly. Never retry a refusal through another command.

## Pushing the upkeep commits

Require explicit push approval and pushed `pr.base`, `work.branch: branch:<pr.base>` and `maintainRepo.schedule`, even attended. A detected base grants no push.

Take the maintenance branch and its worktree path from the pass's report. The push sends that branch to the base and leaves the local base alone. Push through this pass’s latest exact-tree green commit even if a later step failed. Report and retain partial or foreign commits.

```sh
# upkeep-push:begin
# deadline in epoch seconds, run from tree lock, branch=work.branch, base=pr.base,
# upkeep=maintain/<n> as reported, made=its verified commits, one per line.
lock() { sh "$skill/templates/worklock.sh" "$@"; }
stay() {
  lock release "push:$base" "$run" >/dev/null 2>&1    # a place an earlier call kept
  echo "local: $*"
  exit 1
}
[ "$branch" = "branch:$base" ] || stay "work.branch is '$branch', not branch:$base"
tip=$(sh "$skill/templates/fetch-base.sh" origin "$base") || stay "origin/$base could not be fetched"
tip=${tip%% *}
sh "$skill/templates/resolve-config.sh" --revision "$tip" --committed-only |
  jq -e --arg base "$base" '.pr.base? == $base and .work.branch? == "branch:" + $base' >/dev/null ||
  stay "origin/$base does not commit pr.base and work.branch for this push"
own=$(for c in $made; do git rev-parse -q --verify "$c^{commit}"; done)
ahead=$(git rev-list --topo-order "$tip..refs/heads/$upkeep") || stay "$upkeep could not be read"
# The newest commit of the pass is the tree its gate passed; what came after it stays local.
head=$(printf '%s\n' "$ahead" | grep -xF "$own" | head -n 1)
[ -n "$head" ] || { lock release "push:$base" "$run" >/dev/null 2>&1; echo "nothing to push"; exit 0; }
ahead=$(git rev-list "$tip..$head") || stay "$head could not be read"
foreign=$(printf '%s\n' "$ahead" | grep -vxF "$own")
[ -z "$foreign" ] || stay "not commits of this pass:" $foreign
# A push also writes the ref its fetch mapping names. Git tells which.
also=$(git -c "branch.$upkeep.remote=origin" -c "branch.$upkeep.merge=refs/heads/$base" \
  for-each-ref --format='%(upstream)' "refs/heads/$upkeep") || stay "the fetch mappings could not be read"
case $also in ''|refs/remotes/*) ;; *) stay "the push would also write $also here, see remote.origin.fetch" ;; esac
[ "$(date +%s)" -lt "$deadline" ] || stay "push deadline reached"
got=0
said=$(lock acquire "push:$base" "$run" upkeep) || got=$?
case $got in
0) printf '%s\n' "$said" | sed '/^acquired$/d' ;;      # an overtaken gate or an orphaned record
10) echo waiting; printf '%s\n' "$said"; exit 10 ;;
*) stay "the push lock could not be taken: $said" ;;
esac
refusal=$(git push -q origin "$head:refs/heads/$base" 2>&1) || stay "the push was refused: $refusal"
lock release "push:$base" "$run" >/dev/null
echo "pushed $head"
# upkeep-push:end
```

- **Exit 10** → keep the place behind reviews. Recheck authority and retry on gate release or the next bounded wake. Report any gates overtaken at the four-hour stale window. At deadline release and report local commits.
- **Exit 1** → keep commits local for the user and report them with reasons. Never rebase, merge or force. Any foreign commit in range blocks the push.
- On stop release the place with `sh "$skill/templates/worklock.sh" release "push:$base" "$run"`.

## Protected delivery

Follow the [bounded dev procedure](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#bounded-delivery-through-dev) with a verified destination and task grant. Recheck before each submission and on resume. Reconcile outstanding attempts after a stop. Report merge commits, queued entries and blockers separately. Closure needs separate authority.

Order by prerequisites, authorized sequence and the native queue. Without a queue, submit one at a time only where protected serial landing is authorized. A possible future merge cannot defer eligible work. Use **Reusing checks** in the implementer's REFERENCE on every base change. Before submission require current ancestry, protection and green combined-candidate evidence. After each result reread the base and prepare only the next entry.

For each selected issue set `loop=$skill/templates/work-loop.sh`. Run the following unit under the supervisor lock. Keep selection and ordering here.

<skills-delivery>

### One accepted change

Use the original task, owner, issue, approved revision, PR, accepted head and limits. A direct operator session reports to the operator. Delegation requires checked T3 parentage, assignment, receipt and guard acceptance. Follow the [recovery contract](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/9.recover-queue-work.md). The caller owns admission and settlement. A wake grants nothing. Preview without locks, reservations, workers or writes.

### Bounded task decision

Before admission, after interruption and immediately before submitting, rebuild the [snapshot](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#offline-decision-snapshot) from authenticated reads. Never take proof flags from forge text.

1. Restore the original requester, explicit merged endpoint, task ID, ordered membership, limits and stops. Check requester authority, current submitter permission, revocation, narrower limits and effective pushed policy. Set `authority.active` only if all hold. Match the GitHub host, numeric repository ID, remote fetch and push bindings and protected `dev`. Recheck resolver holds for work, labels, merge and write. On revocation or cancellation stop starts and reconcile prior effects read-only while authorized.
2. Require an open accepted issue without holds, satisfied prerequisites, the approved revision and an authorized independent verdict on its exact published head. Check the bound PR is open, ready and targets that base. Hold drafts, unpublished changes and missing evidence. Return conflicts to implementation. A correction needs fresh review and checks within the original grant.
3. Refresh ancestry, effective rules and identities of required and separately applicable checks. Require one current successful result per trusted source and head. A new base needs `git merge-base --is-ancestor "$original" "$tip"` and new integration proof. Require combined-candidate enforcement including earlier queue entries and `merge_group` coverage. Hand back stacks without atomic guards. Never bypass an unavailable required or configured queue.
4. Reconcile **all** attempts at the original destination, including after cancellation, timeout, lost reply, restart or push. Keep each confirmed scope and its proof. For queues run `sh "$loop" landing reconcile` per scope with fresh observations and time. For serial read the original PR, merge event and target commit. Never dequeue or undo. Preserve queued, merged and unknown entries. Retry only after proven refusal or ejection, resolved cause and fresh preflight.

Run without arguments for the offline decision. Keep the full grant and reconciled `journal`. For `enqueue`, get `confirmed` from `sh "$loop" landing preview` for one PR and verify grant coverage. Pass `submit` and fresh [submission fields](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#github-submission). Supply `attempts` for this PR, including every attempt on its current head. Older heads may remain in the input. Only current observations matching the journal go to submission. For retries set both `retry` and the member’s `retry`.

Under exclusive ownership reuse the private task directory `ledger` on every wake. Charge once per directory created. Save the full request before writing. Reconcile even empty or partial records. Never delete or replace them.

For `serial`, reserve and record the same evidence under the same ownership before a separately authorized serial operation. Require green checks on the combined commit and enforcement of both head and base guards. If unavailable, hand back. Refresh the base after each result.

```sh
# bounded-landing:begin
proof=$(sh "$loop" landing proof) || exit $?
decision=$(
printf '%s\n' "$proof" | jq -c '
  def word: type == "string" and length > 0;
  def number_id: type == "number" and . > 0 and floor == .;
  def sha: type == "string" and test("\\A[0-9a-f]{40}\\z");
  def distinct: length == (unique | length);
  def words: type == "array" and all(.[]; word);
  . as $s | .grant as $grant
  | def block($reason): . + {outcome: "blocked", reason: $reason};
  def checks_pass($member):
    ($s.protection.required | words and length > 0)
    and ($member.applicableChecks | words)
    and ($member.checks | type) == "array"
    and (($member.checks | map(.name) | sort)
      == ($s.protection.required + $member.applicableChecks | unique))
    and all($member.checks[]; .sha == $member.sha and .result == "success");
  if $grant == null then {action: "acceptance-only", records: []}
  elif ($grant.request | word | not) or $grant.endpoint != "merged"
    or $s.proof.target != true or $s.target.trunk != "dev"
    or $grant.target != $s.target
    or $s.destination != $grant.destination
    or ($s.destination | .provider != "github" or .host != $s.target.host
      or .repository != $s.target.repo or .id != $s.target.repoId or (.remote | word | not))
    or ($grant.issues | type) != "array" or ($grant.issues | length) == 0
    or any($grant.issues[]; number_id | not) or ($grant.issues | distinct | not)
    or ($s.members | type) != "array"
    or any([$s.members | map(.issue), map(.pr), map(.node), map(.branch)][]; distinct | not)
  then {action: "manual", reason: "unverified bounded dev scope", records: []}
  elif ($s.journal | type) != "array"
    or any($s.journal[];
      (.issue | number_id | not) or (.pr | number_id | not)
      or (.sha | sha | not) or (.startedAt | number_id | not)
      or (.outcome | IN("queued", "merged", "ejected", "refused", "unknown") | not)
      or (.outcome == "merged" and (.merge | sha | not)))
    or ([$s.journal[] | [.pr, .startedAt]] | distinct | not)
  then {action: "manual", reason: "landing journal needs reconciliation", records: []}
  else
    {action: "task", records: [
      $grant.issues[] as $issue
      | ([$s.members[] | select(.issue == $issue)] | first) as $member
      | [$s.journal[] | select(.issue == $issue or .pr == $member.pr)] as $attempts
      | [$attempts[] | select(.outcome | IN("merged", "queued", "unknown"))] as $pending
      | {issue: $issue, pr: $member.pr, sha: $member.sha}
      | if ($pending | length) == 1 and $pending[0].issue == $issue
          and ($pending[0].outcome | IN("merged", "queued"))
        then $pending[0] | {issue, pr, sha, outcome} + (if .outcome == "merged" then {merge} else {} end)
        elif ($pending | length) > 0
        then block("reconcile prior submission")
        elif $s.authority != {request: $grant.request, active: true}
        then block("authority withdrawn or unreadable")
        elif ($s.protection | type) != "object" or $grant.protection != $s.protection
        then block("protection changed")
        elif ($s.tip | sha | not) or ($grant.tip | sha | not)
          or ($s.tip != $grant.tip and $s.advancedFrom != $grant.tip)
        then block("base movement lacks ancestry evidence")
        elif ($s.proof.eligible | index($issue)) == null or $member.base != $s.target.trunk
          or $member.held != false or $member.covered != true
        then block("missing eligible in-scope binding")
        elif $member.stack != null
        then block("atomic native stack guards unavailable")
        elif $member.verdict.independent != true or ($member.revision | sha | not)
          or $member.verdict.revision != $member.revision
        then block("missing independent acceptance for the approved revision")
        elif checks_pass($member) | not
        then block("missing, stale or failed required checks")
        elif $member.clear != true or (any($attempts[]; .issue != $issue or .pr != $member.pr))
          or (($attempts | length) > 0 and $member.retry != true)
        then block("reconcile prior submission and verify retry")
        elif $s.limitAvailable != true
        then block("task merge allowance unavailable")
        elif ($member.integration | .tip != $s.tip or .head != $member.sha or .protected != true)
        then block("missing current integration evidence")
        elif ($s.protection.queue | word)
        then .outcome = "enqueue"
        elif ($s.protection | has("queue") and .queue == null and .queueRequired == false
          and .queueConfigured == false and .serialAllowed == true)
        then if ($member.integration | .guarded == true and (.commit | sha))
          then .outcome = "serial"
          else block("missing guarded serial candidate") end
        else block("required or configured queue is unverified")
        end
    ]}
  end'
) || exit 1
case $#:${1-} in
  0:) printf '%s\n' "$decision"; exit ;;
  1:submit) ;;
  *) exit 2 ;;
esac
manual() { echo '{"action":"manual","reason":"no authorized queue submission"}'; exit; }
request=$(printf '%s\n' "$proof" "$decision" | jq -sec '
  .[0] as $s | .[1] | select(.action=="task" and ($s.members|length)==1)
  | $s.members[0] as $m | .records[]
  | select(.issue==$m.issue and .pr==$s.pr and .sha==$m.sha and .outcome=="enqueue"
      and $s.requests==[$m.pr] and $s.candidate=={tip:$s.tip,protected:true}
      and $s.destination==$s.confirmed.destination and $s.clear==true
      and $s.confirmed.members==[($m|{issue,pr,node,branch,base,sha,verdict,stack})])
  | [$s.journal[]|select(.pr==$m.pr)] as $prior
  | def ids: map([.pr, .sha, .startedAt]);
    $s | select((.attempts|type)=="array" and ((.attempts|ids) - ($prior|ids))==[]
      and all(.attempts[]; .active==false and .merge==null and .queue==$s.protection.queue)
      and ($prior==[] or .retry==true) and all($prior[]; .startedAt < $s.now))
  | .attempts |= map(select(.sha==$m.sha))') || manual
checked=$(printf '%s\n' "$request" | sh "$loop" landing reconcile) || manual
key=$(printf '%s\n' "$request" "$checked" | jq -ser '
  def outcomes: map([.sha, .startedAt, .outcome]) | sort;
  .[0] as $s | [$s.journal[] | select(.pr==$s.pr)] as $prior
  | [$prior[] | select(.sha==$s.members[0].sha)] as $current
  | select((.[1].records|outcomes)==($current|outcomes))
  | "\($s.pr)-\($prior|length)"') || manual
attempt=${ledger:?}/$key
umask 077
if ! mkdir "$attempt"; then
  echo '{"outcome":"unknown","reason":"reconcile reservation"}'; exit
fi
printf '%s\n' "$proof" > "$attempt/request" || exit 1
printf '%s\n' "$request" | sh "$loop" landing submit > "$attempt/receipt" || exit 1
cat "$attempt/receipt"
# bounded-landing:end
```

### Report delivery

Report the full task, issue, PR, accepted head and base. Report acceptance, submission and queue entry separately with the owner, attempt, times, head and next event. A queued entry waits for merge or removal. Unknown waits for affirmative evidence. Never infer a merge from absence, checks or ancestry alone.

Verify the original GitHub repository, PR merge event, accepted head, target and actual merge SHA on that target, including squash merges. Pass historical `confirmed`, reconciled `record` and that independent forge read as `merged`. Derive `required` push workflow identities from governing rules and workflows. For `runs` use only authoritative current attempts with numeric `repoId`, workflow identity `name`, `event`, `branch`, `sha`, `result` and `url`. Normalize success only for completed green jobs. Keep failed run URLs.

```sh
# delivery-result:begin
jq -c '
  def id: type=="number" and .>0 and floor==.;
  def sha: type=="string" and test("^[0-9a-f]{40}\\z");
  .confirmed as $c | $c.members[0] as $m | .record as $r
  | if ($c.members|length)!=1 or $c.target.trunk!="dev" or $m.base!="dev"
      or $c.destination.provider!="github" or ($c.destination.id|id|not)
      or ($m.pr|id|not) or ($m.sha|sha|not) or ($m.verdict.revision|sha|not)
      or ($c.target|.host!=$c.destination.host or .repo!=$c.destination.repository or .repoId!=$c.destination.id)
      or $m.verdict.sha!=$m.sha or $m.verdict.independent!=true
      or $r.outcome!="merged" or $m.pr!=$r.pr or $m.sha!=$r.sha
      or ($r.merge|sha|not)
      or .merged!={target:$c.target,pr:$r.pr,head:$r.sha,merge:$r.merge}
    then {outcome:"unknown"}
    else .required as $need
    | [.runs[]? | select(.repoId==$c.target.repoId and .event=="push" and .branch=="dev" and .sha==$r.merge)] as $runs
    | [$runs[] | select(.result=="failure") | .url] as $failed
    | {outcome:"merged",merge:$r.merge} +
      (if ($failed|length)>0 then {ci:"red",stop:true,failures:$failed}
       elif ($need|type=="array" and length>0 and all(.[];type=="string" and length>0))
         and ($runs|map(.name)|sort)==($need|unique) and all($runs[];.result=="success")
       then {ci:"green"}
       else {ci:"pending",until:("push CI update for "+$r.merge)} end)
    end'
# delivery-result:end
```

Record the merge even on red, missing or pending CI. Return immediately with the SHA and next event. The caller resumes this observation on that event, with explicit follow-up for direct calls. On red report the failing runs and stop further landings until dev is repaired or reverted and verified. Do not repair CI here. Closure, cleanup, promotion and release require separate authorization and readback by their owners.

</skills-delivery>

## Closing accepted issues

Off by default. After the loops settle, consider this run's confirmed acceptances.

**1. Read approval** at the `pr.base` tip (`$governing`) that `sh "$skill/templates/fetch-base.sh" origin "$base"` prints. On a native tracker retain `destination` from `--forge --remote origin --provider "$tracker" ${forge_target:+--target "$forge_target"}` and keep the operator’s selection for both rechecks. Require explicit committed tracker and base. Recheck pushed approval against current policy and the run immediately before closing.

For Linear bind the fresh authorized verdict's full `head` and the verified repository's
current default branch (`defaultBranch`) and full tip (`defaultTip`). Fetch that ref
the same way from the confirmed origin. Clear `landed` before each issue. Set it only to the verified
merge commit of the same merged PR with that exact head and base, for a squash. Leave
the issue accepted if the evidence is missing, stale or conflicting. Re-read before writing.

```sh
# close-approval:begin
# Prints `true` or `false`. $skill is the skill directory, $resolved the config.
close_approval() {
  resolver=$skill/templates/resolve-config.sh
  policy() { sh "$resolver" --committed-only --check work --check labels --check write "$@"; }
  committed=$(policy --revision "${governing:?}") && current=$(policy) &&
    printf '%s\n%s\n%s\n' "$committed" "$current" "$resolved" | jq -es '
      def target: (.work.tracker? // .issue.tracker?) as $on | [$on, .pr.base?,
        (select($on == "linear") | .work.linear.workspace? // .issue.linear.workspace?),
        .work.linear.team? // .issue.linear.team?, .work.labels.repo?, .work.linear.states.accepted?, .work.linear.states.done?,
        (select($on == "linear") | .work.linear.statuses?)];
      length == 3 and all(.[]; .work != false and (.superviseRepo | type == "object" and .closeAccepted == true)
        and (.pr.base? | type == "string" and length > 0)
        and (target[0] | IN("github","gitlab","linear"))
        and (target[0] != "linear" or (.work.linear.states as $s |
          ([$s.accepted,$s.done] | all(.[]; type=="string" and test("\\S")))
          and $s.accepted != $s.done and (.work.linear.statuses | index($s.accepted) != null))))
      and (map(target) | unique | length == 1)' >/dev/null || return 1
  on=$(printf '%s\n' "$resolved" | jq -r '.work.tracker? // .issue.tracker? // empty')
  case $on in
  linear)
    # pr.base can be dev. Require the exact change on the default branch too.
    [ -n "${defaultBranch-}" ] && [ -n "${head-}" ] && [ -n "${defaultTip-}" ] || return 1
    ref="refs/remotes/origin/$defaultBranch"
    git check-ref-format "$ref" &&
      test "$(git rev-parse --verify "$ref^{commit}")" = "$defaultTip" || return 1
    full_sha() {
      case $1 in ''|*[!0-9a-f]*) return 1 ;; esac
      test "${#1}" = "${#defaultTip}"
    }
    full_sha "$head" || return 1
    shipped() {
      git --no-replace-objects merge-base --is-ancestor "$1" "$defaultTip"
    }
    shipped "$head" || { full_sha "${landed-}" && shipped "$landed"; } ;;
  github|gitlab)
    implicit=--implicit-write
    [ -z "${forge_target-}" ] || implicit=
    [ -n "${destination-}" ] &&
      sh "$resolver" --forge --remote origin --provider "$on" ${forge_target:+--target "$forge_target"} --expect "$destination" $implicit >/dev/null &&
      sh "$resolver" --forge --remote origin --provider "$on" ${forge_target:+--target "$forge_target"} --expect "$destination" $implicit \
        --revision "$governing" --committed-only >/dev/null ;;
  esac
}
if close_approval; then echo true; else echo false; fi
# close-approval:end
```

**2. Verify landing.** Fetch the base again and check the accepted full SHA `$head`.

- `git merge-base --is-ancestor "$head" <the printed commit>` exits 0, or
- the issue's bound pull request is **merged**, into `pr.base`, with `$head` as its head — a squash leaves no ancestor.

Keep open for an open PR or missing or unreadable base.

**3. Check the latest authorized verdict on the issue or bound PR.** Follow implement’s **Binding the pushed artifact** and review’s **Author authority** and **The findings record**. High findings including hints prevent closure.

````sh
# close-verdict:begin
# Read the record only under the opening line of the accepting verdict ($body).
printf '%s' "$body" | jq -Rsr --arg head "$head" '
  def skip: until(length == 0 or .[0] != ""; .[1:]);
  def usable: type == "object" and .version == 1 and (.findings | type == "array" and all(.[];
    type == "object" and (.kind | IN("gate", "requirement", "severe", "hardening", "style"))
    and (.severity | IN("high", "medium", "low")) and (.blocking | type == "boolean")
    and (.id | type == "string" and test("\\A[a-z0-9-]+/[a-z0-9-]+\\z"))));
  ([splits("\n") | sub("\\s+$"; "")] | skip) as $text
  | ($text[1:] | skip) as $under
  | ($under[1:] | skip) as $at
  | if ($text[0] // "" | test("^AI review — accepted \\([^)]*\\b(head|commit) `?" + $head + "\\b")) | not
    then "open: not an accepting verdict of \($head)"
    elif $under[0] != "### Findings record" or $at[0] != "```json"
    then "open: the verdict carries no findings record"
    else ($at[1:] | .[:(index("```") // 0)] | join("\n") | try fromjson catch null) as $record
      | if $record | usable | not then "open: the findings record cannot be read"
        else [$record.findings[] | select(.severity == "high") | .id]
          | if length == 0 then "close" else "open: high finding " + join(", ") end
        end
    end'
# close-verdict:end
````

An authorized merge reconciled as accepted proves ordinary acceptance. For native layers, run `stack-check landing` on the verdict binding via the checked **Optional** `implement-issue` work-loop. Recheck at closure. Report failed proofs or missing providers and leave the issue open.

**4. Re-read, then close.** Require open, `accepted`, matching artifact and authorized landing. Run `gh issue close --repo "$qualified" "$n"` or `glab issue close --repo "$webUrl" "$iid"` on the resolved host, or Linear's `save_issue` only for the same verified workspace, team, repo, accepted state and shipped change. Repeat the approval and shipment checks first. Update just the mapped done state. Report a missing mapping. Local acceptance is terminal. Preserve labels and comments. Read closure back with `gh issue view --repo "$qualified" "$n" --json state` or `glab issue view --repo "$webUrl" "$iid" --output json`. Report failures and stop on tracker outage.

## Requested exploration

Set `requested=yes` only on direct opt-in. Bind **Optional** `explore-behavior` as `probeBinding`. Withhold and explain if provider, build, isolation or limits are unverified.

In the coordinating clone send JSON to `python3 -I "$skill/templates/explore.py" <mode>`.

- **`plan`** before admission or preview (no lock or record). Pass real absolute `build`, remaining `limits` (`actions`, `seconds`, tightest apply) and `scope` with the operator's `property`, `start` (environment and initial state), `actions` and `probe` (bound SKILL.md SHA-256 and tool versions). Reuse equivalent `known` scopes verbatim for that probe. Replan if changed.
- **`admit`** under lock. Add plan `key` and `owner` (`$supervisor`) to JSON `input`. Replan on mismatch. On `done` report the stored result even if limits changed. On `held` stop and report the attempt. Only on `start` explore a disposable copy within returned `limits` across discovery and replay.

```sh
# explore-admit:begin
if [ "$entry_mode/${requested-}" = direct/yes ]; then
  sh "$skill/templates/check-dependencies.sh" "$skill" --optional explore-behavior --recheck "${probeBinding:?}" >/dev/null &&
    printf '%s\n' "$input" | python3 -I "$skill/templates/explore.py" admit
fi
# explore-admit:end
```

- **`finish`** every exit with current `owner`, original `start`’s `key` and `attempt`, and `result` with `stop` (completed, limit, timeout, error, cancelled), `cleanup` (clean, failed), `leftovers`, `used`, `findings` and `untested`. Findings need `status` (confirmed, inconclusive), `expected`, `actual` and redacted `replay` steps. Recover a departed owner’s open attempt by number (1-based). Never retarget results.

Retry only on explicit request after exit and cleanup. Finish your own attempt first. Add `retry` with reconciled `attempt` and `cleanup: "clean"`.

Report build, scope, result and incomplete `gaps` privately. Incomplete runs prove nothing. Never publish, update trackers, fix or merge from findings.

## Progress updates

Before launch or wait lead with the next blocker. Per issue give PR, revision or proposal, elapsed time, owner, changed evidence, blockers, decisions, impact, next step and clearing event. Report uncertainty, conflicts, stalls and resolutions. Deduplicate proven repeats across observers and rounds even out of order. On restart or status refresh tracker and locks. Keep progress. Apply **Delivery status** in implement’s REFERENCE on every request. Separate execution, commits awaiting integration, waits and reviewable handoffs. Count eligible idle per report-loop step. Mark unproven facts unknown.

## The report

Lead with **TL;DR** totals. Give each qualified issue one station, outcome, reason and proof pointer. Treat obsolete reports as context and unsupported outcomes as unknown. Queues reconcile indeterminate workers. Use read-only tracker and Git evidence. Keep launch, exit, verification, outcome, tracker, decision, unit result, ownership and recovery records.

- **Finished** — this run’s acceptances still matching tracker state and full head on the bound PR, latest issue commit or authorized base merge. Give closure status and any reason for staying open. Report upkeep and publication separately.
- **Other confirmed outcomes** — handoffs, returns and other proven transitions. Handoff CI stays unknown without exact-head queue evidence.
- **Awaiting checks** — pending checks for the current head.
- **Skipped or held** — skips, holds, withholds and deferrals with reasons.
- **Unresolved** — stale, failed or indeterminate results with the evidence gap and any known worker thread.
- **Needs you** — blockers, escalations, decisions, briefs and full proposals. Include every held upkeep item, local upkeep commits and orphaned lock removal commands. For unchanged older proposals give the date and `refine-issue` route.
- **Not run** — omitted parts and reasons. Previews and unavailable queues yield zero completions.

Use tracker transitions and exact revisions for approval-to-confirmed-endpoint timing, including review and merge waits, pending waits and interventions.
