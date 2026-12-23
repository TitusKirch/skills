---
title: 'Migrate configs by content and continue from disk'
description: 'One update run replaces its own instructions, reads them from disk and migrates each config by what it contains.'
status: 'accepted'
date: '2026-12-23'
---

# ADR-0075 — Migrate configs by content and continue from disk

## Context

Skills and the config of a repository change together, but only the skills were updated. Retired settings then stopped work until someone migrated the file by hand. An update command has to replace the instructions it is running from, and it cannot tell which version an old config was written for. A config carries no version, a manual copy has none either, and skills.sh installs commits between two releases.

## Decision

`update-tituskirch-skills` updates itself first, at most once per run. It checks the new copy, reads its `SKILL.md` and the named reference parts from disk, and continues with those and the new scripts. If that fails, or the client needs a restart, it stops before any other change and asks for a new session.

Migration rules look at the content of the config. Each retired key is either changed automatically because nothing is lost, asked about because something is, or reported as a gap that leaves the file unchanged. A test compares the rules with the keys the resolver retires.

Both the config and the installations follow one closed list of what may be written without a question. For a config, that is a retired key with exactly the values its rule names. For an installation, it is a copy with a proven origin and no local edits, in every place one update command would replace. Anything else stays as it is and is reported or asked about. [#855](https://github.com/TitusKirch/skills/issues/855)

## Consequences

A second run finds its earlier results and continues, so no saved state is needed. The setup skill has to keep its own resolver, because the other skills can still be at the old version after the reload. Every future retirement needs a rule in the same change. Other skills loaded earlier in the session keep their old text until a reload. A breaking change outside the config needs its own entry with a check for whether it is done.

## Alternatives considered

Always asking for a new session is simpler, but it splits every update into two runs. Numbered migration steps, as in `upgrade-duxt`, need a reliable starting version. Ignoring retired settings at runtime would unblock work and leave outdated files in place, including limits their owner still expects to hold.
