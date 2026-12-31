# atomic-commit — Reference

Detailed mechanics for the [SKILL.md](SKILL.md) workflow.

## Detecting conventions

### Convention cache

At repo root pass `--refresh` as `$1` on request. Without Python 3.8+ or complete counts inspect `git log -200 --format=%s` directly. Counts are advisory.

```bash
# convention-cache:begin
common=$(git rev-parse --git-common-dir) || exit 1
cache=$common/tituskirch-skills/conventions
mkdir -p "$(dirname "$cache")" || exit 1
hint=
for f in commitlint.config.js commitlint.config.cjs commitlint.config.mjs \
  commitlint.config.ts commitlint.config.cts commitlint.config.mts \
  .commitlintrc .commitlintrc.json .commitlintrc.yaml .commitlintrc.yml \
  .commitlintrc.js .commitlintrc.cjs .commitlintrc.mjs \
  .commitlintrc.ts .commitlintrc.cts .commitlintrc.mts package.json; do
  [ -f "$f" ] || continue
  if [ "$f" != package.json ] || grep -q '"commitlint"' "$f"; then
    hint=$(cksum < "$f" | cut -d' ' -f1)
  fi
  break
done
GIT_NO_LAZY_FETCH=1 python3 -I - "${1-}" "$cache" "$hint" "$(date +%s)" <<'PYTHON'
import os, sys, hashlib, json, re, subprocess as sp
from collections import Counter
from pathlib import Path
from tempfile import NamedTemporaryFile

def miss():
    print('rules=miss history=miss')
    sys.exit()

def git(*args):
    cmd = ['git', '-c', 'core.commitGraph=false', '-c', 'log.showSignature=false']
    try:
        return sp.check_output(cmd + list(args), encoding='utf8').splitlines()
    except (sp.CalledProcessError, UnicodeError):
        miss()

usage, window = 80, 200
source = ['--encoding=UTF-8', '--format=%H %s']
selection = ['-n', str(window), 'HEAD', '--']
pattern = r'^([a-z]+)(?:\(([^)]+)\))?(!?:)?'

def identity():
    return [git('rev-list', *selection), git('replace', '-l', '--format=long'),
            git('config', '--bool', '--default=true', 'core.useReplaceRefs'),
            os.getenv('GIT_NO_REPLACE_OBJECTS'), usage, selection, source, pattern, 1]

ids = identity()
if not ids[0]:
    miss()

_, mode, path, hint, now = sys.argv
cache = Path(path)

def snapshot(config, counts, when):
    tag = hashlib.sha256(json.dumps([ids, config, counts, when]).encode()).hexdigest()
    return json.dumps([config, tag, counts, when]).encode()

old = hit = None
if mode != '--refresh':
    try:
        raw = cache.read_bytes()
        old, _, data, when = json.loads(raw)
        hit = (raw == snapshot(old, data, when) and isinstance(data, dict)
               and data.keys() == {'scoped', 'total', 'types', 'scopes'}
               and 0 <= data['scoped'] <= data['total'] <= min(usage, len(ids[0])))
    except (OSError, ValueError, TypeError, RecursionError):
        pass
if not hit:
    lines = git('log', *source, *selection)
    if [s.partition(' ')[0] if ' ' in s else '' for s in lines] != ids[0]:
        miss()
    rows = [re.match(pattern, s.partition(' ')[2]) for s in lines]
    conventional = [m for m in rows[:usage] if m and m[3]]
    data = dict(scoped=sum(bool(m[2]) for m in conventional), total=len(conventional),
                types=Counter(m[1] for m in rows if m),
                scopes=Counter(m[2] for m in rows if m and m[2]))
    with NamedTemporaryFile(dir=cache.parent, delete=False) as f:
        f.write(snapshot(hint, data, now))
    temp = Path(f.name)
    try:
        if ids != identity():
            miss()
        temp.replace(cache)
    finally:
        temp.unlink(missing_ok=True)
elif ids != identity():
    miss()
print('rules=hit' if hint and hint == old else 'rules=miss', 'history=hit' if hit else 'history=miss')
print(json.dumps(data))
PYTHON
# convention-cache:end
```

`rules=hit` is a hint. Recheck templates, preferences, changed paths, effective rules and release constraints. Version policy changes in `identity`.

### Scope usage

Apply `scope-empty` (`never` requires, `always` forbids), then compatible guidance and explicit `commit.scopes`. For auto, use scoped/total among conventional subjects in the last 80. With about 10 or more, ≥ ~60% favours scopes and ≤ ~40% omission. Thin, mixed or unavailable history leaves this open. Default to omission unless a bounded area or active enum guides selection. An enum alone never requires a scope.

### Types in use

Prefer types observed over 200 subjects.

### Scope vocabulary

Filter guidance, `commit.scopeVocab`, history and changed paths through current rules including the `scope-enum` operator. Prefer established legal aliases covering the group. New skills, packages, apps or bounded areas can supply names. Report rejected preferences and alternatives. Omit optional scopes if necessary. Stop if no required name can be established.

### commitlint config

When commitlint applies, extract its effective rules from the resolved configuration.

```bash
# effective-commitlint:begin
rules=$(node_modules/.bin/commitlint --print-config json) || exit 1
printf '%s\n' "$rules" |
  jq -ec 'def active($r): ($r // [0]) | if .[0] == 0 then null else . end;
          def on($r): active($r) | .[2];
          .rules | objects | {header: on(."header-max-length"), body: on(."body-max-line-length"),
                    types: on(."type-enum"), scopes: on(."scope-enum"),
                    scopeEmpty: active(."scope-empty"), scopeEnum: active(."scope-enum")}'
# effective-commitlint:end
```

Check case, parser and all other active rules. Level zero is off. Without CLI JSON, resolve config, presets and overrides manually. Conventional defaults to 100 characters for header, body and footer lines. Stop and report unknown constraints. Hard-wrap to effective limits. Preview with `cat "$dir/msg" | node_modules/.bin/commitlint` when available. Preserve hooks and rollback.

### Language

```bash
git log --pretty='%s' -n 30
```

For `match`, follow a consistent subject language. Otherwise use the resolved language (default English).

A new `skills/repo/example/SKILL.md` in this repo yields `feat(example): add skill` without registration. The config carries only extra scope names.

## Config

Read the [resolved config](#reading-the-config). Language is independent of the selected convention.

Keys this skill reads:

| Key                   | Effect                                                                                          |
| :-------------------- | :---------------------------------------------------------------------------------------------- |
| `commit.language`     | commit-message language — any code/name (e.g. `en`, `de`) or `match`; overrides root `language` |
| `language` (root)     | shared default language; used when `commit.language` is unset                                   |
| `commit.scopes`       | explicit scope preference (`true` or `false`) or `"auto"` for detection                         |
| `commit.scopeVocab`   | extra scope names compatible with active rules                                                  |
| `commit.instructions` | free-text wording guidance for the message (subject/body)                                       |

```bash
# $resolved comes from the resolver — see "Reading the config" in this file.
if printf '%s' "$resolved" | jq -e '.commit == false' >/dev/null; then
  printf '%s\n' 'atomic-commit is disabled by commit: false.'
  exit 0
fi
lang=$(printf '%s' "$resolved" | jq -er '.commit.language // .language // empty' 2>/dev/null) || lang=
scopes=$(printf '%s' "$resolved" | jq -r '.commit.scopes | select(. != null)' 2>/dev/null) || scopes= # true|false|auto
scope_vocab_cfg=$(printf '%s' "$resolved" | jq -er '(.commit.scopeVocab // []) | join(" ")' 2>/dev/null) || scope_vocab_cfg=
instructions=$(printf '%s' "$resolved" | jq -er '.commit.instructions // empty' 2>/dev/null) || instructions=
```

Apply [scope usage](#scope-usage) independently of [scope vocabulary](#scope-vocabulary). `commit.instructions` guides wording within applicable rules.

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

## Release-gated repos

Apply this advisory only when `release-please-config.json`, `.release-please-manifest.json` or a workflow running `googleapis/release-please-action` identifies release-please. It ships `feat` (minor), `fix` (patch) and breaking changes. `changelog-sections` controls display and `versioning` adjusts bump size.

Use `feat`/`fix` for behavior, deployment, rendering, shipped docs or skills, and when in doubt. Use `refactor` only for changes known to have no consumer-visible effect. Use `fix` for runtime bumps that should ship and `chore` for dev/CI bumps. Release-gated deployments need a shipping type. Explain the type and offer corrections in the plan.

## Bumpthis commit impact

A Bumpthis project has a committed repo-root `bumpthis.toml`, `bumpthis.yaml` or `bumpthis.json`. A user or caller must ask about release impact, or the planned commit must fall under a committed hook, CI job or documented rule about its title's release effect. A config file alone leaves ordinary planning alone.

For each applicable commit, use **Optional** `bumpthis` with the proposed title and established component. Assess established components separately where supported. If selection is unresolved, list the candidates, mark impact unresolved and ask when attended. A commit scope never establishes a component.

Keep the inspection read-only. No staging, temporary commit, tag, publication or configuration change. Use the called skill's compatibility check and report any title rejection it establishes. If the dependency check fails or the skill or CLI cannot complete the inspection, say release impact was not assessed and why. Continue planning without installing anything or applying local bump rules. Repository-required checks still apply.

Put the advisory beside its commit in the plan, including plan-only output:

- **Hypothetical title check** with the exact title, component, findings and prospective bump when supported. Name any limit in assessing a breaking footer.
- **History prediction** only when requested or required. Report it separately with the committed revision and component it covers.

Reassess or mark the result stale when a relevant input changes. Preserve the message and breaking markers. Offer a type correction only when the type misdescribes the change. Commit grouping, scope, wording, staging and hooks stay with `atomic-commit`.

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
   Add `--recount` if you trimmed context lines and the counts no longer match. **Apply from the repository root**: in a subdirectory `git apply` skips every path outside it without an error.
4. Repeat for the next commit's hunks; the rest stays in the working tree.

**Keep the patches and the message out of the working tree**, where the next `git add` takes them along. Each run makes one directory of its own for them, because every linked worktree shares the place:

```bash
# run-dir:begin
shared=$(cd "$(git rev-parse --git-common-dir)" && pwd)/tituskirch-skills
mkdir -p "$shared" && mktemp -d "$shared/run.XXXXXX"
# run-dir:end
```

The path it prints is `$dir` in every command below.

**`git commit` commits the whole index.** Step 3's lines are right only while nothing else is staged. Where somebody staged something before this run, in this file or any other, use the recipe below instead.

### Committing beside somebody else's staging

`git commit <path>` cannot leave the earlier staging out of a file both parties changed: it commits the path's whole working-tree content. So the earlier staging is saved as a patch, taken out of the index, and re-applied once the commit exists. The working tree is never touched.

```bash
# beside-staging:begin
# commit_beside <dir for the patches> <message file> <command that stages this commit…>
#   commit_beside "$dir" "$dir/msg" git apply --cached "$dir/retry.patch"   # hunks: call it from the root
#   commit_beside "$dir" "$dir/msg" git add src/retry.ts src/cli.ts         # whole files
commit_beside() {
  dir=$1
  msg=$2
  shift 2
  # From the root, for the reason above.
  top=$(git rev-parse --show-toplevel) || return 1
  # Submodules are staged changes too, whatever `ignore` or `diff.submodule` make a diff show.
  staged() { git -C "$top" diff --cached --binary --ignore-submodules=none --submodule=short; }
  # 1. What is staged right now is not this session's. Save it, then take it out of the
  #    index — the index only.
  staged > "$dir/kept.patch"
  if [ -s "$dir/kept.patch" ]; then
    git -C "$top" apply --cached -R - < "$dir/kept.patch" || return 1 # nothing has changed yet
  fi
  # 2. Stage this commit's group, and note exactly what that was.
  if ! "$@"; then
    staged > "$dir/mine.patch"
    [ ! -s "$dir/mine.patch" ] || git -C "$top" apply --cached -R - < "$dir/mine.patch"
    [ ! -s "$dir/kept.patch" ] || git -C "$top" apply --cached - < "$dir/kept.patch"
    echo 'not staged: the group does not apply on its own — index as found' >&2
    return 1
  fi
  staged > "$dir/mine.patch"
  # 3. Commit. The hooks see an index that holds this group and nothing else.
  if git commit -q -F "$msg"; then
    # 4. Put back what was staged before, on top of the new commit.
    if [ -s "$dir/kept.patch" ] && ! git -C "$top" apply --cached - < "$dir/kept.patch"; then
      echo "committed — the pre-staged changes no longer apply on top; they are still in the working tree, and their patch is $dir/kept.patch" >&2
      return 3
    fi
  else
    # A hook said no. Un-stage the group and put the earlier staging back: index as found.
    if [ -s "$dir/mine.patch" ] && ! git -C "$top" apply --cached -R - < "$dir/mine.patch"; then
      echo "rejected — and a hook changed the index on the way; the earlier staging is in $dir/kept.patch" >&2
      return 4
    fi
    [ ! -s "$dir/kept.patch" ] || git -C "$top" apply --cached - < "$dir/kept.patch"
    echo 'rejected: nothing was committed — index and working tree are as they were found' >&2
    return 1
  fi
}
# beside-staging:end
```

**Run it a line at a time**: each is a command of its own.

- **The group's patch is taken before step 1**, from `git diff -- <file>`: the diff between the index as found and the working tree, trimmed to this commit's hunks.
- **Hunks that touch the same lines cannot be committed apart.** Where this session's hunk sits inside the context of a pre-staged one, step 2 fails and the index is put back as found. Ask the human which goes first, or both in one; never force it with `--3way`.
- **What "still staged" means afterwards.** The same lines added and removed, in the same files. The patch header's `index` line names other blob ids, because the committed base moved — so compare the hunks, not the bytes.
- **After a rejected commit the index is byte-identical** to what was found.

**Pre-staged hunks the human approved** belong to the group, not to what is put back. Write them to `approved.patch` — `git diff --cached --binary --ignore-submodules=none --submodule=short -- <paths>`, trimmed to those hunks — and take them out of the index first, from the root:

```bash
# approved-staging:begin
git apply --cached -R "$dir/approved.patch" && {
  commit_beside "$dir" "$dir/msg" git apply --cached "$dir/approved.patch" || {
    # Not committed (3 is): stage them again.
    [ $? -eq 3 ] || git apply --cached "$dir/approved.patch"
    false
  }
}
# approved-staging:end
```

A group that holds more than them is a function, as in the [plan](#plan-output).

### Fallback — drive interactive add non-interactively

```bash
printf 'y\nn\nq\n' | git add -p path/to/file
```

Fragile: the answer sequence must match hunk order and prompts (`y/n/s/e/q`). Always `git diff --cached` before committing.

### New (untracked) files

`git add -p` won't see them. Use `git add -N path/to/file` (intent-to-add) so its lines surface as hunks, or just `git add path/to/file` when the whole file belongs to one commit.

## Plan output

Present this before committing:

```text
Conventions (history reused): scopes = yes (47/50) · types = feat fix docs chore ci · lang = en · commitlint = @commitlint/config-conventional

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

In plan-only mode, follow the plan with the runnable commands, per commit. Print [`commit_beside`](#committing-beside-somebody-elses-staging) first, without its comments (an interactive zsh runs them), also where nothing was staged before: it un-stages a group that fails.

```bash
dir='<the path run-dir printed>'
group() { git add src/auth/login.ts && git apply --cached "$dir/router-login.patch"; }
echo "feat(auth): add password-based login endpoint" > "$dir/msg"
commit_beside "$dir" "$dir/msg" group
```

## Worked example — a file that mixes concerns

`src/utils.ts` got two unrelated edits in one session, one hunk each:

1. `fix(utils): correct off-by-one in parseId`
2. `feat(utils): add formatDate helper`
