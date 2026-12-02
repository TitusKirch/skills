---
title: "Keep a case's world outside the skill folder"
description: 'evals.json stays beside the skill; fixtures, trees and stand-ins live under the repo root evals/, because the installer users run copies a skill folder whole.'
status: 'accepted'
date: '2026-11-26'
---

# ADR-0053 — Keep a case's world outside the skill folder

Supersedes [ADR-0008](/adr/0008-keep-eval-fixtures-out-of-the-package).

## Context

ADR-0008 put everything a skill's evaluation needs into `evals/` inside the skill folder and called it "excluded from anything installed". That held for the two paths it was written for — packaging with `skill-creator`, and `pnpm skills:link` — and not for the path the README tells users to take. The copying installer takes a skill folder whole: a fresh install carried every `evals/` directory, and one of them held two fixture trees with a `package.json`, a `composer.json`, a `Cargo.toml`, two `go.mod`, Gradle builds and a workflow file. In a consumer's repository those are projects: a dependency bot opens pull requests for them and a workspace tool tries to include them.

The exclusion was never this repo's to enforce there. The installer is somebody else's program, and "must be taught the same rule" — ADR-0008's own caveat — is not something a published skill can do to the tool that installs it.

Meanwhile the cases got worlds of another kind. A runnable case names a fixture that builds a repository, a remote and a forge and checks what a run left behind; those were put under the repo root from the start, because no single skill owns them.

## Decision

**`evals/evals.json` stays in the skill folder; everything a case needs beyond that file lives outside every skill folder**, under the repo root:

| Where                    | What                                                                |
| :----------------------- | :------------------------------------------------------------------ |
| `evals/fixtures/<name>/` | a runnable world: `setup.sh` builds it, `check.sh` judges it        |
| `evals/trees/<skill>/`   | a static tree a case is staged from — manifests, lockfiles, configs |
| `evals/bin/`             | the stand-ins for `gh` and the package managers                     |
| `evals/results/`         | recorded runs                                                       |

So an installation may carry a skill's `evals.json` — a list of prompts and expectations no client reads — and never a manifest, a workflow file or a second `SKILL.md`. `test/install.test.ts` holds one inventory to that for every installation: the skill folders copied whole, a copy broken on purpose, and what the real installer lands where it is on PATH.

`skills:link` keeps leaving `evals/` behind, as before; that it also could is no longer what keeps a manifest out of an installation.

## Consequences

A case's `files` are paths from the repo root, not from the skill folder. A skill's cases and the trees they are staged from are no longer in one directory — the price ADR-0008 named when it rejected a central tree, and paid here only for what an installation must not carry.

"Self-contained" keeps the meaning ADR-0008 gave it — what ships is self-contained — and now the folder itself is what ships: nothing in it relies on an installer leaving something out.

## Alternatives considered

- **Keep the trees in the skill and exclude them at install time.** The copying installer has no exclusion to configure, and a rule that depends on which program installed the skill is the rule ADR-0008 already had.
- **Move `evals.json` out as well.** It is where the standard's method and its tooling look for a skill's cases, and it carries nothing an installation trips over.
- **Rename every manifest to `*.fixture` and seed it back.** It still ships the tree, and it needs a seeding step that knows every manifest name of every ecosystem.
