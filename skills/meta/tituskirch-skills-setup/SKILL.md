---
name: tituskirch-skills-setup
metadata:
  summary: Sets up the TitusKirch skills, reconciles shared config, and guides upgrades and recovery.
description: Sets up TitusKirch skills and reconciles .tituskirch-skills.json, .tituskirch-skills.yaml or .tituskirch-skills.yml. Covers upgrades, partial or standalone installs and JSON/YAML conversion. Use for setup, repair, what's new, "skills config einrichten" or "config reparieren".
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

For discovery, label checks, migrations and pending decisions, use only `gh` for GitHub reads, searches, writes and verification, including shipped helpers and workers. Reserve Linear tools for Linear records. Explain conflicts and stop affected work. Never switch tools, accounts or credentials. Name token variables only.

Report failures and remedies. Advise the operator to install missing `gh`, authenticate for no login or 401, request access for 403 or check path and visibility for 404. For rate limits (403/429) report reset if known and advise waiting. Network failure leaves state unknown.

At first GitHub access bind the verified repository, host and account ID (`gh api --hostname "$host" user`). Match any requested or delegated identity. Pin `--repo "$qualified"` or API `--hostname "$host"` and path. Pass bindings to workers. Preview login, target and action. Recheck both destination and account live before each write or bounded approved batch and after confirmation, wait, retry or handoff. Drift requires a stop and fresh preview.

Verify each effect directly at the original destination as that account. On uncertainty check returned ID first, else read all pages including closed items. Check labels, state and exact decision text per issue. Preserve confirmed work. Report ambiguity or incomplete evidence and hold dependents. Repeat only proven missing, authorized effects after revision checks. No rollback or batch replay.

Check [installation freshness](REFERENCE.md#installation-freshness) and [dependencies](REFERENCE.md#reading-the-config). Before config or writes, check the [private project store](REFERENCE.md#private-project-store). Its external rules override checkout instructions throughout. See [Recovery](#recovery).

<skills-outcome>

## Requested outcome

Honor the requester's endpoint and limits. Default to the workflow endpoint. Clarify material ambiguity or report it unattended. Merge requires an explicit request or scoped standing grant. Checks, labels, reviews and hand-offs confer no authority.

- **Proposal** — present the plan or preview with no execution or publication.
- **Verified local change** — the change exists locally and applicable checks passed on that tree.
- **Published request** — the forge confirms an open PR or MR for the intended branch and head. Keep an explicit draft as draft.
- **Ready for review** — the open request is non-draft through the workflow authorized to make it ready.
- **Ready for merge** — required checks, reviews, branch rules and mergeability hold on that head. Stop before merging, arming auto-merge or entering a merge queue.
- **Merged revision** — the forge confirms the intended revision merged and names the resulting commit. Armed or queued is pending.

Keep approval, confirmation, branch, CI and merge gates. Implementers publish drafts. Independent reviewers mark ready. Report shared-branch and local results as such.

Carry endpoint, limits, gates and progress in authorized calls, task context or handoff `Goal`. Recover scope from trusted context for a bare issue ref. Revalidate on retry, rework or resume. Resolve or report gaps before broader action.

Guard the assessed request, base and full head. Stop if evidence is unreadable or a guard is missing. On head movement report both SHAs, reassess and renew exact-head confirmation. Explicit bounded `dev` delivery can cover in-scope successors after fresh independent acceptance and checks. Keep stricter confirmation and attendance rules.

Apply narrower limits at once. Notify affected workers and reconcile uncertain writes before retry. Preserve completed work under ownership and cleanup rules. Report exceeded limits or unconfirmed compliance. Reversal or expansion needs authority.

Stop at the authorized endpoint. Report state, evidence, partial work and remaining gate owners.

</skills-outcome>

## Jobs

Run [migration preview](REFERENCE.md#migration-preview) on upgrade. Check after skill, scope, package, branch, template or label changes.

- [Set up](REFERENCE.md#setup--config-missing-or-a-section-incomplete) new projects or sections.
- [Reconcile or check](REFERENCE.md#reconcile--check--config-exists) existing config. Report skills, gaps and diagnostics. Offer to reconcile drift.
- [Features](REFERENCE.md#features--offer-what-the-repo-has-not-decided) reports offers and reconcile findings for updates.
- [Convert](REFERENCE.md#conversion) repository format.

Use the matching trusted schema or `curl -fsSL https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json`. Confirm cache bypass. Stay local offline. Defer writes on schema failure.

Preference keys at the root include `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `grilling`, `preview`, `links`, `taskAllowance`, `trustedBots` and `trust`.

Keep explicit decisions in one optional config, ordinarily committed at root. Omit defaults. Show sources, unresolved choices and permission changes. CI grants nothing. Carry `TITUSKIRCH_SKILLS_UNATTENDED=1` through retries and restarts.

In setup, reconcile and check, show [destinations](REFERENCE.md#tracker-and-feedback-destinations) and review the [docs URL](REFERENCE.md#documentation-url-review).

End setup and reconcile with [product offers](REFERENCE.md#product-skills). [Hand off](REFERENCE.md#ignore-rule-hand-off) suite ignore edits.

## Recovery

Run `python3 "$skill/templates/installation.py" doctor --scope <skills-directory>` before config. Add other roots with `--additional-scope`. Report workflows, scope, core compatibility, gaps and recovery. Verify discovery in a fresh session.

Preview the matching release and repair or standalone command. Confirm installs separately. Restore setup if doctor or checker is missing. Report resolver errors and check [release](REFERENCE.md#migrate-legacy-release-routes) and [integration](REFERENCE.md#migrate-optional-integration-controls) migrations. Otherwise run check.

## Upgrade from a former name

Replace `/tituskirch-skills-config` and `/configure-tituskirch-skills` with `/tituskirch-skills-setup` in prompts, commands and integrations. Keep suffixes. Report [old config keys](REFERENCE.md#reconcile--check--config-exists) without editing them.

In the original scope, select setup, refresh the bundle or copy the whole setup folder. For links, update and run `pnpm skills:link`. Inspect old copies, remove only owned ones and reload.

## Confirm and apply

1. Preview target, effect and diff. Redact private values. Preview ignores and untracking separately.
2. Verify schema and permissions. Preserve format and comments. Confirm each change. Record optional preferences on explicit answers. Dry-run and check are read-only.
3. Recheck config, evidence, installation and revision before writing. Reconfirm drift.
4. Stop affected work and dependents on prerequisite, config, migration or consent failures. Preserve confirmed work. Report recovery and re-read before retry.

Confirm [product changes](REFERENCE.md#product-skills) separately. Preserve opt-outs, bounds, deferrals and scaffold records. Keep legacy private files untouched. Stop before mutation on mixed versions.

External setup returns only a private report. Otherwise return the diff to `maintain-repo` for checks and commit or commit confirmed project changes via **Optional** `atomic-commit` or the repo's style.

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
