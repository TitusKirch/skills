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

Use plain language or `/tituskirch-skills-setup`. Check after skill, scope, package, integration branch, template or label changes. Offer to reconcile drift.

- **Setup** for empty projects or new sections. [Propose minimal config and tracker options](REFERENCE.md#setup--config-missing-or-a-section-incomplete) from verified Git evidence.
- **Reconcile** to validate, align, fix or migrate config.
- **Check** to report skills, gaps, drift, migrations and diagnostic findings, including after updates.
- **Features** for what's new, updates or feature hints. Use [the catalogue and offer history](REFERENCE.md#features--offer-what-the-repo-has-not-decided) and include reconcile findings for updates.
- [Convert](REFERENCE.md#conversion) a named layer to a named format.
- [Recover](#recovery) missing or broken prerequisites, including partial upgrades and config failures. Report affected workflows, proven incompatibilities, unknowns and next step. Then run the applicable job.

## Onboard or update

Use the local schema or fetch it with `curl -fsSL https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json`. Check freshness for missing sections. Ask before bypassing cache. Offline, use only local evidence. Without a usable schema, report recovery and defer writes.

Resolve **config → native → default**. Omit defaults, preserve opt-outs and offer an [unattended profile](REFERENCE.md#the-unattended-profile) where relevant.

Show [destinations](REFERENCE.md#tracker-and-feedback-destinations) and review the [docs URL](REFERENCE.md#documentation-url-review) in setup, reconcile and check.

End setup and reconcile with [product offers](REFERENCE.md#product-skills), also used for explicit product requests. Check reports matches. Use [the ignore-rule hand-off](REFERENCE.md#ignore-rule-hand-off) on request during suite runs.

## Recovery

Before config, run `python3 "$skill/templates/installation.py" doctor --scope <skills-directory>` with `--additional-scope` per other active root. Report workflows, core interfaces and scope. Check discovery in a fresh session.

Preview the matching release and repair or standalone command. Confirm installation separately. Restore the setup folder if its doctor or checker is missing. Report resolver errors. See [release route](REFERENCE.md#migrate-legacy-release-routes) and [integration control](REFERENCE.md#migrate-optional-integration-controls) migrations. Use read-only check for other failures.

## Upgrade from a former name

Replace `/tituskirch-skills-config` and `/configure-tituskirch-skills` with `/tituskirch-skills-setup` in prompts, commands and integrations. Keep verb suffixes such as `reconcile`. In affected files and profiles, report old names in `agents` and `maintainRepo.schedule` and suggest replacements. The resolver stops with exit 14. Reconcile leaves those keys for the user.

In the original scope, select the new skill from the updated suite or refresh the full bundle. For manual installs, copy the whole `skills/meta/tituskirch-skills-setup/` folder. For linked installs, update the checkout and rerun `pnpm skills:link` to refresh and clear its stale links.

Inspect obsolete copies, remove only owned copies in scope and reload client discovery. Use [Recovery](#recovery) for unverified copies.

## Confirm and apply

1. Preview each target, scope, consequence and diff. Distinguish committed, clone-local and global config from user-wide installs. Name private files, profiles or keys without values. Preview ignore rules and untracking separately.
2. Validate schema and layer permissions. Preserve format and comments. Confirm each change. Dry-run and check stop at the report. Record optional skill preferences only on explicit answers.
3. Before applying, re-read config, layer and install facts. Replan and reconfirm affected changes on drift. Check revisions on returned decisions.
4. Stop affected work on failed prerequisites, invalid config, conflicting migrations or declined confirmation. After failure, stop dependents and report successes, failures, pending work and the next step. Re-read before retrying. Keep confirmed work and follow the installer recovery procedure.

Apply confirmed config and separately confirmed private-file changes. Apply [product changes](REFERENCE.md#product-skills) within their attended confirmation.

Write repo-local config only when ignored and untracked. Preserve opt-outs, deferrals and the scaffold record unless the user explicitly changes them. Keep private values out of commits and reports. Previews record nothing.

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
