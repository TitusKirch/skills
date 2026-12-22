# maintain-repo — reference

Supporting detail for the [`maintain-repo`](SKILL.md) skill: what each step needs in order to run, the preflight recipes, the outcome vocabulary, the report's shape, and the contracts for the config and the gate.

## Step catalogue

| Skill                      | Signal                      | Missing                                 |
| :------------------------- | :-------------------------- | :-------------------------------------- |
| `triage-security`          | GitHub remote               | Report unsupported or unavailable       |
| `merge-deps`               | Reachable forge remote      | Report unknown advisory coverage        |
| `update-deps`              | Known manifest or lockfile  | Report unreadable ecosystems            |
| `tituskirch-skills-setup`  | Root skills config          | Guided config setup                     |
| `sync-manifest-links`      | Repo-owned package manifest | Report no manifest to reconcile         |
| `write-agent-instructions` | Client instruction file     | Scaffold with the same skill            |
| `write-contributing`       | `CONTRIBUTING.md`           | Scaffold with the same skill            |
| `compact-readme`           | `README.md`                 | Scaffold with `write-readme` on request |
| `write-docs`               | `docs/`                     | Scaffold with the same skill            |

A skill decides whether work is needed. Missing files take an explicit scaffold request, except migration from a lone client file to `AGENTS.md`. Show migration file effects in the plan. Skip compaction of a freshly scaffolded README.

Scaffold a requested README with **Optional** `write-readme`. If unavailable, report the missing skill and skip scaffolding.

Run `triage-security` first under normal preflight and selection. Keep the read in this session and report only. Never file, transfer sensitive detail to workers or repeat a consolidated alert report. Pass a compatible Dependabot snapshot in memory only. If absent or stale, keep `merge-deps`’ own read. Reconcile any refreshed count in one report.

Give `merge-deps` the pass's branch. Check advisories even with no bot PRs. Report requests held for targeting another branch. If the base is ahead, skip merges and explain the divergence risk.

## Product skills

- Start with an operation the request already covers within selected work. Identify the product from repository evidence or the user's explicit naming. Check installed skill descriptions for a match, then verify the matching skill's supported operation, tool compatibility and scope before calling it. With no relevant operation or identified product, run ordinary upkeep without consultation or a gap report. Use installed capabilities without a fixed catalogue or version table.
- Name the target. Maintaining the product and maintaining a project that uses it require separate authority. Ordinary dependencies and pins, including reusable workflow refs, stay with `update-deps`. Give an explicitly requested product migration to the product skill and exclude the same edits from other calls.
- Pass the exact target, operation and narrowest limit from the request, the pass and the product skill. A check stays read-only. Only an explicit upgrade request permits upgrade work. Discovery, product naming, general upkeep and a due step grant no upgrade authority. The human answers every required confirmation. Apply both sets of unattended restrictions and hold work that exceeds them. Delegation grants no install, commit, scheduling or publishing authority.
- Calls are optional. If the skill or tool is missing, compatibility is unverified, or the skill cannot honor a limit, skip or hold the operation and continue independent work. Leave the procedure to the product skill. Report what the check could not establish in the skill's words when available. Group each distinct gap once per run by product, with reason and affected scope, in the report only.
- Consult within authorized work, one step at a time, including eligible checks inside due steps. The existing schedule, schema and due-step selection govern the pass. An unfinished upgrade or failed gate stops later steps. Leave edits uncommitted and report the repository state, product changes already made and outstanding recovery. Reversal requires approval. Only the pass commits under its confirmed green-gate rule.

## Preflight

All reads, except the fetch, which only updates the remote-tracking refs.

```sh
# The branch the pass runs on — the configured base, never the checked-out one by default.
# $resolved comes from the resolver — see "Reading the config" below.
base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
# Unset → ask, and name what the remote has; do not pick.
git rev-parse --verify --quiet "refs/remotes/origin/$base" >/dev/null || echo "no origin/$base"
git rev-parse --verify --quiet "refs/heads/$base" >/dev/null || echo "no local $base"

# Read status without refreshing the index. Explicitly include hidden untracked files.
git --no-optional-locks status --porcelain --untracked-files=all

# The session is on that branch.
[ "$(git rev-parse --abbrev-ref HEAD)" = "$base" ] || echo "not on $base"

# Bring the remote's side up to date. A fetch that fails is not "level": it is unknown.
git fetch origin "$base" || echo "fetch failed — the state of origin/$base is only known as of the last fetch"

# Read the base by name. Distance is unknown if the base or upstream is missing, or the
# upstream differs from origin/<base>. An empty track field means level.
git for-each-ref --format='%(refname:short) %(upstream:short) %(upstream:track,nobracket)' "refs/heads/$base"
# On the base branch this prints "<behind> <ahead>".
[ "$(git rev-parse --abbrev-ref @{upstream} 2>/dev/null)" = "origin/$base" ] || echo "$base does not track origin/$base"
git rev-list --left-right --count @{upstream}...HEAD

# After a step: every commit ahead of the upstream, for the record.
git log --oneline @{upstream}..HEAD

# Probe the boundary. Exit 0 means available. Exit 3 records the reason it is unavailable.
sh "$skill/templates/verify-run.sh" --tree -- true
```

| `behind` | `ahead` | The pass                                                            |
| :------- | :------ | :------------------------------------------------------------------ |
| 0        | 0       | Runs                                                                |
| > 0      | 0       | Pulls first, fast-forward only, as the plan's first action          |
| 0        | > 0     | Skip bot requests and explain the unpushed base                     |
| > 0      | > 0     | **Stops** — reconciling a diverged branch is a decision, not upkeep |
| unknown  | unknown | Skip bot requests and report the unknown base                       |

For previews, announce a fetch as the sole action or mark the refs as known locally. Measure again on the base before step 1. Plan `git switch --no-overwrite-ignore "$base"` when needed. If it refuses, stop and name the files, including ignored ones. Ask for an unset base and persist it only via the config skill's plan. Fetch, pull and switch each ask.

After edits, require one commit by the pass and a clean tree. Leftovers or an unexpected commit stop the pass. Exact `@{upstream}` reads avoid granting `--output` via a prefix. A read naming `origin/<base>` directly asks once per command when it differs from the upstream.

## Outcomes

One word per step, the same in the plan and in the report:

| Outcome                            | Means                                                                                                                               |
| :--------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| **ran — changed**                  | The skill wrote something, the gate passed, the step is committed                                                                   |
| **ran — nothing to do**            | The skill found nothing to change, and said so                                                                                      |
| **reported**                       | Read-only alert report with coverage and gaps                                                                                       |
| **declined**                       | The human said no to the skill's plan                                                                                               |
| **skipped — not installed**        | The skill is not available in this session                                                                                          |
| **skipped — nothing to reconcile** | The step's signal is missing; see the catalogue for what the report names                                                           |
| **skipped — switched off**         | The skill reported itself disabled for this repo by the config                                                                      |
| **skipped — worker unavailable**   | The step has an `agents` entry whose worker cannot be started here ([Steps as workers](#steps-as-workers)); never run in its place  |
| **skipped — not asked for**        | The request narrowed the pass                                                                                                       |
| **stopped**                        | The pass ended here: a red gate, an unfinishable state, a commit that did not come out as one, or no skill to commit the step with  |
| **stopped — gate unavailable**     | The gate could not be run as required — no runner, a missing input, another toolchain. Not red and not green; nothing was committed |
| **held — other target**            | A bot request into another branch, left untouched                                                                                   |

**"Could not run" is never folded into "nothing to do".** A skill that could not reach the forge, read a registry or find its tool reports that itself; the pass repeats it under what it could not establish, in the skill's words.

## Schedule

Opt-in, per step, and only for the three scheduled modes — **status**, **due only** and **a forced step**. The ordinary pass neither reads nor writes any of it. [`templates/schedule.sh`](templates/schedule.sh) is the whole mechanism.

```sh
# $skill is this skill's own directory. Run from inside the repo; --base defaults to pr.base.
sh "$skill/templates/schedule.sh" status          # one line per scheduled step, then the verdict
sh "$skill/templates/schedule.sh" check           # the verdict alone — what a loop or scheduler runs
sh "$skill/templates/schedule.sh" record <step> <outcome> [--note "<what was held>"]
```

| Exit | `check` / `status`                                                                                       | `record`     |
| :--- | :------------------------------------------------------------------------------------------------------- | :----------- |
| `0`  | **due** — at least one scheduled step; the last line names them (`due: update-deps write-docs`)          | recorded     |
| `10` | **nothing to act on** — nothing due, no schedule configured, or the skill is switched off; it says which | —            |
| `11` | **unknown** — no base, the base not in this clone, a corrupt log, no `jq`, a schedule of another shape   | not recorded |
| `2`  | a call it cannot serve — a bad verb, an unknown step or outcome                                          | the same     |

**A caller starts an agent on `0` only, and reads only `10` as nothing to act on.** Every other exit, a crash included, is unknown — reported, never folded into either. `check`, `status` and `steps` write nothing: no log, no directory, no ref.

### The steps and what makes them due

**The schedule at `HEAD`** must match the run's active profile and base. Working-tree changes can drop a step or lengthen its interval. `status` identifies additions as uncommitted. A step is due on its first run in the clone, after its interval or after a relevant path changes since its reference run. The script reads the local and last-fetched origin base, using paths from the repository root. Steps without paths use only the interval.

| Step                       | Relevant paths                                                                                                                                                                |
| :------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `triage-security`          | none — interval only                                                                                                                                                          |
| `merge-deps`               | none — interval only                                                                                                                                                          |
| `update-deps`              | none — interval only                                                                                                                                                          |
| `tituskirch-skills-setup`  | `.tituskirch-skills.json` `.tituskirch-skills.yaml` `.tituskirch-skills.yml`                                                                                                  |
| `sync-manifest-links`      | `.tituskirch-skills.json` `.tituskirch-skills.yaml` `.tituskirch-skills.yml` and the manifest patterns below                                                                  |
| `write-agent-instructions` | `AGENTS.md` `CLAUDE.md` `GEMINI.md` `.cursorrules` `.cursor/rules` `.github/copilot-instructions.md` `package.json`                                                           |
| `write-contributing`       | `CONTRIBUTING.md` `.tituskirch-skills.json` `.tituskirch-skills.yaml` `.tituskirch-skills.yml` `package.json` `commitlint.config.*` `.commitlintrc*` `.github/ISSUE_TEMPLATE` |
| `compact-readme`           | `README.md`                                                                                                                                                                   |
| `write-docs`               | `docs`                                                                                                                                                                        |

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

`schedule: true` gives alerts and dependencies 7 days and other steps 30 where their signals are committed at `HEAD`. Manifest paths match at any depth, excluding conventional dependency, output and fixture directories. The scheduler uses committed filenames as signals. The step resolves actual package ownership and link support before editing. A map replaces the defaults. List each desired step with `days`.

### The run log

`<git common dir>/tituskirch-skills/maintain-repo/runs.log` is local to the clone and shared by its worktrees. Each line is scoped to a base. It records the local base and `origin/<base>` tips as comma-separated full object IDs, omitting a tip the other contains. A change is new if neither tip reaches it. Bad shapes, unknown steps and invalid IDs make `check`, `status` and `record` report the line and exit `11` before an append. The log still reads `tituskirch-skills-config` and `configure-tituskirch-skills` as `tituskirch-skills-setup`. Config and `record` accept the current name only.

Invalid schedules give exit `11` before any append. Require `maintainRepo` absent, `false` or an object containing only optional `schedule`. Accept a boolean or a map of exact step names to objects containing only integer `days` ≥ 1. Absent, empty or `false` schedules nothing.

Record one final outcome per attempt, including missing or disabled skills. Other skips leave the step due. For `triage-security`, record `unchanged` if any alert list completed, `held` if all were inaccessible, disabled or unsupported, `failed` if transient failures left none complete. Use only aggregate gaps in `--note`. Report CodeQL errors independently. A completed report with gaps can continue to bot requests.

| The step ended …                                              | `record` outcome | Baseline | Wakes a worker again                                                                   |
| :------------------------------------------------------------ | :--------------- | :------- | :------------------------------------------------------------------------------------- |
| **ran — changed**                                             | `changed`        | advances | at the next interval or relevant change                                                |
| **ran — nothing to do**, **reported**                         | `unchanged`      | advances | at the next interval or relevant change                                                |
| **stopped**, **stopped — gate unavailable**                   | `failed`         | stays    | yes — the step is still due                                                            |
| **declined**                                                  | `declined`       | stays    | yes — the step is still due                                                            |
| **held** as a whole — unattended, not installed, switched off | `held`           | stays    | no — only when its interval elapses from the hold, or a relevant change lands after it |
| **skipped — nothing to reconcile**, **worker unavailable**    | not recorded     | stays    | yes — the step is still due                                                            |
| **skipped — not asked for**                                   | not recorded     | —        | —                                                                                      |

A step that ran and **held part** of its work — merges, majors or manifest link replacements — records `changed` or `unchanged` with `--note` naming what it held.

### Unattended

Under `attended: false` ([Attended or not](#attended-or-not)) a scheduled run takes **only the part of a step its own skill can be limited to**, and holds the merges and the major updates:

| Step                  | Runs, limited to                                    | Held for a human                                            |
| :-------------------- | :-------------------------------------------------- | :---------------------------------------------------------- |
| `triage-security`     | aggregate report only                               | all filing                                                  |
| `merge-deps`          | triage and report — the pass passes "merge nothing" | every merge, whatever `mergeDeps.merge` and `confirm` allow |
| `update-deps`         | its default range — the pass passes "no majors"     | every major, reported by the skill                          |
| `sync-manifest-links` | fill missing links only                             | replacements of set links                                   |
| other steps           | apply each skill's unattended rules                 | whatever that skill holds                                   |

**A standing approval permits; it does not make scheduled upkeep perform.** `mergeDeps.merge` is no reason for a scheduled pass to merge. **A step whose skill cannot enforce the limit is held as a whole**: recorded `held`, not run.

## Steps as workers

Alert reporting stays in this session. For configured steps use `launcher`. The pass owns verification, commit and report.

```json
{
  "launcher": "hc",
  "agents": {
    "roles": {
      "dependencies": {
        "escalate": ["claude:haiku@medium", "claude:opus@high"]
      },
      "reasoning": { "run": "claude:sonnet@medium" }
    }
  }
}
```

| Entry                              | The step runs as                                                                      |
| :--------------------------------- | :------------------------------------------------------------------------------------ |
| absent or own `false`              | this session                                                                          |
| `run`                              | that one worker                                                                       |
| `escalate`, dependency steps       | the first worker, and the second where the first hands on — [escalation](#escalation) |
| legacy own `escalate`, other steps | this session. Report that the entry **has no effect**                                 |

### Before the plan is confirmed

Resolve with `--with-provenance`. Handle absence and own `false` first. On non-dependency steps, set aside a legacy object containing only an `escalate` worker pair if it comes from the step itself (no role `sourcePath`). Otherwise require an object with just `run`, or just `escalate` on dependency steps. An escalation pair inherited by non-dependency steps is invalid.

Check assigned workers, including both escalation slots, using **Launching a worker** in **Optional** `implement-issue`'s REFERENCE. Attended confirmations require the visible `hc` terminal. On invalid shape, failed launch check or unavailable launch table, mark the step **skipped — worker unavailable**. Report the entry, source key, layer, profile and failed check. Use no substitute.

### Starting and reading a worker

The worker runs in the pass's checkout, one at a time, never elsewhere. Its prompt asks it to run the step's skill and hands over, as data:

- the **skill** and the **request** from the step table;
- all **limits** from the request and [scheduled run](#unattended), the pass’s only allowed target branch for bot requests and any safe, reusable aggregate result;
- the checkout, profile, any caller-owned tree lock for manifest links and the instruction to leave commits to the pass;
- its role, order, any earlier attempt and required result below. Include assessment and failure criteria for both [escalation](#escalation) workers.

Keep the same limits and base on escalation. Under `hc` pass the profile and require the worker to compare it before writing.

**Under `hc`, run, wait, read** — as the queues do. Attended, a worker that waits for input is waiting on the step's plan: the pass names its terminal for the human to attach to, and waits on. Unattended there is nobody to answer, so a worker waiting for input is **indeterminate**.

**The worker ends with a step result**, the last thing in its output:

```json
{
  "step": "update-deps",
  "outcome": "done",
  "failed": null,
  "reason": "3 minor bumps"
}
```

| `outcome`  | The worker                                                             |
| :--------- | :--------------------------------------------------------------------- |
| `done`     | did what it was asked, or found nothing to do                          |
| `declined` | the human said no to its skill's plan                                  |
| `handOn`   | first of an escalation: assessed the task as hard and changed nothing  |
| `failed`   | a command failed — `failed` names it: an install, a lockfile, a merge  |
| `blocked`  | ended without finishing what it was asked, for a reason `reason` names |

Use `failed: null` or supply the command, exit status and last safe output lines. For an identified bot request include the number and full head SHA. Never include alert payloads or diagnostics.

```json
{
  "step": "merge-deps",
  "outcome": "failed",
  "failed": {
    "command": "pnpm verify",
    "exit": 1,
    "request": 412,
    "head": "<full SHA>",
    "output": "2 tests failed: …"
  },
  "reason": "#412 verifies red on its own head; held, nothing of it merged"
}
```

**The result says what to check; the tree and the gate decide.** The pass reads the tree and runs the gate itself after every worker, as after a step in its session, and a green the worker reports counts only by the same rule. **A missing or malformed result, or an indeterminate worker, is no trigger and no outcome**: the pass stops, says where the tree stands, and leaves the worker's terminal for the operator.

### Escalation

Only `merge-deps` and `update-deps` escalate. Run at most two workers, cheapest first.

1. Before planning or changing anything, the first worker assesses difficulty. Do routine patch or minor work. Hand hard cases such as breaking changes, many packages or known trouble spots to the second worker immediately (`handOn`).
2. Hand on a red gate, failed command or `blocked` outcome. A bot request whose own head verifies red counts as `failed` even on a clean pass tree. Keep it unmerged and include the request, head, command and safe output. Conflicts follow the step’s own rules. A major awaiting confirmation or a decline does not escalate. Missing results stop the pass.
3. Give the second worker the same tree, diff, untracked files, failures and completed merges. It may build on the first attempt or start over. Keep merges and hold affected requests until reassessment clears them.
4. A second failure or `blocked` result [stops the pass](SKILL.md#4-stop--and-leave-it-readable) for a human even with a clean tree and green gate. Identify any failing request, head and check. Report both attempts and the reason for escalation. Log only the final outcome.

## The report

```text
## TL;DR
On dev, 4 steps changed files, 3 found nothing to do, 1 reported alerts, 1 was skipped. Gate green
after every step. 5 commits ahead of origin/dev — nothing was pushed. One decision needed:
the held major below. Secret scanning unknown.

## Steps
1 triage-security    reported              3 Dependabot, 0 code, secrets unknown, CodeQL ok
2 merge-deps         ran — changed         3 requests merged, 1 major left open
3 update-deps        ran — changed         a1b2c3d  chore(deps): …
                     claude:haiku@medium handOn (breaking-change note) → claude:opus@high done
…

## Held, and why
## Missing — not created
## Needs you
```

- **A step's own report is not repeated in full** — one line per step, plus what it held, what it could not establish and its gap report. The detail was already shown when the step ran.
- **The headings are in the run's language**; outcomes keep their words in every language, so two reports can be compared.
- **After a stop, the report says where the tree stands**: which files are modified, which step they belong to, and that no later step ran. After a red gate that followed a merge it says instead **what is on the forge**: which requests landed on which branch, and that the base there is red — a merge is not a change waiting in the tree.

## Config

This skill owns `maintainRepo` and reads six root keys from the [resolved config](#reading-the-config). Each step reads its own settings.

| Key                     | Effect                                                                                                                               |
| :---------------------- | :----------------------------------------------------------------------------------------------------------------------------------- |
| `pr.base`               | the branch the pass runs on, and the base the run log is scoped to; unset means ask, never guess                                     |
| `verify`                | the repo's gate, run between steps ([contract](#running-the-repos-checks))                                                           |
| `verifyRefs`            | the Git refs the gate reads, carried into its runner ([contract](#running-the-repos-checks))                                         |
| `language`              | the language of the pass plan and the report; a reply follows the conversation                                                       |
| `attended`              | Scheduled limits at `false` are listed under [Unattended](#unattended)                                                               |
| `agents.<step>`         | the worker a step runs as — `run`, or `escalate` for dependency steps; absent → this session ([Steps as workers](#steps-as-workers)) |
| `launcher`              | how a step's worker starts: `builtin` (default) or `hc`; read only where a step has an `agents` entry                                |
| `maintainRepo.schedule` | `true` — the default intervals — or per step `{ "days": <n> }`; opt-in, `false` is the recorded decline ([Schedule](#schedule))      |
| `maintainRepo`          | `false` disables the skill for the repo; absent is not disabled                                                                      |

```json
{
  "maintainRepo": {
    "schedule": {
      "triage-security": { "days": 7 },
      "merge-deps": { "days": 1 },
      "update-deps": { "days": 7 },
      "write-docs": { "days": 30 }
    }
  }
}
```

This skill keeps **no cache**. The ordinary pass keeps no state between runs: what it did is in the commits and in its report. The scheduled modes keep one thing, the [run log](#the-run-log), local to the clone.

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

<skills-verify>

## Running the repo's checks

Use the root `verify` key. At the run's first config read, resolve values and provenance together.
Keep the result internal and reuse it for every gate, including tiers. Keep any `--repo` and config
path the skill specifies.

```sh
resolution=$(sh "$skill/templates/resolve-config.sh" --with-provenance) || exit
resolved='{}' refs_layer=
if [ -n "$resolution" ]; then
  resolved=$(printf '%s' "$resolution" | jq -c '.config') || exit
  refs_layer=$(printf '%s' "$resolution" | jq -r '.keys[] | select(.path == ["verifyRefs"]) | .layer') || exit
fi
verify=$(printf '%s' "$resolved" | jq -er '.verify // empty' 2>/dev/null) || verify=
```

**Only where it is absent, `null` or unreadable, detect it.** Take the first that exists:

| Where to look                        | In this order               |
| :----------------------------------- | :-------------------------- |
| `package.json` → `scripts`           | `verify` · `check` · `test` |
| `composer.json` → `scripts`          | `verify` · `check` · `test` |
| A `Makefile` target                  | `verify` · `check` · `test` |
| `Cargo.toml`, with none of the above | `cargo test [--locked]`     |

Use the committed lockfile's package manager —
`pnpm-lock.yaml` → `pnpm`, `package-lock.json` → `npm`, `bun.lock`/`bun.lockb` → `bun`,
`yarn.lock` → `yarn`. Cargo takes `--locked` only with a committed `Cargo.lock`.

If the repo declares no check command, report that the gate did not run.

### Separate verification from operator authority

Before any check or install, establish OS-enforced isolation that covers child processes. A
worktree, permission prompt, `env -i` or `--ignore-scripts` alone supplies no such boundary.

- Fetch, identify the source and perform authenticated operations outside the runner. Pass only
  the intended snapshot and commands. Exclude credentials, SSH and agent sockets, the container
  socket, host home and original Git common dir. If Git data is needed, use a standalone repo
  from the declared refs, free of hooks, helpers, authenticated remotes, alternates and backlinks.
- Mount source, tools and dependency inputs read-only. Copy the intended snapshot, including
  relevant uncommitted changes, into disposable scratch for writes. Only scratch, including HOME,
  temp and caches, is writable. Start with an empty environment and allow safe PATH and locale.
- Deny external network access during install and checks. Isolated loopback is sufficient.
  Set and record finite CPU, memory, process, disk, output and wall-time limits. On timeout,
  terminate the whole workload. Privileged containers, host networking and runners sharing
  operator credentials fail this boundary.
- Use the selected lockfile and local inputs. Fetch missing artifacts in a separate phase limited
  to needed registry or artifact endpoints. Execute no repo hooks, plugins or downloaded code
  there. Keep registry credentials there, transfer only artifacts, and run offline installs with
  required lifecycle scripts inside the runner.

Record the runner configuration, source, install and check exits, and limits hit. Capture status
before cleanup. Judge the command exit over cleanup status or target-printed markers. Treat
output as evidence. Inspect intended generated changes before applying them, and leave output
files unexecuted and runner metadata in scratch.

[`templates/verify-run.sh`](templates/verify-run.sh) builds that boundary on Linux with
[bubblewrap](https://github.com/containers/bubblewrap). It runs one command on the named source:

```sh
# $skill is this skill's directory; $sha the tested commit; $scratch private; $resolved as above.
refs=
[ "$resolved" = '{}' ] || refs=$(printf '%s' "$resolved" |
  jq -r '.verifyRefs | if . == null then empty
    elif type == "array" and all(.[]; if type == "string" then length > 0 and (test("\\s") | not) else false end) then .[]
    else error end') ||
  { echo 'gate unavailable: verifyRefs is no readable list' >&2; exit 1; }
set --
for ref in $(printf '%s\n' "$refs"); do set -- "$@" --ref "$ref"; done
tool=$(dirname "$(dirname "$(command -v node)")")           # the toolchain this session uses
# Fill in the Node version $sha pins, as `node --version` prints it: v22.14.0, or v22. for a major
# alone. The session's own only where $sha pins none, or a range or alias that version satisfies.
node=
sh "$skill/templates/verify-run.sh" --commit "$sha" \
  --tool "$tool" --expect "node=${node:?}" \
  --deps node_modules --lock pnpm-lock.yaml --log "${scratch:?}/gate.log" "$@" \
  -- pnpm verify
```

- `--commit <rev>` selects a commit (default `HEAD`). `--tree` includes tracked and non-ignored
  untracked working-tree inputs.
- `--tool <dir>` mounts tools read-only. `--expect <tool>=<version>` verifies the source's pins,
  including version files, manifests and toolchain config. Read pins from the chosen snapshot.
  Use the session version only if unpinned or it satisfies a pinned range or alias. A mismatch
  is unavailable.
- `--deps <path> --lock <file>` mounts inputs read-only if the lockfile matches byte for byte.
  If an edit or branch switch changed the lockfile or a dependency declaration since the last
  install, pass no `--deps`: install in the same command, `sh -c '<frozen install> || exit; <gate>'`,
  with the offline store mounted read-only as `--input <dir>`.
- Pass one `--ref <ref>` per effective root `verifyRefs` entry. A repo-local override follows
  profile merge order and replaces the list. Absent, null or empty means no refs or Git metadata.
  The runner snapshots the last-fetched ref histories in a standalone repo at the source's HEAD.
  An unreadable list, unresolved ref or missing history is unavailable. Use no fetch or fallback.

Snapshot creation runs no filter drivers or hooks and reads only repo Git config. `--commit`
omits submodule files. See the script header for limits.

Exit `0` is **green** (command passed inside the boundary), `1` is **red** (command failed there)
and `3` is **unavailable** (boundary, input, toolchain or resource limit prevented the required run).
A correctly provisioned install or test failure is red. Missing offline dependencies or omitted
submodule files that caused a failure mean unavailable.

Use a fresh private log per attempt. Inspect it if the diagnostic is insufficient. Report missing
or truncated evidence, the JSON verdict and reason, and the layer and refs of a local
`verifyRefs` override, including an explicit empty one. Redact secrets.

An equivalent container, VM or client sandbox must provide every control above and record
source, toolchain and command exit. Without that boundary or required inputs, report
"gate unavailable" and the missing capability. Halt actions requiring a passing gate. Use no
native fallback with operator privileges.

</skills-verify>
