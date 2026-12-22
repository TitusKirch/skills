---
title: 'Bind site authoring to the deployed Duxt release'
description: 'The renderer owns its syntax while project authors own the claims and examples on the page.'
status: 'accepted'
date: '2026-12-22'
---

# ADR-0071 — Bind site authoring to the deployed Duxt release

## Context

A renderer upgrade can change how a site treats navigation, page metadata or a landing page. Authors working on an older deployment need to know what that deployment can display. Copying renderer instructions into every writing skill leaves several places to update.

## Decision

We take rendering rules from the Duxt release the site uses. The writing skills own the editorial conventions, evidence for project claims and scope of the requested edits. A matching Duxt skill can supply the rules. A verified release archive can serve the same purpose offline. [PR #807](https://github.com/TitusKirch/skills/pull/807)

## Consequences

The project can upgrade its renderer independently of these skills. When authors cannot establish support for a component, they have to defer that edit. They can still correct prose that uses no such feature.

## Alternatives considered

Following the latest authoring guide would make new components appear usable before a site can render them. Vendoring the same guidance here would create a second release schedule for it.
