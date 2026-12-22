---
title: 'Verify the code destination per operation'
description: 'Bind forge reads and writes to Git and authenticated project evidence.'
status: 'accepted'
date: '2026-12-20'
redirectFrom:
  - /adr/0068-verify-the-code-destination-per-operation
---

# ADR-0061 — Verify the code destination per operation

## Context

A configured provider or hostname can survive an upstream transfer, fork or remote change. The issue tracker can also be independent of the code host. [Issue #646](https://github.com/TitusKirch/skills/issues/646)

## Decision

Resolve each operation's repository roles through effective Git URLs and the authenticated provider's project and clone URLs. Bind the canonical host, full path and project identity to the checkout. Preserve provider and repository constraints for each consumer. Show the operation and destination before writing, then compare the effective URLs with the preview. Require an explicit selection when Git and client evidence are insufficient or ambiguous.

Remove persistent provider and host settings. Reconcile legacy values against the verified destination and offer removal through the existing confirmed setup flow. Keep the issue tracker independent. This supersedes the destination settings and host ladder in [ADR-0028](/adr/0028-dock-gitlab-and-resolve-the-host-per-repo).

## Consequences

Supported enterprise and self-hosted destinations use their own authenticated clients. Fetch and push can resolve to different projects where the operation allows it. A changed or unverifiable target holds the affected write. Local and Linear workflows can continue wherever they need no forge.

## Alternatives considered

Inferring the forge from the tracker fails for independent trackers. A machine-wide authenticated default can direct a checkout's action to another repository.
