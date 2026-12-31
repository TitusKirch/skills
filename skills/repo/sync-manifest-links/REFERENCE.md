# Manifest links

Resolve via [`templates/resolve-config.sh`](templates/resolve-config.sh). Show sources. Treat detected URLs as candidates only. Resolve conflicts before use and hold uncertain links. Use a confirmed or explicitly configured `docs.url` for homepage and documentation, with the repo page as fallback for homepage alone. `links.chat` supplies chat where set. Keep documentation-only and chat fields as found without their setting.

Keep `forge_target` for an explicit web target. Set `forge_provider` when known. Prefer authorized native GitHub discovery. Use `--provider github --github FILE` with private authenticated repo JSON and equivalent live user evidence. Use the CLI below only where needed and permitted. Match `manifest_account` (`host/id`) from a request, delegation or prior preview, or bind the initial identity. Show login and destination. Redact diagnostics and tokens. Never change credentials. Repeat after waits, retries, confirmation or handoff and before applying, comparing the original destination and account. Any conflict or drift needs a new preview.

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
