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

`.tituskirch-skills.json` at the repo root (`$(git rev-parse --show-toplevel)`) is an optional, committed config shared across TitusKirch skills. Absent → behave exactly as before. **Resolve it before reading it** — [Reading the config](#reading-the-config) is the single statement of how. Resolution per setting: **config → detected/native → built-in default**.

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

The config is `.tituskirch-skills.json` at the **consuming repo's** root — committed, optional, shared by every TitusKirch skill. Absent means detection and built-in defaults, never an error. [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) defines its keys, types and defaults.

**Read it through [`templates/resolve-config.sh`](templates/resolve-config.sh), never from the file**: the script applies the selected profile and the user's private config files, and checks all of them.

```sh
# Fill in this skill's own directory — the path this file was loaded from, not the
# repo being worked on. It is a blank to fill, not a variable that is already set.
skill=/absolute/path/to/this/skill

# The whole config as JSON, the `$resolved` other recipes read. Empty: no config file.
resolved=$(sh "$skill/templates/resolve-config.sh") || exit
[ -n "$resolved" ] || resolved='{}'

# One key with its documented default, and whether a human is there: true or false.
value=$(sh "$skill/templates/resolve-config.sh" --get section.key --default 'the default') || exit
attended=$(sh "$skill/templates/resolve-config.sh" --attended) || exit
```

- **A non-zero exit stops the run.** The script says what is wrong and what fixes it; report that. Carrying on with `{}` would pass the defaults off as the repo's settings.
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
