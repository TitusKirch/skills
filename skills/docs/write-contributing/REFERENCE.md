# write-contributing — reference

Supporting detail for the [`write-contributing`](SKILL.md) skill: what each section holds, where every derived fact comes from, and the rules a reconcile pass follows.

## Section catalogue

The order in [SKILL.md](SKILL.md#structure--the-house-order) is fixed. What each section is **for**, and the failure it invites when it is written the other way:

| Section               | Holds                                                                                                | Never                                                                             |
| :-------------------- | :--------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| Title + intro         | One line: thanks, and what this document covers                                                      | A project pitch — that is the README's job                                        |
| Code of Conduct       | Two sentences and the link                                                                           | A summary of the code, which then disagrees with it                               |
| Reporting issues      | One line per intake route: bug, feature, question, security                                          | A description of what makes a good bug report — the issue template asks that      |
| Development setup     | Runtime floor, package manager, `git clone` + install, and any one-time step the install does not do | Every environment variable; point at `.env.example`                               |
| Adding a new `<unit>` | The numbered path from empty folder to commit, ending at the commit message                          | A duplicate of the unit's own README or spec, or a list another file owns (below) |
| Running the suite     | The gate, then the few commands a contributor types by hand, one row each                            | A transcription of the manifest's scripts                                         |
| Branching & PRs       | The base branch, the commit convention with two or three real examples, one concern per PR           | A git tutorial                                                                    |
| Style & quality gates | What runs on commit, and what to do when it fails                                                    | The lint rules themselves — the config owns those                                 |
| Releases              | Two sentences: what cuts a release, from which branch, and what a contributor need not do            | A release runbook; that is the maintainer's, and belongs in `docs/`               |
| License               | Inbound = outbound, and the link                                                                     | A restatement of the license terms                                                |

**"Adding a new `<unit>`" is the one section with no generic form.** It exists only where the repo has a repeatable contribution shape — a skill, a package, a rule, a provider — and it is worth more than the rest of the guide combined when it does, because it is the section that turns a willing contributor into a merged PR. Derive its steps from the repo's own scaffolding: the generator command, the directory it writes into, the sync or codegen command that must follow, the check that will fail if it does not.

**It also drifts fastest, because it is the densest with repo internals.** Every step here names something another file owns, so it is where [never transcribe a file](SKILL.md#style-rules) is hardest to hold and costliest to break: name the sync command, not the artifacts it regenerates; name the file the frontmatter contract lives in, not the fields; name the hook, not its globs. A step that says how **many** of anything has invented the one claim no gate can check — and the naive repair, correcting the number, restores the defect the next time the owner grows a row.

## Derivation table

Apply the [GitHub account and CLI rule](SKILL.md) before any GitHub lookup, even with a configured base branch.

One row per fact the guide states. **Owner** is read first; the fallback chain runs left to right; **never** names what must not stand in for it.

| Fact                  | Owner → fallback                                                                                            | Never                                                                                |
| :-------------------- | :---------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- |
| **Base branch**       | `pr.base` in the config → the remote's default branch → ask                                                 | `main` by assumption, or the branch the session happens to be on                     |
| **Gate command**      | the root `verify` key → a `verify` / `check` / `test` script in the manifest → the command CI runs → ask    | the script's **body** in place of its name; a command in no manifest and no workflow |
| **Package manager**   | the committed lockfile → a `packageManager` / `engines.packageManager` pin                                  | `npm` because the manifest is a `package.json`                                       |
| **Runtime floor**     | `engines` → `.nvmrc` / `.tool-versions` / `mise.toml` → the CI matrix → ask                                 | the version installed on this machine                                                |
| **Commit convention** | a commitlint config → the husky hook that runs it → the last ~50 commit subjects                            | "Conventional Commits" because the repo happens to use them elsewhere                |
| **Commit scopes**     | a `scopeVocab` / `scope-enum` in the commitlint config → the scopes the recent history actually uses        | an invented scope list                                                               |
| **Commit hooks**      | `.husky/` + the lint-staged config → any other hook manager's config                                        | claiming a hook the repo does not install                                            |
| **Intake routes**     | `.github/ISSUE_TEMPLATE/*.yml` (one row each) + `config.yml`'s `contact_links` → the plain new-issue URL    | a route the forge does not offer, e.g. Discussions when they are off                 |
| **Security route**    | `SECURITY.md` → the forge's private-reporting setting                                                       | "open an issue" — the one instruction that must never appear here                    |
| **Code of Conduct**   | `CODE_OF_CONDUCT.md`                                                                                        | linking a code of conduct the repo does not carry                                    |
| **PR expectations**   | `.github/pull_request_template.md` → the PR checks that are required                                        | a checklist the template does not ask for                                            |
| **Release flow**      | the release tool's config and its workflow (release-please, changesets, semantic-release) → the tag history | describing a manual flow where automation exists, or the reverse                     |
| **Release branch**    | the release workflow's trigger branch                                                                       | assuming it is the same branch contributors target                                   |
| **License**           | `LICENSE` → the manifest's `license` field                                                                  | naming a license from the badge alone                                                |
| **Repo slug / URLs**  | the `origin` remote                                                                                         | the owner name from another repo's guide                                             |

Explicit committed settings take precedence. Check detected suggestions against project evidence. Report conflicting sources and resolve material ambiguity before documenting a command. Detection never authorizes execution.

### Recipes

Enough to read each owner without guessing. All are reads; nothing here writes.

```sh
# Base branch — config first, then the remote's default.
base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
[ -n "$base" ] || base=$(git symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||')
# …and where the forge CLI is available and origin/HEAD is unset:
if [ -z "$base" ] && destination=$(sh "$skill/templates/resolve-config.sh" --forge --remote origin --provider github ${forge_target:+--target "$forge_target"}); then
  qualified=$(printf '%s\n' "$destination" | jq -er .qualified) &&
    base=$(gh repo view "$qualified" --json defaultBranchRef --jq '.defaultBranchRef.name')
fi
```

```sh
# Package manager of package.json — its lockfile, else its pin. Each other manifest has its
# own: composer.json → composer, Cargo.toml → cargo.
pm=
for probe in pnpm-lock.yaml:pnpm package-lock.json:npm bun.lock:bun bun.lockb:bun yarn.lock:yarn; do
  [ -f "${probe%%:*}" ] || continue
  pm=${probe#*:}; break
done
pin=$(jq -r '.packageManager // .engines.packageManager // empty' package.json 2>/dev/null)   # name@version
[ -n "$pm" ] || pm=${pin%%@*}

# Gate command — the root key, then a declared script, run by its own manifest's manager.
# Take the script's KEY; never take its VALUE. Empty: the table's next fallback.
verify=$(printf '%s' "$resolved" | jq -er '.verify // empty' 2>/dev/null) || verify=
declares() { jq -e --arg k "$2" '.scripts | has($k)' "$1" >/dev/null 2>&1; }
for key in verify check test; do
  [ -z "$verify" ] || break
  if [ -n "$pm" ] && declares package.json "$key"; then verify="$pm run $key"
  elif declares composer.json "$key"; then verify="composer run $key"; fi
done

# Intake routes — one row per template, plus the contact links.
grep -l . .github/ISSUE_TEMPLATE/*.yml 2>/dev/null   # then read each file's `name:` and `description:`
```

Use a manifest script’s **name** to document an inferred command. Its body can change on each edit. Check the manager, script and scope. On conflicting evidence, show the sources and hold that choice.

Use `<pm> run <key>` or the project's unambiguous shorthand. Check Make targets and Cargo commands directly. Consult CI for missing coverage or unresolved commands, then ask if needed.

A template's new-issue URL is `https://github.com/<owner>/<repo>/issues/new?template=<file>`; a `config.yml` contact link carries its own `url` verbatim.

**A missing `jq` does not stop the derivation** — read the manifest with `Read` and take the same values. It stops the run only where a config file exists ([config section](#config)).

## Reconcile rules

- **Read the file whole before planning.** A span cannot be classified derived or authored from a grep hit; the paragraph around it is what decides.
- **Classification is per statement, not per section.** A "Branching & PRs" section is usually one derived sentence (the base branch), one derived list (the commit convention) and one authored paragraph (what this project wants in a PR) — and only the first two are this skill's.
- **Rewrite the minimum span.** A wrong branch name is a phrase, not a section: replacing the paragraph around it destroys authored prose that was never in question, and buries the one change a reviewer has to check.
- **Order the plan by blast radius** — the statements that misdirect a contributor first (base branch, gate command, security route), the cosmetic ones last. A guide that sends people to the wrong branch is broken in a way that a missing hook note is not.
- **Idempotence is the test of a good pass.** Run the reconcile again on its own output: a second run that still wants to change something means a derivation is unstable — usually a value read from the machine rather than from a file.
- **Structural drift is reported, not enforced.** A section in an unusual order, or one this catalogue has no row for, is named in the report with a suggested placement. Reordering someone's guide unasked is a rewrite wearing a lint's clothing.
- **A guide in another language stays in it.** Reconcile the derived values, keep the prose's language, and never translate ([config](#config)).

## Config

[Resolve the project config](#reading-the-config). Show sources for inferred values. Use `--committed-only` to distinguish explicit settings.

| Key        | Effect                                                                                              |
| :--------- | :-------------------------------------------------------------------------------------------------- |
| `pr.base`  | the branch contributors start from and target — the guide's single most consequential derived value |
| `verify`   | the repo's gate command, named first in the "Running the suite" table                               |
| `language` | default English for new files. Preserve the existing language when reconciling.                     |

```sh
# $resolved comes from the resolver — see "Reading the config" below.
base=$(printf '%s' "$resolved" | jq -er '.pr.base // empty' 2>/dev/null) || base=
verify=$(printf '%s' "$resolved" | jq -er '.verify // empty' 2>/dev/null) || verify=
lang=$(printf '%s' "$resolved" | jq -er '.language // empty' 2>/dev/null) || lang=
```

Each falls back to the [derivation table](#derivation-table) when absent — an absent config is never an error, and never a reason to guess. This skill keeps **no cache**: `CONTRIBUTING.md` and the files it describes are live state, read fresh every run.

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD. Use the [schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json). Recheck the binding before reads and writes.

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
- `--detect` reports values, sources and unresolved choices. Respect explicit refusals. Treat detection as advice. Ask only about material uncertainty. Missing verification cannot pass.
- `--explain` shows sources and holds. Use `--repo DIR` for clone context, `--revision REV` to pin a commit and `--committed-only` for its explicit decisions. Only setup decodes legacy files with `--document`.
- Before acting, repeat `--check ACTION` for each relevant hold scope (`work`, `launch`, `review`, `refine`, `labels`, `maintenance`, `release`, `merge`, `triage`, `verify`, `prune`, `docs` and `write` for mutations). Report any stop. Resolve retired decisions with setup.

### Attended or not

Use `TITUSKIRCH_SKILLS_UNATTENDED=1` only on explicit instruction. Pass it to workers, retries and continuations. CI grants nothing. Unset `TITUSKIRCH_SKILLS_PROFILE` and reconcile old settings before resuming.

Without an operator, report questions and skip unapproved actions. Unattended, announce the plan before proceeding on this entire allowlist within requested scope only.

- Scoped working-tree edits Git can restore and dependency-file updates.
- Staging and committing the named changes after showing the plan.

A preview stops at the plan. Ref deletion, destructive changes, history rewrites, foreign staged or shared work, ambiguous scope and tracker writes (including local files) are outside that list.

For outward actions require a verified grant for this action, target and scope. Check standing grants only in the governing pushed commit. Revalidate each item approval against destination and revision before its push and handoff. No personal grant transfers. Default-branch merges and releases always require a human. Report skips without queuing writes. Escalate only with independent authority.

</skills-config>

## One convention, many repos

The structure, the order and the style rules are the **same in every repo** — that is what makes a contributor who has read one guide able to skim the next. What differs is only the derived values. So a guide is never produced by copying a sibling repo's file and editing the names: copy the **structure** from this catalogue, and derive every value from the repo in front of you. The two defects that produced this skill — a guide naming the wrong base branch, and a command table that predated the repo's real gate — are both what copying produces, at one remove.
