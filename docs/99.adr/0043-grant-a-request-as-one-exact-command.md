---
title: 'Grant a request as one exact command'
description: 'A prefix rule on gh api, glab api or curl pre-approves the write along with the read, so a skill grants the one command it drives with no wildcard, or lets the call ask.'
status: 'accepted'
date: '2026-11-26'
redirectFrom:
  - /adr/0050-grant-a-request-as-one-exact-command
---

# ADR-0043 — Grant a request as one exact command

Extends [ADR-0036](/adr/0036-refuse-a-grant-headed-by-an-exec-capable-command).

## Context

ADR-0036 draws the allow-list's line at _runs a command_: `gh api` cannot reach a shell, so `Bash(gh api:*)` was a cleared prefix and five skills carried it. That line says nothing about what the request does. A prefix rule matches what comes first and the method comes after it, so `gh api repos/{owner}/{repo}/pulls/1/merge --method PUT` ran without a prompt under the grant written for a read — the merge every one of those skills promises to ask for. Stopping the prefix at an endpoint, as `pull-request` did with `Bash(gh api user:*)`, still covered `gh api user/repos --method POST`.

A rule with no `*` matches one command string and nothing else. Claude Code documents that and a native run confirms it: under `Bash(gh api user --jq .login)` that command ran, and `gh api user -X PATCH -f bio=x` asked. The [original native run](https://github.com/TitusKirch/skills/tree/ea1525d4b6101f8eecd7df49e3ff3e4ea496ddd0/test/native/pre-approvals) includes the client version, the rules in force and a script that replays it.

## Decision

**A command that sends a request is pre-approved as one exact command, or not at all.** That covers `gh api`, `glab api`, `curl` and `wget`. Where a skill drives a fixed command, the rule is that command written out whole; where the call names a branch, a commit or a user, no rule covers it and it asks. `test/allowed-tools.test.ts` rejects a prefix on any of the four and holds an exact rule to the skill's prose character for character, because an exact rule one flag off pre-approves nothing.

The same reading is applied to this repo's own client policy. `.claude/settings.json` no longer allows `git push` and `git branch` as prefixes, and its force-push, hard-reset, clean and IAM denies are patterns that match the flag wherever it sits. `test/policy-parity.test.ts` models a rule the way the client matches it and pins a table of decisions a native run produced.

## Consequences

`release`, `atomic-commit` and `refine-issue` cost one more prompt where they read through the API. `pull-request`, `prune-branches` and `tituskirch-skills-config` keep their reads prompt-free only while the model types the command exactly as the skill shows it; any other spelling asks, which is the safe failure. A push from a session in this repo asks every time. Codex's `prefix_rule` cannot express a flag in a later position, so `git push origin dev --force` is denied by Claude and left to prompt by Codex; the parity test names those rules.

## Alternatives considered

- **Keep the prefix and document the gap.** `pull-request` did, in its own reference. A documented pre-approved write is still pre-approved.
- **A wildcard in the middle**, such as `Bash(gh api repos/*/labels)`. `*` matches any text including spaces, so the rule also matches a command that puts `--method DELETE` and a `--jq` expression ending in `/labels` in between.
- **Deny patterns in the skill.** `disallowed-tools` removes whole tools; it is not documented to take a Bash pattern, and a deny that lists methods is a list that is never complete.
- **Raise the allow-list's floor to every command that can write.** `git log --output=<file>` writes a file under `Bash(git log:*)`, and so do `git diff`, `git show` and `git rev-list`. ADR-0036 left file writes on the other side of its line on purpose, since `printf`, `mkdir` and `git add` write too. This record leaves that line where it is; what follows for a skill that writes nothing is its own decision, [ADR-0044](/adr/0044-a-read-only-skill-pre-approves-nothing-that-writes).
