# supervise-repo — Reference

Mechanics for the [SKILL.md](SKILL.md) workflow.

## Config

`superviseRepo` in the repo-root `.tituskirch-skills.json`, plus keys the called skills own and this one only reads. **Resolve it before reading it** — [Reading the config](#reading-the-config) is the single statement of how.

| Key                                       | Effect here                                                                                                                 |
| :---------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------- |
| `superviseRepo`                           | `false` disables the skill for the repo; absent is not disabled                                                             |
| `superviseRepo.review`                    | `false` → `review-issue-queue` is not run; default `true`                                                                   |
| `superviseRepo.implement`                 | `false` → `implement-issue-queue` is not run; default `true`                                                                |
| `superviseRepo.refine`                    | `false` → `refine-issue-queue` is not run; default `true`                                                                   |
| `superviseRepo.maintain`                  | `false` → no upkeep; default `true`                                                                                         |
| `superviseRepo.closeAccepted`             | `true`, **committed** → [accepted issues are closed](#closing-accepted-issues); default `false`                             |
| `work`                                    | `false` → the three loops are off; the upkeep is not                                                                        |
| `work.labels.awaitingApproval`            | default `ai: awaiting approval`; `false`, missing on the tracker, or unset on `local` → refinement is skipped with one line |
| `maintainRepo.schedule`                   | unset, empty or `false` → upkeep is skipped with one line; so is `maintainRepo: false`                                      |
| `work.branch`, `pr.base`                  | the upkeep commits are pushed only where `work.branch` is `branch:<pr.base>` ([the push](#pushing-the-upkeep-commits))      |
| `work.lock.staleAfter`                    | how long a silent worker, and a lock nobody re-stamps, still count as live                                                  |
| `work.loop.maxWait`                       | the longest single wait for a loop another session holds, in seconds; default 600                                           |
| `work.tracker`, `work.linear.states.done` | how an issue is closed; the tracker falls back to `issue.tracker`                                                           |
| `attended` (root)                         | `false` → the upkeep asks nothing and keeps `maintain-repo`'s unattended limits; otherwise it confirms as it always does    |
| `language` (root)                         | the language of the report; a reply follows the conversation                                                                |

<skills-config>

### Reading the config

The consuming repo may commit `.tituskirch-skills.json` at its root. With no file, use detection and defaults. An explicitly named profile must exist. [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) defines the keys and defaults.

Read through [`templates/resolve-config.sh`](templates/resolve-config.sh). It checks its bundled interface, applies the profile and resolves the config layers.

Before config or writes, run `sh "$skill/templates/check-dependencies.sh" "$skill"` with any other active client skill roots as repeatable `--scope <root>` arguments. Stop on failure. Keep the output in memory and use its provider paths. Repeat with `--recheck "$bindings"` before a dependent action. For an enabled optional call add `--optional <name-or-config-key>` and, for an explicit setting, `--candidate "$value"`. Unavailable optional branches take the stated fallback. Disabled branches need no check.

```sh
# Use the directory the skill was loaded from.
skill=/absolute/path/to/this/skill

# The whole config as JSON, the `$resolved` other recipes read. Empty: no config file.
resolved=$(sh "$skill/templates/resolve-config.sh") || exit
[ -n "$resolved" ] || resolved='{}'

# One key with its documented default, and whether a human is there: true or false.
value=$(sh "$skill/templates/resolve-config.sh" --get section.key --default 'the default') || exit
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
```

- **A non-zero exit stops the run.** Report the script's message: what is wrong and what fixes it. Carrying on with `{}` would pass the defaults off as the repo's settings.
- **`--get` tells "off" from "absent".** It prints `false` for a key set to `false`, and the default only for an absent or `null` one; where a skill gives `null` a meaning of its own, use the recipe it brings. An array prints one entry per line.
- **Resolve into a variable, then use it.** Never let a substitution reach a command flag directly: some tools ignore an empty value instead of matching nothing.
- **Name the private layers a plan relies on.** `--explain` prints which layer and profile set each key, and in `selectedBy` what selected the profile, never a value. Where a value or the profile a plan acts on came from the `global` or `local` file, the plan says so. Never dump the private files.
- **Snippets are POSIX `sh`**: no `[[ ]]`, no arrays, no `<<<`, nothing that differs between GNU and BSD coreutils.

### Attended or not

**`attended: false` says nobody is at the terminal.** It changes what a skill does where it would **stop for an answer**, and it holds back **every action that leaves the machine**, whether or not its step asked. Nothing else changes, and an attended run changes nothing at all. A profile sets it, never the base config, which local sessions read too: `{ "profiles": { "unattended": { "attended": false } } }`, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`.

Wherever a skill acts "only after confirmation", unattended that means:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | holds none, **whatever `grillWith` says**; it reports the open questions instead                       |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included.

**Unattended, an action that leaves the machine** needs a **standing approval** covering that action, its target and its scope; `attended: false` is none. The `approved` lifecycle label covers the implement loop's documented push, pull request and hand-off for that issue. A committed config key naming an action and its destination — `mergeDeps.merge`, a configured follow-up collection — covers exactly those. A merge into the default branch and a release are **never** covered, even where a config key would make them without asking, so read the target an action actually has — a request's own base, not the expected one — before taking it.

**Without one, the action is skipped, and nothing is queued or written to an inbox.** The report names the target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state.

</skills-config>

## Rounds

One **round** runs the loops that take part, in the order review, implement, refine. Each drain ends by naming its queue's state, and that state decides what follows:

| The drain reports                        | Then                                                                                                                                                                                                                                                      |
| :--------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `work remaining`                         | The loop has more it can reach: it runs again in the next round.                                                                                                                                                                                          |
| `backpressure`                           | Its input comes from the counterpart — implement for review, review for implement. This run drives that loop → no wait, the next round runs it. Another session holds it → [wait](#a-loop-another-session-holds). Neither → nothing here feeds it: quiet. |
| `quiescent`                              | Quiet.                                                                                                                                                                                                                                                    |
| nothing, a preview or a refusal to start | The loop does not take part any more; the report carries its reason.                                                                                                                                                                                      |

**Another round needs a reason and progress.** The reason is a row above that says so, or an issue this round moved into another loop's input — an implementation handed to review, a review handed back. Progress is at least one issue that the round moved to another state, or that reached a worker of that loop for the first time in this run. **A round without progress ends the loops**, whatever the states say.

**Refinement runs in the first round, and again only while it reports `work remaining` itself.** Neither other loop feeds it.

Keep worker visits, issue observations and upkeep commits in memory. Report totals never drive rounds.

### A loop another session holds

A queue that finds its drain lock held returns at once — and so does a sequential implement drain that finds the **tree** lock held. Run the other loops of the round first. Then, while that lock is the only thing left to go on with, wait for it — one blocking call per turn, `$maxWait` from `work.loop.maxWait`:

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

**A failure stops only what it affects.**

| What happened                                                                                                        | What stops                                                                                                                                                               |
| :------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A worker ended without a clear result, waits for an approval, or has been silent for `work.lock.staleAfter`          | Nothing but its issue. The queue treats it as indeterminate and leaves the issue to its reconcile; the issue is not started again on the missing reply. The run goes on. |
| A loop cannot start: its skill or its worker's is not installed, its launcher or worker is not available             | That loop. The others run.                                                                                                                                               |
| A pass of the upkeep stopped on a red gate, a declined commit or an unfinished step                                  | The upkeep. What it committed before that is [pushed](#pushing-the-upkeep-commits) where the rules allow it.                                                             |
| **The gate cannot run** — a loop or the upkeep ended `gate unavailable`                                              | **The whole run.** No further loop, no upkeep, no push, no closing; then the report.                                                                                     |
| **The tracker or git is broken** — a drain stopped on a hard error, a config that does not resolve, a failing remote | **The whole run**, the same way. A push the remote **refuses** is not this: those commits stay local and the run ends as it would have.                                  |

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

## Closing accepted issues

Off by default. After the loops are quiet, consider only this run's confirmed acceptances.

**1. The approval is the committed switch**, not the file on disk: the config as committed at `HEAD`, under the profile this run selected, for the same tracker, host and base, on Linear the same workspace. An uncommitted edit can take it away and never give it.

```sh
# close-approval:begin
# Prints `true` or `false`. $skill is this skill's directory, $resolved the resolved config.
close_approval() {
  tmp=$(mktemp) || return 1
  top=$(git rev-parse --show-toplevel)
  # A default profile the committed file lacks falls back to its base, so a selection that
  # differs would hold one profile's switch against another's target.
  git show HEAD:.tituskirch-skills.json > "$tmp" 2>/dev/null &&
    committed=$(sh "$skill/templates/resolve-config.sh" --repo "$top" "$tmp" 2>/dev/null) &&
    theirs=$(sh "$skill/templates/resolve-config.sh" --explain --repo "$top" "$tmp" 2>/dev/null | jq -c .profile) &&
    ours=$(sh "$skill/templates/resolve-config.sh" --explain 2>/dev/null | jq -c .profile) &&
    [ "$theirs" = "$ours" ] &&
    printf '%s' "$committed" | jq -e --argjson run "$resolved" '
      def closes: .superviseRepo | type == "object" and .closeAccepted == true;
      def target: (.work.tracker? // .issue.tracker?) as $on | [$on, .forgeHost?, .pr.base?,
        (select($on == "linear") | .work.linear.workspace? // .issue.linear.workspace?),
        .work.linear.team? // .issue.linear.team?, .work.labels.repo?, .work.linear.states.done?];
      closes and ($run | closes) and target == ($run | target)' >/dev/null 2>&1
  got=$?
  rm -f "$tmp"
  return "$got"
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

**An authorized merge reconciled as accepted supplies the acceptance evidence.** Apply steps 1, 2 and 4.

**4. Re-read, then close.** Immediately before closing, confirm the issue is open and `accepted`, and the current bound PR head or latest issue commit still matches this run's acceptance. For a reconciled acceptance, confirm the authorized merge of that head into the configured base. An unreadable or different revision leaves the issue open with the reason. Close, read back and preserve labels and comments.

| Tracker  | Close                                                                                                                                                                               |
| :------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `github` | `gh issue close <n>`, against the host **The forge and its host** in `review-issue`'s REFERENCE resolves                                                                            |
| `gitlab` | `glab issue close <n>`, against the same resolved host                                                                                                                              |
| `linear` | `save_issue` with the issue's id and the state `work.linear.states.done` names. Not mapped → the issue stays where it is and the report says so once; a state name is never guessed |
| `local`  | There is no close: `state: 'accepted'` is already terminal. The report says once that the switch does nothing here                                                                  |

A close that fails leaves that issue open and is reported; only a tracker that is down stops the run.

## The report

Use the drains' existing per-issue reports. Implementation reports handoffs, returns and reconciliation. Review reports verdicts and reconciliation, including authorized merges. Refinement reports recorded briefs separately from pending proposals. Unit result v2 is the unit-to-queue handoff. Drain reports may omit revision or CI evidence.

Keep one entry per tracker-qualified issue. Show the station, supported outcome and reason, with the PR, head, brief revision or proposal hash where supplied. Resolve repeats by the latest supported tracker and artifact state, regardless of report order. Duplicate observations count once. Obsolete observations provide context only. If evidence conflicts or is missing, mark the affected result unknown. Let the queue reconcile indeterminate workers. The supervisor uses read-only tracker and Git evidence and runs no verification for reporting or closing.

Lead with **TL;DR** counts of unique issues by outcome and the total. Show these groups with their evidence.

- **Finished** — only this run's confirmed acceptances still supported by the current tracker state and matching issue revision. Confirm the full head against the bound PR or latest issue commit, or the authorized merge into the configured base. Keep the close status and any reason the issue stayed open. Report upkeep outcomes and commit publication separately.
- **Other confirmed outcomes** — handoffs, returns and other supported transitions. An `awaitingReview` handoff leaves CI unknown unless the queue supplied check evidence for that head.
- **Awaiting checks** — explicit pending checks for the current revision, with the check and head where available.
- **Skipped or held** — skips, holds, withholds and deferrals with reasons.
- **Unresolved** — stale, failed or indeterminate results, with the gap, mismatch or worker terminal where known.
- **Needs you** — blocked and escalated reasons, decision questions, briefs to approve and pending proposals in full. Include held merges and majors, local upkeep commits and orphaned locks with removal commands. For an unchanged proposal from an earlier run, give its date and the direct `refine-issue` route to print it again. Keep each issue in one outcome count.
- **Not run** — one line per omitted part with its reason. Previews and unavailable optional queues contribute zero completions.
