---
name: tituskirch-skills-setup
metadata:
  summary: Sets up the TitusKirch skills, reconciles shared config, and guides upgrades and recovery.
description: Sets up TitusKirch skills and creates, reconciles or checks shared config in .tituskirch-skills.json, .tituskirch-skills.yaml or .tituskirch-skills.yml. Guides onboarding, migration, updates and recovery from partial upgrades, including without a shared core. Previews and confirms config edits, preserves format and comments on ordinary edits, and converts one layer between JSON and YAML on explicit request. Use for onboarding, checking or fixing config, finding what's new, "skills config einrichten" or "config reparieren". Also checks for drift after a skill, scope, branch, template or label changes.
allowed-tools:
  - Read
  - Write
  - Edit
  - WebFetch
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

# tituskirch-skills-setup

The optional committed config shares project settings. Use the bundled resolver with [one JSON or YAML file per layer](REFERENCE.md#layers--committed-global-repo-local).
Run the [config preflight](REFERENCE.md#reading-the-config) before resolving or writing config. On failure, use [Recovery](#recovery).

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

| State or intent                                                                  | Job                                               |
| -------------------------------------------------------------------------------- | ------------------------------------------------- |
| Empty project, or an incomplete section the user wants to add                    | **setup**                                         |
| Validate, align, fix or migrate existing config                                  | **reconcile**                                     |
| Check config drift or explain diagnostic findings                                | **check**, report-only                            |
| What's new, an update, or another skill's feature hint                           | **features**, with reconcile findings for updates |
| Explicit conversion naming one layer and target format                           | [Conversion](REFERENCE.md#conversion)             |
| Missing, broken or incompatible prerequisites, including after a partial upgrade | [Recovery](#recovery), then the applicable job    |

Use plain language or `/tituskirch-skills-setup` with `setup`, `reconcile`, `check` or `features`. Check proactively after a structural change to a skill, scope, package, integration branch, template or lifecycle label. Offer to reconcile drift.

## Onboard or update

- **Empty project.** [Propose minimal config](REFERENCE.md#setup--config-missing-or-a-section-incomplete).
- **Existing install.** Report skills, gaps, drift and migrations. After updates, [check](REFERENCE.md#reconcile--check--config-exists) and classify [features](REFERENCE.md#features--offer-what-the-repo-has-not-decided) by offer history.
- **Partial upgrade.** Follow [Recovery](#recovery) even if resolution fails. Name affected workflows, verified incompatibilities, unknowns and the next safe step.

Use the local schema or fetch it with `curl -fsSL https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json`. Check freshness for missing sections and ask before bypassing cache. Offline, use local evidence and skip remote probes. Without a usable schema, report recovery and defer config writes.

Preference keys at the root include `forge`, `forgeHost`, `language`, `verify`, `verifyRefs`, `verifyTiers`, `verifyCi`, `grillWith`, `attended`, `launcher`, `agents`, `preview`, `links`, `trustedBots`, `trust` and `defaultProfile`. [Setup](REFERENCE.md#setup--config-missing-or-a-section-incomplete)

Resolve **config → native → built-in default**. Omit defaults, preserve opt-outs and offer the [unattended profile](REFERENCE.md#the-unattended-profile) where relevant. See [layers](REFERENCE.md#layers--committed-global-repo-local) and [profiles](REFERENCE.md#profiles--one-config-several-execution-contexts).

Show [effective destinations](REFERENCE.md#tracker-and-feedback-destinations) in setup, reconcile and check.

**Features.** Use the [catalogue and offer history](REFERENCE.md#features--offer-what-the-repo-has-not-decided).

**Product skills.** End setup and reconcile with [product offers](REFERENCE.md#product-skills). Check reports matches. Use the same procedure for explicit product requests. In a running suite task, use [the ignore-rule hand-off](REFERENCE.md#ignore-rule-hand-off) on request.

## Recovery

Diagnose installation health before config preflight. Run the bundled [installation script](templates/installation.py) with `python3 "$skill/templates/installation.py" doctor --scope <skills-directory>`. Add each other active registry root with `--additional-scope`. Report affected workflows, compatible core interfaces and scope. Use the client's fresh-session check for discovery.

For incompatible or partial installs, preview the matching release and give its repair or standalone recovery command. Applying an installation plan requires separate explicit consent. Restore the complete standalone setup folder if the diagnostic script or its checker is missing. On resolver failure, report its reason. For removed release endpoints, use the [release migration](REFERENCE.md#migrate-legacy-release-routes). Other failures use read-only reconcile or check.

## Upgrade from a former name

This release replaces both former skill names. Update prompts, client commands and integrations.

| Former invocation              | New invocation             |
| ------------------------------ | -------------------------- |
| `/tituskirch-skills-config`    | `/tituskirch-skills-setup` |
| `/configure-tituskirch-skills` | `/tituskirch-skills-setup` |

Keep the same verb suffix, for example `reconcile`. Check `agents` and `maintainRepo.schedule` in the relevant files and profiles. Report old keys and the replacement for the user to evaluate. The resolver stops with exit 14 for either former name. Reconcile never rewrites those entries.

- **Selective installation** — select `tituskirch-skills-setup` from the updated TitusKirch suite in the original project or user scope.
- **Full installation** — refresh the bundle in the original scope and verify the new skill is discoverable.
- **Linked checkout** — update the checkout and rerun `pnpm skills:link` to refresh links and clear stale links owned by that checkout.
- **Manual copy** — copy the entire `skills/meta/tituskirch-skills-setup/` folder to the same skill directory scope as before.

Inspect an obsolete copy before removing it. Remove only copies you own in the selected scope, then reload discovery. Use [Recovery](#recovery) for unverified components.

## Confirm and apply

1. Show the plan and diff before any change, including the target, scope and consequence. Distinguish committed project config, clone-local config, global defaults and user-wide installation. Label private findings by file, profile or key without exposing values. Preview ignore rules or untracking private config as separate changes.
2. Validate config against the schema and layer permissions. Preserve format and comments. Confirm each change. Dry-run and check stop at the report. Set preferences for optional skills only on an explicit answer.
3. Re-read affected config, layer state and installation facts before applying. If any relevant state changed, discard the affected preview and get fresh confirmation. Keep the revision checks on returned decision records.
4. A failed prerequisite, invalid config, conflicting migration or declined confirmation stops the affected change. On a later failure, stop dependent operations and report what succeeded, failed or remains pending, with a safe next step. Read actual state again before retrying. Keep earlier confirmed changes in place and leave any installer recovery to its own procedure.

Apply confirmed config changes and separately confirmed private-file housekeeping. In attended runs, also apply [product changes](REFERENCE.md#product-skills) within their confirmed scope: separately confirmed installations, explicitly requested and separately confirmed upgrades, and confirmed refusal or reopening records. Discovery, check and unattended runs are read-only for these actions.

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
