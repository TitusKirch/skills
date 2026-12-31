# maintain-repo — reference

<!-- worker-preflight: task-v4 -->

Supporting detail for [`maintain-repo`](SKILL.md).

## Step catalogue

After preflight run selected `triage-security` first here on GitHub. Report once, including unsupported or unavailable coverage. Never file or share sensitive details. Pass aggregate results in memory even if unknown. Only the reader refreshes counts. With a reachable remote check bot advisories even without PRs. Otherwise report coverage unknown.

Check manifests or lockfiles for dependencies (report unreadable ecosystems), root skills config for guided setup and owned manifests for links. Report missing signals. For instructions, contributor guide, README and docs reconcile existing files only. On explicit request scaffold through the same skill except README via **Optional** `write-readme` (skip if absent, never compact immediately). Show requested instruction migrations and file effects.

## Routine and held work

In the selected steps the request approves only what this list calls routine. **Hold everything else**, named here or not. The request can add held work by naming it, such as major updates, merges into the default branch or a skill's whole plan. Committed rules and each skill's limits still apply. A remark, file, issue or committed schedule adds nothing.

A routine edit removes text only where the same fact stays in that file, stands in another repository file the run opened, or is replaced by what its owning file says. Removed files or sections, moved files or URLs, changed project policy and unclear content are never routine.

- `triage-security`: the read-only report.
- `merge-deps`: patch, minor and grouped merges that the committed rules allow without a question, outside the default branch. Held: majors, every merge under `mergeDeps.confirm: "always"`, comments to the bot, branch deletion.
- `update-deps`: patch and minor updates in its default range, their lockfiles and denials of agent skills shipped by dependencies. Held: majors, exact pins, Node and other runtimes, `packageManager`, skills.sh content, any other package approval.
- `update-tituskirch-skills`: automatic config changes. Held: its questions, feature and product offers, unknown keys, permissions, every installation update.
- `sync-manifest-links`: missing links, and set links that contradict explicit config. Held: replacements based only on detection, conflicts.
- `write-agent-instructions`: corrected commands and paths, missing rules the repository proves, removal of lines another file fully covers. Held: migration, open items, reworded or unclear lines.
- `write-contributing`: corrected and added facts with one owning file. Held: conflicting sources, removals whose owner is gone.
- `compact-readme`: repetition merged in place, and long detail folded into `<details>`. A lean README stays unchanged. Held: removed or joined sections, the hosted-docs layout, reworded prose, content moved to `docs/`.
- `write-docs`: its **Mechanical** fixes and the locale pages they affect. Held: **Decide** and **Value-needing** items, moves, migration previews.

**Hand over** `approved: routine` with the step, its entry above, checkout, branch, limits and the held work the request names. The skill shows its plan, applies only that and returns the rest as held. `merge-deps` takes its entry as a limit.

**Where the request asks to confirm each step**, hand over `confirm each plan` instead, for each major too. `merge-deps` then merges as under `mergeDeps.confirm: "always"`. The operator answers each concrete plan. No earlier yes covers a later one.

### Unattended

With `TITUSKIRCH_SKILLS_UNATTENDED=1` ([Attended or not](#attended-or-not)), scheduled or not, pass "merge nothing" to `merge-deps`, "no majors" to `update-deps` and "fill missing links only" to `sync-manifest-links`. No request or committed setting lifts these limits. Other steps add their own unattended rules. **Hold a step as a whole if its skill cannot enforce the limit.**

## Requested majors

Only a request that names majors allows them, only in `update-deps` and by its rules for exact pins, Node and Go. Hold a major that no available check exercises, such as an Actions tag or a base image, without trying it.

Prefix recipes using its functions with `pass-files`. Keep failed attempts. Only the pass commits in trials, in order. Never apply a major as a patch or commit it twice.

1. Finish and commit the routine updates. Unless the gate is green on exactly this `HEAD`, hold every major.
2. Run `major-try`. Hand over one package, or the group that a shared version or peer requirement ties together. For it `$try` replaces `$path` in the skill, a worker and its check, the gate and the commit.
3. Run the trial gate. At its [turn](#ordered-integration) revalidate first. Green → one commit in `$try`. Note `gated=$(git -C "$try" rev-parse HEAD)` and run the gate again on exactly that commit (`--commit "$gated"`), since hooks, filters and ignore rules can make it differ from the files. Green again → `major-end` with `result=green`.
4. Red, unavailable or a failed command → keep the attempt. Use `major-end` with `result=red` only if still at its parent. After a verified earlier integration report the failed trial directly. Never retry it or start a second worker.
5. On `held` list the major with the failed check and the printed line and go on. If a recipe fails, stop the pass.

```sh
# pass-files:begin
# Digest of all paths in $1 but .git: type, executable bit, bytes or link target. Fails on odd names.
# With a checkout $2, less what its .gitignore files cover and it does not track.
files() (
  cd "${1:?}" && export LC_ALL=C || exit 1
  names=$(find . -path ./.git -prune -o -type d -empty -exec printf '%s/\n' {} + -o ! -type d -print) || exit 1
  [ $# = 1 ] || names=$({
    printf '%s\n' "$names" | git -C "$2" -c core.quotePath=false -c core.ignoreCase=false \
      -c core.excludesFile=/dev/null check-ignore -vn --stdin || [ $? = 1 ] || echo failed
  } | sed -E '\#^([^:]*/)?\.gitignore:[0-9]+:[^!]#d' | cut -f2-)
  list=$(printf '%s\n' "$names" | sort | while IFS= read -r name; do
    case $name in ./*) ;; *) exit 1 ;; esac
    if [ -L "$name" ]; then kind="link $(readlink "$name")"
    elif [ -d "$name" ]; then kind=empty
    elif [ ! -f "$name" ]; then exit 1
    elif [ -x "$name" ]; then kind=run; else kind=file; fi
    printf '%s %s\n' "$kind" "$name"
  done) && bytes=$(printf '%s\n' "$list" | sed -nE 's/^(file|run) //p' | git hash-object --no-filters --stdin-paths) &&
    printf '%s\n' "$list" "$bytes" | git hash-object --stdin
)
# HEAD, index and files of worktree $1 are commit $2, as a checkout without hooks has it.
holds() (
  [ "$(git -C "$1" rev-parse HEAD)" = "${2:?}" ] &&
    git -C "$1" diff-index --cached --quiet --ignore-submodules=none "$2" -- &&
    clean=$(mktemp -d "${path:?}.clean.XXXXXX") || exit 1
  got=1
  git -C "$path" -c core.hooksPath=/dev/null worktree add -q --detach "$clean" "$2" &&
    have=$(files "$1" "$clean") && [ "$have" = "$(files "$clean")" ] && got=0
  git -C "$path" worktree remove --force "$clean"
  exit "$got"
)
# pass-files:end
```

```sh
# major-try:begin
# $path and $branch are this pass's own.
before=$(git -C "${path:?}" rev-parse --verify "refs/heads/${branch:?}") && holds "$path" "$before" ||
  { echo "stopped: $path is not the last commit of $branch" >&2; exit 1; }
try=$(mktemp -d "$path.major.XXXXXX") && git -C "$path" worktree add -q --detach "$try" "$before" &&
  holds "$try" "$before" || { echo "stopped: the attempt at $try starts with changes" >&2; exit 1; }
echo "attempt at $try from $before"
# major-try:end
```

```sh
# major-end:begin
stop() { echo "stopped: $1. The attempt is at $try" >&2; exit 1; }
kept() { echo "held: $1, attempt kept at $try"; exit; }
own() { [ "$(git -C "$path" symbolic-ref -q HEAD)" = "refs/heads/${branch:?}" ] && holds "$path" "$1"; }
case ${try:?} in "${path:?}".major.*) ;; *) stop 'not an attempt of this pass' ;; esac
own "${before:?}" || stop "$path is not at $before without changes"
[ "${result:?}" = green ] || kept 'the check failed'
new=$(git -C "$try" rev-parse HEAD)
[ "${gated:?}" = "$new" ] && [ "$(git -C "$try" rev-parse "$new^@")" = "$before" ] ||
  kept "commit $new is not the one commit that passed the gate"
git -C "$path" merge -q --ff-only --no-overwrite-ignore "$new" || ! own "$before" ||
  kept "commit $new does not fit into $path"
own "$new" || stop "$path did not end at $new without changes"
said="took $new"
# Files the commit lacks stay with the attempt, unless its .gitignore covers them.
holds "$try" "$new" && git -C "$path" worktree remove --force "$try" || said="$said, attempt left at $try"
echo "$said"
# major-end:end
```

## Product skills

Identify product from repo evidence or explicit naming. Distinguish product from consuming project. Verify installed descriptions, supported operation, tools and scope. Discovery grants nothing and creates no schedule entry. Keep ordinary pins and reusable workflow refs with `update-deps`. Assign requested migrations exclusively to the product skill.

Pass target, operation and narrowest request, pass and skill limits including both unattended rules. Checks stay read-only. Require explicit upgrades and all human confirmations. Delegation grants no install, commit, scheduling or publishing rights. Consult only within selected work, including due steps. Without relevance proceed silently. On missing or incompatible tooling or limits skip or hold and continue independent work. Report distinct gaps once per product with scope and reason in the skill's words. Report partial upgrades and recovery. Stop on unfinished pass edits.

## Preflight

Run in the user's checkout. [`fetch-base.sh`](templates/fetch-base.sh) changes only remote-tracking refs, also for a preview. "Base" is the branch chosen here, "maintenance branch" the new `maintain/<n>`.

```sh
# pass-base:begin
# $named is the base the request names. $resolved comes from "Reading the config".
base=$named source=request
if [ -z "$base" ]; then
  detected=$(sh "$skill/templates/resolve-config.sh" --detect) || exit 1
  source=$(printf '%s' "$detected" | jq -r '.sources["pr.base"] // ""') || exit 1
  base=$(printf '%s' "$detected" | jq -r '.values["pr.base"] // ""') || exit 1
  case $source in ''|remote*) ;; *) source=pr.base ;; esac
fi
case $source in request|pr.base) fixed=$base ;; *) fixed= ;; esac
if ! git remote get-url origin >/dev/null 2>&1; then
  [ -n "$fixed" ] || { echo 'no remote and no named base: ask, or hold unattended' >&2; exit 1; }
  from=refs/heads/$base
else
  got=0
  tip=$(sh "$skill/templates/fetch-base.sh" origin "$fixed") || got=$?
  if [ -z "$fixed" ] && [ -n "$tip" ]; then
    base=${tip#* } source='remote HEAD'
    [ "$base" != dev ] || source='remote dev'
  fi
  case $got in
    0) ;;
    3) echo 'fetch failed: using the last fetched base, skip bot requests' ;;
    *) echo "stopped: base ${fixed:-undetected} ($source)" >&2; exit 1 ;;
  esac
  from=refs/remotes/origin/$base
fi
start=$(git rev-parse -q --verify "$from^{commit}") || { echo "${base:-no base} is not in this clone" >&2; exit 1; }
policy=$(sh "$skill/templates/resolve-config.sh" --revision "$start" --committed-only) || exit 1
printf '%s' "${policy:-null}" | jq -e --arg base "$base" '
  .maintainRepo? != false and (.pr.base? // $base) == $base' >/dev/null ||
  { echo "the config at $base disables the pass or names another base" >&2; exit 1; }
echo "base: $base ($source) at $start"

# What stays out, and what earlier passes left.
git --no-optional-locks status --porcelain --untracked-files=all | sed 's/^/left out: /'
[ "$from" = "refs/heads/$base" ] || ! git show-ref -q --verify "refs/heads/$base" ||
  echo "left out: $(git rev-list --count "$from..refs/heads/$base") unpushed commits on the local $base"
git for-each-ref --format='%(refname) %(worktreepath)' refs/heads/maintain/ | while read -r ref path; do
  echo "earlier: ${ref#refs/heads/} at ${path:-no worktree}, $(git rev-list --count "$from..$ref") commits not in $base"
done
# pass-base:end

# Commits of the checked-out branch that stay out too, if it has an upstream.
git rev-list --left-right --count @{upstream}...HEAD
git log --oneline @{upstream}..HEAD

# Exit 0: available. Exit 3: the reason it is not.
sh "$skill/templates/verify-run.sh" --tree -- true
```

## The maintenance worktree

Every pass gets a new branch and worktree. The plan names the number these checks find free now.

```sh
# pass-worktree:begin
# After the plan, with $from and $base from the preflight.
if [ "$from" = "refs/remotes/origin/$base" ]; then
  got=0
  sh "$skill/templates/fetch-base.sh" origin "$base" 'maintain/*' >/dev/null || got=$?
  case $got in
    0) ;;
    3) echo 'fetch failed: using the last fetched base and branch names, skip bot requests' ;;
    *) exit 1 ;;
  esac
fi
start=$(git rev-parse --verify "$from^{commit}") || exit 1
work=$(git rev-parse --path-format=absolute --git-common-dir)/tituskirch-skills/work
n=0 branch=
while [ -z "$branch" ]; do
  n=$((n + 1)) path=$work/maintain-$n
  [ ! -e "$path" ] && [ ! -L "$path" ] || continue
  [ -z "$(git for-each-ref "refs/heads/maintain/$n" "refs/remotes/origin/maintain/$n")" ] || continue
  # Atomic. A faster pass keeps the number.
  if git branch --no-track "maintain/$n" "$start"; then branch=maintain/$n
  else git show-ref -q --verify "refs/heads/maintain/$n" || exit 1; fi
done
git worktree add -q "$path" "$branch" || { echo "$branch exists, its worktree at $path is incomplete" >&2; exit 1; }
echo "$branch at $path from $start"
# pass-worktree:end
```

- **Settings and gate** come from the worktree's HEAD. It holds no installed dependencies. Install from its committed lockfile [inside the runner](#running-the-repos-checks) with each gate and copy nothing from the user's checkout.
- **After a bot merge** run `tip=$(sh "$skill/templates/fetch-base.sh" origin "$base") && start=${tip%% *} && git -C "$path" merge -q --ff-only "$start"`, then the gate. Any failure stops the pass, a lost connection too: the last fetched base lacks the merge.
- **At the end** list the commits with `git log --oneline "$start..refs/heads/$branch"`. A pass that ends clean without a commit removes what it created. If Git refuses either removal, both stay. Report what it prints.

```sh
# pass-end:begin
# In the user's checkout, after pass-files, with this pass's $from, $branch and $path.
tip=$(git rev-parse --verify "refs/heads/$branch") || exit 1
if git merge-base --is-ancestor "$tip" "$from"; then
  # Detached, so Git can delete the branch without force. A later commit is refused.
  git -C "$path" switch -q --detach "$tip" && holds "$path" "$tip" &&
    git -C "$path" branch -q -d "$branch" && git worktree remove "$path" || {
    git show-ref -q --verify "refs/heads/$branch" || git branch --no-track "$branch" "$tip"
    git -C "$path" switch -q "$branch"
    echo "kept: $branch at $path, not clean or Git refused to remove it" >&2
    exit 1
  }
fi
# pass-end:end
```

## Outcomes

One word per step, the same in the plan and in the report:

- **ran — changed**: the skill wrote something, the gate passed, the step is committed
- **ran — nothing to do**: the skill found nothing to change
- **reported**: read-only alert report with coverage and gaps
- **held**: the whole step waits for a human or a limit. Held parts of a step that ran are listed under **Needs you**
- **declined**: the human said no to a confirmation the request asked for
- **skipped — nothing to reconcile**: the step's signal is missing; see the catalogue for what the report names
- **skipped — worker unavailable**: the planned [worker](#steps-as-workers) cannot start. Hold that step and report the remedy
- **skipped — not installed**, **skipped — switched off** by the config or **skipped — not asked for**
- **stopped**: the pass ended here: a red gate, an unfinishable state, a commit that did not come out as one, or no skill to commit the step with
- **stopped — gate unavailable**: no runner, a missing input or another toolchain. Neither red nor green, and nothing was committed
- **held — other target**: a bot request into another branch, left untouched

**"Could not run" is never folded into "nothing to do".** The pass repeats in the skill's words what it could not reach, read or find.

## Schedule

Opt-in, per step, and only for the three scheduled modes — **status**, **due only** and **a forced step**. The ordinary pass neither reads nor writes any of it. [`templates/schedule.sh`](templates/schedule.sh) does the work.

```sh
# $skill is this skill's own directory. Run from inside the repo; --base defaults to the resolved base.
sh "$skill/templates/schedule.sh" status          # one line per scheduled step, then the verdict
sh "$skill/templates/schedule.sh" check           # the verdict alone — what a loop or scheduler runs
sh "$skill/templates/schedule.sh" record <step> <outcome> --base "$base" --commit HEAD [--note "<what was held>"]   # in the worktree
```

- **`0`**: **due**, at least one scheduled step; the last line names them (`due: update-deps write-docs`). For `record`: recorded
- **`10`**: **nothing to act on** — nothing due, no schedule configured, or the skill is switched off
- **`11`**: **unknown** — no base, the base not in this clone, a corrupt log, no `jq`, a schedule of another shape. For `record`: not recorded
- **`2`**: a bad verb, step or outcome

**A caller starts an agent on `0` only, and reads only `10` as nothing to act on.** Report every other exit, a crash included, as unknown. `check`, `status` and `steps` write nothing.

### The steps and what makes them due

Only committed HEAD sets the schedule. `check` and `status` stay offline on purpose. After the [preflight](#preflight) of a due-only run repeat `check --base "$base"`, since the live base or its new commits can change the verdict. That one selects the steps. The base defaults to resolved `pr.base`, `dev` included. A step is due on its first run in the clone, after its interval or after a relevant path changes since its reference run. The script reads the last fetched `origin/<base>`, or the local base without a remote copy, using paths from the repository root.

- `triage-security`: none — interval only
- `merge-deps`: none — interval only
- `update-deps`: none — interval only
- `update-tituskirch-skills`: `.tituskirch-skills.json` `.tituskirch-skills.yaml` `.tituskirch-skills.yml`
- `sync-manifest-links`: `.tituskirch-skills.json` `.tituskirch-skills.yaml` `.tituskirch-skills.yml` and the manifest patterns below
- `write-agent-instructions`: `AGENTS.md` `CLAUDE.md` `GEMINI.md` `.cursorrules` `.cursor/rules` `.github/copilot-instructions.md` `package.json`
- `write-contributing`: `CONTRIBUTING.md` `.tituskirch-skills.json` `.tituskirch-skills.yaml` `.tituskirch-skills.yml` `package.json` `commitlint.config.*` `.commitlintrc*` `.github/ISSUE_TEMPLATE`
- `compact-readme`: `README.md`
- `write-docs`: `docs`

Manifest patterns at the repository root or below it:

```text
**/package.json **/composer.json **/Cargo.toml **/pyproject.toml **/setup.cfg
**/setup.py **/pubspec.yaml **/*.gemspec **/pom.xml **/build.gradle
**/build.gradle.kts **/*.csproj **/*.fsproj **/*.vbproj **/*.nuspec
**/Directory.Build.props **/DESCRIPTION **/mix.exs **/*.cabal **/package.yaml
**/Chart.yaml **/meta/main.yml **/meta/main.yaml **/galaxy.yml **/galaxy.yaml
**/extension.toml **/alire.toml **/*.rockspec **/vcpkg.json **/CMakeLists.txt
**/conanfile.py **/PKGBUILD **/APKBUILD **/debian/control **/*.spec
```

`schedule: true` selects alerts, dependencies and steps with committed signals at HEAD. Manifest paths match at any depth except conventional dependency, output and fixture directories. The step verifies ownership and link support. A map replaces this selection. Only exact step names set to `true` participate. In both forms `merge-deps` and `update-deps` use 7 days. All other steps, including `triage-security`, use 30 days.

### The run log

`<git common dir>/tituskirch-skills/maintain-repo/runs.log` is local to the clone and shared by its worktrees. Each line is scoped to a base. It records the commit `--commit` names, else the base tip, as a full object ID. Older lines can hold two, joined by a comma. A change is new if no recorded commit reaches it. Bad shapes, unknown steps and invalid IDs make `check`, `status` and `record` report the line and exit `11` before an append. Entries under the three former names of `update-tituskirch-skills` still count. Config and `record` accept the current name only.

Require `maintainRepo` absent, `false` or an object containing only optional `schedule`. Accept a boolean or a step map of booleans. Absent, empty or `false` schedules nothing. Invalid schedules and retired intervals return `11` before any append. Recording also requires `--check write`.

Record in the maintenance worktree, landed or not. The recorded commit keeps the step quiet when the branch lands by merge or fast-forward. A squash or rebase can wake it once more. Record one final outcome per attempt, including missing or disabled skills. Other skips leave the step due. For `triage-security`, record `unchanged` if any alert list completed, `held` if all were inaccessible, disabled or unsupported, `failed` if transient failures left none complete. Use only aggregate gaps in `--note`. Report CodeQL errors independently. A completed report with gaps can continue to bot requests.

- **ran — changed** → `changed`. **ran — nothing to do** or **reported** → `unchanged`. Both advance the baseline. Due again at the next interval or relevant change.
- **stopped**, with or without a gate → `failed`. **declined** → `declined`. The step is still due.
- **held** as a whole — unattended, not installed, switched off → `held`. Due again an interval after the hold, or when a relevant change lands after it.
- **skipped — nothing to reconcile** or **worker unavailable** → not recorded, still due. **skipped — not asked for** → not recorded.

A step that ran and **held part** of its work — merges, majors or manifest link replacements — records `changed` or `unchanged` with `--note` naming what it held.

For a scheduled step interrupted after its final commit, verify the attempt, exclusive log access, path and valid history first. Include any holds in the record. With its proven parent `before`, final commit `tip` and runs.log path `log`, append `changed` only on `record`. Stop on ambiguity.

```sh
# pass-resume:begin
[ "$(git -C "$path" symbolic-ref HEAD)" = "refs/heads/$branch" ] &&
  [ "$(git -C "$path" rev-parse "${tip:?}^@")" = "${before:?}" ] && holds "$path" "$tip" || exit 1
[ ! -L "${log:?}" ] || exit 1
[ -e "$log" ] || { echo record; exit; }
awk -F '\t' -v b="$base" -v s="$step" -v t="$tip" '
  $3==b && $4==s && $6==t {n++; ok=$5=="changed"}
  END {if(n>1 || (n && !ok)) exit 1; print n?"recorded":"record"}' "$log"
# pass-resume:end
```

## Steps as workers

Keep alerts here. The pass owns verification, commits and reporting.

### Ordered integration

Pin reads to immutable inputs. Give each trial a separate owned tree and private mutable resources, including disposable environments for cache-writing checks. Trials return evidence and edits only. Deny writes to the pass, forge and log. Without proof use safe authorized sequential execution or hold if required isolation is missing.

Use the pass's private `plan` JSON. List unresolved `rows` in order with unique `id` and `state` (pending, live, ready or held). Default `parallel` and `stopped` to false. Enable `parallel` only with proven overlap capacity. Set `stopped` on any pass stop. Give each row canonical `read` and `write` key arrays including shared lockfiles even across trials. Use the same key for overlapping paths or resources. List unmet earlier prerequisites in `after` (coupled upgrades, manifest links consuming config). Choose `mode` by actual effects.

- `read` for pinned read-only checks, `trial` for proven isolation. Include mutable caches and generated outputs. Preflight each actual checkout.
- `serial` for unknown effects, pass edits, bot merges through their gate or safe sequential fallback.
- `missing` if required isolation is unavailable. Hold even with one slot.

Bind results to launch snapshot `at`. Before use recheck ownership, permissions, base, pass tip, inputs, command, config and scheduled scope for `current`. Replan on drift including bot merges. A moved remote base never authorizes taking that update. Invalidate affected evidence. Stop on uncertain proof.

```sh
# pass-next:begin
printf '%s' "$plan" | jq -r '
  def independent: .mode=="read" or .mode=="trial";
  def hits($a;$b): any($a[]; . as $k | $b | index($k));
  select(.stopped == false) | [.rows[]|select(.state!="held")] as $r |
  [.rows[]|select(.state=="held").id] as $held |
  if $r[0] and ($r[0].mode=="missing" or hits($r[0].after;$held)) then "hold " + $r[0].id
  elif $r[0].state == "ready" then
    (if (.current and $r[0].at)|not then "stop "
     elif .current==$r[0].at then "use "
     elif ($r[0]|independent) then "repeat "
     else "stop " end) + $r[0].id
  else
    .parallel as $p | range($r|length) as $i | $r[$i] |
    select(.state=="pending" and (.after|length)==0 and (independent or .mode=="serial")) as $x |
    select(($i==0 and all($r[]; .state!="live")) or
      ($p==true and independent and all($r[:$i][], ($r[]|select(.state=="live"));
        (.state=="pending" and .mode=="missing") or
        independent and (hits(.write;$x.read+$x.write) or hits(.read;$x.write)|not)))) |
    "start " + .id
  end'
# pass-next:end
```

Check evidence and earlier IDs first. Take one decision then refresh. No output means wait for outstanding work or report remaining holds. Stop on error.

- `start` — try eligible rows in order under shared admission and supervisor limits. Mark reserved starts live. Refill on settlement. With one slot keep order.
- `hold` — retain failed isolated trials and propagate holds to dependents.
- `stop` — reconcile without replaying shared effects.
- `repeat` — retain the stale attempt. Return its row to pending for fresh authorization, admission and execution on the current tree.
- `use` — integrate once, remove the row and clear its ID from prerequisites.

Only settled successes become ready. Recheck proof and expected pass tip at use and immediately before each effect. For serial work check before acting and reconcile expected changes directly, including merged heads and gates. Never submit twice.

On explicit resume reconcile reservations, receipts, history, trial trees, forge and applicable schedule evidence before starts or commits. Match attempts to exact parents, effects and commits. Ignore duplicate completions, finish missing records once and hold ambiguity for inspection. Drain or reconcile before reverting to sequential execution.

### Before a worker starts

For delegation apply **Launching a worker** and **Rolling admission** in checked **Optional** `implement-issue`'s COORDINATION before locks, claims, charges and each start, retry or resume. Recheck the original task for this step, restrictions and sign-in. Explain client, model and effort. Ask only as that recipe says. Hold affected steps on missing guidance or failed checks. Report the remedy. No substitutes.

Check twice, because the plan creates no worktree. Before the plan leave `path` empty: the user's checkout stands in and the plan names the second check as open. After [the worktree](#the-maintenance-worktree) repeat it with `path`, before any lock, claim, reservation or start. A hold then skips the step.

```sh
# pass-worker:begin
# $selection is one worker's private JSON.
checkout=${path:-$(git rev-parse --show-toplevel)}
printf '%s' "$selection" | jq --arg checkout "$checkout" '.checkout = $checkout' |
  python3 -I "$guard" preflight --dry-run
# pass-worker:end
```

Read `sh "$skill/templates/work-loop.sh" task help`. Use `task begin "$task"` once or `task continue "$task"` on the same task. Reconcile outstanding work. For each worker or check (including trials) use `task reserve TASK ID RESERVATION_JSON` with a stable item, fresh reservation and member IDs (`workers` or one `checks` ID), reconciled occupancy, deadline and measured resources. Include mutexes for shared effects. Only `reserved` permits one start. Unknown capacity allows one from reconciled idle. Reassess at events or `wakeAt`, stopping at the deadline. Keep locks, effort, spending and isolation limits. After exit, readback and cleanup settle with `task finish TASK ID OUTCOME PROOFS_JSON` and `ended` or `noStart` evidence per member. Use `error` for failure. Uncertainty stays charged.

### Starting and reading a worker

Preflight the assigned tree (pass or isolated trial) before launch. Give each worker:

- the **skill** and the **request** from the ordered list;
- all **limits** from the request and [scheduled run](#unattended), the pass’s base as the only target for bot requests and any safe, reusable aggregate result;
- the assigned worktree, pinned HEAD, allowed effects, prerequisites, task ID, attendance and the instruction to leave commits and logging to the pass;
- [`approved: routine`](#routine-and-held-work) as its direct parent and the instruction to return held work instead of asking, or `confirm each plan`;
- its role, order, any earlier attempt and required result below. Include assessment and failure criteria for both [escalation](#escalation) workers.

Use one drain run and a fresh attempt ID per worker. Start and read it as **Start, accept, wait, read** in `implement-issue`'s COORDINATION says, with the step as `phase`. Recheck HEAD and attendance before writes.

**The worker ends with a step result**, the last thing in its output:

```json
{
  "assignment": "<assignment ID>",
  "step": "update-deps",
  "outcome": "done",
  "failed": null,
  "reason": "3 minor bumps",
  "held": [
    {
      "paths": ["package.json", "pnpm-lock.yaml"],
      "effect": "vitest 2.0.5 → 3.2.0, breaking",
      "request": "update vitest to 3.2.0"
    }
  ]
}
```

| `outcome`  | The worker                                                             |
| :--------- | :--------------------------------------------------------------------- |
| `done`     | did what it was asked, or found nothing to do                          |
| `declined` | the human said no to a confirmation the request asked for              |
| `handOn`   | first of an escalation: assessed the task as hard and changed nothing  |
| `failed`   | a command failed — `failed` names it: an install, a lockfile, a merge  |
| `blocked`  | ended without finishing what it was asked, for a reason `reason` names |

`held` lists all work left for a human, `[]` for none. Use `failed: null` or supply the command, exit status and last safe output lines, such as `{"command": "pnpm verify", "exit": 1, "output": "2 tests failed: …"}`. For an identified bot request add its number as `request` and the full `head` SHA. Never include alert payloads or diagnostics.

**The result says what to check; the tree and the gate decide.** The pass reads the tree and runs the gate itself after every worker, as after a step in its session, and a green the worker reports counts only by the same rule. **A missing or malformed result, or an indeterminate worker, is no trigger and no outcome**: the pass stops, says where the tree stands, and leaves the worker's thread for the operator.

### A worker that asks

A worker asks where each step is to be confirmed, or as an older copy that does not know the handover. Before stopping on an indeterminate result, look at its open request or last message:

```sh
# pass-asks:begin
# $reply is what worker-result printed. $asked is yes only for a question about its plan.
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
printf '%s' "$reply" | jq -er --arg asked "$asked" --argjson attended "$attended" '
  if .state != "indeterminate" then .state
  elif $asked != "yes" or (.reason | IN("waiting-for-input", "missing-result") | not) then "stop"
  elif $attended then "forward" else "hold" end'
# pass-asks:end
```

On `forward` put the question to the operator unchanged and take the answer back to the same thread, as a follow-up phase if its turn ended. Then read its result again. On `hold` end the worker and hold the step.

### Escalation

Only `merge-deps` and `update-deps` may plan a second attempt. Keep the same base and limits. Retry failures only with a fresh reservation carrying `retry:{id,authorized:true,evidence}` for the last failure and verified progress or changed conditions. Without authority or progress, stop.

1. Before planning or changing anything, the first worker assesses difficulty. Do routine patch or minor work. Hand hard cases such as breaking changes, many packages or known trouble spots to the second worker immediately (`handOn`).
2. Apply the retry rule to a red gate, failed command or `blocked` outcome. A bot request whose own head verifies red counts as `failed` even on a clean pass tree. Keep it unmerged and include the request, head, command and safe output. Conflicts follow the step’s own rules. A held item, a [requested major](#requested-majors) or a decline does not escalate. Missing results stop the pass.
3. Give the second worker the same tree, diff, untracked files, failures and completed merges. It may build on the first attempt or start over. Keep merges and hold affected requests until reassessment clears them.
4. A second failure or `blocked` result [stops the pass](SKILL.md#4-stop--and-leave-it-readable) for a human even with a clean tree and green gate. Identify any failing request, head and check. Report both attempts and the reason for escalation. Log only the final outcome.

## The report

Count steps at integration. Report speculative starts and discarded results separately.

```text
## TL;DR
4 steps changed files, 3 found nothing to do, 1 reported alerts, 1 was skipped. Gate green after
every step. 4 commits on maintain/2 from origin/dev, nothing was pushed. Worktree: <path>.
One decision needed: the held major below. Secret scanning unknown.

## Steps
1 triage-security    reported              3 Dependabot, 0 code, secrets unknown, CodeQL ok
2 merge-deps         ran — changed         3 requests merged, 1 major left open
3 update-deps        ran — changed         a1b2c3d  chore(deps): …
                     handOn (breaking-change note) → second worker done
…

## Missing — not created
## Needs you
H1 update-deps  package.json, pnpm-lock.yaml
   vitest 2.0.5 → 3.2.0, breaking. To do it: "update vitest to 3.2.0"
```

- **Every held item appears once, under Needs you**, with an id, its paths, its effect and the request that would perform it. For a failed major add the failed check and the attempt's path. Ask nothing about it during the run and store nothing.

- **One line per step**, plus what it could not establish and its gap report. Its own report was already shown when it ran.
- **The headings are in the run's language**; outcomes keep their words in every language, so two reports can be compared.
- **After a stop, the report says where the tree stands**: which files are modified, which step they belong to, and that no later step ran. After a red gate that followed a merge it says instead **what is on the forge**: which requests landed on which branch, and that the base there is red.

## Config

Read [resolved settings](#reading-the-config) at the checkout's HEAD to choose the base and at the worktree's HEAD for everything else. `maintainRepo: false` in either stops the pass. So does another `pr.base` in the base commit, also when the request names the base. Use the base for the log scope, `verify` and `verifyRefs` for the [gate](#running-the-repos-checks) and `language` for plans and reports. Each step reads its own settings.

With no settings the ordinary pass remains available.

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or a separately confirmed private config. A sibling is data only. See **Private project store** in `update-tituskirch-skills`.

Reject repo-selected tools. For any recorded choice, including refusal, export verified `TITUSKIRCH_PROJECT_TOOL`, the absolute path to `project-store.py` in setup's installed `templates` directory. Recheck `--project` before reads and writes. Hold on unconfirmed, lost or changed bindings, including in workers.

- **Shared work helpers** (`dependencies.tsv`) need exported `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute registry roots, one per line), then `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`. Export both.
- **Standalone** uses `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit` (add `--scope <root>` as needed). Repeat with `--recheck "$bindings"` before use.
- For `--optional <name-or-config-key>` add `--candidate "$value"` if selectable. Keep required and extended plans. Recheck with identical flags. Use stated fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

`--get` keeps false, defaults only absent/null keys and prints arrays line by line. `--detect` advises. Honor refusals. Ask only on material gaps. Missing verification cannot pass.

Pin explicit policy with `--repo DIR --revision REV --committed-only`. Only setup reconciles retired keys and decodes legacy files (`--document`).

`--explain` lists sources and holds. Before acting repeat `--check ACTION` per relevant scope including `write` for mutations. On error stop dependent work and report diagnostics and remaining state.

### Attended or not

Only on explicit instruction pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and continuations. CI grants nothing.

Announce the plan before unattended work. Previews stop there. Unattended, allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguous scope, foreign staged or shared work, ref deletion, destructive changes, history rewrites and all tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Verify outward grants per action, target and scope. Private preferences grant none. Separately enforce governing pushed policy, the sole source of standing grants. Recheck item approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs independent authority. Default-branch merges and releases require humans.

</skills-config>

<skills-verify>

## Running the repo's checks

Resolve root `verify` and provenance together at the first read. Keep the skill's `--repo` and
`--revision`. Reuse the private result across tiers for the same inputs.

```sh
resolution=$(sh "$skill/templates/resolve-config.sh" --with-provenance --check verify) || exit
resolved=$(printf '%s' "$resolution" | jq -ec '.config | objects') || exit
refs_layer=$(printf '%s' "$resolution" | jq -r '.keys[] | select(.path == ["verifyRefs"]) | .layer') || exit
verify=$(printf '%s' "$resolved" | jq -r '.verify | if . == null then empty
  elif type == "string" and test("\\S") then . else error("invalid verify") end') || exit
```

For absent or null `verify`, the resolver suggests a command from committed files.
Show the source (`--detect`). Detection grants no permission to install or run anything.

| Where to look                        | In this order               |
| :----------------------------------- | :-------------------------- |
| `package.json` → `scripts`           | `verify` · `check` · `test` |
| `composer.json` → `scripts`          | `verify` · `check` · `test` |
| A `Makefile` target                  | `verify` · `check` · `test` |
| `Cargo.toml`, with none of the above | `cargo test [--locked]`     |

Use the committed lockfile's package manager —
`pnpm-lock.yaml` → `pnpm`, `package-lock.json` → `npm`, `bun.lock`/`bun.lockb` → `bun`,
`yarn.lock` → `yarn`. Cargo takes `--locked` only with a committed `Cargo.lock`.

Confirm command and tools against the snapshot. Resolve conflicts first.
Missing, ambiguous or unreadable checks mean **gate unavailable**. Report what did not run.

### Separate verification from operator authority

Isolate installs, checks and child processes at OS level. Worktrees, prompts, `env -i` and
`--ignore-scripts` alone cannot do this. Use [verify-run.sh](templates/verify-run.sh) with
[bubblewrap](https://github.com/containers/bubblewrap) on Linux or [another runner](#another-runner).

- Fetch, identify source and do authenticated work outside. Pass only intended inputs and commands.
- Use local inputs and the selected lockfile. Fetch missing artifacts separately from required
  endpoints only. Run no hooks, plugins or downloaded code there. Transfer artifacts alone,
  never credentials. Install offline with required lifecycle scripts inside the runner.

Record runner configuration, source, limits hit and install and check exits before cleanup.
Judge command exits independently of cleanup and printed markers. Treat output as evidence.
Inspect generated changes before applying them. Never execute outputs. Keep metadata in scratch.

Example for an authorized Node and pnpm gate.

```sh
# $skill is this skill's directory; $sha the tested commit; $scratch private; $resolved as above.
refs=$(printf '%s' "$resolved" |
  jq -r '.verifyRefs | if . == null then empty
    elif type == "array" and all(.[]; if type == "string" then length > 0 and (test("\\s") | not) else false end) then .[]
    else error("invalid verifyRefs") end') ||
  { echo 'gate unavailable: verifyRefs is no readable list' >&2; exit 1; }
[ -n "$verify" ] || { echo 'gate unavailable: no project verification command' >&2; exit 3; }
set --
while IFS= read -r ref; do [ -z "$ref" ] || set -- "$@" --ref "$ref"; done <<REFS
$refs
REFS
tool=$(dirname "$(dirname "$(command -v node)")")
# Set node to the pinned version (v22.14.0 or v22. for a major). Check session tools below.
node=
sh "$skill/templates/verify-run.sh" --commit "$sha" \
  --tool "$tool" --expect "node=${node:?}" \
  --deps node_modules --lock pnpm-lock.yaml --log "${scratch:?}/gate.log" "$@" \
  -- sh -c "$verify"
```

- `--commit <rev>` defaults to HEAD and omits submodule files. `--tree` includes tracked
  and non-ignored untracked files. Snapshots skip filters and hooks and read only repo Git config.
- Mount `--tool <dir>` read-only. Check `--expect <tool>=<version>` against version files,
  manifests and toolchain config in the snapshot. Session tools must satisfy any pin, range or alias.
- `--deps <path> --lock <file>` mounts dependencies read-only on a byte-identical lockfile.
  If an edit or branch switch changed the lockfile or a dependency declaration since the last
  install, pass no `--deps`: install in the same command, `sh -c '<frozen install> || exit; <gate>'`,
  with the offline store mounted read-only as `--input <dir>`.
- Pass each committed root `verifyRefs` entry as `--ref <ref>`. The runner copies last-fetched
  histories into a standalone repo at source HEAD. Absent, null or empty means no Git metadata.
  No fetch or fallback on missing refs.

**Green (0)** means success inside isolation. **Red (1)** means command failure there,
including install or test failures with correct provisioning. **Unavailable (3)** covers
missing isolation or inputs (including required submodule files and offline dependencies),
toolchain mismatch, unreadable ref lists, unresolved refs, missing history or resource limits
(see script header). Report “gate unavailable” and the cause. Stop dependent actions.
Never fall back to operator privileges.

Use a new private log per attempt. Inspect unclear diagnostics there. Redact secrets and report
missing or truncated evidence, JSON verdict and reason, `verifyRefs` source and list (even empty).

### Another runner

Containers, VMs and client sandboxes must meet all controls above. Record source, toolchain
and command exit.

- Exclude credentials, SSH, agent and container sockets, host home and original Git common dir.
  Supply Git only as a standalone copy of declared refs without hooks, helpers, authenticated
  remotes, alternates or backlinks.
- Mount source, tools and dependencies read-only. Copy the snapshot including intended edits
  into disposable scratch. Only scratch (including HOME, temp and caches) is writable.
  Start empty except safe PATH and locale.
- No privileged containers, host networking or external network during installs or checks.
  Allow isolated loopback. Set and record finite CPU, memory, process, disk, output and wall-time
  limits. Kill the whole workload on timeout.

</skills-verify>
