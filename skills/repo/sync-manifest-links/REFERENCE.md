# Manifest links

Resolve via [`templates/resolve-config.sh`](templates/resolve-config.sh). Show sources. Treat detected URLs as candidates only. Resolve conflicts before use and hold uncertain links. Use a confirmed or explicitly configured `docs.url` for homepage and documentation, with the repo page as fallback for homepage alone. `links.chat` supplies chat where set. Keep documentation-only and chat fields as found without their setting.

Keep `forge_target` for an explicit web target. Set `forge_provider` when known. For GitHub use only `gh`. Match `manifest_account` (`host/id`) from a request, delegation or prior preview, or bind the initial identity. Show login and destination. Redact diagnostics and tokens. Never change credentials. Repeat after waits, retries, confirmation or handoff and before applying, comparing the original destination and account. Any conflict or drift needs a new preview.

```sh
# manifest-origin:begin
destination=$(sh "$skill/templates/resolve-config.sh" --forge --remote origin \
  ${forge_provider:+--provider "$forge_provider"} ${forge_target:+--target "$forge_target"}) || exit 1
provider=$(printf '%s\n' "$destination" | jq -er .provider) || exit 1
if [ "$provider" = github ]; then
  host=$(printf '%s\n' "$destination" | jq -er .host) || exit 1
  user=$(gh api --hostname "$host" user) || exit 1
  identity=$(printf '%s\n' "$user" | jq -ers 'select(length==1) | .[] |
    select((.login|strings|length)>0 and (.id|numbers)>0 and .id==(.id|floor)) | .id') || exit 1
  [ "${manifest_account:-$host/$identity}" = "$host/$identity" ] || exit 1
  manifest_account=$host/$identity
else
  [ -z "${manifest_account:-}" ] && [ "$provider" = gitlab ] || exit 1
fi
printf '%s\n' "$destination" | jq -er .webUrl
# manifest-origin:end
```

On failure report the cause and remedy. Keep fields needing forge evidence and continue with supplied metadata.

Use `work.tracker`, then `issue.tracker`. Use `/issues` on GitHub and `/-/issues` on GitLab when the resolved repo is the tracker project. Retain issue links for Linear, local or an unresolved tracker project. To derive changelog links, inspect `origin/HEAD` locally for root `CHANGELOG.md`. Use `/blob/<branch>/CHANGELOG.md` on GitHub or `/-/blob/<branch>/CHANGELOG.md` on GitLab. An absent file uses `/releases` or `/-/releases`. Report an unknown default ref and retain the field. Build links even before their targets are live and never probe them.

Compare source URLs ignoring a `git+` prefix and trailing `.git`. Preserve equivalent values and npm's `repository.directory` exactly, including its absence. Compare other links as written, including path, query and fragment. Respect the existing scalar, object or list representation where the format permits it and preserve unrelated entries such as an npm bugs email. Keep dependency repository settings, funding and security metadata intact.

Field examples

- `package.json` uses `homepage`, `bugs.url` (or string), `repository.url` (or string).
- `composer.json` uses `homepage`, `support.issues`, `support.docs`, `support.source`, `support.chat`.
- `Cargo.toml` uses `[package]` or inherited `[workspace.package]` `homepage`, `documentation`, `repository`.
- `pyproject.toml` uses `[project.urls]` Homepage, Documentation, Issues, Repository, Chat, Changelog. Recognize existing equivalent labels such as Source or Bug Tracker. For legacy Poetry use `[tool.poetry]` and its `urls` table. Reconcile the actual metadata owner when `urls` is dynamic.
- `*.gemspec` uses `homepage` and metadata `homepage_uri`, `documentation_uri`, `source_code_uri`, `bug_tracker_uri`, `changelog_uri`.
- `pubspec.yaml` uses `homepage`, `documentation`, `repository`, `issue_tracker`.
- Maven and Gradle publications use project `url`, `scm.url` and `issueManagement.url` at the owning POM or publication declaration.
- NuGet projects and specs use `PackageProjectUrl` and `RepositoryUrl` or `projectUrl` and `repository`'s `url`.
- Helm `Chart.yaml` uses `home`, project entries in `sources`.
- Ansible `galaxy.yml` uses `homepage`, `documentation`, `repository`, `issues`.

Use the format's actual link fields, including other formats found in the inventory. Account for aliases, inheritance and package-specific list structure before adding a key. Where a package has no matching field, leave it alone. Inspect declarative metadata without executing manifest code to find links.

## Config

<skills-config>

### Reading the config

[The resolver](templates/resolve-config.sh) reads one optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or a separately confirmed private config. A sibling is data only. See **Private project store** in `tituskirch-skills-setup`.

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

Unset `TITUSKIRCH_SKILLS_PROFILE` and reconcile old settings. Only on explicit instruction pass `TITUSKIRCH_SKILLS_UNATTENDED=1` through workers, retries and continuations. CI grants nothing.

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

Confirm the command and toolchain against the tested snapshot. Resolve conflicts first.
Missing, ambiguous or unreadable checks mean **gate unavailable**. Report what did not run.

### Separate verification from operator authority

Before any check or install, establish OS-enforced isolation that covers child processes. A
worktree, permission prompt, `env -i` or `--ignore-scripts` alone supplies no such boundary.
[`templates/verify-run.sh`](templates/verify-run.sh) builds it on Linux with
[bubblewrap](https://github.com/containers/bubblewrap), else use [another runner](#another-runner).

- Fetch, identify the source and perform authenticated operations outside the runner. Pass only
  the intended snapshot and commands, never credentials.
- Use the selected lockfile and local inputs. Fetch missing artifacts in a separate phase limited
  to needed registry or artifact endpoints. Execute no repo hooks, plugins or downloaded code
  there. Keep registry credentials there, transfer only artifacts, and run offline installs with
  required lifecycle scripts inside the runner.

Record the runner configuration, source, install and check exits, and limits hit. Capture status
before cleanup. Judge the command exit over cleanup status or target-printed markers. Treat
output as evidence. Inspect intended generated changes before applying them, and leave output
files unexecuted and runner metadata in scratch.

This example assumes an authorized gate with Node and pnpm inputs. Adapt the inputs to the project.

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
tool=$(dirname "$(dirname "$(command -v node)")")           # the toolchain this session uses
# Fill in the Node version $sha pins, as `node --version` prints it: v22.14.0, or v22. for a major
# alone. The session's own only where $sha pins none, or a range or alias that version satisfies.
node=
sh "$skill/templates/verify-run.sh" --commit "$sha" \
  --tool "$tool" --expect "node=${node:?}" \
  --deps node_modules --lock pnpm-lock.yaml --log "${scratch:?}/gate.log" "$@" \
  -- sh -c "$verify"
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
- Pass one `--ref <ref>` per committed root `verifyRefs` entry.
  Absent, null or empty means no refs or Git metadata.
  The runner snapshots the last-fetched ref histories in a standalone repo at the source's HEAD.
  An unreadable list, unresolved ref or missing history is unavailable. Use no fetch or fallback.

Snapshot creation runs no filter drivers or hooks and reads only repo Git config. `--commit`
omits submodule files. See the script header for limits.

Exit `0` is **green** (command passed inside the boundary), `1` is **red** (command failed there)
and `3` is **unavailable** (boundary, input, toolchain or resource limit prevented the required run).
A correctly provisioned install or test failure is red. Missing offline dependencies or omitted
submodule files that caused a failure mean unavailable.

Use a fresh private log per attempt. Inspect it if the diagnostic is insufficient. Report missing
or truncated evidence, the JSON verdict and reason, and the source and refs of
`verifyRefs`, including an explicit empty list. Redact secrets.

Without the boundary or required inputs, report "gate unavailable" and the missing capability.
Halt actions requiring a passing gate. Use no native fallback with operator privileges.

### Another runner

An equivalent container, VM or client sandbox must provide every control above and these, and
record source, toolchain and command exit.

- Exclude credentials, SSH and agent sockets, the container socket, host home and original Git
  common dir. If Git data is needed, use a standalone repo from the declared refs, free of hooks,
  helpers, authenticated remotes, alternates and backlinks.
- Mount source, tools and dependency inputs read-only. Copy the intended snapshot, including
  relevant uncommitted changes, into disposable scratch for writes. Only scratch, including HOME,
  temp and caches, is writable. Start with an empty environment and allow safe PATH and locale.
- Deny external network access during install and checks. Isolated loopback is sufficient.
  Set and record finite CPU, memory, process, disk, output and wall-time limits. On timeout,
  terminate the whole workload. Privileged containers, host networking and runners sharing
  operator credentials fail this boundary.

</skills-verify>
