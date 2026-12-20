# Manifest links

Resolve via [`templates/resolve-config.sh`](templates/resolve-config.sh). Use `docs.url` for homepage and documentation, with the repo page as fallback for homepage alone. `links.chat` supplies chat where set. Keep documentation-only and chat fields as found without their setting.

Read `git remote get-url origin` locally. Build the repo's web URL from `forgeHost` or the remote's host, and the remote's project path. Preserve the HTTP(S) scheme and web port when known. For SSH and SCP remotes use HTTPS and drop the SSH port. Preserve nested namespaces, remove credentials and the trailing `.git`. Keep fields that need unresolved inputs and report the gap.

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

The optional root config is `.tituskirch-skills.json`, `.tituskirch-skills.yaml` or `.tituskirch-skills.yml`.
The [shared schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) applies to all formats.
[The resolver](templates/resolve-config.sh) checks its bundled interface and applies one file per layer.

Before config or writes, run `sh "$skill/templates/check-dependencies.sh" "$skill"` with any additional `--scope <root>`. Stop on failure. Save the required bindings. Recheck with `--recheck "$bindings"` before using their paths.
For each enabled optional call, extend the original required bindings, keeping them separate from the combined bindings.
Add `--optional <name-or-config-key>` and `--candidate "$value"` for an explicit setting. Recheck the combined bindings with the same options. Unavailable calls take their fallback. Skip disabled calls.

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

- **Stop on non-zero exit.** Report the resolver's diagnostic without using defaults.
- **`--get`** returns `false` as set, a default only for absent or null, and one array entry per line.
- **`--explain`** reports each key's layer and profile and the profile selector in `selectedBy`. Name private sources a plan uses without dumping their values.
- **`--revision REV`** discovers the repository config at that commit. Missing config yields empty output; conflicts and unreadable files fail. `--repo DIR` supplies the clone context.
- **`--document`** decodes one file without resolving layers. Keep its extension or pass `--format json|yaml|yml`. Capture output before passing it to flags.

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
