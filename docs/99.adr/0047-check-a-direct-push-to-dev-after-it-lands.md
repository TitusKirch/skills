---
title: 'Check a direct push to dev after it lands'
description: 'The work loop can push to the integration branch with no pull request; CI runs on that push so a broken commit is visible on the server, while the local gate stays the only check before it.'
status: 'accepted'
date: '2026-11-26'
redirectFrom:
  - /adr/0054-check-a-direct-push-to-dev-after-it-lands
---

# ADR-0047 — Check a direct push to dev after it lands

Partly supersedes [ADR-0030](/adr/0030-gate-ci-on-the-draft-state): the draft gate on pull requests stands; that CI runs on pull requests only, and that nothing about `dev` is checked, does not.

## Context

The work loop has a mode in which it commits straight onto the integration branch and pushes there, without a pull request. With CI triggered by pull requests alone, such a push was checked by nothing on the server: the only evidence that the commit passed the gate was the run on the machine that made it, which nobody else could see.

A check that runs before the push would need a pull request, which is exactly what the mode leaves out.

## Decision

We run the gate on every push to `dev`, after the fact. The draft gate of ADR-0030 is unchanged for pull requests.

The local gate remains the only check **before** the push. The server's run does not replace it and does not guard the branch: it reports.

## Consequences

A broken commit on `dev` is found by a red run on the server rather than by the next person who pulls. It is still on the branch when it is found; repairing it is a new commit.

Pushes in quick succession cancel the older run, so not every commit on `dev` has a result of its own — the newest one does.

A reader of the branch's history must not take a missing or cancelled run for a pass.

## Alternatives considered

**Require a pull request for every change.** It would put the check in front of the commit. It was rejected because it removes the mode the loop was given, for repositories that chose it knowingly.

**Leave the push unchecked.** Rejected: the only record of the gate would be one machine's word.
