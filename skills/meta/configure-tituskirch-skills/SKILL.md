---
name: configure-tituskirch-skills
metadata:
  summary: Sets up, reconciles, and drift-checks .tituskirch-skills.json, the shared config the other TitusKirch skills read.
description: Creates, reconciles, and drift-checks `.tituskirch-skills.json` — the committed, repo-root config the other TitusKirch skills read to pick forges, trackers, languages, and conventions per repo. Routes by state — guided setup when the config is missing or incomplete, desired-state reconcile against the schema, or a report-only drift check. Proposes defaults from repo signals and offers each opt-in feature the repo has not decided yet; writes only after a confirmed plan. Also fires proactively after a skill, scope, branch, or label is renamed or removed in the session, to catch the config drifting. Use when the user wants to set up, configure, onboard, fix, or drift-check the TitusKirch skills config, mentions `.tituskirch-skills.json`, or says things like "configure the skills", "set up the config", "onboard this repo", "check the config", "what's new in the skills", "keep the config in sync", "skills config einrichten", "config reparieren".
allowed-tools:
  - Read
  - Write
  - Edit
  - WebFetch
  - Bash(jq:*)
  - Bash(printf:*)
  - Bash(curl -fsSL https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json)
  - Bash(git remote get-url:*)
  - Bash(git rev-parse:*)
  - Bash(git worktree list:*)
  - Bash(git ls-files:*)
  - Bash(git check-ignore:*)
  - Bash(gh auth status:*)
  - Bash(gh label list:*)
  - Bash(gh issue list:*)
  - Bash(gh api repos/{owner}/{repo}/labels --paginate)
---

# configure-tituskirch-skills

`.tituskirch-skills.json` at the repo root is the optional, committed config the other TitusKirch skills read — each setting resolved per repo as **config → native → built-in default**. This skill owns the file's **lifecycle**: create it, grow it, reconcile it. It does **not** own the schema. Every key, type, enum, and default lives once in [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json) — the **single source of truth**. Read it to validate and enumerate keys; never restate it here or copy defaults into a repo's config. **Fetch it raw** with exactly `curl -fsSL https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json` — WebFetch only summarizes and drops the exact enums, and that one command is the only `curl` pre-approved here, so any other URL or flag asks. **Staleness guard** — the `main` URL can be CDN-cached or predate the installed skill, so if the fetched schema lacks a section this skill documents (`commit` / `pr` / `issue` / `release` / `mergeDeps` / `pruneBranches` / `maintainRepo` / `docs` / `work`), your copy is stale; re-fetch cache-busted before telling the user a key or section is unsupported.

## Jobs — pick by state + intent

| State / intent                                                      | Job                      |
| :------------------------------------------------------------------ | :----------------------- |
| No `.tituskirch-skills.json`                                        | **setup**                |
| Config exists, a section absent/incomplete + "add X"                | **setup** (that section) |
| "validate / align / fix / reconcile the config"                     | **reconcile**            |
| "does the config still match the repo?" — after a rename/add/remove | **check** (report-only)  |
| "what's new?", a skills update, another skill's feature hint        | **features**             |

Verb shortcuts: `/configure-tituskirch-skills setup`, `/configure-tituskirch-skills reconcile`, `/configure-tituskirch-skills check`, `/configure-tituskirch-skills features`. Otherwise infer from state and the request. **Always: plan → confirm → write.**

**Proactive drift check** — some keys point at repo reality (a branch, a template path, a label or team, the skill / package folders behind `commit.scopeVocab`) and go stale silently when the repo changes. When you add, rename, or remove a skill or package, retarget the integration branch, or change a template or lifecycle label in the same session, run **check** yourself and offer to reconcile — don't wait to be asked. Trigger on the structural change, not on ordinary edits.

## Resolution order — keep the config minimal

`config → native → built-in default` means an absent key or section is **defaults, not off**. So write **only** the essentials and the choices the user actually makes; never write a key set to its own default — it is a no-op that only invites drift. **One exception: an opt-in feature key.** There an unset key means _not decided yet_, and a decline is written as an explicit `false` although `false` is the default — the key itself records the answer, so it is never reported as drift and never dropped. Every skill section — `commit`, `pr`, `release`, `mergeDeps`, `pruneBranches`, `maintainRepo`, `issue`, `docs`, `work`, `superviseRepo` — accepts an explicit `false` to **disable** that skill for the repo, distinct from an absent block, which just falls back to defaults. Use `false` when a skill can't or shouldn't run here (e.g. no working forge/tracker); omit when it's simply unconfigured.

## The three jobs

**Setup** — walk the sections; per section propose from detection, ask only the **essentials**, leave everything else an editable key. Two rules decide the shape of the result:

- **Forge & tracker are never auto-selected** — always asked, and only options whose tooling actually works here are offered (`gh auth status` covers the remote's host; the Linear MCP answers). `none` is always on the list.
- **Sixteen keys live at the repo root, not in a section** — `forge`, `forgeHost`, `language`, `verify`, `verifyRefs`, `verifyTiers`, `grillWith`, `attended`, `launcher`, `agents`, `preview`, `trustedBots`, `trust`, `featuresOffered`, `syncTemplate`, `defaultProfile` — because each is a fact about the repo or the run that several skills need (`verifyRefs` names the Git refs that `verify` reads, and is written only where it reads any; `verifyTiers` sits beside `verify` because it states the same fact at a finer grain; `launcher` and `agents` say how the work-loop queues, `refine-issue`'s consensus pair and `maintain-repo`'s steps start their workers and what those run, and are written only where the user names them; `preview` is where a client reaches the running app, written only where the user names an origin and its reachability, usually per profile; `featuresOffered` is this skill's own record of the last feature offer, written by nothing else; `syncTemplate` is `sync-template`'s record of the scaffold baseline, which this skill never writes; `defaultProfile` is set only in a private layer). Put a shared fact in one skill's section and disabling that skill silently withdraws it from the others.

Most repos reduce to one real decision. After detection, name only what is actually non-default and ask about that — don't walk every section aloud. Section-by-section detail: **Setup** in REFERENCE.

**Profiles** — named overlays, each a partial config deep-merged onto the base when selected, for a repo that wants different behaviour depending on who runs it. Never proposed during setup: a fresh repo has no evidence for one. Write one only when the user names the context and what differs in it. **One exception, offered and never defaulted:** the documented `unattended` profile, `{"attended": false}`, which tells every skill nobody is at the terminal. Offer to scaffold it when the repo runs a work loop or the user names an unattended runner, and no profile already sets `attended: false`. The four rules governing what may go in one, and how selection works: **Profiles** in REFERENCE.

**Layers** — two uncommitted files sit around the committed one: the user's **global** file for personal defaults in every repo, and the clone's **repo-local** `.tituskirch-skills.local.json` for one machine's overrides. Later wins — global, committed, repo-local — and a private file may set only the keys the schema marks `x-privateLayer`. A marked key stays legal in the committed file: explain that every clone reads it there and **offer** to move it to the repo-local file, after confirmation, never as an auto-fix. Write a repo-local file only where git already ignores it and does not track it; offer the ignore rule first where it is missing. Which file holds what, the checks before a write, and `--explain`: **Layers** in REFERENCE.

**Features** — the opt-ins a repo has to choose — are marked in the schema and listed in the catalogue this skill ships, [`templates/features.json`](templates/features.json), generated from those marks: each with a stable id, its key, one sentence on what it does, a recommendation and the release that introduced it. **Setup, reconcile and a `features` run end by offering the applicable features the repo has not decided** — **check** only names them — and the skill does this **by itself** after a skills update, naming first what the update introduced and then what was already pending. New against pending is measured against the last offer, never against the answers: the catalogue version an attended offer showed is written with its answers as the root key `featuresOffered`, so a deferred feature is pending on the next run, not new again. Each gets an explicit **yes, no or not now**: yes writes the key's on-value, no writes `false`, not now writes nothing and offers it again next run. Several may be shown as one list, but **showing a list records nothing** — only an answer per feature does. **Unattended runs record no answer**: their report carries each applicable undecided feature as a decision record — the canonical format, **Decision records** in REFERENCE — for an attended run to apply later. What counts as decided, applicable and new: **Features** in REFERENCE.

**Reconcile & check** — desired-state and idempotent, a `--fix` linter for the config; **check** is the same job in report-only mode. Read the config and the schema fresh, diff against both the schema and the repo, then group the plan into auto-fix, prompt, and report-only. Show plan and diff; write only config keys, and only on confirm. The grouping rules and the issue-template label sweep: **Reconcile & check** in REFERENCE.

<skills-plan>

## Presenting the plan

Whatever this skill puts in front of a human to decide on — a plan, a preview, a candidate list, a
findings report — is read **once, in a terminal**, so **every part of it renders on arrival**.

- **Never fold it behind a control.** A terminal cannot open `<details>`/`<summary>`, a tab or a
  "show more": only the summary line prints, and the human confirms a plan whose body never
  reached them.
- **Shorten instead of hiding.** Show every item that needs a decision, each with a visible id and
  its effect. Group the rest by something the reader already thinks in (kind, verdict, ecosystem)
  with a count and a reason, and name the command that shows them in full.
- **This binds the message, not the files it writes.** A `<details>` block in a README, an issue,
  a pull request or a docs page renders in a browser and is fine there.

</skills-plan>

## Guardrails

- **Plan → confirm → write.** Respect plan-only / dry-run.
- **The schema is the single source of truth** — read it to validate and enumerate; never duplicate it into a repo's config or into this skill.
- **Forge/tracker is never guessed or auto-selected** — always asked, with the offered options gated to what actually works here (see Setup).
- **Minimal config** — resolution order means defaults need not be written; an opt-in feature's explicit `false` is the one default that is, because it records a decline.
- **A feature is decided by an answer, never by a display.** Yes, no or not now per feature; a list shown without answers, an unattended run, or a hint from another skill writes nothing. `featuresOffered` records what an answered offer showed, never an answer.
- **Valid before writing** — the result must be valid JSON and validate against the schema. Only ever touch `.tituskirch-skills.json` — and, after a confirmed plan that names them, the repo-local `.tituskirch-skills.local.json` (ignored and untracked, checked first) or the user's global file; a private file holds only keys the schema marks `x-privateLayer`.
- **Commit via `atomic-commit`**, not from here. **`atomic-commit` is optional** — not installed, commit the config change directly in the repo's own Conventional Commits conventions; a missing helper never leaves a written config uncommitted. **Under a caller that commits its own steps — `maintain-repo` — do neither**: write the config, report what changed, and leave the commit to the caller, which runs the repo's gate first. A config committed before that gate is a commit a red gate can no longer hold back.

## Reference

- **Open the half the routing step picked** — the section-by-section walk-through when the config is missing or a section is incomplete, the reconcile-and-check sweeps when it already exists. The profile rules are a third branch, reached only where the repo runs under more than one execution context, which most do not, and the private layers a fourth, reached where a value is one person's or one machine's: [REFERENCE.md](REFERENCE.md).
- **Whenever the question is a key's type, enum or default, this answers it and `REFERENCE.md` does not** — it is the single source of truth: [`tituskirch-skills.schema.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json).
- **When a section needs more than its keys** — what a forge or tracker recipe actually does with the value once set — that detail stays with the skill that owns the section: `issue`, `pull-request`, `release`, `merge-deps`, `prune-branches`, `implement-issue`, `write-docs`.
