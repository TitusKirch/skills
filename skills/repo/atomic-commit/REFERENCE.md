# atomic-commit — Reference

Detailed mechanics for the [SKILL.md](SKILL.md) workflow.

## Detecting conventions

Run these against the actual repo before planning — the goal is to commit the way this repo already commits.

### Convention cache

Conventions change rarely and are identical on every branch, so persist them per-repo instead of re-detecting every run. This file is **shared with other TitusKirch skills** (`pull-request` reads the same convention for its PR title); it holds only the genuinely shared convention block, so either skill can rewrite it in the same schema — last writer wins, no coordination needed.

- **Location** — `$(git rev-parse --git-common-dir)/tituskirch-skills/conventions`. The owner-namespaced directory (`tituskirch-skills/`, matching the plugin name) lives in the _common_ git dir — shared by every branch and linked worktree, outside the working tree, never tracked — so the cache survives branch switches and can't be committed by accident. Create the directory before writing (`mkdir -p`).
- **Migration** — the old flat `$(git rev-parse --git-common-dir)/atomic-commit-cache` is obsolete. Don't read it; just re-detect once into the new path. Optionally `rm -f` the old file when writing the new one.
- **Validity — two halves, two rules.** The cache holds two kinds of value. **What the commitlint config says** — its limits, its enums, the preset it extends — is valid while the config file's hash matches, **at any age**. **What was read off the history** — scopes on or off, the types and scope words in use, the message language — is valid for **three days** (259200 s) whatever the hash says: a new scope, a rename or a switch of language arrives through commits, and no config file changes when it does. A matching hash with an old sample means: keep the rules, sample the history again, rewrite the cache.
- **Never the last word on a scope.** A change whose path names a scope the cached vocabulary does not hold → sample the history now, before calling the scope new.
- **Transparency** — when reusing, label it in the plan header, e.g. `Conventions (cached, 2d ago): …`, so staleness stays visible and the user can force a refresh.

Read and validate:

```bash
# convention-cache:begin
cache="$(git rev-parse --git-common-dir)/tituskirch-skills/conventions"
mkdir -p "$(dirname "$cache")"
now=$(date +%s)

# The commitlint config, by NAME — no glob. A pattern that matches nothing is an error in
# zsh and takes the whole command with it: with `commitlint.config.js` present and no
# `.commitlintrc*`, a globbing `ls` found neither.
cfg=
for f in commitlint.config.js commitlint.config.cjs commitlint.config.mjs \
  commitlint.config.ts commitlint.config.cts commitlint.config.mts \
  .commitlintrc .commitlintrc.json .commitlintrc.yaml .commitlintrc.yml \
  .commitlintrc.js .commitlintrc.cjs .commitlintrc.mjs \
  .commitlintrc.ts .commitlintrc.cts .commitlintrc.mts; do
  if [ -f "$f" ]; then
    cfg=$f
    break
  fi
done
if [ -n "$cfg" ]; then
  hash=$(cksum "$cfg" | cut -d' ' -f1)
elif grep -q '"commitlint"' package.json 2>/dev/null; then
  hash=$(cksum package.json | cut -d' ' -f1)
else
  hash=none
fi

# (`history` is a read-only parameter in zsh — hence the longer names.)
from_config=miss
from_history=miss
if [ -f "$cache" ]; then
  detected_at=$(grep '^detected_at=' "$cache" | cut -d= -f2)
  cached_hash=$(grep '^commitlint_hash=' "$cache" | cut -d= -f2)
  age=$((now - ${detected_at:-0}))
  # What the commitlint config says stays true while that file does: reuse it at any age.
  if [ "$hash" != none ] && [ "$hash" = "$cached_hash" ]; then from_config=hit; fi
  # What was read off the history — scopes on or off, the types and scope words in use,
  # the language — is as old as the sample, whatever the config's hash says: three days.
  if [ "$hash" = "$cached_hash" ] && [ "$age" -lt 259200 ]; then from_history=hit; fi
fi
echo "rules=$from_config history=$from_history"
# convention-cache:end
```

`rules=hit` → skip the commitlint recipes below. `history=hit` → skip the history samples. Anything else is detected again and written back.

Write after a fresh detection (simple `key=value` lines — read back with `grep '^key=' "$cache" | cut -d= -f2-`, no `jq` needed):

```bash
cat > "$cache" <<EOF
detected_at=$now
commitlint_hash=$hash
commitlint=@commitlint/config-conventional
header_max_length=100
body_max_line_length=100
scopes=yes
scope_count=47/50
types=feat fix docs chore ci
scope_vocab=write-readme atomic-commit ci dependabot changelog
language=en
EOF
```

`detected_at` is when the **history** was sampled. `header_max_length` and `body_max_line_length` are the **effective** commitlint limits ([below](#commitlint-config)) — 100 each under `@commitlint/config-conventional` unless the repo overrides them; `pull-request` reuses the first for its titles without reading commitlint again.

### Scope usage

```bash
git log --pretty='%s' -n 80 | grep -cE '^[a-z]+\([^)]+\)!?:'   # scoped subjects
git log --pretty='%s' -n 80 | grep -cE '^[a-z]+(\([^)]+\))?!?:' # all conventional subjects
```

- ≥ ~60% scoped → **use scopes**.
- ≤ ~40% scoped → **omit scopes**.
- In between, or fewer than ~10 conventional commits → check commitlint: a non-empty `scope-enum` means use scopes; otherwise default to no scope unless the changes map cleanly to packages/areas.

### Types in use

```bash
git log --pretty='%s' -n 200 | sed -E 's/^([a-z]+).*/\1/' | sort | uniq -c | sort -rn
```

Prefer types already present in the history over introducing new ones.

### Scope vocabulary

```bash
git log --pretty='%s' -n 200 | grep -oE '^[a-z]+\([^)]+\)' | sed -E 's/^[a-z]+\(([^)]+)\)/\1/' | sort | uniq -c | sort -rn
```

Reuse an existing scope when the change touches the same area. For a new area, infer the scope from the path: the package/app/dir name, or the single feature folder being touched (e.g. a skill name, a workspace package).

### commitlint config

**Ask commitlint for the effective config** — the presets it extends and the repo's overrides, resolved — wherever the repo has it installed:

```bash
# effective-commitlint:begin
node_modules/.bin/commitlint --print-config json 2>/dev/null |
  jq -c 'def on($r): ($r // [0]) | if .[0] == 0 then null else .[2] end;
         .rules | {header: on(."header-max-length"), body: on(."body-max-line-length"),
                   types: on(."type-enum"), scopes: on(."scope-enum")}'
# effective-commitlint:end
```

A rule that is switched off (level `0`) or absent prints `null`: no limit, no enum. **Reading the config file instead is the fallback, and it is a guess about presets**: no commitlint installed, or one too old to print JSON → look in priority order — `commitlint.config.{js,cjs,mjs,ts,cts,mts}` → `.commitlintrc` / `.commitlintrc.{json,yaml,yml,js,cjs,mjs,ts,cts,mts}` → a `"commitlint"` key in `package.json` — and where it extends `@commitlint/config-conventional`, apply that preset's defaults unless the file overrides them: the standard type list (below), a non-empty subject, **header ≤ 100 chars** (`header-max-length`), **body and footer lines ≤ 100 chars**, lowercase type and scope, no trailing period, and a subject that is not sentence-, start-, pascal- or upper-case. An 80-character header is legal under that preset; a limit of 72 is a convention of other tools, not a rule this hook enforces — shorten for readability, never because of it.

Write multi-line bodies with real line breaks (e.g. `git commit -m "subject" -m $'line one\nline two'`, or a message file with `-F`) and wrap each line to the body limit. A body written as one long paragraph is the most common hook rejection — `body-max-line-length` counts every line, including the body you pass via a single `-m`.

### Language

```bash
git log --pretty='%s' -n 30
```

If subjects are consistently in another language, match it. Otherwise write English (the Conventional Commits norm).

> Worked detection example — this very repo: `commitlint.config.js` extends `@commitlint/config-conventional`; history shows `feat(write-readme):`, `ci(dependabot):`, `docs(changelog):` → scopes **on**, scope vocabulary = skill names + areas (`ci`, `dependabot`, `changelog`), language **English**.

## Config

`.tituskirch-skills.json` at the repo root (`$(git rev-parse --show-toplevel)`) is an optional, committed config shared across TitusKirch skills. Absent → behave exactly as before. **Resolve it before reading it** — [Reading the config](#reading-the-config) is the single statement of how, including what happens when `jq` is absent. Resolution per setting: **config → detected/native → built-in default**.

Keys this skill reads:

| Key                   | Effect                                                                                           |
| :-------------------- | :----------------------------------------------------------------------------------------------- |
| `commit.language`     | commit-message language — any code/name (e.g. `en`, `de`) or `match`; overrides root + detection |
| `language` (root)     | shared default language; used when `commit.language` is unset                                    |
| `commit.scopes`       | force scope usage — `true` (always) / `false` (never) / `"auto"` (detect, the default)           |
| `commit.scopeVocab`   | preferred scope vocabulary (`string[]`), unioned with the detected scope words                   |
| `commit.instructions` | free-text wording guidance for the message (subject/body)                                        |

```bash
# $resolved comes from the resolver — see "Reading the config" in this file.
lang=$(printf '%s' "$resolved" | jq -er '.commit.language // .language // empty' 2>/dev/null) || lang=
scopes=$(printf '%s' "$resolved" | jq -er '.commit.scopes // empty' 2>/dev/null) || scopes=          # true|false|auto
scope_vocab_cfg=$(printf '%s' "$resolved" | jq -er '(.commit.scopeVocab // []) | join(" ")' 2>/dev/null) || scope_vocab_cfg=
instructions=$(printf '%s' "$resolved" | jq -er '.commit.instructions // empty' 2>/dev/null) || instructions=
```

**commitlint stays on top.** `commit.scopes` / `commit.scopeVocab` are _soft_ preferences that only fill a detection gap (thin history, an intended-but-unused vocabulary). They never override a commitlint rule the `commit-msg` hook enforces: if `scope-enum` exists, drop any `commit.scopeVocab` entry not in it; if `scope-empty` forbids/requires scopes, it beats `commit.scopes`. Format rules the hook owns — `header-max-length`, `body-max-line-length`, `subject-case` — have **no** config key on purpose: duplicating them here would create a second source of truth that can diverge from the hook. Set those in commitlint. `commit.instructions` is likewise additive — it shapes wording, never the guardrails.

`language` is a shared root key (it also drives `pull-request` and `issue`); `commit.language` overrides it for commit messages, mirroring `pr.language` / `issue.language`. `commit.instructions` mirrors `pr.instructions` / `issue.instructions`. Full schema: the repo-root `tituskirch-skills.schema.json`.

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

## Release-gated repos

Some repos ship only on a release, and **release-please cuts a release only for `feat:` (minor) and `fix:` (patch)** — `refactor`/`chore`/`perf`/`ci`/`docs`/`style`/`test`/`build` produce no version bump and no release. release-please's mapping is fixed; `changelog-sections` only changes changelog display, `versioning` only the bump size — the commit type is the only lever.

So when a repo uses release-please (detect via `release-please-config.json`, `.release-please-manifest.json`, or a workflow that runs `googleapis/release-please-action`):

- **When in doubt, `feat`/`fix` — never `refactor`.** The error is asymmetric: a change mis-typed `refactor` is silently dropped from the release and the changelog, while an over-typed `feat`/`fix` only adds a changelog line. Bias hard toward `feat`/`fix` whenever a change _could_ plausibly matter to a consumer.
- **Type by effect, not by how the diff looks.** A change that alters behavior or deployed/rendered state must be `feat`/`fix` so it actually ships — even if it reads like a restructure. This bites hardest in IaC/config (Terraform/OpenTofu, Helm, k8s YAML), where renaming or reordering can change the applied result (a rename can mean destroy + recreate), but it applies to ordinary code too.
- **When the changed files _are_ the shipped product, improving them is `feat`/`fix`.** In a skills, library, template, or docs-as-product repo the content _is_ the release — clarifying a description, tightening guardrails, deduping a body, or adjusting an API are user-facing improvements that belong in the changelog. Typing them `refactor` ships the work invisibly, which is the mistake this rule exists to prevent.
- **`refactor` is the narrow exception, not the default.** Reserve it for changes you are certain are effect-free and invisible to consumers (internal restructure of non-shipped code); even then, when unsure, prefer `feat`/`fix`.
- **Dependency bumps, by release relevance.** A **runtime** dependency that should reach users → `fix` (release-please's own maintainers do exactly this: `fix: bump deps for security alerts`). A **dev-/CI-only** bump → `chore` (intentionally no release). Avoid `feat(deps)` — it over-inflates the minor; `build(deps)`/`chore(deps)` ship nothing, which is correct only for dev/CI deps.
- **Prod may be gated on the release.** A `deploy-prod` that runs only on `release_created` never sees a non-releasable type, so a shipping change mis-typed `chore`/`refactor` never reaches production — one more reason to bias `feat`/`fix`.
- Advisory, not blocking: surface the type choice in the plan and offer to re-type. There is **no config switch** — the rule keys purely off release-please being present.

## Type catalogue (Conventional Commits)

| type     | use for                                                 |
| :------- | :------------------------------------------------------ |
| feat     | a new user-facing capability                            |
| fix      | a bug fix                                               |
| docs     | documentation only                                      |
| refactor | code change that neither fixes a bug nor adds a feature |
| perf     | a performance improvement                               |
| test     | adding or correcting tests                              |
| build    | build system or dependencies                            |
| ci       | CI configuration / pipelines                            |
| chore    | maintenance that touches neither src nor tests          |
| style    | formatting/whitespace, no change in code meaning        |
| revert   | reverts a previous commit                               |

`feat!:` / `fix!:` (or a `BREAKING CHANGE:` footer) marks a breaking change.

## Atomic grouping heuristics

Split the diff so each commit is the smallest change that stands on its own:

- **Separate by intent** — feature ≠ fix ≠ refactor ≠ docs ≠ tooling. Two intents = two commits.
- **Separate mechanical from meaningful** — a wide rename/format pass gets its own commit, away from logic changes, so review stays readable.
- **Keep a change with its enablers** — a new dependency plus the code that uses it can share a commit if the code is meaningless without it; otherwise split (deps first).
- **Tests with or after the code** — same commit when they are the proof of the feature; a separate `test:` commit when added for pre-existing code.
- **Order for a clean history** — prerequisites (config, deps, scaffolding) first, the feature in the middle, docs/chore last; each commit ideally leaves the tree building.

## Hunk-level staging

When one file holds changes that belong to different commits, stage only the relevant hunks.

### Preferred — build a partial patch and apply it to the index

1. Inspect the file's diff with context:
   ```bash
   git diff -- path/to/file
   ```
2. Write a patch keeping only the wanted hunks — preserve the `diff --git`, `index`, `---`/`+++`, and the chosen `@@ … @@` headers verbatim; drop the rest.
3. Apply just those hunks to the index, verify, commit:
   ```bash
   git apply --cached partial.patch
   git diff --cached --stat            # confirm only the intended hunks are staged
   git commit -m "type(scope): …"
   ```
   Add `--recount` to `git apply` if you trimmed context lines and the counts no longer match.
4. Repeat for the next commit's hunks; the rest stays in the working tree.

**Keep patch files out of the working tree** — beside the convention cache, in `$(git rev-parse --git-common-dir)/tituskirch-skills/`. A patch lying in the tree is an untracked file the next `git add` takes along.

**`git commit` commits the whole index.** The three lines above are right only while nothing else is staged. Where somebody staged something before this run — in this file or in any other — it would ride along in the first commit: use the recipe below instead.

### Committing beside somebody else's staging

What was staged before the run is a selection somebody made. It is not in this session's commits unless the human says so for that hunk — and it is still staged when the run ends. `git commit <path>` cannot do that for a file both parties changed: it commits the path's whole working-tree content. So the earlier staging is **set aside, and put back**: saved as a patch, taken out of the index, and re-applied once the commit exists. The working tree is never touched.

```bash
# beside-staging:begin
# commit_beside <dir for the patches> <message file> <command that stages this commit…>
#   commit_beside "$dir" "$dir/msg" git apply --cached "$dir/retry.patch"   # hunks of a file
#   commit_beside "$dir" "$dir/msg" git add src/retry.ts src/cli.ts         # whole files
commit_beside() {
  dir=$1
  msg=$2
  shift 2
  # 1. What is staged right now is not this session's. Save it, then take it out of the
  #    index — the index only.
  git diff --cached --binary > "$dir/kept.patch"
  if [ -s "$dir/kept.patch" ]; then
    git apply --cached -R "$dir/kept.patch" || return 1 # nothing has changed yet
  fi
  # 2. Stage this commit's group, and note exactly what that was.
  if ! "$@"; then
    git diff --cached --binary > "$dir/mine.patch"
    [ ! -s "$dir/mine.patch" ] || git apply --cached -R "$dir/mine.patch"
    [ ! -s "$dir/kept.patch" ] || git apply --cached "$dir/kept.patch"
    echo 'not staged: the group does not apply without the pre-staged changes — index as found' >&2
    return 1
  fi
  git diff --cached --binary > "$dir/mine.patch"
  # 3. Commit. The hooks see an index that holds this group and nothing else.
  if git commit -q -F "$msg"; then
    # 4. Put back what was staged before, on top of the new commit.
    if [ -s "$dir/kept.patch" ] && ! git apply --cached "$dir/kept.patch"; then
      echo "committed — the pre-staged changes no longer apply on top; they are still in the working tree, and their patch is $dir/kept.patch" >&2
      return 3
    fi
  else
    # A hook said no. Un-stage the group and put the earlier staging back: index as found.
    if ! git apply --cached -R "$dir/mine.patch"; then
      echo "rejected — and a hook changed the index on the way; the earlier staging is in $dir/kept.patch" >&2
      return 4
    fi
    [ ! -s "$dir/kept.patch" ] || git apply --cached "$dir/kept.patch"
    echo 'rejected: nothing was committed — index and working tree are as they were found' >&2
    return 1
  fi
}
# beside-staging:end
```

**Run it a line at a time** — it is written as one function so that it can be tested as one piece; every line is a command of its own.

- **The group's patch is taken before step 1**, from `git diff -- <file>`: the diff between the index as found and the working tree, trimmed to this commit's hunks.
- **Hunks that touch the same lines cannot be committed apart.** Where this session's hunk sits inside the context of a pre-staged one, step 2 fails and the index is put back as found. That is a question for the human — which goes first, or both in one commit — not something to force with `--3way`.
- **What "still staged" means afterwards.** The same lines added and removed, in the same files. The patch header's `index` line names other blob ids than before, because the file's committed base moved under it — so compare the hunks, not the bytes of `git diff --cached`.
- **After a rejected commit the index is byte-identical** to what was found: HEAD did not move, so nothing could shift.

### Fallback — drive interactive add non-interactively

```bash
printf 'y\nn\nq\n' | git add -p path/to/file
```

Fragile: the answer sequence must match hunk order and prompts (`y/n/s/e/q`). Prefer the patch method; if you use this, always `git diff --cached` before committing.

### New (untracked) files

`git add -p` won't see them. Use `git add -N path/to/file` (intent-to-add) so its lines surface as hunks, or just `git add path/to/file` when the whole file belongs to one commit.

## Plan output

Present this before committing:

```text
Conventions (cached, 2d ago): scopes = yes (47/50) · types = feat fix docs chore ci · lang = en · commitlint = @commitlint/config-conventional

Proposed commits:
1. feat(auth): add password-based login endpoint
   ├─ src/auth/login.ts   (new file)
   └─ src/router.ts       (hunk: register POST /login)
   why: the core feature

2. test(auth): cover the login endpoint
   └─ tests/auth/login.test.ts  (new file)

3. docs(readme): document the auth flow
   └─ README.md           (hunk: "## Authentication" section)

Unassigned: none
Already staged, not by this session — left staged as is:
   └─ src/config.ts       (hunk: timeout 30 → 60)
```

In plan-only mode, follow the plan with the runnable commands, e.g.:

```bash
git add src/auth/login.ts
git apply --cached router-login.patch
git commit -m "feat(auth): add password-based login endpoint"
# …repeat per commit
```

## Worked example — a file that mixes concerns

`src/utils.ts` got two unrelated edits in one session: a new `formatDate` helper (the feature) and a fix to an existing `parseId` off-by-one (a bug). Plan:

1. `fix(utils): correct off-by-one in parseId` — only the `parseId` hunk.
2. `feat(utils): add formatDate helper` — only the `formatDate` hunk.

Stage each hunk via the partial-patch method, commit, verify, repeat — leaving the working tree clean at the end.
