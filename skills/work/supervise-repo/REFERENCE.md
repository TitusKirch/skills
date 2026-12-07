# supervise-repo — Reference

Mechanics for the [SKILL.md](SKILL.md) workflow: when another round runs, what a failure stops, the push of the upkeep commits, and the closing of accepted issues.

## Config

`superviseRepo` in the repo-root `.tituskirch-skills.json`, plus keys the called skills own and this one only reads. **Resolve it before reading it** — [Reading the config](#reading-the-config) is the single statement of how, including what happens when `jq` is absent.

| Key                                       | Effect here                                                                                                              |
| :---------------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| `superviseRepo`                           | `false` disables the skill for the repo; absent is not disabled                                                          |
| `superviseRepo.review`                    | `false` → `review-issue-queue` is not run; default `true`                                                                |
| `superviseRepo.implement`                 | `false` → `implement-issue-queue` is not run; default `true`                                                             |
| `superviseRepo.refine`                    | `false` → `refine-issue-queue` is not run; default `true`                                                                |
| `superviseRepo.maintain`                  | `false` → no upkeep; default `true`                                                                                      |
| `superviseRepo.closeAccepted`             | `true`, **committed** → [accepted issues are closed](#closing-accepted-issues); default `false`                          |
| `work`                                    | `false` → the three loops are off; the upkeep is not                                                                     |
| `work.labels.awaitingApproval`            | unset or `false` → refinement is skipped with one line                                                                   |
| `maintainRepo.schedule`                   | unset, empty or `false` → upkeep is skipped with one line; so is `maintainRepo: false`                                   |
| `work.branch`, `pr.base`                  | the upkeep commits are pushed only where `work.branch` is `branch:<pr.base>` ([the push](#pushing-the-upkeep-commits))   |
| `work.lock.staleAfter`                    | how long a silent worker, and a lock nobody re-stamps, still count as live                                               |
| `work.loop.maxWait`                       | the longest single wait for a loop another session holds, in seconds; default 600                                        |
| `work.tracker`, `work.linear.states.done` | how an issue is closed; the tracker falls back to `issue.tracker`                                                        |
| `attended` (root)                         | `false` → the upkeep asks nothing and keeps `maintain-repo`'s unattended limits; otherwise it confirms as it always does |
| `language` (root)                         | the language of the report; a reply follows the conversation                                                             |

```json
{
  "superviseRepo": {
    "refine": true,
    "implement": true,
    "review": true,
    "maintain": true,
    "closeAccepted": false
  }
}
```

That is every key at its default, so a repo writes only what differs.

<skills-config>

### Reading the config

The config is `.tituskirch-skills.json` at the **consuming repo's** root — committed, optional, and shared by every TitusKirch skill. Absent means detection and built-in defaults, never an error. Its keys, types and defaults are defined by [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json).

**Two private layers sit around it**, both optional and never committed: the user's **global** file, `$XDG_CONFIG_HOME/tituskirch-skills/config.json` (else `~/.config/tituskirch-skills/config.json`), for personal defaults in every repo, and the clone's **repo-local** `.tituskirch-skills.local.json` beside the committed file, for one machine's overrides of this repo. Later layers win — global, then committed, then repo-local — by the merge rule below. A private layer may set **only** the keys the schema marks `x-privateLayer`, the personal and machine settings, and nothing beneath one; any other key is refused with its path and layer, and a private value never replaces a non-object the committed config holds above it, so a committed `"work": false` stays off. Trust, the verification command, lifecycle labels and merge authority stay governed by the committed file. The repo-local file is **clone-wide**: a linked worktree reads the main worktree's local file and its own committed config, and a tracked local file is refused.

**Resolve it before reading it.** A repo may define `profiles` — named overlays for an execution context, so a remote runner can open pull requests where a local session commits directly. [`templates/resolve-config.sh`](templates/resolve-config.sh) prints the resolved config, and every skill ships the same copy, so they all see the same values:

```sh
# Fill in this skill's own directory — the path this file was loaded from, not the
# repo being worked on. It is a blank to fill, not a variable that is already set.
skill=/absolute/path/to/this/skill

resolved=$(sh "$skill/templates/resolve-config.sh"); status=$?
case $status in
0)  [ -n "$resolved" ] || resolved='{}' ;;   # ran fine; empty means the repo has no config
10) resolved= ;;                           # no jq — read the file yourself, see below
*)  echo "resolve-config failed ($status)" >&2; exit 1 ;;   # 11: unknown profile named · 12: not one JSON object · 13: private layer refused · 14: renamed key
esac
```

**A failure here is never silent.** Any exit other than `0` or `10` means the resolver could not be found, could not run, was told to select a profile the config does not define, found a config file that is not exactly one JSON object — an empty file, two documents and an array all exit `12`, because a file that is there and unreadable is a broken config and never "no config" — refused a private layer with exit `13`, naming the file and each key it may not set, or found a renamed `work.labels` key — `ready`, `working`, `reviewRequested`, `needsHuman` or `done`, in the base or in any profile — and exits `14`, naming the key it is now (`approved`, `implementing`, `awaitingReview`, `escalated`, `accepted`). The same exit `14` stops a skill keyed under its old name — an entry under `agents` or `maintainRepo.schedule` keyed `work-implement`, `work-implement-queue`, `work-review`, `work-review-queue`, `vhs-demo` or `tituskirch-skills-config`, in the base or in any profile — reported as an unknown skill and naming the skill's new name, never read as the new one. The only wrong response is to carry on with `{}` — that reports the repo's defaults as if they were its settings. Stop and say what failed.

The profile comes from `TITUSKIRCH_SKILLS_PROFILE`, falling back to `ci` when `CI` holds a truthy value, then to the repo-local file's `defaultProfile`, then to the global file's, and to no profile otherwise. An unset name, or a detected `ci` the config does not define, yields the base config unchanged; so does a private `defaultProfile` naming no defined profile, with a notice. A `TITUSKIRCH_SKILLS_PROFILE` naming no defined profile exits `11` — a renamed profile stops the run rather than silently dropping its overlay. Any layer may define profiles: definitions merge by name in layer order, a private layer's fragment may set only what the layer itself may, and the selected profile is applied once, last.

**The merge is a rule, not just a command.** Objects merge recursively at any depth, arrays and scalars are replaced rather than concatenated, an explicit `null` sets null rather than deleting a key, and `profiles` is dropped from the result, as is `defaultProfile`. Any path that resolves the config by other means owes the same semantics.

**Name the private layers a plan relies on.** Where a value the plan acts on came from the global or repo-local file, the plan says which — `sh "$skill/templates/resolve-config.sh" --explain` prints, per leaf key, the layer and profile that set it, never a value, and `selectedBy` names what selected the profile — `env`, `ci`, or the `local` or `global` file's default. A profile a private default selected is a private layer the plan relies on, even where every value it sets is committed. Name only what the plan relies on; never dump the private files.

**A committed revision read from a copy keeps the clone.** Where a recipe resolves a committed file written to a temporary path, it passes `--repo <checkout>` before the path, so the clone's private layers, and the profile they select, apply to the copy as they do to the working tree.

**`jq` may not be installed.** It ships preinstalled on none of Windows, macOS or Linux, and `gh`'s built-in `--jq` is no substitute — that filters API responses, it cannot read a local file. `resolve-config.sh` exits `10` in that case. Do **not** fall through to defaults: `Read` each layer that exists, refuse a private layer setting an unmarked key, stop on a renamed `work.labels` key or a skill keyed under its old name as exit `14` would, apply the merge rule above, and carry on with the repo's real values. Nothing else is needed — no Node, no Python.

**Guard every read, resolve into a variable, then use it.** Never let a substitution reach a command flag directly — `jq -r` prints the literal string `null` for a missing key, and an empty value is silently ignored by some tools rather than matching nothing:

```sh
value=$(printf '%s' "$resolved" | jq -er '.section.key // empty' 2>/dev/null) || value=
[ -n "$value" ] || value=<documented default>
```

**Tell "off" apart from "absent".** `// empty` collapses `false` and a missing key into the same empty string, which turns a deliberately disabled mechanic into its default. Where a key may be `false`, resolve it as `select(. != null) | tostring` and test for the string afterwards.

**Snippets are POSIX `sh`.** No `[[ ]]`, no arrays, no `<<<`, and nothing that differs between GNU and BSD coreutils — the shell is whatever the user runs.

### Attended or not

**The root `attended` key says whether a human is at the terminal**, and it changes one thing: what a skill does at a step where it would otherwise **stop for an answer**. A step that never asked behaves exactly as before — **except an action that leaves the machine**, which the standing-approval rule below governs whether or not its step asked. An attended run — `true`, or the key absent — changes nothing at all. Only an explicit `false` is unattended:

```sh
# Without jq the resolver exited 10 and nothing here can read $resolved: set manual to the
# `attended` your own read of the file found — `true` or `false`, the selected profile's
# overlay applied by the merge rule above, `true` where neither sets it. A blank to fill.
manual=
if command -v jq >/dev/null 2>&1; then
  attended=true; [ "$(printf '%s' "$resolved" | jq -r '.attended == false' 2>/dev/null)" = true ] && attended=false
else
  case $manual in
  true | false) attended=$manual ;;
  *) echo "attended: no jq, and manual holds no value read from the file" >&2; exit 1 ;;
  esac
fi
```

**Without `jq`, the file decides, never the default.** A blank left unfilled stops the run rather than reading as attended — attended is the one answer that leaves an unattended session waiting for input nobody gives.

**Select it through a profile, never the base config**, which local sessions read too. No profile is built in; this is the one to copy, launched as `TITUSKIRCH_SKILLS_PROFILE=unattended`:

```json
{ "profiles": { "unattended": { "attended": false } } }
```

Because the switch is config, every client reads the same answer — unlike a client's own frontmatter, which another client ignores. Unattended, each stop resolves one way:

| The step would …                              | Unattended, the skill                                                                                  |
| :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| hold an interview — a grilling pass, a dialog | holds none, **whatever `grillWith` says**; it reports the open questions instead                       |
| confirm a local write on the list below       | **announces** the plan, then proceeds                                                                  |
| confirm anything else, or an outward action   | **skips** that step unless a standing approval covers it, finishes what does not depend on it, reports |

**Announce and proceed — the whole list**, each only where the requested operation covers it: **scoped working-tree edits git can restore**, **dependency-file updates**, and **staging and committing the named changes once the plan was shown**. A preview-only or plan-only request still stops at the plan.

**Still a human's, never announced past:** ref deletion, destructive changes, history rewrites, foreign staged or shared work, an ambiguous scope, and **every tracker write** — an issue, a comment, a label, a state, a `local` tracker's issue file included although it is a file.

**An action that leaves the machine** runs unattended only under a **standing approval** covering that action, its target and its scope. The `approved` lifecycle label covers the implement loop's documented push, pull request and hand-off for that issue. A committed config key naming an action and its destination — `mergeDeps.merge`, a configured follow-up collection — covers exactly that action and destination. A merge into the default branch and a release are **never** covered — not even where a config key would make them without asking, so a run reads the target an action actually has (a request's own base, not the one it was expected to have) before taking it. `attended: false` grants no permission by itself.

**Without such an approval the action is skipped and reported — nothing is queued or written to an inbox.** The run finishes the work that does not depend on it, and its report names the action's target, the planned action and the approval it would need. An issue moves to `escalated` (`blocked` where that label is off) only where the skill's workflow already has authority to write that state. Wherever a skill says it acts "only after confirmation", this section is what that means unattended.

</skills-config>

## Rounds

One **round** runs the loops that take part, in the order review, implement, refine. Each drain ends by naming its queue's state, and that state decides what follows:

| The drain reports                        | Then                                                                                                                                                                                                                                                      |
| :--------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `work remaining`                         | The loop has more it can reach: it runs again in the next round.                                                                                                                                                                                          |
| `backpressure`                           | Its input comes from the counterpart — implement for review, review for implement. This run drives that loop → no wait, the next round runs it. Another session holds it → [wait](#a-loop-another-session-holds). Neither → nothing here feeds it: quiet. |
| `quiescent`                              | Quiet.                                                                                                                                                                                                                                                    |
| nothing, a preview or a refusal to start | The loop does not take part any more; the report carries its reason.                                                                                                                                                                                      |

**Another round needs a reason and progress.** The reason is a row above that says so, or an issue this round moved into another loop's input — an implementation handed to review, a review handed back. Progress is at least one issue that the round moved to another state, or that reached a worker of that loop for the first time in this run. **A round without progress ends the loops**, whatever the states say: a queue whose issues are all deferred, skipped or under somebody's lock reports the same thing every time.

**Refinement runs in the first round, and again only while it reports `work remaining` itself.** Neither other loop feeds it, so a further pass would hand the same issues to a worker again.

**The states are read, not stored.** What this run keeps in its head is which issues reached a worker, which were accepted and which commits the upkeep made, and it uses that for nothing but the rules on this page. After a restart the tracker and the locks are read again, and an issue accepted before the restart is an older accepted issue.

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
- **Still held** → its holder is re-stamping it, so it is alive: call again, however long that takes.
- **Orphaned** → nobody re-stamped it for `work.lock.staleAfter`. The loop is left out of this run, and the report carries the lock's path, owner, age and the removal command the script printed. Removing it is a person's call.

This is the only waiting between drains. The counterpart of a loop this run drives is never waited for: it is run.

## What a failure stops

**A failure stops only what it affects.**

| What happened                                                                                                        | What stops                                                                                                                                                               |
| :------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A worker ended without a clear result, waits for an approval, or has been silent for `work.lock.staleAfter`          | Nothing but its issue. The queue treats it as indeterminate and leaves the issue to its reconcile; the issue is not started again on the missing reply. The run goes on. |
| A loop cannot start: its skill or its worker's is not installed, its launcher or worker is not available             | That loop. The others run.                                                                                                                                               |
| A pass of the upkeep stopped on a red gate, a declined commit or an unfinished step                                  | The upkeep. What it committed before that is [pushed](#pushing-the-upkeep-commits) where the rules allow it.                                                             |
| **The gate cannot run** — a loop or the upkeep ended `gate unavailable`                                              | **The whole run.** Every later worker would meet the same machine. No further loop, no upkeep, no push, no closing; then the report.                                     |
| **The tracker or git is broken** — a drain stopped on a hard error, a config that does not resolve, a failing remote | **The whole run**, the same way. A push the remote **refuses** is not this: those commits stay local and the run ends as it would have.                                  |

## Pushing the upkeep commits

`maintain-repo` commits and never pushes; the push is this skill's. Its approval is what the repo committed — `work.branch: branch:<pr.base>` says that agents' commits go straight to that branch, `maintainRepo.schedule` that the upkeep runs — together with the request that started this run. It needs nothing else, attended or not.

**Only after a green gate.** `maintain-repo` commits a step only once its gate was green on exactly that tree, so the newest commit of the pass is a tree that passed — also where a later step then stopped on red, since that step's changes were never committed. A pass that stopped **because of a commit** — one that took part of the changes, or one the pass did not make — leaves a tree no gate has seen: push nothing and report it.

```sh
# upkeep-push:begin
# Run as ONE command, and again while it exits 10. $skill is this skill's directory, $run the run
# id (worklock.sh id, taken once), $branch work.branch, $base pr.base, $made the commits the pass
# made, one per line, $dir the store's repo-relative directory under tracker: local, else empty.
# 0 pushed, or nothing to push · 10 waiting behind a review's gate · 1 the commits stay local.
lock() { sh "$skill/templates/worklock.sh" "$@"; }
stay() {
  lock release "push:$base" "$run" >/dev/null 2>&1    # a place an earlier call kept
  echo "local: $1"
  exit 1
}
[ "$branch" = "branch:$base" ] || stay "work.branch is '$branch', not branch:$base"
git fetch -q origin "+refs/heads/$base:refs/remotes/origin/$base" || stay "origin/$base could not be fetched"
head=$(git rev-parse -q --verify "refs/heads/$base") || stay "there is no local $base"
ahead=$(git rev-list "refs/remotes/origin/$base..$head") || stay "the commits ahead of origin/$base could not be listed"
[ -n "$ahead" ] || { lock release "push:$base" "$run" >/dev/null 2>&1; echo "nothing to push"; exit 0; }
own=$(for c in $made; do git rev-parse -q --verify "$c^{commit}"; done)
dir=${dir#./}; dir=${dir%/}
for c in $ahead; do
  printf '%s\n' "$own" | grep -qxF "$c" && continue
  # A store commit touches the store and nothing outside it: the tracker's state, not work.
  if [ -n "$dir" ] &&
    ! git diff-tree --quiet --no-commit-id -r "$c" -- ":(top,literal)$dir/" >/dev/null &&
    git diff-tree --quiet --no-commit-id -r "$c" -- ":(top)" ":(top,exclude,literal)$dir/" >/dev/null; then
    continue
  fi
  stay "$c is ahead of origin/$base and not a commit of this pass"
done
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
# By SHA, so what is published is what was checked above, whatever the branch does meanwhile.
refusal=$(git push -q origin "$head:refs/heads/$base" 2>&1) || stay "the push was refused: $refusal"
lock release "push:$base" "$run" >/dev/null
echo "pushed $head"
# upkeep-push:end
```

- **Exit 10** → a review's gate is running on the branch. Call it again: its place in the line is kept, no new gate starts meanwhile, and after one `work.lock.staleAfter` the push goes ahead and the output names the gates it overtook, for the report.
- **Exit 1** → the commits stay on the local branch. Report the reason, the commits, and that pushing them is the user's. **Nothing is rebased, merged or forced to get them out**: a rebase would make a tree the gate never saw.
- **A commit the pass did not make stays the user's to publish**, an earlier run's unpushed upkeep included. A `local` tracker's store commits are the exception, as they are for an implementer's push.
- **A run that ends while waiting gives its place back**: `sh "$skill/templates/worklock.sh" release "push:$base" "$run"`.

## Closing accepted issues

Off by default. With closing approved, look at **the issues this run's review drains accepted**, after the loops are quiet, and close each one that passes all of it. An issue accepted before this run is not looked at.

**1. The approval is the committed switch**, not the file on disk: the config as committed at `HEAD`, under the profile this run selected, for the same tracker, host and base. An uncommitted edit can take it away and never give it.

```sh
# close-approval:begin
# Prints `true` only where the config committed at HEAD switches closing on, for the tracker and
# the base this run uses. $skill is this skill's directory, $resolved the resolved config.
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
      def target: [.work.tracker? // .issue.tracker?, .forgeHost?, .pr.base?,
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

**3. The accepting verdict records no finding of severity `high`.** It is the newest verdict on the issue or on its bound pull request by an author with authority. Binding, authority and the record's shape are **Binding the pushed artifact** in `implement-issue`'s REFERENCE, and **Author authority** and **The findings record** in `review-issue`'s — both installed, since this run's review drain needed them. A hint counts like a blocker here: severity is the impact, not whether it blocked.

````sh
# close-verdict:begin
# $body is the accepting verdict, $head the full SHA it accepted. Prints `close`, or `open: ` and
# why. The findings record is read from its one place, directly under the opening line, so a
# record quoted further down never stands in for it.
printf '%s' "$body" | jq -Rsr --arg head "$head" '
  def skip: until(length == 0 or .[0] != ""; .[1:]);
  def usable: type == "object" and .version == 1 and (.findings | type == "array" and all(.[];
    type == "object" and (.severity | IN("high", "medium", "low")) and (.id | type == "string")));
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

**An issue the review's reconcile accepted because a person merged its pull request has no accepting verdict.** The merge is the acceptance and records no finding, so only 1 and 2 decide.

**4. Re-read, then close.** The issue is still open and still in `accepted` → close it, and read back that it is closed. Nothing else on it changes: no label, no comment.

| Tracker  | Close                                                                                                                                                                               |
| :------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `github` | `gh issue close <n>`, against the host **The forge and its host** in `review-issue`'s REFERENCE resolves                                                                            |
| `gitlab` | `glab issue close <n>`, against the same resolved host                                                                                                                              |
| `linear` | `save_issue` with the issue's id and the state `work.linear.states.done` names. Not mapped → the issue stays where it is and the report says so once; a state name is never guessed |
| `local`  | There is no close: `state: 'accepted'` is already terminal. The report says once that the switch does nothing here                                                                  |

A close that fails leaves that issue open and is reported. It is not a reason to stop, unless the tracker itself is down.

## The report

```text
## TL;DR
Supervised dev: 3 rounds. 4 issues accepted, 2 of them closed; 1 blocked. Upkeep: 2 steps
changed something, 2 commits pushed. 5 things need you — first the two escalations below.

## Finished
## Needs you
## Left as it is
## Not run
```

- **Finished** — per issue the last state this run moved it to, with its pull request or commit; what was closed; per upkeep step its outcome and commits, pushed or not.
- **Needs you** — the point of the report, and complete: each `escalated` and `blocked` issue with its question; each brief awaiting approval with what its worker printed; **each pending proposal in full**, since no tracker holds it; merges and majors the upkeep held; commits that stayed local; every orphaned lock with its removal command.
- **Left as it is** — issues that are deferred, withheld or held for a worker; an indeterminate worker's issue and its terminal; accepted issues that stayed open, with the reason; a proposal from an earlier run whose issue has not changed, with the date of that pass and that asking `refine-issue` for the issue directly prints a new one.
- **Not run** — each loop that was switched off, not set up, not installed or held, one line each with what changes that.

The queues' own reports were shown as they ran. This one merges them by issue — an issue that went through three drains is one line — and repeats no detail that needs nobody.
