Canonical rule for how a skill's run report opens. `scripts/gen-skills.ts` writes it inside each
such skill's `<skills-tldr>` element; `pnpm skills:check` fails if a copy drifts. Edit it here,
never in a skill.

Everything below is self-contained on purpose: a skill can be installed on its own, so it must not
link to another skill or to a file at the repo root — name the other skill instead.

Which skills carry it is decided by **what a skill hands back when its run ends**: an account of
what happened or what was found — counts, groups, held items, verdicts — read once and acted on. A
skill whose closing output is a plan awaiting a yes is not one of them; the plan block governs
that, and a plan already opens with what it proposes to do. `tldr` is the deliberate absence, and
not on the criterion: this frame is that skill's whole product, fixed in its own workflow, so
mirroring the block there would leave one skill holding two statements of one rule.

`test/isolation.test.ts` records the resulting roster and asserts it against the tags on disk,
because a skill that should carry the block and does not looks exactly like one that should not.

<!-- tldr:body -->

## Leading the report

Lead the terminal report with the result. Put `## TL;DR` (`## Kurzfassung` in German) before
all other headings. Give these facts in a few lines so readers can act on the lead alone.

- Give the total and counts by group using the same names as below.
- Name what the run acted on or proposes to act on, even if nothing.
- State the decision requested or **no decision needed**.
- Say what remains unknown, including skipped checks and unreadable inputs.

Show every actionable item in full below. Other groups may be summarized with a count,
reason and command to list them. If nothing was found, say so in one line naming the scope searched.
The `tldr` skill uses the same opening for summaries on request.
