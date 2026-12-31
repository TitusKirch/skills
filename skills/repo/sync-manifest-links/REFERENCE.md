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

[The resolver](templates/resolve-config.sh) reads optional root `.tituskirch-skills.{json,yaml,yml}` at HEAD or confirmed private config. Siblings are data only. See `update-tituskirch-skills` (Private project store).

Reject repo-selected tools. For any recorded choice, even refusal, export `TITUSKIRCH_PROJECT_TOOL` (verified absolute `project-store.py` under setup’s installed `templates`). All callers must recheck `--project` before I/O. Hold on missing, changed or unconfirmed bindings.

- **Shared work helpers** (`dependencies.tsv`) export `TITUSKIRCH_RUNTIME_SCOPES` (extra absolute registry roots, one per line), then set and export `TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$skill/templates/resolve-config.sh" --bind) || exit`.
- **Standalone** `bindings=$(sh "$skill/templates/check-dependencies.sh" "$skill") || exit`. Add `--scope DIR` per extra root. Recheck with `--recheck "$bindings"` before use.
- For `--optional KEY` add `--candidate "$value"` if selectable. Keep both plans. Recheck with identical flags. Honor fallbacks.

```sh
skill=/absolute/path/to/this/skill
resolve_config() { sh "$skill/templates/resolve-config.sh" "$@"; }

# Resolve all keys as JSON.
resolved=$(resolve_config) || exit
[ -n "$resolved" ] || resolved='{}'
value=$(resolve_config --get section.key --default 'the default') || exit
attended=$(resolve_config --attended) || exit
```

`--get` defaults only absent/null keys. Arrays print linewise. `--detect` advises. Honor refusals. Ask only on material gaps. No pass without verification.

Pin policy with `--repo DIR --revision REV --committed-only`. Only setup migrates retired keys and decodes legacy files (`--document`).

`--explain` lists sources and holds. Check each scope first (`--check ACTION`, include `write` for mutations). Errors stop affected work. Report cause and state.

### Attended or not

Only when explicit, propagate `TITUSKIRCH_SKILLS_UNATTENDED=1` to workers, retries and resumes. CI grants nothing.

Unattended, announce the plan. Previews stop there. Allow only scoped Git-restorable edits, dependency-file updates and staging or committing named changes. Exclude ambiguity, foreign staged or shared work, ref deletion, destructive changes, history rewrites and tracker writes. Without an operator report questions and skip unapproved actions without queuing writes.

Check outward grants per action, target and scope. Enforce pushed policy separately. Only it grants standing authority. Private preferences grant none. Recheck approval against destination and revision before push and handoff. Personal grants never transfer. Escalation needs separate authority. Default-branch merges and releases require humans.

</skills-config>

<skills-verify>

## Running the repo's checks

Resolve root `verify` and provenance together first. Keep `--repo` and `--revision`. Reuse privately across tiers only for identical inputs.

```sh
resolution=$(sh "$skill/templates/resolve-config.sh" --with-provenance --check verify) || exit
resolved=$(printf '%s' "$resolution" | jq -ec '.config | objects') || exit
refs_layer=$(printf '%s' "$resolution" | jq -r '.keys[] | select(.path == ["verifyRefs"]) | .layer') || exit
verify=$(printf '%s' "$resolved" | jq -r '.verify | if . == null then empty
  elif type == "string" and test("\\S") then . else error("invalid verify") end') || exit
```

Absent/null `verify` triggers detection from committed files. Show `--detect` source. Detection authorizes nothing.

| Source in order         | Per file                |
| :---------------------- | :---------------------- |
| `package.json` scripts  | verify, check, test     |
| `composer.json` scripts | verify, check, test     |
| `Makefile` targets      | verify, check, test     |
| `Cargo.toml`            | `cargo test [--locked]` |

Use the committed lockfile’s manager (pnpm, npm, bun or Yarn). Cargo uses `--locked` only with a committed `Cargo.lock`. Verify tools and command against the snapshot. Resolve conflicts first. Missing, ambiguous or unreadable checks mean **gate unavailable**.

### Separate verification from operator authority

Require OS isolation for installs, checks and children via Linux [verify-run.sh](templates/verify-run.sh) (bubblewrap) or [another runner](#another-runner).

Authenticate, fetch and identify source outside. Fetch missing artifacts only from required endpoints without running hooks, plugins or downloads. Transfer only intended inputs and commands. Install offline with required lifecycle scripts inside.

Node/pnpm example for an authorized gate. Set `node` to the pin (`v22.14.0` or `v22.` for a major), `sha` to the tested commit and `scratch` to private scratch.

```sh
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
node=
sh "$skill/templates/verify-run.sh" --commit "$sha" \
  --tool "$tool" --expect "node=${node:?}" \
  --deps node_modules --lock pnpm-lock.yaml --log "${scratch:?}/gate.log" "$@" \
  -- sh -c "$verify"
```

- `--commit` defaults to HEAD without submodules. `--tree` includes tracked and nonignored untracked files. Snapshots skip filters and hooks and read only repo Git config.
- Mount tools read-only. Check `--expect` against snapshot pins, ranges and aliases, including session tools.
- `--deps` mounts read-only with identical lockfile bytes. If edits or branch switches changed the lockfile or a dependency declaration since the last install, pass no `--deps`: install in the same command with the offline store mounted read-only via `--input`.
- Pass each committed root `verifyRefs` entry via `--ref` for standalone history at source HEAD. Absent, null or empty means no Git metadata. Never fetch or substitute missing refs.

**Green (0)** means isolated success. **Red (1)** means a provisioned command failed, including install or tests. **Unavailable (3)** covers missing isolation, inputs, required submodules, offline dependencies, refs or history, unreadable refs, tool mismatch or limits. Report “gate unavailable”, cause and skipped work. Stop dependent actions. Never revert to operator privileges.

Keep metadata in scratch. Use fresh private logs and inspect unclear results. Judge exits independently of cleanup and printed markers. Inspect generated changes before applying. Never execute outputs. Before cleanup record runner, source, toolchain, limits hit and install/check exits. Redact secrets. Report gaps, truncation, JSON verdict, reason and `verifyRefs` source and list (even empty).

### Another runner

Containers, VMs and client sandboxes need equivalent controls.

- Exclude credentials, SSH, agent and container sockets, host home and original Git common dir. Supply declared refs alone without hooks, helpers, authenticated remotes, alternates or backlinks.
- Mount tools, dependencies and source read-only. Copy snapshot with intended edits to disposable scratch, the only writable space including HOME, temp and caches. Clear environment except safe PATH and locale.
- No privileged containers, host or external networking during installs or checks. Allow isolated loopback. Set and record finite CPU, memory, process, disk, output and wall-time limits. Kill all on timeout.

</skills-verify>
