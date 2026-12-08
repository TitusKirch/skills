# Go's version model

The **Go modules** branch of `update-deps` — reached when step 1 detects a `go.mod`. Everything a run needs whatever its ecosystem stays in `REFERENCE.md`.

**Go has no ranges.** `go.mod` records an **exact** version per module — `require github.com/spf13/cobra v1.8.1` — with no `^`, no `~` and nothing for a native updater to move _within_. The command does the ranging instead:

| Range               | Command                    | Reaches                                          |
| :------------------ | :------------------------- | :----------------------------------------------- |
| `patch`             | `go get -u=patch -t ./...` | newest patch of each module's current minor      |
| `minor` _(default)_ | `go get -u -t ./...`       | newest minor+patch, majors held by name (below)  |
| `major`             | —                          | **not performed** — reported and stopped (below) |

- **`go mod tidy` follows every write**, and `go mod vendor` after it where the repo tracks a `vendor/modules.txt`. That rebuilds `vendor/`, so local changes in it (`git status --porcelain --ignored -- vendor`) hold the Go update in the plan.
- **Where `go.mod` has `tool` directives and all of them are to move, `tool` follows `./...`** in the `go get`, `go get -u -t ./... tool`: a tool nothing imports is not in `./...`. Where only some are, or a version is named for one, name the approved tools' packages in its place.
- **A bare `go get -u -t ./...` can cross a major**: v1 has the same module path as v0, and a `+incompatible` major the path of v1. `go list -mod=readonly -u -m all`, the report of what is available, shows each one; without the flag, a vendored repo refuses these reads. Name every such module at the newest version of its current major (`go list -mod=readonly -m -versions <module>`), and report the major as held: `go get -u -t ./... <module>@<version>`.
- **An update can raise the project's own Go minimum**: where a module needs a newer Go, `go get` rewrites the `go` line. Read what each candidate needs, `go list -mod=readonly -m -f '{{.Path}} {{.GoVersion}} {{.GoMod}}' <module>@<version>`. Go leaves the version empty where it is newer than itself: read the `go` line of the printed file. No line there needs nothing; no file is unknown, so held. A candidate above the project's `go` line is named at its current version in the same command, and reported as held — needs Go `<version>`, unless that runtime change was approved. Only an added `.0` (`1.24` → `1.24.0`) is taken without that, since every stable 1.24 still builds the project; the plan and the report name it.
- **Compare `go list -mod=readonly -m all` and the `go` line with the plan after the write.** A module that crossed a major or raised the `go` line anyway, by more than that `.0`, a transitive one included, is named too, and the command runs again from the `go.mod`, `go.sum` and `go.work` before it.

## A major is reported, never performed

From `/v2` onward Go encodes the major **in the module path** (`github.com/foo/bar/v2`). Moving to it therefore means editing the `require` line **and every file that imports the module** — a source rewrite, not a version bump, and one no flag performs. A major on the **same** path (v0 → v1, `+incompatible`) needs no such rewrite, and the run stops there too.

So a `major` run on Go:

- **names the available major** of each module that has one: the `/vN` path it would move to, or the version on the same path,
- **leaves `go.mod` and every source file untouched**, and
- reports each as **held — major is a module-path change** or **held — major on the same path**, alongside every other held row.

A human performing the `/vN` migration — by hand or with a tool like `gomajor` — is the sanctioned path, and naming it is the run's job.

**No release-age gate exists for Go.** The module proxy has no `minimumReleaseAge` equivalent, so the gated-versus-ungated diff (**The release-age gate** in `REFERENCE.md`) has nothing to compare and there is no held-by-gate row for the Go side. **Report it as _not applicable_, never omit it.**

**Advisories are the one part that needs no special case.** `govulncheck ./...` (from `golang.org/x/vuln`) satisfies the security step (**Security** in `REFERENCE.md`) as-is, and it is sharper than most: it reports only vulnerabilities the code actually _reaches_. Like `cargo audit`, it is a **separate tool** — a missing `govulncheck` is reported, never auto-installed.
