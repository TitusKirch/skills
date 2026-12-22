---
title: 'A read-only skill pre-approves nothing that writes'
description: 'git log, git diff, git show and git rev-list write a file under --output, so a skill that grants no way to write holds none of them as a prefix.'
status: 'accepted'
date: '2026-11-26'
redirectFrom:
  - /adr/0051-a-read-only-skill-pre-approves-nothing-that-writes
---

# ADR-0044 — A read-only skill pre-approves nothing that writes

Extends [ADR-0036](/adr/0036-refuse-a-grant-headed-by-an-exec-capable-command).

## Context

ADR-0036 put the allow-list's line at _runs a command_ and left writing a file on the other side on purpose: `printf`, `mkdir` and `git add` write too, and a gate that refused every one would refuse nearly every grant. That reasoning assumed a write needs either a tool that writes or a redirect. Claude Code asks for a redirect whatever the rule says. It does not ask for `git log --output=notes.txt -1`: the option is an argument, a prefix rule covers it, and under `Bash(git log:*)` alone the file appeared without a prompt. `git log` writes the text of a commit message there, and `git diff`, `git show` and `git rev-list` take the same option.

For a skill that commits, keeps a cache or writes a page, that is one more route to a write it already has by design. For a skill that only reads, it is the only write there is — and the run was told it would write nothing.

## Decision

**A skill that grants no way to write a file, the index or a ref grants no prefix on `git log`, `git diff`, `git show` or `git rev-list`.** It grants the exact command it drives where that command has one fixed form, and otherwise lets the read ask. **And it reads the tree with `git --no-optional-locks status`**: a plain `git status` refreshes the index's stat cache, which is a write to `.git/index` that no diff shows. Which skills are read-only is derived from their grants, and `test/allowed-tools.test.ts` names them, so a skill that gains or loses its only writing grant shows up as a diff.

ADR-0036's line stays where it is for every skill that writes.

## Consequences

`maintain-repo`, `release` and `tldr` lose the prefix. `tldr` keeps `git diff --stat` as an exact rule; its `git log` asks, and so do the range and the commit window in `release`. `maintain-repo` keeps its two reads without a prompt as two exact commands — the distance to the remote and the list of the pass's commits, both spelled against `@{upstream}` so that the string is the same on every repo. A new read-only skill cannot inherit the grant by copying one that writes.

**The promise covers what the skill pre-approves, not what a setting allows beside it.** A user or project setting that allows `git log` as a prefix stays in force while the skill runs — this repo's own `.claude/settings.json` does so for its maintainers — and no frontmatter takes it back.

What the client decides is on record, not only modelled: `test/native/pre-approvals/record.json` holds the client version, the rules in force and one decision per command for the exact reads and for the writing variants next to them, and `replay.sh` beside it produces the record again.

## Alternatives considered

- **Leave the line alone and correct only the reasons.** The reasons were wrong about what these commands can do, and correcting them without acting on it would document a pre-approved write in the skills that promise none.
- **Refuse these prefixes everywhere.** `atomic-commit` reads the diff on every run and stages with `git apply`; `pull-request` builds its body from `git log` and `git diff`. Both write by design, so the prompts would cost them much and close nothing.
- **Decide skill by skill.** That is how `maintain-repo` came to carry the grant in the first place: the neighbour had it.
