---
title: 'Keep product skills with the products they describe'
description: 'Where to contribute a skill when a product release can change the instructions that users need.'
status: 'accepted'
date: '2026-12-30'
---

# ADR-0077 — Keep product skills with the products they describe

## Context

A product can change its commands, configuration and upgrade path in one release. A user asking for routine maintenance and a user asking the product directly should get the same advice for the same version. The two workflows can ship on different schedules.

## Decision

Ask whether a product release could change the procedure a contributor wants to teach. If so, that product's repository owns, tests and releases the skill for its commands, setup and migrations. This extends the [Duxt authoring decision](/adr/0071-bind-site-authoring-to-the-deployed-duxt-release) to other products.

TitusKirch/skills owns cross-product workflows and editorial policy. For a mixed task, the general skill selects the work, checks permission and verifies the result. It delegates the product step once to a compatible skill within the agreed limits. Discovery grants no permission to install software or change a project.

## Consequences

The product team can test its guidance alongside the code it describes. Contributors here have to [check compatibility and explain gaps](/contributing/product-skills) at each call. If no suitable skill is available, the caller follows its documented fallback and tells the user which work remains unverified or undone.

## Alternatives considered

Copying procedures into this collection would make them easy to find, but every product change would need a second release here. Until then, the two copies could recommend conflicting changes. Linking to the owner preserves discovery without that delay.

Related work includes [#663](https://github.com/TitusKirch/skills/issues/663), [#664](https://github.com/TitusKirch/skills/issues/664), [#665](https://github.com/TitusKirch/skills/issues/665), [#669](https://github.com/TitusKirch/skills/issues/669) and [#670](https://github.com/TitusKirch/skills/issues/670).
