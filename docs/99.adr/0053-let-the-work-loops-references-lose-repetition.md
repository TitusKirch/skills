---
title: "Let the work loop's references lose repetition"
description: "Repetition and narrative rationale may be removed from the work loop's references; every distinct rule stays, in the text or in a tested script."
status: 'accepted'
date: '2026-12-07'
redirectFrom:
  - /adr/0060-let-the-work-loops-references-lose-repetition
---

# ADR-0053 — Let the work loop's references lose repetition

Partly supersedes [ADR-0025](/adr/0025-keep-the-work-loops-reference-whole): its one named entry point and its ownership rules stand; its rejection of deleting content to shrink a reference does not.

## Context

ADR-0025 turned down deleting content because rationale sat in the reference on purpose: an agent that knows why a rule exists does not route around it. Two things moved since. [ADR-0037](/adr/0037-keep-a-skills-rationale-in-its-own-design-file) gave a skill's rationale a file of its own that no run loads. And the references grew to tens of thousands of words, in which the same rule is stated several times and a run has to find the one it needs.

## Decision

**Repetition and narrative rationale may be removed from the work loop's references.** Narrative rationale is how a rule came about, what was measured and what lost. Where it is worth keeping, it moves to the skill's `DESIGN.md`.

**Every distinct behaviour rule stays**, in the text or in a script with a test. A shortening never drops a supported behaviour; that takes a decision of its own.

Size still reshapes nothing else: a reference keeps one named entry point, and a mechanic stays with the skill that owns it.

## Consequences

A reader gets to a rule sooner and pays less for it. A rule moved into a script is enforced rather than recalled, and can no longer be read beside the text that relies on it.

Telling a rule from its rationale is a judgement, so a shortening can lose a rule by mistake. A reviewer has to compare the text before and after, not only read the result.

## Alternatives considered

**Split the references further.** It helps where a part is rarely read, and leaves the repetition in place.
