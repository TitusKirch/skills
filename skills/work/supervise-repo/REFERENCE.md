# supervise-repo — Reference

Mechanics for the [SKILL.md](SKILL.md) workflow.

## Config

Resolve [config](#reading-the-config) and follow [participation](SKILL.md#1-settle-what-takes-part). Parts default on. The refinement label defaults to `ai: awaiting approval`. Empty or false schedules skip upkeep.

- Push upkeep with `work.branch: branch:<pr.base>`. Attendance defaults to true.
- Committed `superviseRepo.closeAccepted: true` enables [closing](#closing-accepted-issues). Use `work.tracker` (fallback `issue.tracker`) and Linear's `work.linear.states.done`.
- `work.lock.staleAfter` bounds heartbeat age. `work.loop.maxWait` sets each wait, default 600 seconds.
- Root `language` sets report language. Replies follow the conversation.

<skills-config>

### Reading the config

Root config `.tituskirch-skills.{json,yaml,yml}` is optional. [The resolver](templates/resolve-config.sh) applies one file per layer using the [shared schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json). Validate before reading or writing:

- **Shared work helpers** in `dependencies.tsv`: export `TITUSKIRCH_RUNTIME_SCOPES` with any additional registry roots, one absolute path per line. Set `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit` and export it with the scopes across commands. Report state left by a failed recheck.
- **Standalone**: save bindings from `sh "$skill/templates/check-dependencies.sh" "$skill"` (add `--scope <root>` as needed). Stop on failure. Run `--recheck "$bindings"` before using paths.
- **Enabled optional calls**: use `--optional <name-or-config-key>` and, for selectable providers, `--candidate "$value"`. Keep the required and extended plans. Use the same options on recheck and the stated fallback if unavailable.

```sh
# Use the directory the skill was loaded from.
skill=/absolute/path/to/this/skill

# Resolve all keys as JSON.
resolved=$(sh "$skill/templates/resolve-config.sh") || exit
[ -n "$resolved" ] || resolved='{}'

# One key and the attendance setting.
value=$(sh "$skill/templates/resolve-config.sh" --get section.key --default 'the default') || exit
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
```

- **Non-zero exit** stops dependent work. Report the diagnostic.
- **`--get`** preserves `false`, defaults only on absent or null, and prints array entries line by line.
- **`--explain`** gives layers, profiles and `selectedBy`. Report global keys used and standing approval sources. Omit private values.
- **`--revision REV`** pins the repo layer. `--committed-only` reads just that layer under the selected profile. Layered reads can use private settings alone. `--repo DIR` sets clone context.
- **`--document`** decodes one file by extension or `--format json|yaml|yml`. Capture its output.

### Attended or not

**`attended: false` says nobody is at the terminal.** It changes what a skill does where it would **stop for an answer**, and it holds back **every action that leaves the machine**, whether or not its step asked. Nothing else changes, and an attended run changes nothing at all. A profile sets it, never the base config, which local sessions read too: `{ "profiles": { "unattended": { "attended": false } } }`, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`.

Wherever a skill acts "only after confirmation", unattended that means:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | skips every interview and reports the open questions instead                                           |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included.

**Unattended outward actions require standing approval for the actual action, target and scope.** The `approved` label covers that issue's implementation push and hand-off. For config-based approval, verify the action and destination in the governing pushed repo config with `--committed-only`. Only refinement grants can also come from the global layer, within their explicit scope. Merging into the default branch and releasing always require a human.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>

## Installation freshness

Resolve and recheck **Optional** `tituskirch-skills-setup` through the registry. Pass loaded supervisor and known worker `SKILL.md` paths as `--loaded`. Reuse notices per copy and revision. Report missing evidence or tooling as unknown and continue valid runs.

## Rounds

**Reconcile before dispatch.** On startup, restart, worker events or wakes, `task continue` the original ID. Match locks, starts, tracker state, decisions and exact PR heads to issue, run and revision. Reread stale, repeated or lost signals without charging. Keep uncertain starts reserved and defer incomplete evidence.

**Apply live eligibility.** Recheck holds, filters, decisions and dependencies via the queue recipes. Withhold tracking-only parents. Approved children can start independently. Require prerequisite landing or verified native stack eligibility. Pause refinement awaiting a write or answer until the brief changes. Current handoffs feed review. Changes requested feed rework and independent review within the same limits. Acceptance ends review and feeds protected landing only under explicit authority. Keep review and merge waits separate and honor earlier endpoints.

**Grant starts in priority order.** In parallel, coordinate one owner per queue. Use Herdr if configured with grants and individual completions. Queues keep eligibility, caps, claims, trees, gates and worker selection. Reserve shared places including survivors and check waits, charge once per pass and relay handoffs promptly.

Follow **Rolling admission** in implement's REFERENCE. Use qualified refs, one row per active issue, candidate `stage` and `slots: 2` for consensus. Recover weights and worker IDs through restart and cleanup. Suspend grants on uncertain occupancy. Filter authorized work, set `scope: null` and set `cap` to counted attempts plus one only if another start is allowed. Pass the ceiling, waits and stop reason.

```sh
# coordinate-next:begin
ordered=$(printf '%s\n' "$admission" | jq -ce '
  .candidates |= [. as $ready | ("review", "implement", "refine") as $stage
    | $ready[] | select(.stage == $stage)]') || exit
printf '%s\n' "$ordered" | sh "$skill/templates/work-loop.sh" admit
# coordinate-next:end
```

**Serial mode.** With parallel off, one slot or unsafe overlap, run review, implement, refine in order. Consensus needs two slots. Repeat only with reachable work and a state change or first station visit. Refine in round one, then on `work remaining`.

**Refill or stop.** Reselect on completion or handoff. Wait for a worker or bounded capacity wake when no grant fits. Repeat on `work remaining`. Follow `backpressure` to its counterpart, or treat it as quiet without a feeder. Quiet, preview and refusal yield no starts. Exhaustion stops its stage, or all stages for a shared ceiling. End when eligible and active work are gone. Report waits and clearing events. On a user stop or whole-run failure, stop grants, notify active queues and reconcile actions before reporting. Preserve uncertain ownership and restart evidence. Close and run upkeep only after queues settle and skip both on whole-run stops.

### Review after a handoff

Before quiet, after handoff and on authorized resume, reread tracker state and heads. Require the active task, its review scope and a confirmed handoff from its implementation admission. Check its tracker transition and live head against the owner's evidence. Report missing authority, reuse active reviewers and defer uncertain ownership. Compare the latest verdict with the handoff so later same-head handoffs can reopen review. Check effort.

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

On `eligible`, schedule the normal review queue with the same task, limits and exact handoffs. Use Rolling admission for capacity, charge and settlement. End quiet drains normally. A later handoff or authorized resume can start a fresh review drain without persistent clients or an optional launcher. Record handoff, first eligible scheduling and start times per head. Mark unknowns.

### Pending decisions

Before asking an attended named decision, identify work that needs the answer and independent work that can advance, including live workers due to hand off. With independent work ready, request the question asynchronously or post numbered options as a progress message. Park only work that needs the answer and continue scheduling independent work in the existing drain order.

Use the existing handoff to carry the decision record, including the ID, options, recommendation and prerequisites, plus affected items and revisions. On reply or restart, recover the original handoff and let the owning decision workflow revalidate and confirm before resuming the affected work. If the answer is missing, deferred or stale, report the ID and reason at quiet. Unattended runs report the unresolved ID without asking.

### A loop another session holds

Run other loops before waiting on a held drain lock or sequential implementation tree lock. Use one blocking call per turn with `work.loop.maxWait`.

```sh
# loop-wait:begin
# $skill is this skill's directory, $lock the lock waited for — review, implement, refine or tree —
# and $maxWait the seconds this call may take. 0 released · 10 still held, call again · 11 orphaned.
until=$(($(date +%s) + maxWait))
while
  said=$(sh "$skill/templates/worklock.sh" judge "$lock")
  got=$?
  [ "$got" -eq 10 ] && [ "$(date +%s)" -lt "$until" ]
do
  sleep 10
done
printf '%s\n' "$said"
(exit "$got")
# loop-wait:end
```

- **Released** → start a round.
- **Still held** → its holder is alive: call again, however long it takes.
- **Orphaned** → skip the loop. Report the lock path, owner, age and removal command. A person decides whether to remove it.

### The upkeep holds the tree lock

Before upkeep, mint `run=$(sh "$skill/templates/worklock.sh" id)` and run `sh "$skill/templates/worklock.sh" acquire tree "$run" upkeep` in its checkout.

- **`0`** → pass the lock's run id. `heartbeat tree "$run" upkeep` before every step. Stop on `12`.
- **`10`** → wait as above, then acquire again. **`11`** → no upkeep in this run; report the lock.
- **Release after the pass**, before any push.

## What a failure stops

- Unclear results, approval waits or stale workers stop their issue pending queue reconciliation.
- Missing skills, launchers or workers stop their loop. Red gates, declined commits or unfinished steps stop upkeep. [Publish](#pushing-the-upkeep-commits) eligible earlier commits.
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

The supervisor owns the upkeep push. Require approval in the request and committed `work.branch: branch:<pr.base>` and `maintainRepo.schedule`, regardless of attendance.

**Only after a green gate.** Push through the pass's newest commit with an exact-tree green gate, even if a later step failed verification. If a partial or foreign commit stopped the pass, keep it local and report it.

```sh
# upkeep-push:begin
# Run as ONE command, and again while it exits 10. $skill is this skill's directory, $run the id
# the tree lock was taken with, $branch work.branch, $base pr.base, $made the pass's commits, one
# per line.
# 0 pushed, or nothing to push · 10 waiting behind a review's gate · 1 the commits stay local.
lock() { sh "$skill/templates/worklock.sh" "$@"; }
stay() {
  lock release "push:$base" "$run" >/dev/null 2>&1    # a place an earlier call kept
  echo "local: $*"
  exit 1
}
[ "$branch" = "branch:$base" ] || stay "work.branch is '$branch', not branch:$base"
git fetch -q origin "+refs/heads/$base:refs/remotes/origin/$base" || stay "origin/$base could not be fetched"
own=$(for c in $made; do git rev-parse -q --verify "$c^{commit}"; done)
ahead=$(git rev-list --topo-order "refs/remotes/origin/$base..refs/heads/$base") || stay "$base could not be read"
# The newest commit of the pass is the tree its gate passed; what came after it stays local.
head=$(printf '%s\n' "$ahead" | grep -xF "$own" | head -n 1)
[ -n "$head" ] || { lock release "push:$base" "$run" >/dev/null 2>&1; echo "nothing to push"; exit 0; }
ahead=$(git rev-list "refs/remotes/origin/$base..$head") || stay "$head could not be read"
foreign=$(printf '%s\n' "$ahead" | grep -vxF "$own")
[ -z "$foreign" ] || stay "not commits of this pass:" $foreign
tries=0
while
  said=$(lock acquire "push:$base" "$run" upkeep)
  got=$?
  [ "$got" -eq 10 ] && [ "$tries" -lt 27 ]
do
  tries=$((tries + 1))
  sleep 20
done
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

- **Exit 10** → a review's gate is running on the branch. Call it again: its place in the line is kept, no new gate starts meanwhile, and after one `work.lock.staleAfter` the push goes ahead and the output names the gates it overtook, for the report.
- **Exit 1** → the commits stay on the local branch. Report the reason and the commits; pushing them is the user's. **Nothing is rebased, merged or forced to get them out.**
- **A commit the pass did not make stays the user's to publish**, an earlier run's unpushed upkeep and a `local` tracker's store commits included. One before the newest upkeep commit keeps the whole push local; the report names it too.
- **A run that ends while waiting gives its place back**: `sh "$skill/templates/worklock.sh" release "push:$base" "$run"`.

## Protected delivery

Follow the [bounded dev procedure](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#bounded-delivery-through-dev) with a verified destination and task grant. Recheck before each submission and on resume. Reconcile outstanding attempts after a stop. Report merge commits, queued entries and blockers separately. Closure needs separate authority.

### Bounded task decision

Pass the fresh [snapshot](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#offline-decision-snapshot) on stdin and set `loop=$skill/templates/work-loop.sh`. This decision runs offline. Follow protected submission and reconciliation for writes.

```sh
# bounded-landing:begin
proof=$(sh "$loop" landing proof) || exit $?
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
# bounded-landing:end
```

## Closing accepted issues

Off by default. After the loops settle, consider this run's confirmed acceptances.

**1. Read approval** at the fetched `pr.base` tip (`$governing`). On a native tracker retain `destination` from `--forge --remote origin --provider "$tracker" ${forge_target:+--target "$forge_target"}` and keep the operator’s selection for both rechecks. Compare the committed tracker, base and profile before using that approval.

```sh
# close-approval:begin
# Prints `true` or `false`. $skill is the skill directory, $resolved the config.
close_approval() {
  resolver=$skill/templates/resolve-config.sh
  committed=$(sh "$resolver" --revision "${governing:?}" --committed-only --with-provenance 2>/dev/null) &&
    [ -n "$committed" ] && ours=$(sh "$resolver" --explain 2>/dev/null) &&
    printf '%s\n%s\n%s\n' "$committed" "$ours" "$resolved" | jq -es '
      def closes: .superviseRepo | type == "object" and .closeAccepted == true;
      def target: (.work.tracker? // .issue.tracker?) as $on | [$on, .pr.base?,
        (select($on == "linear") | .work.linear.workspace? // .issue.linear.workspace?),
        .work.linear.team? // .issue.linear.team?, .work.labels.repo?, .work.linear.states.done?];
      .[0] as $at | .[1] as $now | .[2] as $run
      | $at.config | $at.profile == $now.profile and closes and ($run | closes) and target == ($run | target)' >/dev/null 2>&1 || return 1
  on=$(printf '%s\n' "$resolved" | jq -r '.work.tracker? // .issue.tracker? // empty')
  case $on in github|gitlab)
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

**2. The work is on the base.** Fetch, then one of two shows it, with `$head` the full SHA the verdict accepted:

- `git merge-base --is-ancestor "$head" "origin/$base"` exits 0, or
- the issue's bound pull request is **merged**, into `pr.base`, with `$head` as its head — a squash leaves no ancestor.

An open pull request, a base that cannot be read, and an unset `pr.base` all leave the issue open.

**3. Require an accepting verdict with no `high` findings.** Use the newest authorized verdict on the issue or bound PR. Binding, authority and the record's shape are **Binding the pushed artifact** in `implement-issue`'s REFERENCE, and **Author authority** and **The findings record** in `review-issue`'s. Count hints by severity too.

````sh
# close-verdict:begin
# $body is the accepting verdict, $head the full SHA it accepted. Prints `close`, or `open: ` and
# why. The findings record is read from its one place, directly under the opening line, so a
# record quoted further down never stands in for it.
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

**4. Re-read, then close.** Require open, `accepted`, matching artifact and authorized landing. Run `gh issue close --repo "$qualified" "$n"` or `glab issue close --repo "$webUrl" "$iid"` on the resolved host, or Linear's `save_issue` with the mapped done state. Report a missing mapping. Local acceptance is terminal. Preserve labels and comments. Read closure back with `gh issue view --repo "$qualified" "$n" --json state` or `glab issue view --repo "$webUrl" "$iid" --output json`. Report failures and stop on tracker outage.

## Progress updates

Before launch or wait, report changed evidence, blockers, decisions, impact and next action by issue, with PR, revision or proposal. Deduplicate proven repeats across observers and rounds, including out-of-order signals. Report uncertainty, conflicts, stalls and resolutions. Refresh tracker and locks on restart or status. Preserve progress memory on status.

## The report

Lead with **TL;DR** totals. Give each qualified issue one station, outcome, reason and proof pointer. Treat obsolete reports as context and unsupported outcomes as unknown. Queues reconcile indeterminate workers. Use read-only tracker and Git evidence. Keep launch, exit, verification, outcome, tracker, decision, unit result, ownership and recovery records.

- **Finished** — this run’s acceptances still matching tracker state and full head on the bound PR, latest issue commit or authorized base merge. Give closure status and any reason for staying open. Report upkeep and publication separately.
- **Other confirmed outcomes** — handoffs, returns and other proven transitions. Handoff CI stays unknown without exact-head queue evidence.
- **Awaiting checks** — pending checks for the current head.
- **Skipped or held** — skips, holds, withholds and deferrals with reasons.
- **Unresolved** — stale, failed or indeterminate results with the evidence gap and any known worker terminal.
- **Needs you** — blockers, escalations, decisions, briefs and full proposals. Include held merges and majors, local upkeep commits and orphaned lock removal commands. For unchanged older proposals give the date and `refine-issue` route.
- **Not run** — omitted parts and reasons. Previews and unavailable queues yield zero completions.

Use tracker transitions and exact revisions for approval-to-confirmed-endpoint timing, including review and merge waits, pending waits and interventions.
