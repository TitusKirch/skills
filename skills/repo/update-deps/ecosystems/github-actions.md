# GitHub Actions' version model

Apply [the GitHub rule](../SKILL.md) before resolving workflow or composite action dependencies.

Resolve `uses: actions/checkout@v5` from repository tags. There is no registry range or lockfile. A SHA pin can also carry a version comment.

For `<owner>/<repo>[/<path>]@<ref>` change only the ref and any trailing `# <version>` comment. Keep the path. For example, `github/codeql-action/init` and `github/codeql-action/analyze` share a repository but identify distinct actions.

## What is in scope, and what is held

| Reference                      | Example                                   | This run                                                                    |
| :----------------------------- | :---------------------------------------- | :-------------------------------------------------------------------------- |
| Fully-qualified tag            | `actions/checkout@v4.2.1`                 | **moves** — `@v4.3.0` under `minor`, `@v5` only under an explicit `major`   |
| SHA pin with a version comment | `pnpm/action-setup@0ebf471… # v6`         | **moves both halves, or neither** — the SHA and its comment travel together |
| SHA pin with **no** comment    | `actions/checkout@a1b2c3…`                | **held — no readable version**, reported with the SHA                       |
| Comment its SHA disagrees with | `…@a1b2c3… # v4.2.1` pointing at `v4.1.0` | **held — SHA and comment disagree**, reported and never half-moved          |
| Major-tag ref                  | `actions/checkout@v5`                     | **held — floating**, moved only under an explicit `major` (`@v5 → @v6`)     |
| Branch ref                     | `actions/checkout@main`                   | **held — floating and unpinned**, reported and never rewritten              |
| Docker ref                     | `uses: docker://alpine:3.20`              | **not this ecosystem** — a registry reference, read as a container image    |
| Local ref                      | `uses: ./.github/actions/build`           | **not a dependency** — repo-internal, and it carries no version at all      |

- Resolve the target tag to its commit. Edit the SHA and version comment together. Report and hold an existing mismatch to preserve the evidence.
- Preserve comment precision. Under `minor`, move a SHA marked `# v6` to the latest v6 commit without changing that comment. For `# v3.0.1`, update both.
- Report floating major tags like `@v4`. Move only on explicit `major` (`@v4 → @v5`) and report separately as breaking.
- Report branch exposure. `@main` tracks every push. Leave it unchanged.
- Count `uses: docker://…` only under containers (`ecosystems/container-images.md`).
- Exclude unversioned local paths like `uses: ./.github/actions/build`.

## Resolving and writing, with one resolver and no lockfile

- Resolve on the verified host and project. Native reads add `--github FILE` with fresh private authenticated repository JSON. CLI examples use `gh api --hostname "$host"`. For a qualified dependency, verify that project via `--forge --provider github --no-remote --target`. For an unqualified reference, use the verified source context only where the ecosystem defines that rule. Read `repos/<owner>/<repo>/tags` through the last page and keep the existing ref and SHA checks.
- Use `.commit.sha` from `/tags`. The `git/ref/tags/<tag>` object identifies a commit for lightweight tags and a tag object for annotated ones. Both look like SHAs. Follow `object.type == "tag"` via `gh api --hostname "$host" repos/<owner>/<repo>/git/tags/<sha>` to the commit’s `.object.sha`.
- Edit `uses:` and its comment in place. No regeneration or install.
- Report failed resolution as **unread**. Advise installing missing `gh`, authenticating on 401, requesting access on 403 or checking path and visibility on 404. For rate limits (403/429) advise waiting and show reset if known. Network failure leaves state unknown.
- Report unresolved tags separately from verified absence of updates.

## The gate and the advisories

Report the release-age gate **not applicable**. GitHub exposes dates but enforces no minimum age, so there is no gate comparison or held-by-gate row.

Report advisory checks **not available for this ecosystem**. There is no command. Distinguish this from a missing scanner or clean result (see **Security** in `REFERENCE.md`).

Report mutable tags as an exposure. Both `v4` and `v4.2.1` can move. Leave any conversion to SHA pins for a separate human decision.
