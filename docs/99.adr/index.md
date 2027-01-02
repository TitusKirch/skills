---
title: 'Decisions'
description: 'The decision log — every architecture decision recorded for this project.'
icon: 'lucide:gavel'
---

A decision earns an ADR when it is architectural, constrains work that comes later, and its reasoning would otherwise be lost: a choice between real alternatives, a convention every skill has to follow, a trade-off that looks like a mistake until the reason is known. Feature behaviour, parameters and rollout steps are not decisions this log records. Records aim for about 300 words and are append-only — a reversed or materially revised decision is written as a new ADR that supersedes the old one, never as an edit or an amendment to it. Amendments written before [ADR-0034](/adr/0034-give-adrs-their-own-skill-and-a-size-budget) were moved out by the migration [ADR-0035](/adr/0035-rewrite-adr-references-by-script-not-by-search) introduced; no new ones are added.

| ADR                                                                                        | Decision                                                               | Status     | Date       |
| :----------------------------------------------------------------------------------------- | :--------------------------------------------------------------------- | :--------- | :--------- |
| [ADR-0001](/adr/0001-split-the-work-loop-in-two)                                           | Split the AI work loop into implement and review                       | accepted   | 2026-07-22 |
| [ADR-0002](/adr/0002-keep-agents-md-byte-identical)                                        | Keep CLAUDE.md and AGENTS.md byte-identical                            | superseded | 2026-11-24 |
| [ADR-0003](/adr/0003-mirror-shared-content-into-each-skill)                                | Mirror shared content into each skill instead of linking               | accepted   | 2026-07-23 |
| [ADR-0004](/adr/0004-derive-author-authority-from-a-criterion)                             | Derive author authority from a criterion, not a name list              | accepted   | 2026-07-25 |
| [ADR-0005](/adr/0005-keep-allowed-tools-as-pre-approval)                                   | Keep allowed-tools, as pre-approval rather than restriction            | accepted   | 2026-07-25 |
| [ADR-0006](/adr/0006-move-summary-into-metadata)                                           | Move summary into metadata.summary                                     | accepted   | 2026-07-25 |
| [ADR-0007](/adr/0007-permit-claude-code-frontmatter-extensions)                            | Permit Claude Code frontmatter extensions, at a stated cost            | accepted   | 2026-07-25 |
| [ADR-0008](/adr/0008-keep-eval-fixtures-out-of-the-package)                                | Keep eval fixtures in the skill folder, out of the package             | superseded | 2026-07-25 |
| [ADR-0009](/adr/0009-enforce-the-agents-md-mirror-in-the-gate)                             | Enforce the AGENTS.md mirror in the gate                               | superseded | 2026-11-24 |
| [ADR-0010](/adr/0010-choose-marker-syntax-by-its-reader)                                   | Choose marker syntax by its reader                                     | accepted   | 2026-07-27 |
| [ADR-0011](/adr/0011-mirror-the-check-command-contract)                                    | Mirror the check-command contract                                      | accepted   | 2026-07-27 |
| [ADR-0012](/adr/0012-let-the-review-establish-green)                                       | Let the review establish green                                         | accepted   | 2026-07-27 |
| [ADR-0013](/adr/0013-state-what-the-authority-table-guarantees)                            | State what the authority table guarantees                              | accepted   | 2026-07-27 |
| [ADR-0014](/adr/0014-let-rationale-travel-with-the-skill)                                  | Let rationale travel with the skill                                    | superseded | 2026-08-26 |
| [ADR-0015](/adr/0015-tier-an-extension-by-the-clients-that-define-it)                      | Tier an extension by the clients that define it                        | accepted   | 2026-07-29 |
| [ADR-0016](/adr/0016-link-into-every-client-skills-path)                                   | Link into every client skills path, always                             | accepted   | 2026-07-29 |
| [ADR-0017](/adr/0017-make-a-blanket-bash-grant-a-named-exception)                          | Make a blanket Bash grant a named exception                            | accepted   | 2026-07-29 |
| [ADR-0018](/adr/0018-split-ai-accepted-from-shipped)                                       | Split AI-accepted from shipped                                         | accepted   | 2026-07-30 |
| [ADR-0019](/adr/0019-render-every-plan-where-it-is-read)                                   | Render every plan where it is read                                     | accepted   | 2026-07-30 |
| [ADR-0020](/adr/0020-separate-installable-alone-from-runnable-alone)                       | Separate installable alone from runnable alone                         | accepted   | 2026-07-31 |
| [ADR-0021](/adr/0021-state-when-a-decision-earns-an-adr)                                   | State when a decision earns an ADR                                     | accepted   | 2026-07-31 |
| [ADR-0022](/adr/0022-permit-a-thin-shape-for-alias-style-skills)                           | Permit a thin shape for alias-style skills                             | accepted   | 2026-07-31 |
| [ADR-0023](/adr/0023-back-the-local-tracker-with-committed-files)                          | Back the local tracker with committed issue files                      | accepted   | 2026-07-31 |
| [ADR-0024](/adr/0024-settle-a-body-comment-conflict-by-rule)                               | Settle a body–comment conflict by rule                                 | accepted   | 2026-08-02 |
| [ADR-0025](/adr/0025-keep-the-work-loops-reference-whole)                                  | Keep the work loop's reference whole                                   | accepted   | 2026-08-02 |
| [ADR-0026](/adr/0026-lead-a-run-report-with-its-result)                                    | Lead a run report with its result                                      | accepted   | 2026-08-02 |
| [ADR-0027](/adr/0027-leave-reasoning-effort-to-the-caller)                                 | Leave reasoning effort to the caller                                   | accepted   | 2026-08-02 |
| [ADR-0028](/adr/0028-dock-gitlab-and-resolve-the-host-per-repo)                            | Dock GitLab on both axes, and resolve the host per repo                | accepted   | 2026-08-02 |
| [ADR-0029](/adr/0029-reproduce-the-author-guarantee-from-a-configured-identity)            | Reproduce the author guarantee from a configured identity              | accepted   | 2026-08-03 |
| [ADR-0030](/adr/0030-gate-ci-on-the-draft-state)                                           | Gate CI on the draft state                                             | accepted   | 2026-08-03 |
| [ADR-0031](/adr/0031-keep-rationale-as-repo-memory)                                        | Keep rationale as repo memory                                          | superseded | 2026-11-23 |
| [ADR-0032](/adr/0032-choose-playwright-for-browser-capture)                                | Choose Playwright for browser capture                                  | accepted   | 2026-10-12 |
| [ADR-0033](/adr/0033-lock-the-issue-and-the-tree-not-the-loop)                             | Lock the issue and the tree, not the loop                              | accepted   | 2026-11-18 |
| [ADR-0034](/adr/0034-give-adrs-their-own-skill-and-a-size-budget)                          | Give ADRs their own skill and a size budget                            | accepted   | 2026-11-18 |
| [ADR-0035](/adr/0035-rewrite-adr-references-by-script-not-by-search)                       | Rewrite ADR references by script, not by search                        | accepted   | 2026-11-18 |
| [ADR-0036](/adr/0036-refuse-a-grant-headed-by-an-exec-capable-command)                     | Refuse a grant headed by an exec-capable command                       | accepted   | 2026-11-23 |
| [ADR-0037](/adr/0037-keep-a-skills-rationale-in-its-own-design-file)                       | Keep a skill's rationale in its own design file                        | accepted   | 2026-11-23 |
| [ADR-0038](/adr/0038-keep-the-local-tracker-in-one-tree-without-a-review-lease)            | Keep the local tracker in one tree, without a review lease             | accepted   | 2026-11-23 |
| [ADR-0039](/adr/0039-pin-effort-on-the-unit-skills-never-the-queues)                       | Put any effort pin on the unit skills, never the queues                | accepted   | 2026-11-23 |
| [ADR-0040](/adr/0040-never-reclaim-a-lock-and-lock-the-local-store)                        | Never reclaim a lock, and lock the local store                         | accepted   | 2026-11-24 |
| [ADR-0041](/adr/0041-renumber-a-migrated-log-once-and-keep-a-protocol)                     | Renumber a migrated log once, and keep a protocol                      | superseded | 2026-12-31 |
| [ADR-0042](/adr/0042-keep-one-instruction-file-agents-md)                                  | Keep one instruction file, AGENTS.md                                   | accepted   | 2026-11-24 |
| [ADR-0043](/adr/0043-grant-a-request-as-one-exact-command)                                 | Grant a request as one exact command                                   | accepted   | 2026-11-26 |
| [ADR-0044](/adr/0044-a-read-only-skill-pre-approves-nothing-that-writes)                   | A read-only skill pre-approves nothing that writes                     | accepted   | 2026-11-26 |
| [ADR-0045](/adr/0045-ship-the-work-loops-lock-as-a-script)                                 | Ship the work loop's lock as a script                                  | accepted   | 2026-11-26 |
| [ADR-0046](/adr/0046-keep-a-cases-world-outside-the-skill-folder)                          | Keep a case's world outside the skill folder                           | accepted   | 2026-11-26 |
| [ADR-0047](/adr/0047-check-a-direct-push-to-dev-after-it-lands)                            | Check a direct push to dev after it lands                              | accepted   | 2026-11-26 |
| [ADR-0048](/adr/0048-leave-a-workers-effort-to-the-caller-also-where-a-spawn-can-carry-it) | Leave a worker's effort to the caller, also where a spawn can carry it | accepted   | 2026-11-26 |
| [ADR-0049](/adr/0049-record-a-declined-feature-as-an-explicit-false)                       | Record a declined feature as an explicit false                         | accepted   | 2026-12-03 |
| [ADR-0050](/adr/0050-coordinate-the-work-loops-from-one-clone)                             | Coordinate the work loops from one clone                               | accepted   | 2026-12-04 |
| [ADR-0051](/adr/0051-let-the-operator-choose-a-workers-model-and-effort-in-the-config)     | Let the operator choose a worker's model and effort in the config      | accepted   | 2026-12-04 |
| [ADR-0052](/adr/0052-hold-pushes-while-a-review-gate-runs)                                 | Hold pushes while a review gate runs                                   | accepted   | 2026-12-06 |
| [ADR-0053](/adr/0053-let-the-work-loops-references-lose-repetition)                        | Let the work loop's references lose repetition                         | accepted   | 2026-12-07 |
| [ADR-0054](/adr/0054-pilot-a-shared-core-for-standalone-skills)                            | Pilot a shared core for standalone skills                              | accepted   | 2026-12-19 |
| [ADR-0055](/adr/0055-declare-skill-dependencies-beside-each-call)                          | Declare skill dependencies beside each call                            | accepted   | 2026-12-19 |
| [ADR-0056](/adr/0056-use-project-verification-for-dependency-requests)                     | Use project verification for dependency requests                       | accepted   | 2026-12-19 |
| [ADR-0057](/adr/0057-commit-generated-records-beside-preferences)                          | Commit generated records beside preferences                            | accepted   | 2026-12-20 |
| [ADR-0058](/adr/0058-allow-global-defaults-with-scoped-refinement-grants)                  | Allow global defaults with scoped refinement grants                    | accepted   | 2026-12-20 |
| [ADR-0059](/adr/0059-use-fixed-optional-integrations)                                      | Use fixed optional integrations                                        | accepted   | 2026-12-20 |
| [ADR-0060](/adr/0060-select-workers-by-role-with-skill-exceptions)                         | Select workers by role with skill exceptions                           | accepted   | 2026-12-20 |
| [ADR-0061](/adr/0061-verify-the-code-destination-per-operation)                            | Verify the code destination per operation                              | accepted   | 2026-12-20 |
| [ADR-0062](/adr/0062-share-work-loop-helpers-through-the-core)                             | Share work-loop helpers through the core                               | accepted   | 2026-12-20 |
| [ADR-0063](/adr/0063-serve-shared-guidance-from-the-core)                                  | Serve shared guidance from the core                                    | accepted   | 2026-12-21 |
| [ADR-0064](/adr/0064-check-only-the-fast-gate-before-a-merge-to-dev)                       | Check only the fast gate before a merge to dev                         | accepted   | 2026-12-22 |
| [ADR-0065](/adr/0065-separate-project-decisions-from-worker-selection)                     | Separate project decisions from worker selection                       | accepted   | 2026-12-22 |
| [ADR-0066](/adr/0066-keep-an-external-tracker-separate-from-source-history)                | Keep an external tracker separate from source history                  | accepted   | 2026-12-22 |
| [ADR-0067](/adr/0067-reuse-task-authority-for-included-worker-starts)                      | Reuse task authority for included worker starts                        | accepted   | 2026-12-22 |
| [ADR-0068](/adr/0068-confirm-one-sequential-workspace-run)                                 | Confirm one sequential workspace run                                   | accepted   | 2026-12-22 |
| [ADR-0069](/adr/0069-recover-locks-after-a-witnessed-worker-exit)                          | Recover locks after a witnessed worker exit                            | accepted   | 2026-12-22 |
| [ADR-0070](/adr/0070-budget-standalone-and-shared-installations-separately)                | Budget standalone and shared installations separately                  | accepted   | 2026-12-22 |
| [ADR-0071](/adr/0071-bind-site-authoring-to-the-deployed-duxt-release)                     | Bind site authoring to the deployed Duxt release                       | accepted   | 2026-12-22 |
| [ADR-0072](/adr/0072-separate-review-acceptance-from-delivery-authority)                   | Separate review acceptance from delivery authority                     | accepted   | 2026-12-22 |
| [ADR-0073](/adr/0073-delegate-work-through-t3-code)                                        | Delegate work through T3 Code                                          | accepted   | 2026-12-23 |
| [ADR-0074](/adr/0074-accept-t3-setup-and-subscription-sign-ins)                            | Accept T3 Code setup and subscription sign-ins for worker starts       | accepted   | 2026-12-23 |
| [ADR-0075](/adr/0075-migrate-configs-by-content-and-continue-from-disk)                    | Migrate configs by content and continue from disk                      | accepted   | 2026-12-23 |
| [ADR-0076](/adr/0076-keep-coordination-rules-in-a-second-file)                             | Keep coordination rules in a second file                               | accepted   | 2026-12-23 |
| [ADR-0080](/adr/0080-keep-published-adr-identifiers-stable)                                | Keep published ADR identifiers stable                                  | accepted   | 2026-12-31 |
| [ADR-0081](/adr/0081-keep-product-skills-with-the-products-they-describe)                  | Keep product skills with the products they describe                    | accepted   | 2026-12-30 |
| [ADR-0083](/adr/0083-phase-out-supervise-repo-and-triage-inbox-in-favor-of-captain)        | Phase out supervise-repo and triage-inbox in favor of Captain          | accepted   | 2027-01-01 |
| [ADR-0084](/adr/0084-share-admission-across-independent-work-queues)                       | Share admission across independent work queues                         | accepted   | 2027-01-02 |

## Look up an older decision number

If a link predates the December 2026 migration, check the title before following the number. Numbers 0001–0031 kept their meaning. For the former 0039–0079, look up the `renumber` rows in the [migration log](https://github.com/TitusKirch/skills/blob/dev/docs/99.adr/migration.tsv).

For example, at base `d42738cd548c`, 0079 became [ADR-0072](/adr/0072-separate-review-acceptance-from-delivery-authority). The former 0072 became 0065 in the same pass. If a citation says only 0072, ask for its source revision before choosing between those decisions.

The seven numbers below now identify different decisions. [Commit a4fc5b3](https://github.com/TitusKirch/skills/commit/a4fc5b34c9c1bb78f2c95a615a79676fc4b88478) moved their original rationale into each skill's design file, as described in [ADR-0037](/adr/0037-keep-a-skills-rationale-in-its-own-design-file).

| Former ID | Decision                                        | Lives on in                            |
| :-------- | :---------------------------------------------- | :------------------------------------- |
| `0032`    | Select a dependency request by its author alone | `skills/repo/merge-deps/DESIGN.md`     |
| `0033`    | Classify a stale branch by why it is stale      | `skills/repo/prune-branches/DESIGN.md` |
| `0034`    | Judge a comment against the code beneath it     | `skills/repo/prune-comments/DESIGN.md` |
| `0035`    | Bind the release skill to its release tool      | `skills/repo/release/DESIGN.md`        |
| `0036`    | Bound update-deps by the repo's own tooling     | `skills/repo/update-deps/DESIGN.md`    |
| `0037`    | Commit a handoff into the repo it hands off     | `skills/work/handoff/DESIGN.md`        |
| `0038`    | Fix the tldr frame and invoke it on request     | `skills/work/tldr/DESIGN.md`           |

## Known deviations

Landed records are not rewritten to fit a rule that came later, so the log says where it differs from its own contract:

- **Section order.** ADR-0041 and ADR-0042 put `Alternatives considered` before `Consequences`. They stay that way and are no precedent: a new record follows the template.
- **Size.** Many records written before the size budget are longer than it allows. Length alone is no reason to touch an accepted record; a deliberate trim is `prune-adrs`' job.
