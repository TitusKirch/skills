---
name: tituskirch-skills-setup
metadata:
  worker-role: routine
  summary: Sets up the TitusKirch skills, reconciles shared config, and guides upgrades and recovery.
description: Sets up TitusKirch skills and creates, reconciles or checks .tituskirch-skills.json, .tituskirch-skills.yaml or .tituskirch-skills.yml. Covers onboarding, migration, updates, drift and partial-install recovery, including standalone installs. Previews config edits, preserves format and comments, and converts a layer between JSON and YAML on request. Use for setup, repair, what's new, "skills config einrichten" or "config reparieren".
allowed-tools:
  - Read
  - Write
  - Edit
  - WebFetch
  - Bash(curl -fsSL https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json)
  - Bash(git rev-parse:*)
  - Bash(git worktree list:*)
  - Bash(git ls-files:*)
  - Bash(git check-ignore:*)
  - Bash(gh label list:*)
  - Bash(gh issue list:*)
---

# tituskirch-skills-setup

Use the bundled resolver with [one JSON or YAML file per layer](REFERENCE.md#layers--committed-global-repo-local).
Check [installation freshness](REFERENCE.md#installation-freshness), then run the [config preflight](REFERENCE.md#reading-the-config). On failure use [Recovery](#recovery).

<skills-outcome>

## Requested outcome

Take the endpoint from the authorized requester's words. Use the workflow's established default when the request is clear and names no endpoint. An explicit narrower limit prevails. Clarify consequential ambiguity before acting, or report the unresolved gate unattended. Merge intent requires words requesting a merge or an existing standing grant in scope. Checks, labels, reviews and hand-offs grant no further authority.

- **Proposal** — present the plan or preview with no execution or publication.
- **Verified local change** — the change exists locally and applicable checks passed on that tree.
- **Published request** — the forge confirms an open PR or MR for the intended branch and head. Keep an explicit draft as draft.
- **Ready for review** — the open request is non-draft through the workflow authorized to make it ready.
- **Ready for merge** — required checks, reviews, branch rules and mergeability hold on that head. Stop before merging, arming auto-merge or entering a merge queue.
- **Merged revision** — the forge confirms the intended revision merged and names the resulting commit. Armed or queued is pending.

Keep all approval, confirmation, branch, CI and merge gates. Stop before entering a path whose mandatory actions exceed the limit. If the endpoint is beyond this workflow, stop at its authorized end and name the remaining gate. The implementer publishes drafts and independent review owns marking them ready. Report shared-branch and local-tracker results in their own terms.

Carry the endpoint, limits, gates and progress in existing authorized calls, worker prompts or the handoff's `Goal`. Where only an issue reference may pass, recover scope from authorized material. Before retry, re-work or resume, recover and revalidate it from the request or trustworthy hand-off. If unclear, continue only independently authorized work and resolve or report the gap before broader action.

Bind any authorized merge to the assessed request, base and full head with the workflow's revision guard. A moved or unreadable head or missing guard stops it. Report both SHAs on a move and reassess with the required checks and renewed confirmation before merging a replacement.

Apply an authorized narrowing immediately. Notify reachable workers before further affected actions, reconcile in-flight or uncertain writes before retry and preserve completed work under existing ownership and cleanup rules. Report any exceeded limit or unconfirmed worker compliance. Reversal and wider scope require their own authority.

Report the requested endpoint, actual state and evidence, and the precise remaining gate and owner when they differ. Name partial work as such, including unverified edits or a pushed branch without a request.

</skills-outcome>

## Jobs

Use plain language or `/tituskirch-skills-setup`. Check after skill, scope, package, branch, template or label changes.

- **Setup** for empty projects or new sections. [Propose config and trackers](REFERENCE.md#setup--config-missing-or-a-section-incomplete) from verified Git evidence.
- **Reconcile** validates, aligns, fixes or migrates config.
- **Check** reports skills, gaps, drift, migrations and diagnostics. Offer to reconcile drift.
- **Features** reports [new features and offers](REFERENCE.md#features--offer-what-the-repo-has-not-decided), plus reconcile findings for updates.
- [Convert](REFERENCE.md#conversion) a named layer to a named format.
- [Recover](#recovery) missing or broken prerequisites before the applicable job.

## Onboard or update

Use the local schema or `curl -fsSL https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json`. Check freshness for missing sections. Confirm cache bypass. Use local evidence offline. Report recovery and defer writes without a usable schema.

Preference keys at the root include `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `grilling`, `attended`, `launcher`, `agents`, `preview`, `links`, `taskAllowance`, `trustedBots`, `trust` and `defaultProfile`.

Resolve **config → native → default**. Omit defaults, preserve opt-outs and offer an [unattended profile](REFERENCE.md#the-unattended-profile) where relevant.

Show [destinations](REFERENCE.md#tracker-and-feedback-destinations) and review the [docs URL](REFERENCE.md#documentation-url-review) in setup, reconcile and check.

End setup and reconcile with [product offers](REFERENCE.md#product-skills). Route product requests there and suite ignore edits to [the hand-off](REFERENCE.md#ignore-rule-hand-off).

## Recovery

Before config, run `python3 "$skill/templates/installation.py" doctor --scope <skills-directory>` with `--additional-scope` per other root. Report affected workflows, scope, core compatibility, unknowns and recovery. Verify discovery in a fresh session.

Preview matching release and repair or standalone command. Confirm installs separately. Restore setup if doctor or checker is missing. Report resolver errors. Check [release](REFERENCE.md#migrate-legacy-release-routes) and [integration](REFERENCE.md#migrate-optional-integration-controls) migrations. Use read-only check otherwise.

## Upgrade from a former name

Replace `/tituskirch-skills-config` and `/configure-tituskirch-skills` with `/tituskirch-skills-setup` in prompts, commands and integrations. Keep suffixes. Exit 14 identifies old names. Report replacements in `agents` and `maintainRepo.schedule`, including profiles. Leave the keys for the user.

Keep the original scope. Select the new skill or refresh the bundle. Copy all of `skills/meta/tituskirch-skills-setup/` for manual installs. For links, update the checkout and run `pnpm skills:link` to renew and prune them. Inspect obsolete copies, remove only owned copies and reload discovery. Use [Recovery](#recovery) for unknowns.

## Confirm and apply

1. Preview each target, consequence and diff by scope (committed, clone-local, global or user-wide install). Redact private values. Preview ignores and untracking separately.
2. Verify schema and layer permissions. Preserve format and comments. Confirm each change. Record optional preferences on explicit answers. Dry-run and check are read-only.
3. Before writing, re-read config, layers and install facts. Reconfirm on drift and check returned decision revisions.
4. Failed prerequisites, invalid config, migration conflicts or declined consent stop affected work and dependents. Report results, pending work and next step. Preserve confirmed work. Re-read before retry and follow installer recovery.

Apply confirmed config, separately confirmed private-file edits and [attended product changes](REFERENCE.md#product-skills).

Write repo-local config only when ignored and untracked. Preserve opt-outs, deferrals and the scaffold record unless explicitly changed. Keep private values out of commits and reports. Previews record nothing.

Under `maintain-repo`, return the diff for its checks and commit. Standalone, commit project changes via **Optional** `atomic-commit` or the repo's style within the confirmed scope.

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

Open [REFERENCE.md](REFERENCE.md) when routing into setup, checking an existing file or deciding which layer to write.
