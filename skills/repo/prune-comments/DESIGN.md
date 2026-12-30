# prune-comments — Design

**Judge a comment against the code beneath it.** The decision record behind `prune-comments`, recorded in the ADR log on 2026-08-26: the "why", kept for a human. [REFERENCE.md](REFERENCE.md) holds the "how", and nothing in the skill points here.

## Context

`prune-comments` finds comments made redundant by the code beneath them and reports them as removal candidates. The issue that specified it left the category and name, the default scope and the reach of the language catalogue open.

## Decision

- **Category `repo/`, name `prune-comments`.** `meta/` configures the skills themselves and `docs/` skills produce documentation artifacts. This one edits **source files** and hands back a dirty tree, as `update-deps` does. `prune-` is already this repo's verb for _report the candidates, delete only after confirmation_.
- **Scope defaults to the working diff; a whole path only when named.** Judging a comment means reading the code around it, so a repo-wide sweep costs a lot and produces a report nobody reads. A change is also the most common reason a comment stopped being true. Hence working diff → the branch's commits against its integration branch → **ask**.
- **A comment attached to a changed line is in scope even when the comment itself is untouched.** Taking only comment lines inside the diff misses the case the skill exists for: the code moved, the comment did not. Taking every comment in a touched file makes an unrelated diff.
- **Languages: judgement is language-agnostic, the catalogue is not.** The delete test needs no parser. Only the **doc form** is gated, because it decides the never-preselected tier. Rejected: comment-syntax regexes per language, which is the linter's approach.
- **An unconfirmable doc convention downgrades a candidate; it does not delete the file from the run.** Reporting the language as skipped would hide plain restatements the run can judge. _Skipped_ stays what it says: paths the run never read.
- **Two tiers of consent, not one.** Thin public API doc comments are noise to one reader and the editor hover to the next, and they can feed generated documentation outside the repo. Listing them without preselecting them takes no side.
- **Contradictions are reported, never removed.** Correcting the comment and correcting the code are opposite outcomes, and only a human knows which is right. Deletion would hide the discrepancy.
- **Commented-out code is out of scope.** The question there is "is this still wanted?", not "does the code say this already", and linter rules exist for it.
- **Audits are opt-in and end at the report.** A protected comment can hide a gap or an expired exception, and finding out takes evidence a removal run does not gather. Findings stay outside removal consent because their remedy is a code change. A suppression needs a covered comparison: a skipped file and a fixed cause exit alike.
- **No config section of its own, but shared keys are read.** Languages, scope and aggressiveness are per-run decisions. The check command (`verify`) and the integration branch (`pr.base`) are standing facts other skills already read, and detecting them here could run a different gate against a different base. Adding a section later is additive.
- **It does not commit.** The verified, dirty tree is the hand-off. `atomic-commit` owns commit messages, `pull-request` owns PRs.

## Consequences

The never-preselected tier absorbs every uncertainty about a removal candidate, so nothing is dropped from the run to be handled honestly. Owning no config section is affordable only because the skill plans first, writes after confirmation, and never commits or pushes: not invoking it is the off switch.
