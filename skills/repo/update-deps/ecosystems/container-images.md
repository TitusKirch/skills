# Container images' version model

The **container images** branch of `update-deps` — reached when step 1 detects a `Dockerfile`, a `*.Dockerfile`, a `Containerfile`, a Compose file, or `image:` / `services:` keys in a `.gitlab-ci.yml`. Everything a run needs whatever its ecosystem stays in `REFERENCE.md`.

**A container tag is an arbitrary string that _conventionally_ carries a version.** `FROM node:22-alpine` and `image: postgres:16.2` pin third-party code as surely as any dependency line — they go stale and they carry CVEs no Node, PHP, Rust or Go pass will ever surface — but the registry guarantees nothing about what the string means. Every rule below follows from that one fact, and reading a tag as semver is the failure mode this section exists to prevent.

**One reference is `<registry>/<repository>:<tag>` or `…@sha256:<digest>`.** The part this skill may move is the **version segment of the tag**, and only where the rest of the reference stays identical.

## What is in scope, and what is held

| Reference                  | Example                             | This run                                                                  |
| :------------------------- | :---------------------------------- | :------------------------------------------------------------------------ |
| Pinned version tag         | `postgres:16.2`                     | **moves** — `16.4` under `minor`, `17` only under an explicit `major`     |
| Version tag with a variant | `node:22-alpine`                    | **moves the version only** — `24-alpine`, never `24-slim`                 |
| Floating tag               | `:latest`, `node:22`, `alpine:3`    | **held — floating**, reported and never rewritten                         |
| Digest pin                 | `nginx@sha256:…`                    | **held — digest pin**, named on every run                                 |
| `ARG`-interpolated tag     | `FROM node:${NODE_VERSION}`         | **held — not statically resolvable**, reported with the `ARG` default     |
| Compose `build:` service   | `build: ./api`                      | **not a dependency** — it points at a Dockerfile this run already reads   |
| Stage alias                | `FROM build`                        | **not a registry reference** — internal to the multi-stage build          |
| GitLab CI job image        | `image: node:22-alpine`             | **this ecosystem** — a `.gitlab-ci.yml` tag, read here, not in two places |
| GitLab CI service          | `services: [{name: postgres:16.2}]` | **this ecosystem** — same tag rules, under a `name:` key                  |

- **A floating tag moves on its own, so pinning it is a narrowing, not an update.** The repo chose that openness, exactly as with a GitHub Actions `@v4` ref (`ecosystems/github-actions.md`). Always report it: a floating tag passed over in silence reads as checked and current.
- **A digest pin is this ecosystem's exact pin.** It names one immutable manifest, so a newer one takes a human's choice. Name it on every run.
- **A variant suffix is a base-OS choice, never a version.** `-alpine`, `-slim` and `-bookworm` mean another base, libc and package set. Move the version segment and carry the suffix through **verbatim**.
- **An `ARG`-interpolated tag is not resolvable statically.** Report the reference **with the `ARG` default it would use** and do not rewrite through the indirection, since CI may override it unseen.
- **A Compose service carrying both `build:` and `image:`** is a build with a tag to push to. That `image:` names the repo's own artefact and is out of scope too.
- **Each `FROM` of a multi-stage build is its own reference.** Track the stage aliases declared by `AS` and exclude every `FROM` that names one. Resolving one against a registry can reroute the build to an unrelated public image.
- **A `.gitlab-ci.yml`'s `image:` and `services:` belong here**, as a `uses: docker://…` action ref does, so each reference is counted once. The **long form** (`image: {name: node:22, entrypoint: […]}`, `services: [{name: postgres:16.2, alias: db}]`) is the same reference under a `name:` key. A **`$VARIABLE`-interpolated tag** (`image: $CI_REGISTRY_IMAGE:$TAG`) is treated like an `ARG`-interpolated one. If it ever takes more than that, report that the container model was under-generalised.
- **Report a skew.** A `Dockerfile` on `node:22.4` beside a `.gitlab-ci.yml` on `node:22.1` runs two versions of one base image. See **Monorepos** in `REFERENCE.md`.

## Resolving and writing, with no updater to drive

No updater owns these files, so the skill resolves and writes itself.

- **Resolve through whatever the environment already has.** The registry v2 API (`GET /v2/<repo>/tags/list`) needs nothing installed. Otherwise use the first available of `crane ls`, `skopeo list-tags` and `docker`.
- **Write the manifest file directly.** The `FROM` line in a Dockerfile, the `image:` value in a Compose service. **There is no lockfile**, so nothing is regenerated or installed afterwards.
- **No resolver available → report it and skip the ecosystem.** Never install one on the fly.
- **Registry auth is the repo's own config to honour.** A private registry the environment is not logged in to, or one that is unreachable, is a **reported gap** — never a zero, and never a silent omission from the plan.

## The gate and the advisories

**No release-age gate exists here, and that must be said rather than skipped.** No container registry offers a `minimumReleaseAge` equivalent, so the gated-versus-ungated diff (**The release-age gate** in `REFERENCE.md`) has nothing to compare and there is no held-by-gate row for the container side. **Report the section _not applicable_**: a step silently omitted reads exactly like a step that ran and found nothing withheld.

**Advisories run every time, like every other ecosystem's.** `docker scout cves <image>` or `trivy image <image>` where one is available. Both are **separate tools**, as `cargo audit` and `govulncheck` are, so a missing one is **reported as unavailable, never as clean** — see **Security** in `REFERENCE.md`.
