---
title: 'Commit generated records beside preferences'
description: 'Keep scaffold decisions and feature-offer history with the repository revision that recorded them.'
status: 'accepted'
date: '2026-12-20'
redirectFrom:
  - /adr/0064-commit-generated-records-beside-preferences
---

# ADR-0057 — Commit generated records beside preferences

> **Partly superseded by** [ADR-0066](/adr/0066-keep-an-external-tracker-separate-from-source-history). Setup may keep records with an external configuration or in private operational state.

## Context

The scaffold baseline, deviations and feature-offer history describe past actions. Putting them among settings made them look like choices that setup could propose or reconcile. [Issue #655](https://github.com/TitusKirch/skills/issues/655)

## Decision

Commit `.tituskirch-skills.records.json` in the consuming repository root. Read it directly from the current worktree, outside the config layers and profiles. A fresh clone inherits the committed records and each linked worktree reads its own checkout.

`sync-template` owns `syncTemplate` and `tituskirch-skills-setup` owns `featuresOffered`. Both preserve the other entry. Feature decisions stay in preferences under [ADR-0049](/adr/0049-record-a-declined-feature-as-an-explicit-false). This decision supersedes the config location in that ADR and in sync-template's design.

## Consequences

Setup check validates and reports both records. A write compares the confirmed preview with the live files under a worktree lock, validates the replacement and reads it back. Git carries the records between clones and revisions.

Old root entries remain valid for older clients. Each owner previews and obtains confirmation for its own move. It verifies the destination before removing the source. Equal copies allow a confirmed resume. Corrupt or conflicting copies require a maintainer to select the source of truth. To restore compatibility, reverse the move using the **current** records so later decisions survive.

## Alternatives considered

Private history would omit team decisions in a fresh clone. Removing the records would repeat questions and discard deliberate deviations.
