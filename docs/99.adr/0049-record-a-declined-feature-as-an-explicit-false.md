---
title: 'Record a declined feature as an explicit false'
description: 'An unset opt-in feature key means not decided yet, a decline is written as false, and a new feature defaults to off unless it arrives with a breaking change.'
status: 'accepted'
date: '2026-12-03'
redirectFrom:
  - /adr/0056-record-a-declined-feature-as-an-explicit-false
---

# ADR-0049 — Record a declined feature as an explicit false

> **Partly superseded by** [ADR-0057](/adr/0057-commit-generated-records-beside-preferences). Offer history moves to generated records. An explicit decline stays in preferences.

## Context

A repo learns about a new opt-in feature only by reading the changelog. `tituskirch-skills-config` could offer the features a repo has not decided, but only if "not decided" is something it can read. The config had two states for an opt-in key, and both said the same thing: absent falls back to the default, which is off, and the skill's own minimal-config rule forbids writing a key set to its default, so an explicit `false` was reported as drift and dropped. A repo that declined a feature and a repo that had never been asked looked identical, and asking again on every run would be the only safe reading.

## Decision

**An unset opt-in feature key means "not decided yet"; a decline is written as an explicit `false`.** The key itself records the answer, and `false` there is a recorded decision, never drift. Every key marked as an opt-in feature therefore accepts `false` in the schema. A **section** set to `false` keeps its meaning — the skill is disabled — and is never used to record a decline. The minimal-config rule "never write a key set to its own default" is lifted for opt-in feature keys and stands for every other key.

**A new optional feature defaults to off.** One may default to on only when it is introduced with a breaking change, because switching on something a repo never chose is a change in behaviour.

## Consequences

The schema marks which keys are features, and the catalogue the config skill ships is generated from those marks, so "undecided" is a lookup and not a judgement. Configs grow by one `false` per declined feature. A repo that declined a feature before this record has no `false` to show for it and is asked once more. Unattended runs record nothing, since a `false` written without a human would be a decision nobody made.

Telling an update's new features from deferred ones needs one fact the keys cannot hold: what the last offer **showed**. A deferred feature stays unset, so the answers alone would announce it as new on every run. The config skill therefore records the catalogue version of the last attended offer at the root (`featuresOffered`), beside the answers and never in place of them: it says what was shown, the feature keys say what was decided.

## Alternatives considered

- **A separate list of seen or declined features.** A second record of what the key already says, which drifts the moment either is edited by hand.
- **A version stamp of the last reconcile, in place of the `false`.** Tells new from old, but not a decline from an omission. Kept only for what it does tell — the version the last offer showed — next to the recorded answers.
- **Default new features to on.** Saves a question and changes running repos without their consent.
