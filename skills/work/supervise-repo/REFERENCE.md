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

Resolve and recheck **Optional** `tituskirch-skills-setup` through the registry. Run its freshness check with the loaded supervisor and known worker `SKILL.md` paths as `--loaded` arguments. Reuse each notice across rounds and workers on the same copy and revision. Missing evidence or tooling is unknown. Continue valid runs.

## Rounds

**Reconcile before dispatch.** On startup, restart, worker events or bounded waits, `task continue` the original ID. Read queue and issue locks, starts, tracker states, decisions and exact PR heads. Match signals to the issue, run and revision. Refresh stale, repeated or lost signals without a new charge. Keep uncertain starts reserved. Defer affected work if evidence is incomplete.

**Apply live eligibility.** Recheck holds, filters, decisions and actual dependencies with the queue recipes. A tracking-only parent gets no implementation. Approved children can start independently of the parent. Outstanding prerequisites require confirmed landing or verified native stack eligibility. Skip refinement awaiting a write or answer until the title or body changes. A confirmed PR handoff can feed review immediately. A changes-requested verdict feeds ordinary rework and fresh independent review within the same limits. Acceptance ends review. With explicit merge-through-dev authority, forward the accepted revision to the authorized protected landing workflow as it becomes eligible. Keep review and merge waits distinct and stop at earlier endpoints when requested.

**Grant starts in priority order.** With `work.parallel: true`, coordinate one owner per queue. Use Herdr if configured and grants and individual completions are supported. Queues keep eligibility, caps, claims, trees, gates and worker selection. Reserve shared places before grants, including survivors and check waits. Use one task admission per pass and relay handoffs promptly.

Follow **Rolling admission** in implement's REFERENCE. Use qualified refs, one row per active issue, and `stage` on candidates. Use `slots: 2` for consensus. Recover grant weight and worker IDs through restart and cleanup. Suspend grants on uncertain occupancy. Filter authorized work, set `scope: null` and set `cap` to counted attempts plus one only if another start is allowed. Pass the shared ceiling, queue waits and stop reason.

```sh
# coordinate-next:begin
ordered=$(printf '%s\n' "$admission" | jq -ce '
  .candidates |= [. as $ready | ("review", "implement", "refine") as $stage
    | $ready[] | select(.stage == $stage)]') || exit
printf '%s\n' "$ordered" | sh "$skill/templates/work-loop.sh" admit
# coordinate-next:end
```

**Serial mode.** With parallel off, one slot or no safe overlap, run drains in review, implement, refine order. Defer a consensus pass if two slots cannot fit. Another round needs reachable work and progress (a changed state or first visit at its station). Refine in the first round and while it reports `work remaining`.

**Refill or stop.** A completion or handoff prompts fresh selection. Wait for a worker or bounded capacity wake when no grant fits. `work remaining` permits another drain with the same task. Follow `backpressure` to its counterpart, or treat it as quiet when nobody feeds it. `quiescent`, preview and refusal yield no starts. `exhausted` ends that stage, or all stages for a shared ceiling. End when no eligible dispatch or active work remains. Report each wait and what releases it. On a user stop or whole-run failure, stop grants, propagate the stop to active queues and reconcile in-flight actions before reporting. Preserve uncertain ownership and evidence for restart. Keep closing and upkeep behind the queue phase and skip them on a whole-run stop.

### Pending decisions

Before asking an attended named decision, identify work that needs the answer and independent work that can advance, including live workers due to hand off. With independent work ready, request the question asynchronously or post numbered options as a progress message. Park only work that needs the answer and continue scheduling independent work in the existing drain order.

Use the existing handoff to carry the decision record, including the ID, options, recommendation and prerequisites, plus affected items and revisions. On reply or restart, recover the original handoff and let the owning decision workflow revalidate and confirm before resuming the affected work. If the answer is missing, deferred or stale, report the ID and reason at quiet. Unattended runs report the unresolved ID without asking.

### A loop another session holds

A held drain lock, or held tree lock in sequential implementation, returns control at once. Run other loops first. Wait only when that lock is all that remains, one blocking call per turn using `work.loop.maxWait`:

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
- **Orphaned** → nobody re-stamped it for `work.lock.staleAfter`. The loop is left out of this run, and the report carries the lock's path, owner, age and the removal command the script printed. Removing it is a person's call.

### The upkeep holds the tree lock

`maintain-repo` takes no lock. Take one run id, `run=$(sh "$skill/templates/worklock.sh" id)`. Before calling it, run `sh "$skill/templates/worklock.sh" acquire tree "$run" upkeep` in the checkout it edits:

- **`0`** → pass the lock's run id. `heartbeat tree "$run" upkeep` before every step. Stop on `12`.
- **`10`** → wait as above, then acquire again. **`11`** → no upkeep in this run; report the lock.
- **Release after the pass**, before any push.

## What a failure stops

- An unclear result, approval wait or silence past `work.lock.staleAfter` stops the issue. The queue reconciles the indeterminate attempt before any restart.
- A missing skill, launcher or worker stops its loop. A red upkeep gate, declined commit or unfinished step stops upkeep. Publish earlier upkeep commits only under [the push rules](#pushing-the-upkeep-commits).
- `gate unavailable`, broken config or a hard tracker, Git or remote failure stops the whole run, including further launches, closing, upkeep and pushes. An ordinary push refusal leaves its commits local and follows the normal exit.

## Pushing the upkeep commits

`maintain-repo` commits and never pushes; the push is this skill's. Its approval, attended or not, is what the repo committed — `work.branch: branch:<pr.base>` sends agents' commits straight to that branch, `maintainRepo.schedule` runs the upkeep — and the request that started this run.

**Only after a green gate.** `maintain-repo` commits a step only once its gate was green on exactly that tree, so the push ends at **the newest commit of the pass** — also where a later step stopped on red. A pass that stopped **because of a commit** — one that took part of the changes, or one the pass did not make — leaves a tree no gate has seen: push nothing and report it.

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

Use the [bounded dev procedure](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#bounded-delivery-through-dev) with the verified destination and task grant. Revalidate it before each submission and on resume. Reconcile outstanding attempts even after a stop. Report merge commits, queued entries and blockers separately. The grant conveys no tracker closure authority.

### Bounded task decision

Run this recipe with the fresh [snapshot](https://github.com/TitusKirch/skills/blob/main/docs/2.ai-work-loop/5.review-issue.md#offline-decision-snapshot) on stdin and `loop=$skill/templates/work-loop.sh`. It evaluates evidence without contacting the forge. Use the existing protected submission and reconciliation procedures for any action.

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

**3. The accepting verdict records no finding of severity `high`.** It is the newest verdict on the issue or on its bound pull request by an author with authority. Binding, authority and the record's shape are **Binding the pushed artifact** in `implement-issue`'s REFERENCE, and **Author authority** and **The findings record** in `review-issue`'s. A hint counts like a blocker here: severity is the impact, not whether it blocked.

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

An authorized merge reconciled as accepted supplies ordinary acceptance evidence. For native layers, run `stack-check landing` with the verdict's binding via the checked **Optional** `implement-issue` provider's work-loop script. Recheck in step 4. Keep issues open and report unavailable providers or failed proofs.

**4. Re-read, then close.** Require open, `accepted`, matching artifact and authorized landing. Run `gh issue close --repo "$qualified" "$n"` or `glab issue close --repo "$webUrl" "$iid"` on the resolved host, or Linear's `save_issue` with the mapped done state. Report a missing mapping. Local acceptance is terminal. Preserve labels and comments. Read closure back with `gh issue view --repo "$qualified" "$n" --json state` or `glab issue view --repo "$webUrl" "$iid" --output json`. Report failures and stop on tracker outage.

## Progress updates

Before each launch or wait, report changed queue/worker evidence, blockers, decisions, impact and next action by issue. Include the relevant PR, revision or proposal. Deduplicate proven repeats across observers and rounds, even out of order. Report uncertainty, conflicts, stalls and resolutions. On restart or status request read tracker and locks afresh; status leaves progress memory intact.

## The report

Lead with **TL;DR** totals by outcome. Keep one entry per tracker-qualified issue with station, outcome, reason and proof pointer. Use obsolete reports as context and mark unsupported outcomes unknown. Queues reconcile indeterminate workers. Use read-only tracker and Git evidence for reports and closing. Keep launch and exit identification and full verification, outcome, tracker, decision, unit result, ownership and recovery records.

- **Finished** — acceptances from this run still matching tracker state and revision. Confirm the full head against the bound PR, latest issue commit or authorized merge into base. Give close status and any reason for staying open. Report upkeep and its publication separately.
- **Other confirmed outcomes** — handoffs, returns and other supported transitions. An `awaitingReview` handoff leaves CI unknown unless the queue supplied check evidence for that head.
- **Awaiting checks** — explicit pending checks for the current revision, with the check and head where available.
- **Skipped or held** — skips, holds, withholds and deferrals with reasons.
- **Unresolved** — stale, failed or indeterminate results, with the gap, mismatch or worker terminal where known.
- **Needs you** — blocker and escalation reasons, decisions, briefs to approve and full pending proposals. Include held merges and majors, local upkeep commits and orphaned lock removal commands. For unchanged older proposals give the date and direct `refine-issue` route to print them again. Count each issue in one outcome.
- **Not run** — one line per omitted part with its reason. Previews and unavailable optional queues contribute zero completions.

Report elapsed time from approval to the confirmed requested endpoint where timestamps exist, with review and merge waits, outstanding waits and operator interventions. Use tracker transitions and exact revision evidence for completion.
