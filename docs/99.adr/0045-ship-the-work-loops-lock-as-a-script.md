---
title: "Ship the work loop's lock as a script"
description: 'The single-flight lock becomes templates/worklock.sh in the four work-loop skills: an unattended client refuses the same steps written out as a recipe.'
status: 'accepted'
date: '2026-11-26'
redirectFrom:
  - /adr/0052-ship-the-work-loops-lock-as-a-script
---

# ADR-0045 — Ship the work loop's lock as a script

> **Partly superseded by** [ADR-0069](/adr/0069-recover-locks-after-a-witnessed-worker-exit). A drain may recover a matching worker lock after witnessing that worker exit without a result. Age alone never suffices.

> **Partly superseded by** [ADR-0062](/adr/0062-share-work-loop-helpers-through-the-core). The lock script is shared by default through the validated core.

## Context

The work loops rest their mutual exclusion inside one checkout on a lock that is a directory under the git common dir, taken by `mkdir`, stamped by a rename, and released by removing it. The spec printed those steps as shell recipes, and every run typed them out.

Measured with paired runs against Claude Code 2.1.332 in a headless session: the recipes do not run there. Printed exactly as the spec had them, the acquire and the release are both refused before they start — "quoted text in this command can't be checked before it runs". Spelled with literal paths instead, every write under `.git/` is refused as an edit of a sensitive file, whatever the permission rules allow. A run still found a way to create its locks; the small model then left them behind in three of three drains, each asking a human for permission to remove what it had taken. A lock that is taken and never released stops the next drain, and by the rule that a run never reclaims a lock ([ADR-0040](/adr/0040-never-reclaim-a-lock-and-lock-the-local-store)) it stays stopped.

The stale window had the same shape of problem from the other side: "hours, not minutes" let two runs judge one lock differently, and four decisions hang on that judgement.

## Decision

The lock ships as a script. `scripts/worklock.sh` is mirrored to `templates/worklock.sh` in the four skills that take a lock — `work-implement`, `work-review` and their two queues — the same way the config resolver is mirrored, and for the same reason: it is a file a skill executes, so no other folder's copy will do.

See [the original exit codes and window](https://github.com/TitusKirch/skills/blob/e84120e87dfaa233398f142bdae9386a2afb60dc/scripts/worklock.sh).

What the script does is what the spec said, and nothing more: one `mkdir` for the test-and-set, a rename for every stamp, a release only by the run whose id the record carries. It has no verb that removes a lock somebody else holds.

Rejected: **keeping the recipes and documenting the limit.** That leaves every unattended Claude Code drain one refused `rm` away from a stopped queue. Rejected: **moving the locks out of `.git/`.** The common dir is the one path every linked worktree of a checkout resolves to, which is what makes an issue lock shared and a tree lock per tree; and the refusal of the recipe's quoting would remain.

## Consequences

This repo ships three pieces of runtime code instead of two, and `test/worklock.test.ts` is what holds the third to its spec: one winner out of eight racing runs, a foreign run that can neither re-stamp nor release, one judgement for one age, an orphaned lock that is reported and left alone, and the same behaviour under `dash`, `bash` and `busybox`.

The lock spec no longer contains a recipe to copy, so it cannot drift from what runs. A skill that takes a lock has to ship `templates/resolve-config.sh` beside the script, because the script reads the window through it.

A copy of an earlier skill version still spells the lock out by hand and still works beside the script — both sides create and remove the same directories — but only where its client lets it.
