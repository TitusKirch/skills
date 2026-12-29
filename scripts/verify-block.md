Mirrored into `<skills-verify>` (base) and `<skills-verify-isolated>` (base and install).
Use isolated when the skill can check a fresh tree. Edit this source and run `pnpm skills:sync`.

<!-- verify:base -->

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

<!-- verify:isolated -->

### When the tree is not the working tree

Fresh checkouts lack ignored dependencies. Global tools on PATH can give false passes.
For PR heads, pushed branches and new worktrees, install inside isolation from the tested
commit's lockfile before checking.

| Lockfile in the head     | Install with                     |
| :----------------------- | :------------------------------- |
| `pnpm-lock.yaml`         | `pnpm install --frozen-lockfile` |
| `package-lock.json`      | `npm ci`                         |
| `bun.lock` / `bun.lockb` | `bun install --frozen-lockfile`  |
| `yarn.lock`, Yarn 1      | `yarn install --frozen-lockfile` |
| `yarn.lock`, Yarn 2+     | `yarn install --immutable`       |
| `composer.lock`          | `composer install`               |
| `Cargo.lock`             | nothing — cargo builds from it   |

Installation is part of the gate. Apply the same red and unavailable rules above.

For working-tree checks reuse only matching installs, read-only or copied into runner scratch.
Run the base gate there.
